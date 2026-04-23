package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

// Anti-spam: max 20 verification/reset emails per address per 24h. The cap is
// silent — the API never reveals remaining quota.
const (
	sendLimitMax    = 20
	sendLimitWindow = 24 * time.Hour
)

// Global daily email budget (Resend free tier = 100/day). Alert when ≥90
// emails went out, once per day. Resets at UTC midnight and on service
// restart (in-memory is fine — restart is rare).
const (
	emailBudgetDaily     = 100
	emailBudgetAlertAt   = 90
)

var (
	sendLimitMu      sync.Mutex
	sendLimitHistory = make(map[string][]time.Time)

	emailBudgetMu      sync.Mutex
	emailBudgetDay     string // "YYYY-MM-DD" UTC
	emailBudgetCount   int
	emailBudgetAlerted bool
)

// recordEmailSent increments the daily global counter and returns whether
// this call crossed the alert threshold. Safe to call concurrently.
func recordEmailSent() (crossed bool, count int) {
	emailBudgetMu.Lock()
	defer emailBudgetMu.Unlock()
	today := time.Now().UTC().Format("2006-01-02")
	if emailBudgetDay != today {
		emailBudgetDay = today
		emailBudgetCount = 0
		emailBudgetAlerted = false
	}
	emailBudgetCount++
	if !emailBudgetAlerted && emailBudgetCount >= emailBudgetAlertAt {
		emailBudgetAlerted = true
		return true, emailBudgetCount
	}
	return false, emailBudgetCount
}

func allowSend(email string) bool {
	key := strings.ToLower(strings.TrimSpace(email))
	if key == "" {
		return false
	}
	now := time.Now()
	cutoff := now.Add(-sendLimitWindow)

	sendLimitMu.Lock()
	defer sendLimitMu.Unlock()

	fresh := sendLimitHistory[key][:0]
	for _, t := range sendLimitHistory[key] {
		if t.After(cutoff) {
			fresh = append(fresh, t)
		}
	}
	if len(fresh) >= sendLimitMax {
		sendLimitHistory[key] = fresh
		return false
	}
	sendLimitHistory[key] = append(fresh, now)
	return true
}

type SendVerificationRequest struct {
	UID      string `json:"uid"`
	Email    string `json:"email"`
	Language string `json:"language"`
}

type VerifyEmailRequest struct {
	Token string `json:"token"`
}

type SendPasswordResetRequest struct {
	Email    string `json:"email"`
	Language string `json:"language"`
}

type ResetPasswordRequest struct {
	Token    string `json:"token"`
	Password string `json:"password"`
}

type emailClaims struct {
	UID   string `json:"uid"`
	Email string `json:"email"`
	Typ   string `json:"typ"`
	jwt.RegisteredClaims
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func jwtSecret() []byte {
	return []byte(envOr("JWT_SECRET", "dev-change-me-in-production"))
}

func deepLinkBase() string {
	return envOr("APP_SCHEME", "caloriesnap://verify")
}

// verifyBridgeBase is the HTTP(S) URL used in the verification email.
// Email clients block custom URL schemes, so the email links here and the
// /verify endpoint redirects into the app via deepLinkBase().
func verifyBridgeBase() string {
	return envOr("VERIFY_URL_BASE", "http://51.20.191.109:8010/verify")
}

// resetBridgeBase is the HTTP(S) URL used in the password-reset email.
// The /reset endpoint serves an HTML form that POSTs to /api/reset-password.
func resetBridgeBase() string {
	return envOr("RESET_URL_BASE", "http://51.20.191.109:8010/reset")
}

func emailFrom() string {
	return envOr("EMAIL_FROM", "CalorieSnap <onboarding@resend.dev>")
}

func makeToken(uid, email, typ string, ttl time.Duration) (string, error) {
	claims := emailClaims{
		UID:   uid,
		Email: email,
		Typ:   typ,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(ttl)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
		},
	}
	t := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return t.SignedString(jwtSecret())
}

func makeVerificationToken(uid, email string) (string, error) {
	return makeToken(uid, email, "email_verify", 24*time.Hour)
}

func makePasswordResetToken(uid, email string) (string, error) {
	return makeToken(uid, email, "password_reset", 1*time.Hour)
}

func parseTokenOfType(tok, expectedTyp string) (*emailClaims, error) {
	parsed, err := jwt.ParseWithClaims(tok, &emailClaims{}, func(t *jwt.Token) (interface{}, error) {
		if t.Method.Alg() != "HS256" {
			return nil, fmt.Errorf("unexpected signing method")
		}
		return jwtSecret(), nil
	})
	if err != nil {
		return nil, err
	}
	c, ok := parsed.Claims.(*emailClaims)
	if !ok || !parsed.Valid {
		return nil, fmt.Errorf("invalid token")
	}
	if c.Typ != expectedTyp {
		return nil, fmt.Errorf("wrong token type")
	}
	return c, nil
}

