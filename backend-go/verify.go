package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

type SendVerificationRequest struct {
	UID      string `json:"uid"`
	Email    string `json:"email"`
	Language string `json:"language"`
}

type VerifyEmailRequest struct {
	Token string `json:"token"`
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

// verifyBridgeBase returns the public HTTPS URL that the email button points
// at. The bridge page tries to open the app via the custom scheme; if that
// fails (no app installed, web mail), it falls back to a "Confirm email"
// button that POSTs to /api/verify-email. Custom schemes inside HTML email
// are routinely stripped by Gmail and other clients — the bridge is what
// makes the link actually clickable.
func verifyBridgeBase() string {
	return envOr("VERIFY_URL_BASE", "https://verify.caloriesnap.xyz/verify")
}

func emailFrom() string {
	return envOr("EMAIL_FROM", "Gramix <noreply@gramix.xyz>")
}

func parseEmailFrom(s string) (name, email string) {
	s = strings.TrimSpace(s)
	if i := strings.Index(s, "<"); i >= 0 {
		if j := strings.Index(s[i+1:], ">"); j >= 0 {
			return strings.TrimSpace(s[:i]), strings.TrimSpace(s[i+1 : i+1+j])
		}
	}
	return "", s
}

func makeVerificationToken(uid, email string) (string, error) {
	claims := emailClaims{
		UID:   uid,
		Email: email,
		Typ:   "email_verify",
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(24 * time.Hour)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
		},
	}
	t := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return t.SignedString(jwtSecret())
}

func parseVerificationToken(tok string) (*emailClaims, error) {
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
	if c.Typ != "email_verify" {
		return nil, fmt.Errorf("wrong token type")
	}
	return c, nil
}

// sendResendEmail keeps its legacy name (Resend → SES → Brevo) so the 2 callers
// in verify.go and password_reset.go don't need to change. Now sends via Brevo
// HTTP API (https://api.brevo.com/v3/smtp/email).
func sendResendEmail(to, subject, html, text string) error {
	apiKey := os.Getenv("BREVO_API_KEY")
	if apiKey == "" {
		return fmt.Errorf("BREVO_API_KEY not set")
	}
	name, fromEmail := parseEmailFrom(emailFrom())
	sender := map[string]string{"email": fromEmail}
	if name != "" {
		sender["name"] = name
	}
	payload, err := json.Marshal(map[string]any{
		"sender":      sender,
		"to":          []map[string]string{{"email": to}},
		"subject":     subject,
		"htmlContent": html,
		"textContent": text,
	})
	if err != nil {
		return fmt.Errorf("brevo marshal: %w", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, "POST", "https://api.brevo.com/v3/smtp/email", bytes.NewReader(payload))
	if err != nil {
		return fmt.Errorf("brevo req: %w", err)
	}
	req.Header.Set("api-key", apiKey)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return fmt.Errorf("brevo do: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		b, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("brevo status %d: %s", resp.StatusCode, string(b))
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
	link := fmt.Sprintf("%s?token=%s&lang=%s", verifyBridgeBase(), tok, lang)

	html := strings.ReplaceAll(tmpl.HTML, "{{LINK}}", link)
	text := strings.ReplaceAll(tmpl.Text, "{{LINK}}", link)

	if err := sendResendEmail(req.Email, tmpl.Subject, html, text); err != nil {
		fmt.Println("send-verification error:", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "send_failed"})
		return
	}
	if err := incrementUserCounter(c.Request.Context(), req.UID, "emailsSent.verification"); err != nil {
		fmt.Println("emailsSent.verification counter:", err)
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
	c.JSON(http.StatusOK, gin.H{"ok": true, "uid": claims.UID, "email": claims.Email})
}
