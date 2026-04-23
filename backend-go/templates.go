package main

import "strings"

type emailTemplate struct {
	Subject string
	HTML    string
	Text    string
}

const htmlShell = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;background:#111;color:#fff;">
    <div style="max-width:480px;margin:0 auto;background:#1c1c1e;border-radius:16px;padding:32px;text-align:center;">
      <div style="font-size:24px;font-weight:700;margin-bottom:8px;">
        <span style="color:#dd1510;">Calorie</span><span>Snap</span>
      </div>
      <h2 style="color:#fff;font-weight:500;margin:16px 0 12px 0;font-size:20px;">{{TITLE}}</h2>
      <p style="color:#bbb;line-height:1.5;margin:0 0 24px 0;font-size:15px;">{{BODY}}</p>
      <a href="{{LINK}}" style="display:inline-block;padding:14px 32px;background:#dd1510;color:#fff;text-decoration:none;border-radius:8px;font-weight:600;font-size:15px;">{{CTA}}</a>
      <p style="color:#666;font-size:12px;margin-top:28px;line-height:1.5;">{{FOOTER}}</p>
    </div>
  </body>
</html>`

func buildHTML(title, body, cta, footer string) string {
	s := htmlShell
	s = strings.ReplaceAll(s, "{{TITLE}}", title)
	s = strings.ReplaceAll(s, "{{BODY}}", body)
	s = strings.ReplaceAll(s, "{{CTA}}", cta)
	s = strings.ReplaceAll(s, "{{FOOTER}}", footer)
	return s
}

var emailTemplates = map[string]emailTemplate{
	"en": {
		Subject: "Confirm your CalorieSnap account",
		HTML: buildHTML(
			"Confirm your account",
			"Tap the button below to verify your email address and finish setting up your CalorieSnap account.",
			"Confirm email",
			"If you didn't create a CalorieSnap account, you can safely ignore this email. The link expires in 24 hours.",
		),
		Text: "Confirm your CalorieSnap account by opening this link: {{LINK}}\n\nThe link expires in 24 hours. If you didn't create an account, ignore this email.",
	},
	"ru": {
		Subject: "Подтвердите аккаунт CalorieSnap",
		HTML: buildHTML(
			"Подтвердите аккаунт",
			"Нажмите на кнопку ниже, чтобы подтвердить email и завершить регистрацию в CalorieSnap.",
			"Подтвердить email",
			"Если вы не регистрировались в CalorieSnap — просто проигнорируйте это письмо. Ссылка действительна 24 часа.",
		),
		Text: "Подтвердите аккаунт CalorieSnap, открыв ссылку: {{LINK}}\n\nСсылка действует 24 часа. Если вы не регистрировались — проигнорируйте письмо.",
	},
	"uk": {
		Subject: "Підтвердіть акаунт CalorieSnap",
		HTML: buildHTML(
			"Підтвердіть акаунт",
			"Натисніть на кнопку нижче, щоб підтвердити email і завершити реєстрацію в CalorieSnap.",
			"Підтвердити email",
			"Якщо ви не реєструвалися в CalorieSnap — просто проігноруйте цей лист. Посилання дійсне 24 години.",
		),
		Text: "Підтвердіть акаунт CalorieSnap, відкривши посилання: {{LINK}}\n\nПосилання дійсне 24 години. Якщо ви не реєструвалися — проігноруйте лист.",
	},
	"de": {
		Subject: "Bestätige dein CalorieSnap-Konto",
		HTML: buildHTML(
			"Konto bestätigen",
			"Klicke auf die Schaltfläche, um deine E-Mail-Adresse zu bestätigen und die Einrichtung von CalorieSnap abzuschließen.",
			"E-Mail bestätigen",
			"Wenn du kein Konto bei CalorieSnap erstellt hast, kannst du diese Mail ignorieren. Der Link läuft in 24 Stunden ab.",
		),
		Text: "Bestätige dein CalorieSnap-Konto über diesen Link: {{LINK}}\n\nDer Link läuft in 24 Stunden ab.",
	},
	"ja": {
		Subject: "CalorieSnap アカウントを確認してください",
		HTML: buildHTML(
			"アカウントを確認",
			"以下のボタンをタップして、メールアドレスの確認と CalorieSnap の登録を完了してください。",
			"メールを確認する",
			"CalorieSnap に登録した覚えがない場合は、このメールを無視してください。リンクは24時間で無効になります。",
		),
		Text: "このリンクを開いて CalorieSnap アカウントを確認してください: {{LINK}}\n\nリンクは24時間で無効になります。",
	},
	"zh": {
		Subject: "确认你的 CalorieSnap 账户",
		HTML: buildHTML(
			"确认账户",
			"点击下方按钮验证邮箱地址，完成 CalorieSnap 账户的创建。",
			"确认邮箱",
			"如果你没有注册 CalorieSnap，请忽略此邮件。链接 24 小时内有效。",
		),
		Text: "打开此链接确认你的 CalorieSnap 账户: {{LINK}}\n\n链接 24 小时内有效。",
	},
	"pl": {
		Subject: "Potwierdź konto CalorieSnap",
		HTML: buildHTML(
			"Potwierdź konto",
			"Kliknij przycisk poniżej, aby potwierdzić adres e-mail i dokończyć tworzenie konta CalorieSnap.",
			"Potwierdź e-mail",
			"Jeśli to nie Ty zakładałeś konto w CalorieSnap — po prostu zignoruj tę wiadomość. Link jest ważny 24 godziny.",
		),
		Text: "Potwierdź konto CalorieSnap, otwierając ten link: {{LINK}}\n\nLink jest ważny 24 godziny.",
	},
	"es": {
		Subject: "Confirma tu cuenta de CalorieSnap",
		HTML: buildHTML(
			"Confirma tu cuenta",
			"Toca el botón para verificar tu correo y terminar de crear tu cuenta de CalorieSnap.",
			"Confirmar correo",
			"Si no creaste una cuenta en CalorieSnap, ignora este mensaje. El enlace caduca en 24 horas.",
		),
		Text: "Confirma tu cuenta de CalorieSnap abriendo este enlace: {{LINK}}\n\nEl enlace caduca en 24 horas.",
	},
}

var resetTemplates = map[string]emailTemplate{
	"en": {
		Subject: "Reset your CalorieSnap password",
		HTML: buildHTML(
			"Reset your password",
			"Tap the button below to choose a new password. The link is valid for 1 hour.",
			"Reset password",
			"If you didn't request a password reset, you can safely ignore this email.",
		),
		Text: "Reset your CalorieSnap password: {{LINK}}\n\nThe link expires in 1 hour. If you didn't request this, ignore this email.",
	},
	"ru": {
		Subject: "Сброс пароля CalorieSnap",
		HTML: buildHTML(
			"Сброс пароля",
			"Нажмите на кнопку ниже, чтобы выбрать новый пароль. Ссылка действительна 1 час.",
			"Сбросить пароль",
			"Если вы не запрашивали сброс пароля — просто проигнорируйте это письмо.",
		),
		Text: "Сбросьте пароль CalorieSnap: {{LINK}}\n\nСсылка действует 1 час. Если это не вы — проигнорируйте письмо.",
	},
	"uk": {
		Subject: "Скидання пароля CalorieSnap",
		HTML: buildHTML(
			"Скидання пароля",
			"Натисніть кнопку нижче, щоб обрати новий пароль. Посилання дійсне 1 годину.",
			"Скинути пароль",
			"Якщо ви не запитували скидання пароля — просто проігноруйте цей лист.",
		),
		Text: "Скидання пароля CalorieSnap: {{LINK}}\n\nПосилання дійсне 1 годину.",
	},
	"de": {
		Subject: "Passwort für CalorieSnap zurücksetzen",
		HTML: buildHTML(
			"Passwort zurücksetzen",
			"Klicke auf die Schaltfläche, um ein neues Passwort zu wählen. Der Link ist 1 Stunde lang gültig.",
			"Passwort zurücksetzen",
			"Wenn du kein Zurücksetzen angefordert hast, ignoriere diese Mail.",
		),
		Text: "Passwort zurücksetzen: {{LINK}}\n\nDer Link läuft in 1 Stunde ab.",
	},
	"ja": {
		Subject: "CalorieSnap パスワードのリセット",
		HTML: buildHTML(
			"パスワードをリセット",
			"下のボタンから新しいパスワードを設定してください。リンクは1時間有効です。",
			"パスワードをリセット",
			"リセットを依頼していない場合は、このメールを無視してください。",
		),
		Text: "パスワードをリセット: {{LINK}}\n\nリンクは1時間で無効になります。",
	},
	"zh": {
		Subject: "重置 CalorieSnap 密码",
		HTML: buildHTML(
			"重置密码",
			"点击下方按钮设置新密码。链接 1 小时内有效。",
			"重置密码",
			"如果你没有请求重置密码，请忽略此邮件。",
		),
		Text: "重置密码: {{LINK}}\n\n链接 1 小时内有效。",
	},
	"pl": {
		Subject: "Resetowanie hasła CalorieSnap",
		HTML: buildHTML(
			"Zresetuj hasło",
			"Kliknij przycisk poniżej, aby ustawić nowe hasło. Link jest ważny 1 godzinę.",
			"Zresetuj hasło",
			"Jeśli nie prosiłeś o reset, zignoruj tę wiadomość.",
		),
		Text: "Zresetuj hasło CalorieSnap: {{LINK}}\n\nLink jest ważny 1 godzinę.",
	},
	"es": {
		Subject: "Restablecer la contraseña de CalorieSnap",
		HTML: buildHTML(
			"Restablece tu contraseña",
			"Toca el botón para elegir una nueva contraseña. El enlace caduca en 1 hora.",
			"Restablecer contraseña",
			"Si no pediste restablecer la contraseña, ignora este mensaje.",
		),
		Text: "Restablece tu contraseña de CalorieSnap: {{LINK}}\n\nEl enlace caduca en 1 hora.",
	},
}