func parseVerificationToken(tok string) (*emailClaims, error) {
	return parseTokenOfType(tok, "email_verify")
}

func parsePasswordResetToken(tok string) (*emailClaims, error) {
	return parseTokenOfType(tok, "password_reset")
}

func sendResendEmail(to, subject, html, text string) error {
	apiKey := os.Getenv("RESEND_API_KEY")
	if apiKey == "" {
		return fmt.Errorf("RESEND_API_KEY not set")
	}
	body, _ := json.Marshal(map[string]any{
		"from":    emailFrom(),
		"to":      []string{to},
		"subject": subject,
		"html":    html,
		"text":    text,
	})
	req, _ := http.NewRequest("POST", "https://api.resend.com/emails", bytes.NewReader(body))
	req.Header.Set("Authorization", "Bearer "+apiKey)
	req.Header.Set("Content-Type", "application/json")
	client := &http.Client{Timeout: 20 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		raw, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("resend %d: %s", resp.StatusCode, string(raw))
	}
	if crossed, count := recordEmailSent(); crossed {
		go telegramAlert(fmt.Sprintf("⚠️ Email budget: %d/%d used today (Resend free tier). <10%% left.", count, emailBudgetDaily))
	}
	return nil
}

func handleSendVerification(c *gin.Context) {
	var req SendVerificationRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid_request"})
		return
	}
	if req.UID == "" || req.Email == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "uid_and_email_required"})
		return
	}
	if !allowSend(req.Email) {
		c.JSON(http.StatusTooManyRequests, gin.H{"error": "too_many_requests"})
		return
	}
	lang := req.Language
	if _, ok := emailTemplates[lang]; !ok {
		lang = "en"
	}
	tmpl := emailTemplates[lang]

	tok, err := makeVerificationToken(req.UID, req.Email)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "token_error"})
		return
	}
	link := fmt.Sprintf("%s?token=%s", verifyBridgeBase(), tok)

	html := strings.ReplaceAll(tmpl.HTML, "{{LINK}}", link)
	text := strings.ReplaceAll(tmpl.Text, "{{LINK}}", link)

	if err := sendResendEmail(req.Email, tmpl.Subject, html, text); err != nil {
		fmt.Println("send-verification error:", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "send_failed"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"ok": true})
}

func handleSendPasswordReset(c *gin.Context) {
	var req SendPasswordResetRequest
	if err := c.ShouldBindJSON(&req); err != nil || req.Email == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid_request"})
		return
	}
	if !allowSend(req.Email) {
		c.JSON(http.StatusTooManyRequests, gin.H{"error": "too_many_requests"})
		return
	}
	lang := req.Language
	if _, ok := resetTemplates[lang]; !ok {
		lang = "en"
	}
	tmpl := resetTemplates[lang]

	// Always respond OK even if the user doesn't exist — don't leak which
	// emails are registered. The flip side: silent fail if email is bogus.
	uid, err := lookupUIDByEmail(c.Request.Context(), req.Email)
	if err != nil {
		c.JSON(http.StatusOK, gin.H{"ok": true})
		return
	}

	tok, err := makePasswordResetToken(uid, req.Email)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "token_error"})
		return
	}
	link := fmt.Sprintf("%s?token=%s", resetBridgeBase(), tok)
	html := strings.ReplaceAll(tmpl.HTML, "{{LINK}}", link)
	text := strings.ReplaceAll(tmpl.Text, "{{LINK}}", link)

	if err := sendResendEmail(req.Email, tmpl.Subject, html, text); err != nil {
		fmt.Println("send-password-reset error:", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "send_failed"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"ok": true})
}

func handleResetPassword(c *gin.Context) {
	var req ResetPasswordRequest
	if err := c.ShouldBindJSON(&req); err != nil || req.Token == "" || req.Password == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid_request"})
		return
	}
	if len(req.Password) < 6 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "password_too_short"})
		return
	}
	claims, err := parsePasswordResetToken(req.Token)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid_or_expired_token"})
		return
	}
	if err := updatePassword(c.Request.Context(), claims.UID, req.Password); err != nil {
		fmt.Println("reset-password update failed:", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "update_failed"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"ok": true})
}

func handleVerifyEmail(c *gin.Context) {
	var req VerifyEmailRequest
	if err := c.ShouldBindJSON(&req); err != nil || req.Token == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid_request"})
		return
	}
	claims, err := parseVerificationToken(req.Token)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid_or_expired_token"})
		return
	}
	// Best-effort flip of users/{uid}.emailVerified. The mobile deep-link
	// flow already does this from the client; this covers the
	// "confirm in browser" path where no client session exists. Idempotent.
	if err := setEmailVerified(c.Request.Context(), claims.UID); err != nil {
		fmt.Println("verify-email firestore write failed:", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "write_failed"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"ok": true, "uid": claims.UID, "email": claims.Email})
}
