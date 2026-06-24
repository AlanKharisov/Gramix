package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/generative-ai-go/genai"
	"google.golang.org/api/option"
)

type CategorizeRequest struct {
	Name     string `json:"name"`
	Language string `json:"language"`
}

type CategorizeResponse struct {
	IngredientKey string `json:"ingredient_key"`
	CategoryKey   string `json:"category_key"`
	Source        string `json:"source"`
}

// allowedCategoryKeys mirrors mobile-app/src/data/catalog.json category keys.
// Both Open Food Facts and Gemini outputs are clamped to this set.
var allowedCategoryKeys = map[string]bool{
	"bread_bakery":      true,
	"meat":              true,
	"poultry":           true,
	"fish_seafood":      true,
	"dairy":             true,
	"eggs":              true,
	"grains_pasta":      true,
	"vegetables":        true,
	"fruits_berries":    true,
	"nuts_seeds":        true,
	"sweets_desserts":   true,
	"sauces_condiments": true,
	"oils_fats":         true,
	"beverages":         true,
	"alcohol":           true,
	"soups_ready":       true,
	"spices_additives":  true,
	"legumes":           true,
	"mushrooms":         true,
	"frozen_foods":      true,
}

// pnnsToCategory maps Open Food Facts pnns_groups_1 (and a few categories_tags
// fallbacks) to our category keys. Casing is normalised lower-case at lookup.
var pnnsToCategory = map[string]string{
	"cereals and potatoes":    "grains_pasta",
	"meat":                    "meat",
	"fish and seafood":        "fish_seafood",
	"milk and dairy products": "dairy",
	"fruits":                  "fruits_berries",
	"vegetables":              "vegetables",
	"legumes":                 "legumes",
	"nuts":                    "nuts_seeds",
	"beverages":               "beverages",
	"salty snacks":            "bread_bakery",
	"sugary snacks":           "sweets_desserts",
	"fats":                    "oils_fats",
	"composite foods":         "soups_ready",
	"composite dishes":        "soups_ready",
	"alcoholic beverages":     "alcohol",
}

var snakeRe = regexp.MustCompile(`[^a-z0-9]+`)

func slugifyEnglish(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	s = snakeRe.ReplaceAllString(s, "_")
	s = strings.Trim(s, "_")
	if len(s) > 60 {
		s = s[:60]
	}
	return s
}

