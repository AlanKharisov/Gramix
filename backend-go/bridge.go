package main

import (
	"fmt"
	"html"
	"net/http"

	"github.com/gin-gonic/gin"
)

// handleVerifyBridge serves an HTML page that:
//   1. Attempts to open the app via its custom URL scheme.
//   2. If the tab is still visible ~1.5s later (→ app not installed), reveals
//      a "Confirm email" button that POSTs to /api/verify-email.
// The server flips users/{uid}.emailVerified via Firebase Admin so the
// change reaches the app on another device via onSnapshot.
func handleVerifyBridge(c *gin.Context) {
	token := c.Query("token")
	if token == "" {
		c.String(http.StatusBadRequest, "Missing token")
		return
	}

	lang := pickLang(c.Query("lang"), c.GetHeader("Accept-Language"), verifySupported())
	s := verifyStrings[lang]

	appURL := deepLinkBase() + "?token=" + token
	safeHref := html.EscapeString(appURL)

	body := fmt.Sprintf(`<!doctype html>
<html lang=%q>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>%s</title>
    <style>
      body { margin:0; padding:24px; font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif; background:#0E1410; color:#ECF1ED; }
      .card { max-width:440px; margin:60px auto; background:#1F2823; border:1px solid rgba(255,255,255,0.07); border-radius:16px; padding:32px; text-align:center; }
      .brand { font-size:24px; font-weight:700; margin-bottom:16px; color:#ECF1ED; letter-spacing:0.5px; }
      p { color:#8C9690; line-height:1.5; font-size:15px; margin: 12px 0; }
      h3 { margin: 8px 0; color:#ECF1ED; }
      .btn { display:block; width:100%%; box-sizing:border-box; margin-top:16px; padding:14px 24px; background:#5DDFB1; color:#0E1410; border:none; border-radius:8px; font-weight:600; font-size:15px; cursor:pointer; text-decoration:none; text-align:center; }
      .btn:disabled { background:#2D8B6E; color:#0E1410; cursor:default; }
      .link { display:inline-block; margin-top:16px; color:#8C9690; font-size:13px; text-decoration:underline; }
      .ok { color:#5DDFB1; font-size:56px; margin:12px 0; }
      .err { color:#E78576; font-size:56px; margin:12px 0; }
      .spinner { display:inline-block; width:28px; height:28px; border:3px solid rgba(255,255,255,0.12); border-top-color:#5DDFB1; border-radius:50%%; animation:spin 0.9s linear infinite; margin:24px 0; }
      @keyframes spin { to { transform: rotate(360deg); } }
    </style>
  </head>
  <body>
    <div class="card" id="card">
      <div class="brand">Gramix</div>

      <div id="trying">
        <p>%s</p>
        <div class="spinner"></div>
      </div>

      <div id="fallback" style="display:none;">
        <p>%s</p>
        <p>%s</p>
        <button class="btn" id="confirm">%s</button>
        <a class="link" href="%s">%s</a>
      </div>
    </div>

    <script>
      (function(){
        var TOKEN = %q;
        var DEEP = %q;
        var TXT_CONFIRMING = %q;
        var TXT_OK_HEAD = %q;
        var TXT_OK_BODY = %q;
        var TXT_FAIL_HEAD = %q;
        var TXT_FAIL_BODY = %q;
        var appOpened = false;

        document.addEventListener('visibilitychange', function(){
          if (document.visibilityState === 'hidden') appOpened = true;
        });

        setTimeout(function(){ try { location.href = DEEP; } catch(e){} }, 50);

        setTimeout(function(){
          if (appOpened || document.visibilityState !== 'visible') return;
          document.getElementById('trying').style.display = 'none';
          document.getElementById('fallback').style.display = 'block';
        }, 1500);

        document.getElementById('confirm').onclick = function(){
          var btn = this;
          btn.disabled = true;
          btn.textContent = TXT_CONFIRMING;
          fetch('/api/verify-email', {
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body: JSON.stringify({token: TOKEN})
          }).then(function(r){ return r.json().then(function(d){ return {ok:r.ok, d:d}; }); })
          .then(function(res){
            var card = document.getElementById('card');
            if (res.ok && res.d && res.d.ok) {
              card.innerHTML = '<div class="brand">Gramix</div>' +
                '<div class="ok">&#10003;</div>' +
                '<h3>' + TXT_OK_HEAD + '</h3>' +
                '<p>' + TXT_OK_BODY + '</p>';
            } else {
              card.innerHTML = '<div class="brand">Gramix</div>' +
                '<div class="err">&#10005;</div>' +
                '<h3>' + TXT_FAIL_HEAD + '</h3>' +
                '<p>' + TXT_FAIL_BODY + '</p>';
            }
          }).catch(function(){
            btn.disabled = false;
            btn.textContent = %q;
          });
        };
      })();
    </script>
  </body>
</html>`,
		lang,
		s.TitleTab,
		s.OpeningApp,
		s.NotInstalled,
		s.ConfirmHere,
		s.ConfirmBtn,
		safeHref, s.TryInApp,
		token, appURL,
		s.Confirming,
		s.EmailConfirmed, s.CloseSync,
		s.VerifyFailed, s.LinkExpired,
		s.ConfirmBtn,
	)

	c.Header("Content-Type", "text/html; charset=utf-8")
	c.String(http.StatusOK, body)
}
