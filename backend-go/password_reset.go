package main

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

type SendPasswordResetRequest struct {
	Email    string `json:"email"`
	Language string `json:"language"`
}

type ResetPasswordRequest struct {
	Token    string `json:"token"`
	Password string `json:"password"`
}

type passwordResetClaims struct {
	UID   string `json:"uid"`
	Email string `json:"email"`
	Typ   string `json:"typ"`
	jwt.RegisteredClaims
}

func resetURLBase() string {
	return envOr("RESET_URL_BASE", "http://51.20.191.109:8010/reset")
}

func makePasswordResetToken(uid, email string) (string, error) {
	claims := passwordResetClaims{
		UID:   uid,
		Email: email,
		Typ:   "password_reset",
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(1 * time.Hour)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
		},
	}
	t := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return t.SignedString(jwtSecret())
}

func parsePasswordResetToken(tok string) (*passwordResetClaims, error) {
	parsed, err := jwt.ParseWithClaims(tok, &passwordResetClaims{}, func(t *jwt.Token) (interface{}, error) {
		if t.Method.Alg() != "HS256" {
			return nil, fmt.Errorf("unexpected signing method")
		}
		return jwtSecret(), nil
	})
	if err != nil {
		return nil, err
	}
	c, ok := parsed.Claims.(*passwordResetClaims)
	if !ok || !parsed.Valid {
		return nil, fmt.Errorf("invalid token")
	}
	if c.Typ != "password_reset" {
		return nil, fmt.Errorf("wrong token type")
	}
	return c, nil
}

// handleSendPasswordReset always responds {ok: true} so callers cannot probe
// which addresses are registered. Email is only sent when the address resolves
// to an actual Firebase Auth user.
func handleSendPasswordReset(c *gin.Context) {
	var req SendPasswordResetRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid_request"})
		return
	}
	email := strings.TrimSpace(req.Email)
	if email == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "email_required"})
		return
	}

	lang := req.Language
	if _, ok := resetTemplates[lang]; !ok {
		lang = "en"
	}
	tmpl := resetTemplates[lang]

	ctx, cancel := context.WithTimeout(c.Request.Context(), 10*time.Second)
	defer cancel()

	uid, err := lookupUIDByEmail(ctx, email)
	if err != nil {
		// Don't leak existence of the email — still respond ok.
		c.JSON(http.StatusOK, gin.H{"ok": true})
		return
	}

	tok, err := makePasswordResetToken(uid, email)
	if err != nil {
		fmt.Println("send-password-reset: token error:", err)
		c.JSON(http.StatusOK, gin.H{"ok": true})
		return
	}
	link := fmt.Sprintf("%s?token=%s&lang=%s", resetURLBase(), tok, lang)
	html := strings.ReplaceAll(tmpl.HTML, "{{LINK}}", link)
	text := strings.ReplaceAll(tmpl.Text, "{{LINK}}", link)

	if err := sendResendEmail(email, tmpl.Subject, html, text); err != nil {
		fmt.Println("send-password-reset: send error:", err)
	} else {
		if err := incrementUserCounter(c.Request.Context(), uid, "emailsSent.passwordReset"); err != nil {
			fmt.Println("emailsSent.passwordReset counter:", err)
		}
	}
	c.JSON(http.StatusOK, gin.H{"ok": true})
}

func handleResetPassword(c *gin.Context) {
	var req ResetPasswordRequest
	if err := c.ShouldBindJSON(&req); err != nil || req.Token == "" {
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

	ctx, cancel := context.WithTimeout(c.Request.Context(), 10*time.Second)
	defer cancel()
	if err := updatePassword(ctx, claims.UID, req.Password); err != nil {
		fmt.Println("reset-password: update error:", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "update_failed"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"ok": true})
}
