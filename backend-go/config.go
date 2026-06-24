package main

import (
	"fmt"
	"os"
	"strings"
)

type appConfig struct {
	Port             string
	GinMode          string
	CORSAllowOrigins []string
	GeminiAPIKey     string
	GeminiModel      string
}

var cfg appConfig

func loadConfig() appConfig {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8010"
	}

	ginMode := os.Getenv("GIN_MODE")
	if ginMode == "" {
		ginMode = "debug"
	}

	origins := os.Getenv("CORS_ALLOW_ORIGINS")
	if origins == "" {
		origins = "*"
	}
	allowOrigins := strings.Split(origins, ",")
	for i := range allowOrigins {
		allowOrigins[i] = strings.TrimSpace(allowOrigins[i])
	}

	model := os.Getenv("GEMINI_MODEL")
	if model == "" {
		model = "gemini-3.1-flash-lite-preview"
	}

	return appConfig{
		Port:             port,
		GinMode:          ginMode,
		CORSAllowOrigins: allowOrigins,
		GeminiAPIKey:     os.Getenv("GEMINI_API_KEY"),
		GeminiModel:      model,
	}
}

func (c appConfig) requireGemini() {
	if c.GeminiAPIKey == "" {
		fmt.Println("FATAL: GEMINI_API_KEY is required but not set")
		os.Exit(1)
	}
}
