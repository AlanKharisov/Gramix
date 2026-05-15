package main

import (
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

// htmlShellPlain renders a notification email without a CTA button — used for
// transactional confirmations (welcome / renewal / cancellation) where there's
// no action for the recipient to take.
const htmlShellPlain = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;background:#0E1410;color:#ECF1ED;">
    <div style="max-width:480px;margin:0 auto;background:#1F2823;border-radius:16px;padding:32px;text-align:center;border:1px solid rgba(255,255,255,0.07);">
      <div style="font-size:24px;font-weight:700;margin-bottom:8px;color:#ECF1ED;letter-spacing:0.5px;">Gramix</div>
      <h2 style="color:#ECF1ED;font-weight:500;margin:16px 0 12px 0;font-size:20px;">{{TITLE}}</h2>
      <p style="color:#8C9690;line-height:1.6;margin:0 0 16px 0;font-size:15px;">{{BODY}}</p>
      <div style="display:inline-block;padding:12px 20px;background:#142A24;border-radius:10px;color:#5DDFB1;font-weight:600;font-size:14px;margin:8px 0;">{{HIGHLIGHT}}</div>
      <p style="color:#5C6660;font-size:12px;margin-top:24px;line-height:1.5;">{{FOOTER}}</p>
    </div>
  </body>
</html>`

func buildPlainHTML(title, body, highlight, footer string) string {
	s := htmlShellPlain
	s = strings.ReplaceAll(s, "{{TITLE}}", title)
	s = strings.ReplaceAll(s, "{{BODY}}", body)
	s = strings.ReplaceAll(s, "{{HIGHLIGHT}}", highlight)
	s = strings.ReplaceAll(s, "{{FOOTER}}", footer)
	return s
}

// subscriptionWelcomeText returns (subject, html, plaintext) localised for a
// given language and plan ("monthly" | "yearly"). Falls back to English on
// unknown language; falls back to monthly copy on unknown plan.
func subscriptionWelcomeText(lang, plan, expiresAt string) (string, string, string) {
	type pair struct {
		monthly emailTemplate
		yearly  emailTemplate
	}

	footerCommon := map[string]string{
		"en": "Manage your subscription anytime in Google Play → Subscriptions. Need help? Reply to this email.",
		"ru": "Управлять подпиской можно в Google Play → Подписки. Если нужна помощь — ответьте на это письмо.",
		"uk": "Керувати підпискою можна в Google Play → Підписки. Якщо потрібна допомога — відповідайте на цей лист.",
		"de": "Du kannst dein Abo jederzeit in Google Play → Abonnements verwalten. Bei Fragen einfach auf diese Mail antworten.",
		"ja": "サブスクリプションは Google Play → 定期購入 でいつでも管理できます。",
		"zh": "你随时可以在 Google Play → 订阅 中管理订阅。如有问题请回复此邮件。",
		"pl": "Subskrypcją możesz zarządzać w Google Play → Subskrypcje. Pytania? Odpowiedz na ten e-mail.",
		"es": "Puedes gestionar tu suscripción en Google Play → Suscripciones. ¿Dudas? Responde a este correo.",
	}

	highlight := func(lang, plan string) string {
		// e.g. "Premium · Yearly · until 2027-05-08"
		var planLabel string
		switch lang {
		case "ru":
			planLabel = map[string]string{"monthly": "Месяц", "yearly": "Год"}[plan]
		case "uk":
			planLabel = map[string]string{"monthly": "Місяць", "yearly": "Рік"}[plan]
		case "de":
			planLabel = map[string]string{"monthly": "Monatlich", "yearly": "Jährlich"}[plan]
		case "ja":
			planLabel = map[string]string{"monthly": "月額", "yearly": "年額"}[plan]
		case "zh":
			planLabel = map[string]string{"monthly": "月度", "yearly": "年度"}[plan]
		case "pl":
			planLabel = map[string]string{"monthly": "Miesięcznie", "yearly": "Rocznie"}[plan]
		case "es":
			planLabel = map[string]string{"monthly": "Mensual", "yearly": "Anual"}[plan]
		default:
			planLabel = map[string]string{"monthly": "Monthly", "yearly": "Yearly"}[plan]
		}
		date := expiresAt
		if t, err := time.Parse(time.RFC3339, expiresAt); err == nil {
			date = t.Format("2006-01-02")
		}
		return "Premium · " + planLabel + " · " + date
	}

	tmpls := map[string]pair{
		"en": {
			monthly: emailTemplate{
				Subject: "Welcome to Gramix Premium 🎉",
				HTML: buildPlainHTML(
					"You're now Premium",
					"Thanks for going Premium! Your daily limit is now 10 photos and 10 edits. Take more food snaps, log more meals, hit your goals.",
					highlight("en", "monthly"),
					footerCommon["en"],
				),
				Text: "Welcome to Gramix Premium! Daily limit raised to 10 photos and 10 edits. Manage in Google Play → Subscriptions.",
			},
			yearly: emailTemplate{
				Subject: "Welcome to Gramix Premium — yearly 🎉",
				HTML: buildPlainHTML(
					"Premium for a whole year",
					"Thanks for choosing the yearly plan — that's 50% off vs. monthly. Your daily limit is now 10 photos and 10 edits, all year long.",
					highlight("en", "yearly"),
					footerCommon["en"],
				),
				Text: "Welcome to Gramix Premium (yearly)! Daily limit raised to 10 photos and 10 edits. Manage in Google Play → Subscriptions.",
			},
		},
		"ru": {
			monthly: emailTemplate{
				Subject: "Спасибо за Gramix Premium 🎉",
				HTML: buildPlainHTML(
					"Premium активирован",
					"Спасибо за оформление Premium! Дневной лимит теперь — 10 фото и 10 редактирований. Снимайте больше еды, отслеживайте всё точнее.",
					highlight("ru", "monthly"),
					footerCommon["ru"],
				),
				Text: "Спасибо за оформление Premium! Лимит увеличен до 10 фото и 10 редактирований в день.",
			},
			yearly: emailTemplate{
				Subject: "Спасибо за Gramix Premium — год 🎉",
				HTML: buildPlainHTML(
					"Premium на целый год",
					"Спасибо за годовую подписку — это 50% экономии по сравнению с месячной. Дневной лимит — 10 фото и 10 редактирований, весь год.",
					highlight("ru", "yearly"),
					footerCommon["ru"],
				),
				Text: "Спасибо за годовой Premium! Лимит увеличен до 10 фото и 10 редактирований в день.",
			},
		},
		"uk": {
			monthly: emailTemplate{
				Subject: "Дякуємо за Gramix Premium 🎉",
				HTML: buildPlainHTML(
					"Premium активовано",
					"Дякуємо за оформлення Premium! Денний ліміт — 10 фото та 10 редагувань. Знімайте більше страв і досягайте цілей.",
					highlight("uk", "monthly"),
					footerCommon["uk"],
				),
				Text: "Дякуємо за оформлення Premium! Ліміт збільшено до 10 фото та 10 редагувань на день.",
			},
			yearly: emailTemplate{
				Subject: "Дякуємо за Gramix Premium — рік 🎉",
				HTML: buildPlainHTML(
					"Premium на цілий рік",
					"Дякуємо за річну підписку — це 50% економії проти місячної. Денний ліміт — 10 фото та 10 редагувань, весь рік.",
					highlight("uk", "yearly"),
					footerCommon["uk"],
				),
				Text: "Дякуємо за річний Premium! Ліміт збільшено до 10 фото та 10 редагувань на день.",
			},
		},
		"de": {
			monthly: emailTemplate{
				Subject: "Willkommen bei Gramix Premium 🎉",
				HTML: buildPlainHTML(
					"Premium ist aktiv",
					"Danke für dein Premium-Abo! Dein Tageslimit liegt jetzt bei 10 Fotos und 10 Bearbeitungen.",
					highlight("de", "monthly"),
					footerCommon["de"],
				),
				Text: "Willkommen bei Gramix Premium! Tageslimit auf 10 Fotos und 10 Bearbeitungen erhöht.",
			},
			yearly: emailTemplate{
				Subject: "Willkommen bei Gramix Premium — jährlich 🎉",
				HTML: buildPlainHTML(
					"Premium für ein ganzes Jahr",
					"Danke für das Jahresabo — 50% günstiger als monatlich. Tageslimit: 10 Fotos und 10 Bearbeitungen, das ganze Jahr.",
					highlight("de", "yearly"),
					footerCommon["de"],
				),
				Text: "Willkommen bei Gramix Premium (jährlich)! Tageslimit auf 10 Fotos und 10 Bearbeitungen erhöht.",
			},
		},
		"ja": {
			monthly: emailTemplate{
				Subject: "Gramix プレミアムへようこそ 🎉",
				HTML: buildPlainHTML(
					"プレミアム有効",
					"プレミアムにご加入ありがとうございます。1日の上限が写真10枚・編集10回に拡大されました。",
					highlight("ja", "monthly"),
					footerCommon["ja"],
				),
				Text: "プレミアムへようこそ。1日の上限が10枚・10回に拡大。",
			},
			yearly: emailTemplate{
				Subject: "Gramix プレミアムへようこそ（年額） 🎉",
				HTML: buildPlainHTML(
					"1年間プレミアム",
					"年額プランをお選びいただきありがとうございます — 月額より50%お得。1年間ずっと、写真10枚・編集10回/日。",
					highlight("ja", "yearly"),
					footerCommon["ja"],
				),
				Text: "プレミアムへようこそ（年額）。1日の上限が10枚・10回に拡大。",
			},
		},
		"zh": {
			monthly: emailTemplate{
				Subject: "欢迎使用 Gramix Premium 🎉",
				HTML: buildPlainHTML(
					"Premium 已激活",
					"感谢订阅 Premium！每日上限已升级为 10 张照片和 10 次编辑。",
					highlight("zh", "monthly"),
					footerCommon["zh"],
				),
				Text: "欢迎使用 Gramix Premium！每日上限提升为 10 张照片和 10 次编辑。",
			},
			yearly: emailTemplate{
				Subject: "欢迎使用 Gramix Premium —— 年度 🎉",
				HTML: buildPlainHTML(
					"全年 Premium",
					"感谢选择年度订阅 —— 比月度优惠 50%。整年享受每日 10 张照片和 10 次编辑。",
					highlight("zh", "yearly"),
					footerCommon["zh"],
				),
				Text: "欢迎使用 Gramix Premium 年度版！每日上限提升为 10 张照片和 10 次编辑。",
			},
		},
		"pl": {
			monthly: emailTemplate{
				Subject: "Witaj w Gramix Premium 🎉",
				HTML: buildPlainHTML(
					"Premium aktywne",
					"Dziękujemy za Premium! Twój dzienny limit to teraz 10 zdjęć i 10 edycji.",
					highlight("pl", "monthly"),
					footerCommon["pl"],
				),
				Text: "Witaj w Gramix Premium! Dzienny limit podniesiony do 10 zdjęć i 10 edycji.",
			},
			yearly: emailTemplate{
				Subject: "Witaj w Gramix Premium — rocznie 🎉",
				HTML: buildPlainHTML(
					"Premium na cały rok",
					"Dziękujemy za plan roczny — 50% taniej niż miesięcznie. Dzienny limit: 10 zdjęć i 10 edycji, przez cały rok.",
					highlight("pl", "yearly"),
					footerCommon["pl"],
				),
				Text: "Witaj w Gramix Premium (rocznie)! Dzienny limit podniesiony do 10 zdjęć i 10 edycji.",
			},
		},
		"es": {
			monthly: emailTemplate{
				Subject: "Bienvenido a Gramix Premium 🎉",
				HTML: buildPlainHTML(
					"Premium activado",
					"¡Gracias por hacerte Premium! Tu límite diario es ahora 10 fotos y 10 ediciones.",
					highlight("es", "monthly"),
					footerCommon["es"],
				),
				Text: "¡Bienvenido a Gramix Premium! Límite diario subido a 10 fotos y 10 ediciones.",
			},
			yearly: emailTemplate{
				Subject: "Bienvenido a Gramix Premium — anual 🎉",
				HTML: buildPlainHTML(
					"Premium durante todo el año",
					"Gracias por elegir el plan anual — 50% más barato que el mensual. Límite diario: 10 fotos y 10 ediciones, todo el año.",
					highlight("es", "yearly"),
					footerCommon["es"],
				),
				Text: "¡Bienvenido a Gramix Premium (anual)! Límite diario subido a 10 fotos y 10 ediciones.",
			},
		},
	}

	p, ok := tmpls[lang]
	if !ok {
		p = tmpls["en"]
	}
	tpl := p.monthly
	if plan == "yearly" {
		tpl = p.yearly
	}
	return tpl.Subject, tpl.HTML, tpl.Text
}

// SubscriptionWelcomeRequest is the JSON body posted by the RevenueCat webhook
// bridge (Cloud Function) after it has verified the entitlement.
type SubscriptionWelcomeRequest struct {
	Email     string `json:"email"`
	Plan      string `json:"plan"`      // "monthly" | "yearly"
	Lang      string `json:"language"`  // "en" / "ru" / ...
	ExpiresAt string `json:"expiresAt"` // RFC3339; rendered into the body
}

func handleSubscriptionWelcome(c *gin.Context) {
	var req SubscriptionWelcomeRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid_request"})
		return
	}
	if req.Email == "" || (req.Plan != "monthly" && req.Plan != "yearly") {
		c.JSON(http.StatusBadRequest, gin.H{"error": "missing email or plan"})
		return
	}
	lang := req.Lang
	if lang == "" {
		lang = "en"
	}

	subject, html, text := subscriptionWelcomeText(lang, req.Plan, req.ExpiresAt)
	if err := sendResendEmail(req.Email, subject, html, text); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	if err := incrementUserCounterByEmail(c.Request.Context(), req.Email, "emailsSent.welcome"); err != nil {
		fmt.Println("emailsSent.welcome counter:", err)
	}
	c.JSON(http.StatusOK, gin.H{"ok": true})
}
