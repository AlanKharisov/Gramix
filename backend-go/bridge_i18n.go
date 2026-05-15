package main

import "strings"

type verifyBridgeStrings struct {
	TitleTab        string
	OpeningApp      string
	NotInstalled    string
	ConfirmHere     string
	ConfirmBtn      string
	Confirming      string
	TryInApp        string
	EmailConfirmed  string
	CloseSync       string
	VerifyFailed    string
	LinkExpired     string
}

type resetBridgeStrings struct {
	TitleTab           string
	TitleExpiredTab    string
	Heading            string
	NewPasswordLabel   string
	RepeatLabel        string
	SaveBtn            string
	Saving             string
	ErrTooShort        string
	ErrMismatch        string
	ErrExpired         string
	ErrGeneric         string
	ErrNetwork         string
	UpdatedHeading     string
	CanCloseLogin      string
	ExpiredHeading     string
	RequestNewLink     string
}

var verifyStrings = map[string]verifyBridgeStrings{
	"en": {
		TitleTab:       "Opening Gramix…",
		OpeningApp:     "Opening the app…",
		NotInstalled:   "Looks like the app isn't installed on this device.",
		ConfirmHere:    "Confirm your email here — it will sync to the app automatically.",
		ConfirmBtn:     "Confirm email",
		Confirming:     "Confirming…",
		TryInApp:       "Try opening in the app",
		EmailConfirmed: "Email confirmed",
		CloseSync:      "You can close this page. The app will sync automatically.",
		VerifyFailed:   "Verification failed",
		LinkExpired:    "The link may have expired. Request a new one from the app.",
	},
	"ru": {
		TitleTab:       "Открываем Gramix…",
		OpeningApp:     "Открываем приложение…",
		NotInstalled:   "Похоже, приложение не установлено на этом устройстве.",
		ConfirmHere:    "Подтвердите email здесь — изменение синхронизируется с приложением.",
		ConfirmBtn:     "Подтвердить email",
		Confirming:     "Подтверждаем…",
		TryInApp:       "Попробовать открыть в приложении",
		EmailConfirmed: "Email подтверждён",
		CloseSync:      "Можно закрыть страницу. Приложение синхронизируется автоматически.",
		VerifyFailed:   "Не удалось подтвердить",
		LinkExpired:    "Возможно, ссылка устарела. Запросите новую в приложении.",
	},
	"uk": {
		TitleTab:       "Відкриваємо Gramix…",
		OpeningApp:     "Відкриваємо застосунок…",
		NotInstalled:   "Схоже, застосунок не встановлений на цьому пристрої.",
		ConfirmHere:    "Підтвердіть email тут — зміна синхронізується із застосунком.",
		ConfirmBtn:     "Підтвердити email",
		Confirming:     "Підтверджуємо…",
		TryInApp:       "Спробувати відкрити в застосунку",
		EmailConfirmed: "Email підтверджено",
		CloseSync:      "Можна закрити сторінку. Застосунок синхронізується автоматично.",
		VerifyFailed:   "Не вдалося підтвердити",
		LinkExpired:    "Можливо, посилання застаріло. Запитайте нове в застосунку.",
	},
	"de": {
		TitleTab:       "Gramix wird geöffnet…",
		OpeningApp:     "App wird geöffnet…",
		NotInstalled:   "Die App scheint auf diesem Gerät nicht installiert zu sein.",
		ConfirmHere:    "Bestätige deine E-Mail hier — die Änderung wird mit der App synchronisiert.",
		ConfirmBtn:     "E-Mail bestätigen",
		Confirming:     "Wird bestätigt…",
		TryInApp:       "In der App öffnen",
		EmailConfirmed: "E-Mail bestätigt",
		CloseSync:      "Du kannst diese Seite schließen. Die App synchronisiert automatisch.",
		VerifyFailed:   "Bestätigung fehlgeschlagen",
		LinkExpired:    "Der Link ist möglicherweise abgelaufen. Fordere in der App einen neuen an.",
	},
	"ja": {
		TitleTab:       "Gramix を開いています…",
		OpeningApp:     "アプリを開いています…",
		NotInstalled:   "このデバイスにはアプリがインストールされていないようです。",
		ConfirmHere:    "ここでメールを確認すると、アプリに自動で同期されます。",
		ConfirmBtn:     "メールを確認",
		Confirming:     "確認中…",
		TryInApp:       "アプリで開いてみる",
		EmailConfirmed: "メールを確認しました",
		CloseSync:      "このページは閉じて構いません。アプリが自動で同期します。",
		VerifyFailed:   "確認に失敗しました",
		LinkExpired:    "リンクが期限切れの可能性があります。アプリから再発行してください。",
	},
	"zh": {
		TitleTab:       "正在打开 Gramix…",
		OpeningApp:     "正在打开应用…",
		NotInstalled:   "此设备似乎未安装该应用。",
		ConfirmHere:    "在此确认邮箱 — 应用会自动同步。",
		ConfirmBtn:     "确认邮箱",
		Confirming:     "正在确认…",
		TryInApp:       "尝试在应用中打开",
		EmailConfirmed: "邮箱已确认",
		CloseSync:      "可以关闭此页。应用会自动同步。",
		VerifyFailed:   "确认失败",
		LinkExpired:    "链接可能已过期，请在应用中重新申请。",
	},
	"pl": {
		TitleTab:       "Otwieram Gramix…",
		OpeningApp:     "Otwieram aplikację…",
		NotInstalled:   "Wygląda na to, że aplikacja nie jest zainstalowana na tym urządzeniu.",
		ConfirmHere:    "Potwierdź e-mail tutaj — zmiana zsynchronizuje się z aplikacją.",
		ConfirmBtn:     "Potwierdź e-mail",
		Confirming:     "Potwierdzanie…",
		TryInApp:       "Spróbuj otworzyć w aplikacji",
		EmailConfirmed: "E-mail potwierdzony",
		CloseSync:      "Możesz zamknąć tę stronę. Aplikacja zsynchronizuje się automatycznie.",
		VerifyFailed:   "Potwierdzenie nieudane",
		LinkExpired:    "Link mógł wygasnąć. Poproś o nowy w aplikacji.",
	},
	"es": {
		TitleTab:       "Abriendo Gramix…",
		OpeningApp:     "Abriendo la app…",
		NotInstalled:   "Parece que la app no está instalada en este dispositivo.",
		ConfirmHere:    "Confirma tu correo aquí — se sincronizará con la app automáticamente.",
		ConfirmBtn:     "Confirmar correo",
		Confirming:     "Confirmando…",
		TryInApp:       "Intentar abrir en la app",
		EmailConfirmed: "Correo confirmado",
		CloseSync:      "Puedes cerrar esta página. La app se sincronizará automáticamente.",
		VerifyFailed:   "Error de verificación",
		LinkExpired:    "El enlace puede haber caducado. Solicita uno nuevo desde la app.",
	},
}

