package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strings"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	"github.com/google/generative-ai-go/genai"
	"github.com/joho/godotenv"
	"google.golang.org/api/option"
)

const apiKey = "AIzaSyAs-do2oh9BTFpGGokoK4cmyyjsCzg5PGw"
const modelName = "gemini-3.1-flash-lite-preview"

// defaultSystemInstruction is used when the client does not send one.
const defaultSystemInstruction = `You are a Food Analysis AI.
STRICT RULES:
1. NON-FOOD DETECTION: If input is not edible, return ONLY: {"error": "unrecognized_dish"}.
2. OUTPUT FORMAT: Return ONLY valid JSON.
3. STRUCTURE: Use exactly this schema:
{
  "dish_name": "Name of the dish",
  "category": "Bread|Meat|Fish|Veggie|Fruit|Dairy|Sweet|Drink|Soup|Other",
  "total_weight_g": 400,
  "ingredients": [
    {
      "name": "ingredient name",
      "weight_g": 100,
      "calories": 250,
      "protein": 10,
      "fat": 5,
      "carbs": 30
    }
  ]
}
4. MANDATORY NUTRIENTS: You MUST calculate calories, protein, fat, and carbs for every ingredient based on its weight. Never omit these fields.
5. NO MARKDOWN: Do not include ` + "```" + `json or any text other than the raw JSON string.
6. LANGUAGE: Respond in the language specified by the caller. Default: Ukrainian.`

type AnalyzeRequest struct {
	Image             string `json:"image"`
	Text              string `json:"text"`
	Language          string `json:"language"`
	SystemInstruction string `json:"system_instruction"`
}

func main() {
	_ = godotenv.Load()

	initFirebase(context.Background())

	r := gin.Default()

	r.Use(cors.New(cors.Config{
		AllowOrigins:     []string{"*"},
		AllowMethods:     []string{"POST", "OPTIONS"},
		AllowHeaders:     []string{"Content-Type"},
		ExposeHeaders:    []string{"Content-Length"},
		AllowCredentials: true,
	}))

	// ── /api/analyze ─────────────────────────────────────────────────────────
	r.POST("/api/analyze", func(c *gin.Context) {
		var req AnalyzeRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid_request"})
			return
		}

		if req.Image == "" && req.Text == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "image or text required"})
			return
		}

		lang := req.Language
		if lang == "" {
			lang = "uk"
		}

		// Use caller-supplied system instruction if provided, else default.
		sysInstruction := strings.TrimSpace(req.SystemInstruction)
		if sysInstruction == "" {
			sysInstruction = defaultSystemInstruction
		}

		ctx := context.Background()
		client, err := genai.NewClient(ctx, option.WithAPIKey(apiKey))
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		defer client.Close()

		model := client.GenerativeModel(modelName)
		model.SystemInstruction = &genai.Content{
			Parts: []genai.Part{genai.Text(sysInstruction)},
		}

		// Build the user prompt — include language directive.
		userPrompt := fmt.Sprintf(
			"Analyze the food and return the JSON described in the system instructions. Respond in language: %s.",
			lang,
		)

		var resp *genai.GenerateContentResponse

		if req.Image != "" {
			// ── Image path ────────────────────────────────────────────────
			imgBytes, err := decodeBase64(req.Image)
			if err != nil {
				c.JSON(http.StatusBadRequest, gin.H{"error": "invalid_image_data"})
				return
			}

			mimeType := detectMIME(req.Image)
			resp, err = model.GenerateContent(
				ctx,
				genai.Text(userPrompt),
				genai.Blob{MIMEType: mimeType, Data: imgBytes},
			)
			if err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
				return
			}
		} else {
			// ── Text path ─────────────────────────────────────────────────
			textPrompt := fmt.Sprintf("%s\n\nFood description: %s", userPrompt, req.Text)
			resp, err = model.GenerateContent(ctx, genai.Text(textPrompt))
			if err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
				return
			}
		}

		result := extractText(resp)
		c.Data(http.StatusOK, "application/json", []byte(withTotals(cleanJSON(result))))
	})

	// ── /api/analyze-label ────────────────────────────────────────────────────
	r.POST("/api/analyze-label", func(c *gin.Context) {
		var req AnalyzeRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid_request"})
			return
		}

		if req.Image == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "image required"})
			return
		}

		ctx := context.Background()
		client, err := genai.NewClient(ctx, option.WithAPIKey(apiKey))
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		defer client.Close()

		model := client.GenerativeModel(modelName)
		model.SystemInstruction = &genai.Content{
			Parts: []genai.Part{genai.Text(
				`You are a nutrition label OCR expert. Read the label and extract macronutrients PER 100g (or per 100ml for liquids). ` +
					`If the label shows per-serving values, convert them to per-100g using the serving size. ` +
					`Return ONLY this JSON, no markdown, no extra text: ` +
					`{"calories_per100":250,"protein_per100":12.5,"fat_per100":8.3,"carbs_per100":30.1} ` +
					`All values must be numbers (float).`,
			)},
		}

		imgBytes, err := decodeBase64(req.Image)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid_image_data"})
			return
		}

		mimeType := detectMIME(req.Image)
		resp, err := model.GenerateContent(
			ctx,
			genai.Text("Extract the nutrition values from this label image."),
			genai.Blob{MIMEType: mimeType, Data: imgBytes},
		)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}

		result := extractText(resp)
		c.Data(http.StatusOK, "application/json", []byte(cleanJSON(result)))
	})

	// ── Email verification ──────────────────────────────────────────────────
	r.POST("/api/send-verification", handleSendVerification)
	r.POST("/api/verify-email", handleVerifyEmail)
	r.GET("/verify", handleVerifyBridge)

	// ── Password reset ──────────────────────────────────────────────────────
	r.POST("/api/send-password-reset", handleSendPasswordReset)
	r.POST("/api/reset-password", handleResetPassword)
	r.GET("/reset", handleResetBridge)

	// ── Ingredient categorisation (Open Food Facts → Gemini) ────────────────
	r.POST("/api/categorize", handleCategorize)

	// ── Subscription welcome email (called by RevenueCat webhook bridge) ────
	r.POST("/api/subscription/welcome", handleSubscriptionWelcome)

	port := os.Getenv("PORT")
	if port == "" {
		port = "8010"
	}
	fmt.Println("Gramix backend running on :" + port)
	r.Run(":" + port)
}