// tryOpenFoodFacts queries the OFF search API and maps pnns_groups_1 to our
// category keys. Returns nil on no match / network error / no usable group.
func tryOpenFoodFacts(ctx context.Context, name, lang string) *CategorizeResponse {
	if name == "" {
		return nil
	}
	q := url.Values{}
	q.Set("search_terms", name)
	q.Set("search_simple", "1")
	q.Set("action", "process")
	q.Set("json", "1")
	q.Set("page_size", "5")
	if lang != "" {
		q.Set("lc", lang)
	}
	endpoint := "https://world.openfoodfacts.org/cgi/search.pl?" + q.Encode()

	reqCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(reqCtx, "GET", endpoint, nil)
	if err != nil {
		return nil
	}
	req.Header.Set("User-Agent", "Gramix/1.0 (dev.gramix.xyz)")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return nil
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 256*1024))
	if err != nil {
		return nil
	}
	var parsed struct {
		Products []struct {
			PnnsGroups1    string   `json:"pnns_groups_1"`
			CategoriesTags []string `json:"categories_tags"`
		} `json:"products"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil
	}
	for _, p := range parsed.Products {
		if cat := mapOFFCategory(p.PnnsGroups1, p.CategoriesTags); cat != "" {
			return &CategorizeResponse{
				IngredientKey: slugifyEnglish(name),
				CategoryKey:   cat,
				Source:        "openfoodfacts",
			}
		}
	}
	return nil
}

func mapOFFCategory(pnns string, tags []string) string {
	if pnns != "" {
		if k, ok := pnnsToCategory[strings.ToLower(strings.TrimSpace(pnns))]; ok {
			return k
		}
	}
	for _, raw := range tags {
		// tags arrive as "en:meats", "en:dairies", etc.
		t := strings.ToLower(raw)
		t = strings.TrimPrefix(t, "en:")
		t = strings.ReplaceAll(t, "-", " ")
		if k, ok := pnnsToCategory[t]; ok {
			return k
		}
		// crude per-tag heuristics for common cases not in the pnns map
		switch t {
		case "meats", "meat":
			return "meat"
		case "poultries", "poultry":
			return "poultry"
		case "dairies", "dairy":
			return "dairy"
		case "eggs":
			return "eggs"
		case "breads", "bread":
			return "bread_bakery"
		case "fishes", "seafood":
			return "fish_seafood"
		case "mushrooms":
			return "mushrooms"
		case "spices":
			return "spices_additives"
		case "frozen-foods", "frozen foods":
			return "frozen_foods"
		}
	}
	return ""
}

// tryGemini asks Gemini to categorise a single ingredient. The prompt is the
// one from the spec, clamped to allowedCategoryKeys.
func tryGemini(ctx context.Context, name, lang string) *CategorizeResponse {
	if name == "" {
		return nil
	}
	reqCtx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	client, err := genai.NewClient(reqCtx, option.WithAPIKey(cfg.GeminiAPIKey))
	if err != nil {
		return nil
	}
	defer client.Close()

	model := client.GenerativeModel(cfg.GeminiModel)
	model.SystemInstruction = &genai.Content{
		Parts: []genai.Part{genai.Text(`You are a food categorization assistant.

Given an ingredient name, return ONLY a JSON object with two fields:
- "ingredient_key": a short English snake_case identifier for this ingredient
- "category_key": one of the following category keys:
  bread_bakery, meat, poultry, fish_seafood, dairy, eggs,
  grains_pasta, vegetables, fruits_berries, nuts_seeds,
  sweets_desserts, sauces_condiments, oils_fats, beverages,
  alcohol, soups_ready, spices_additives, legumes, mushrooms,
  frozen_foods

Respond with JSON only. No explanations.`)},
	}
	prompt := fmt.Sprintf("Ingredient name: %q\nLanguage: %s", name, lang)
	resp, err := model.GenerateContent(reqCtx, genai.Text(prompt))
	if err != nil {
		return nil
	}
	raw := cleanJSON(extractText(resp))
	var parsed struct {
		IngredientKey string `json:"ingredient_key"`
		CategoryKey   string `json:"category_key"`
	}
	if err := json.Unmarshal([]byte(raw), &parsed); err != nil {
		return nil
	}
	if !allowedCategoryKeys[parsed.CategoryKey] {
		return nil
	}
	if parsed.IngredientKey == "" {
		parsed.IngredientKey = slugifyEnglish(name)
	}
	return &CategorizeResponse{
		IngredientKey: parsed.IngredientKey,
		CategoryKey:   parsed.CategoryKey,
		Source:        "ai",
	}
}

func handleCategorize(c *gin.Context) {
	var req CategorizeRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid_request"})
		return
	}
	name := strings.TrimSpace(req.Name)
	if name == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "name_required"})
		return
	}
	lang := strings.TrimSpace(req.Language)
	if lang == "" {
		lang = "en"
	}

	ctx := c.Request.Context()
	if r := tryOpenFoodFacts(ctx, name, lang); r != nil && allowedCategoryKeys[r.CategoryKey] {
		c.JSON(http.StatusOK, r)
		return
	}
	if r := tryGemini(ctx, name, lang); r != nil {
		c.JSON(http.StatusOK, r)
		return
	}
	c.JSON(http.StatusOK, CategorizeResponse{
		IngredientKey: slugifyEnglish(name),
		CategoryKey:   "uncategorized",
		Source:        "fallback",
	})
}
