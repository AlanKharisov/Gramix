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

	// Pre-validate the token so expired links don't show the form at all.
	if _, err := parsePasswordResetToken(token); err != nil {
		c.Header("Content-Type", "text/html; charset=utf-8")
		c.String(http.StatusOK, resetExpiredHTML())
		return
	}

	safeToken := html.EscapeString(token)

	body := fmt.Sprintf(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Reset your password · CalorieSnap</title>
    <style>
      body { margin:0; padding:24px; font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif; background:#111; color:#fff; }
      .card { max-width:440px; margin:60px auto; background:#1c1c1e; border-radius:16px; padding:32px; }
      .brand { font-size:24px; font-weight:700; margin-bottom:16px; text-align:center; }
      .red { color:#dd1510; }
      h3 { margin: 8px 0 16px 0; text-align:center; }
      p { color:#bbb; line-height:1.5; font-size:15px; margin: 12px 0; text-align:center; }
      label { display:block; font-size:13px; color:#bbb; margin:16px 0 6px; }
      input { width:100%%; box-sizing:border-box; padding:14px 16px; background:#2a2a2a; border:1px solid #333; border-radius:8px; color:#fff; font-size:15px; outline:none; }
      input:focus { border-color:#dd1510; }
      .btn { display:block; width:100%%; box-sizing:border-box; margin-top:20px; padding:14px 24px; background:#dd1510; color:#fff; border:none; border-radius:8px; font-weight:600; font-size:15px; cursor:pointer; }
      .btn:disabled { background:#555; cursor:default; }
      .err { color:#ff6b6b; font-size:13px; margin-top:10px; text-align:center; min-height:16px; }
      .ok { color:#4ade80; font-size:56px; text-align:center; margin:12px 0; }
    </style>
  </head>
  <body>
    <div class="card" id="card">
      <div class="brand"><span class="red">Calorie</span>Snap</div>
      <h3>Choose a new password</h3>
      <form id="form">
        <label for="p1">New password</label>
        <input type="password" id="p1" minlength="6" required autocomplete="new-password">
        <label for="p2">Repeat password</label>
        <input type="password" id="p2" minlength="6" required autocomplete="new-password">
        <div class="err" id="err"></div>
        <button class="btn" type="submit" id="submit">Save new password</button>
      </form>
    </div>
    <script>
      (function(){
        var TOKEN = %q;
        var form = document.getElementById('form');
        var errEl = document.getElementById('err');
        var btn = document.getElementById('submit');

        form.onsubmit = function(ev){
          ev.preventDefault();
          errEl.textContent = '';
          var p1 = document.getElementById('p1').value;
          var p2 = document.getElementById('p2').value;
          if (p1.length < 6) { errEl.textContent = 'Password must be at least 6 characters.'; return; }
          if (p1 !== p2) { errEl.textContent = 'Passwords do not match.'; return; }
          btn.disabled = true; btn.textContent = 'Saving…';
          fetch('/api/reset-password', {
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body: JSON.stringify({token: TOKEN, password: p1})
          }).then(function(r){ return r.json().then(function(d){ return {ok:r.ok, d:d}; }); })
          .then(function(res){
            var card = document.getElementById('card');
            if (res.ok && res.d && res.d.ok) {
              card.innerHTML = '<div class="brand"><span class="red">Calorie</span>Snap</div>' +
                '<div class="ok">&#10003;</div>' +
                '<h3>Password updated</h3>' +
                '<p>You can close this page and log in with your new password.</p>';
            } else {
              btn.disabled = false; btn.textContent = 'Save new password';
              var msg = (res.d && res.d.error === 'invalid_or_expired_token')
                ? 'This link has expired. Request a new one.'
                : 'Something went wrong. Try again.';
              errEl.textContent = msg;
            }
          }).catch(function(){
            btn.disabled = false; btn.textContent = 'Save new password';
            errEl.textContent = 'Network error. Try again.';
          });
        };
      })();
    </script>
  </body>
</html>`, safeToken)

	_ = safeToken
	c.Header("Content-Type", "text/html; charset=utf-8")
	c.String(http.StatusOK, body)
}

func resetExpiredHTML() string {
	return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Link expired · CalorieSnap</title>
<style>
body { margin:0; padding:24px; font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif; background:#111; color:#fff; }
.card { max-width:440px; margin:60px auto; background:#1c1c1e; border-radius:16px; padding:32px; text-align:center; }
.brand { font-size:24px; font-weight:700; margin-bottom:16px; }
.red { color:#dd1510; } .x { color:#dd1510; font-size:56px; margin:12px 0; }
p { color:#bbb; line-height:1.5; font-size:15px; }
</style></head>
<body><div class="card">
<div class="brand"><span class="red">Calorie</span>Snap</div>
<div class="x">&#10005;</div>
<h3>Link expired</h3>
<p>Request a new password reset link from the app.</p>
</div></body></html>`
}