// decodeBase64 strips the optional data-URL prefix and decodes the Base64 string.
func decodeBase64(b64 string) ([]byte, error) {
	if i := strings.Index(b64, ","); i != -1 {
		b64 = b64[i+1:]
	}
	// Try standard encoding first, fall back to URL encoding.
	data, err := base64.StdEncoding.DecodeString(b64)
	if err != nil {
		data, err = base64.URLEncoding.DecodeString(b64)
	}
	return data, err
}

// detectMIME returns "image/png" when the data-URL prefix says so, else "image/jpeg".
func detectMIME(b64 string) string {
	if strings.Contains(b64[:min(40, len(b64))], "image/png") {
		return "image/png"
	}
	return "image/jpeg"
}

// extractText concatenates all text parts from a Gemini response.
func extractText(resp *genai.GenerateContentResponse) string {
	var sb strings.Builder
	for _, cand := range resp.Candidates {
		if cand.Content == nil {
			continue
		}
		for _, part := range cand.Content.Parts {
			sb.WriteString(fmt.Sprintf("%v", part))
		}
	}
	return sb.String()
}

// cleanJSON strips markdown code fences that Gemini sometimes adds.
func cleanJSON(s string) string {
	s = strings.TrimSpace(s)
	s = strings.TrimPrefix(s, "```json")
	s = strings.TrimPrefix(s, "```")
	s = strings.TrimSuffix(s, "```")
	return strings.TrimSpace(s)
}

func min(a, b int) int {
	if a < b {
		return a
	}
	return b
}

// withTotals parses Gemini's JSON response and overwrites top-level calories,
// protein, fat, carbs, weight with sums of the ingredients[] array. If the
// response is not a recognisable dish object (e.g. {"error": "..."}), returns
// it unchanged.
func withTotals(raw string) string {
	var obj map[string]any
	if err := json.Unmarshal([]byte(raw), &obj); err != nil {
		return raw
	}
	if _, hasErr := obj["error"]; hasErr {
		return raw
	}
	ings, ok := obj["ingredients"].([]any)
	if !ok {
		return raw
	}
	var cal, protein, fat, carbs, weight float64
	for _, item := range ings {
		ing, ok := item.(map[string]any)
		if !ok {
			continue
		}
		cal += num(ing["calories"], ing["cal"])
		protein += num(ing["protein"], ing["p"])
		fat += num(ing["fat"], ing["f"])
		carbs += num(ing["carbs"], ing["c"])
		weight += num(ing["weight_g"], ing["weight"], ing["grams"])
	}
	obj["calories"] = round1(cal)
	obj["protein"] = round1(protein)
	obj["fat"] = round1(fat)
	obj["carbs"] = round1(carbs)
	// Prefer the model's total_weight_g when present and non-zero; otherwise
	// use the sum of ingredient weights.
	if existing := num(obj["total_weight_g"]); existing > 0 {
		obj["weight"] = round1(existing)
	} else {
		obj["weight"] = round1(weight)
		obj["total_weight_g"] = round1(weight)
	}
	out, err := json.Marshal(obj)
	if err != nil {
		return raw
	}
	return string(out)
}

func num(candidates ...any) float64 {
	for _, v := range candidates {
		switch x := v.(type) {
		case float64:
			return x
		case int:
			return float64(x)
		case int64:
			return float64(x)
		case string:
			var f float64
			if _, err := fmt.Sscanf(x, "%f", &f); err == nil {
				return f
			}
		}
	}
	return 0
}

func round1(v float64) float64 {
	return float64(int64(v*10+0.5)) / 10
}
