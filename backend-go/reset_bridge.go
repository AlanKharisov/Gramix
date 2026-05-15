package main

import (
	"fmt"
	"html"
	"net/http"

	"github.com/gin-gonic/gin"
)

// handleResetBridge serves an HTML form where the user picks a new password.
// The form POSTs to /api/reset-password with the token + new password; on
// success the page shows a confirmation, on failure it shows an inline error.
func handleResetBridge(c *gin.Context) {
	token := c.Query("token")
	if token == "" {
		c.String(http.StatusBadRequest, "Missing token")
		return
	}

	lang := pickLang(c.Query("lang"), c.GetHeader("Accept-Language"), resetSupported())
	s := resetStrings[lang]

	// Pre-validate the token so expired links don't show the form at all.
	if _, err := parsePasswordResetToken(token); err != nil {
		c.Header("Content-Type", "text/html; charset=utf-8")
		c.String(http.StatusOK, resetExpiredHTML(lang))
		return
	}

	safeToken := html.EscapeString(token)

	body := fmt.Sprintf(`<!doctype html>
<html lang=%q>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>%s</title>
    <style>
      body { margin:0; padding:24px; font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif; background:#0E1410; color:#ECF1ED; }
      .card { max-width:440px; margin:60px auto; background:#1F2823; border:1px solid rgba(255,255,255,0.07); border-radius:16px; padding:32px; }
      .brand { font-size:24px; font-weight:700; margin-bottom:16px; text-align:center; color:#ECF1ED; letter-spacing:0.5px; }
      h3 { margin: 8px 0 16px 0; text-align:center; color:#ECF1ED; }
      p { color:#8C9690; line-height:1.5; font-size:15px; margin: 12px 0; text-align:center; }
      label { display:block; font-size:13px; color:#8C9690; margin:16px 0 6px; }
      input { width:100%%; box-sizing:border-box; padding:14px 16px; background:#161D18; border:1px solid rgba(255,255,255,0.07); border-radius:8px; color:#ECF1ED; font-size:15px; outline:none; }
      input:focus { border-color:#5DDFB1; }
      .btn { display:block; width:100%%; box-sizing:border-box; margin-top:20px; padding:14px 24px; background:#5DDFB1; color:#0E1410; border:none; border-radius:8px; font-weight:600; font-size:15px; cursor:pointer; }
      .btn:disabled { background:#2D8B6E; color:#0E1410; cursor:default; }
      .err { color:#E78576; font-size:13px; margin-top:10px; text-align:center; min-height:16px; }
      .ok { color:#5DDFB1; font-size:56px; text-align:center; margin:12px 0; }
    </style>
  </head>
  <body>
    <div class="card" id="card">
      <div class="brand">Gramix</div>
      <h3>%s</h3>
      <form id="form">
        <label for="p1">%s</label>
        <input type="password" id="p1" minlength="6" required autocomplete="new-password">
        <label for="p2">%s</label>
        <input type="password" id="p2" minlength="6" required autocomplete="new-password">
        <div class="err" id="err"></div>
        <button class="btn" type="submit" id="submit">%s</button>
      </form>
    </div>
    <script>
      (function(){
        var TOKEN = %q;
        var TXT_SAVE = %q;
        var TXT_SAVING = %q;
        var TXT_TOO_SHORT = %q;
        var TXT_MISMATCH = %q;
        var TXT_EXPIRED = %q;
        var TXT_GENERIC = %q;
        var TXT_NETWORK = %q;
        var TXT_OK_HEAD = %q;
        var TXT_OK_BODY = %q;

        var form = document.getElementById('form');
        var errEl = document.getElementById('err');
        var btn = document.getElementById('submit');

        form.onsubmit = function(ev){
          ev.preventDefault();
          errEl.textContent = '';
          var p1 = document.getElementById('p1').value;
          var p2 = document.getElementById('p2').value;
          if (p1.length < 6) { errEl.textContent = TXT_TOO_SHORT; return; }
          if (p1 !== p2) { errEl.textContent = TXT_MISMATCH; return; }
          btn.disabled = true; btn.textContent = TXT_SAVING;
          fetch('/api/reset-password', {
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body: JSON.stringify({token: TOKEN, password: p1})
          }).then(function(r){ return r.json().then(function(d){ return {ok:r.ok, d:d}; }); })
          .then(function(res){
            var card = document.getElementById('card');
            if (res.ok && res.d && res.d.ok) {
              card.innerHTML = '<div class="brand">Gramix</div>' +
                '<div class="ok">&#10003;</div>' +
                '<h3>' + TXT_OK_HEAD + '</h3>' +
                '<p>' + TXT_OK_BODY + '</p>';
            } else {
              btn.disabled = false; btn.textContent = TXT_SAVE;
              var msg = (res.d && res.d.error === 'invalid_or_expired_token')
                ? TXT_EXPIRED
                : TXT_GENERIC;
              errEl.textContent = msg;
            }
          }).catch(function(){
            btn.disabled = false; btn.textContent = TXT_SAVE;
            errEl.textContent = TXT_NETWORK;
          });
        };
      })();
    </script>
  </body>
</html>`,
		lang,
		s.TitleTab,
		s.Heading,
		s.NewPasswordLabel,
		s.RepeatLabel,
		s.SaveBtn,
		safeToken,
		s.SaveBtn, s.Saving,
		s.ErrTooShort, s.ErrMismatch, s.ErrExpired, s.ErrGeneric, s.ErrNetwork,
		s.UpdatedHeading, s.CanCloseLogin,
	)

	c.Header("Content-Type", "text/html; charset=utf-8")
	c.String(http.StatusOK, body)
}

func resetExpiredHTML(lang string) string {
	s := resetStrings[lang]
	return fmt.Sprintf(`<!doctype html>
<html lang=%q><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>%s</title>
<style>
body { margin:0; padding:24px; font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif; background:#0E1410; color:#ECF1ED; }
.card { max-width:440px; margin:60px auto; background:#1F2823; border:1px solid rgba(255,255,255,0.07); border-radius:16px; padding:32px; text-align:center; }
.brand { font-size:24px; font-weight:700; margin-bottom:16px; color:#ECF1ED; letter-spacing:0.5px; }
.x { color:#E78576; font-size:56px; margin:12px 0; }
h3 { color:#ECF1ED; }
p { color:#8C9690; line-height:1.5; font-size:15px; }
</style></head>
<body><div class="card">
<div class="brand">Gramix</div>
<div class="x">&#10005;</div>
<h3>%s</h3>
<p>%s</p>
</div></body></html>`, lang, s.TitleExpiredTab, s.ExpiredHeading, s.RequestNewLink)
}