var resetStrings = map[string]resetBridgeStrings{
	"en": {
		TitleTab:         "Reset your password · Gramix",
		TitleExpiredTab:  "Link expired · Gramix",
		Heading:          "Choose a new password",
		NewPasswordLabel: "New password",
		RepeatLabel:      "Repeat password",
		SaveBtn:          "Save new password",
		Saving:           "Saving…",
		ErrTooShort:      "Password must be at least 6 characters.",
		ErrMismatch:      "Passwords do not match.",
		ErrExpired:       "This link has expired. Request a new one.",
		ErrGeneric:       "Something went wrong. Try again.",
		ErrNetwork:       "Network error. Try again.",
		UpdatedHeading:   "Password updated",
		CanCloseLogin:    "You can close this page and log in with your new password.",
		ExpiredHeading:   "Link expired",
		RequestNewLink:   "Request a new password reset link from the app.",
	},
	"ru": {
		TitleTab:         "Сброс пароля · Gramix",
		TitleExpiredTab:  "Ссылка устарела · Gramix",
		Heading:          "Выберите новый пароль",
		NewPasswordLabel: "Новый пароль",
		RepeatLabel:      "Повторите пароль",
		SaveBtn:          "Сохранить пароль",
		Saving:           "Сохраняем…",
		ErrTooShort:      "Пароль должен быть не короче 6 символов.",
		ErrMismatch:      "Пароли не совпадают.",
		ErrExpired:       "Ссылка устарела. Запросите новую.",
		ErrGeneric:       "Что-то пошло не так. Попробуйте ещё раз.",
		ErrNetwork:       "Ошибка сети. Попробуйте ещё раз.",
		UpdatedHeading:   "Пароль обновлён",
		CanCloseLogin:    "Можно закрыть страницу и войти с новым паролем.",
		ExpiredHeading:   "Ссылка устарела",
		RequestNewLink:   "Запросите новую ссылку для сброса пароля в приложении.",
	},
	"uk": {
		TitleTab:         "Скидання пароля · Gramix",
		TitleExpiredTab:  "Посилання застаріло · Gramix",
		Heading:          "Оберіть новий пароль",
		NewPasswordLabel: "Новий пароль",
		RepeatLabel:      "Повторіть пароль",
		SaveBtn:          "Зберегти пароль",
		Saving:           "Зберігаємо…",
		ErrTooShort:      "Пароль має бути не коротшим за 6 символів.",
		ErrMismatch:      "Паролі не збігаються.",
		ErrExpired:       "Посилання застаріло. Запитайте нове.",
		ErrGeneric:       "Щось пішло не так. Спробуйте ще раз.",
		ErrNetwork:       "Помилка мережі. Спробуйте ще раз.",
		UpdatedHeading:   "Пароль оновлено",
		CanCloseLogin:    "Можна закрити сторінку та увійти з новим паролем.",
		ExpiredHeading:   "Посилання застаріло",
		RequestNewLink:   "Запитайте нове посилання для скидання пароля в застосунку.",
	},
	"de": {
		TitleTab:         "Passwort zurücksetzen · Gramix",
		TitleExpiredTab:  "Link abgelaufen · Gramix",
		Heading:          "Wähle ein neues Passwort",
		NewPasswordLabel: "Neues Passwort",
		RepeatLabel:      "Passwort wiederholen",
		SaveBtn:          "Passwort speichern",
		Saving:           "Speichere…",
		ErrTooShort:      "Das Passwort muss mindestens 6 Zeichen haben.",
		ErrMismatch:      "Passwörter stimmen nicht überein.",
		ErrExpired:       "Dieser Link ist abgelaufen. Fordere einen neuen an.",
		ErrGeneric:       "Etwas ist schiefgelaufen. Versuche es erneut.",
		ErrNetwork:       "Netzwerkfehler. Versuche es erneut.",
		UpdatedHeading:   "Passwort aktualisiert",
		CanCloseLogin:    "Du kannst diese Seite schließen und dich mit dem neuen Passwort anmelden.",
		ExpiredHeading:   "Link abgelaufen",
		RequestNewLink:   "Fordere in der App einen neuen Link zum Zurücksetzen an.",
	},
	"ja": {
		TitleTab:         "パスワードのリセット · Gramix",
		TitleExpiredTab:  "リンクの有効期限切れ · Gramix",
		Heading:          "新しいパスワードを設定",
		NewPasswordLabel: "新しいパスワード",
		RepeatLabel:      "パスワードを再入力",
		SaveBtn:          "パスワードを保存",
		Saving:           "保存中…",
		ErrTooShort:      "パスワードは6文字以上にしてください。",
		ErrMismatch:      "パスワードが一致しません。",
		ErrExpired:       "このリンクの有効期限が切れています。新しく発行してください。",
		ErrGeneric:       "問題が発生しました。もう一度お試しください。",
		ErrNetwork:       "ネットワークエラー。もう一度お試しください。",
		UpdatedHeading:   "パスワードを更新しました",
		CanCloseLogin:    "このページを閉じ、新しいパスワードでログインできます。",
		ExpiredHeading:   "リンクの有効期限切れ",
		RequestNewLink:   "アプリから新しいリセットリンクを発行してください。",
	},
	"zh": {
		TitleTab:         "重置密码 · Gramix",
		TitleExpiredTab:  "链接已过期 · Gramix",
		Heading:          "设置新密码",
		NewPasswordLabel: "新密码",
		RepeatLabel:      "重复密码",
		SaveBtn:          "保存新密码",
		Saving:           "保存中…",
		ErrTooShort:      "密码至少需要 6 个字符。",
		ErrMismatch:      "两次输入的密码不一致。",
		ErrExpired:       "此链接已过期，请重新申请。",
		ErrGeneric:       "出错了。请重试。",
		ErrNetwork:       "网络错误。请重试。",
		UpdatedHeading:   "密码已更新",
		CanCloseLogin:    "可以关闭此页，使用新密码登录。",
		ExpiredHeading:   "链接已过期",
		RequestNewLink:   "请在应用中重新申请重置链接。",
	},
	"pl": {
		TitleTab:         "Resetowanie hasła · Gramix",
		TitleExpiredTab:  "Link wygasł · Gramix",
		Heading:          "Wybierz nowe hasło",
		NewPasswordLabel: "Nowe hasło",
		RepeatLabel:      "Powtórz hasło",
		SaveBtn:          "Zapisz hasło",
		Saving:           "Zapisywanie…",
		ErrTooShort:      "Hasło musi mieć co najmniej 6 znaków.",
		ErrMismatch:      "Hasła nie pasują do siebie.",
		ErrExpired:       "Ten link wygasł. Poproś o nowy.",
		ErrGeneric:       "Coś poszło nie tak. Spróbuj ponownie.",
		ErrNetwork:       "Błąd sieci. Spróbuj ponownie.",
		UpdatedHeading:   "Hasło zaktualizowane",
		CanCloseLogin:    "Możesz zamknąć tę stronę i zalogować się nowym hasłem.",
		ExpiredHeading:   "Link wygasł",
		RequestNewLink:   "Poproś o nowy link do resetu w aplikacji.",
	},
	"es": {
		TitleTab:         "Restablecer contraseña · Gramix",
		TitleExpiredTab:  "Enlace caducado · Gramix",
		Heading:          "Elige una nueva contraseña",
		NewPasswordLabel: "Nueva contraseña",
		RepeatLabel:      "Repite la contraseña",
		SaveBtn:          "Guardar contraseña",
		Saving:           "Guardando…",
		ErrTooShort:      "La contraseña debe tener al menos 6 caracteres.",
		ErrMismatch:      "Las contraseñas no coinciden.",
		ErrExpired:       "Este enlace ha caducado. Solicita uno nuevo.",
		ErrGeneric:       "Algo salió mal. Inténtalo de nuevo.",
		ErrNetwork:       "Error de red. Inténtalo de nuevo.",
		UpdatedHeading:   "Contraseña actualizada",
		CanCloseLogin:    "Puedes cerrar esta página e iniciar sesión con tu nueva contraseña.",
		ExpiredHeading:   "Enlace caducado",
		RequestNewLink:   "Solicita un nuevo enlace de restablecimiento desde la app.",
	},
}

// pickLang resolves the UI language for a bridge page in this priority:
//   1. ?lang=xx query param (set by the email link)
//   2. Accept-Language header (first supported tag)
//   3. "en"
func pickLang(queryLang, acceptLanguage string, supported map[string]struct{}) string {
	if queryLang != "" {
		if _, ok := supported[queryLang]; ok {
			return queryLang
		}
	}
	for _, part := range strings.Split(acceptLanguage, ",") {
		tag := strings.TrimSpace(part)
		if i := strings.Index(tag, ";"); i >= 0 {
			tag = tag[:i]
		}
		tag = strings.ToLower(tag)
		if i := strings.Index(tag, "-"); i >= 0 {
			tag = tag[:i]
		}
		if _, ok := supported[tag]; ok {
			return tag
		}
	}
	return "en"
}

func verifySupported() map[string]struct{} {
	m := make(map[string]struct{}, len(verifyStrings))
	for k := range verifyStrings {
		m[k] = struct{}{}
	}
	return m
}

func resetSupported() map[string]struct{} {
	m := make(map[string]struct{}, len(resetStrings))
	for k := range resetStrings {
		m[k] = struct{}{}
	}
	return m
}
