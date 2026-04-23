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

	appURL := deepLinkBase() + "?token=" + token
	safeHref := html.EscapeString(appURL)

	body := fmt.Sprintf(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Opening CalorieSnap…</title>
    <style>
      body { margin:0; padding:24px; font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif; background:#111; color:#fff; }
      .card { max-width:440px; margin:60px auto; background:#1c1c1e; border-radius:16px; padding:32px; text-align:center; }
      .brand { font-size:24px; font-weight:700; margin-bottom:16px; }
      .red { color:#dd1510; }
      p { color:#bbb; line-height:1.5; font-size:15px; margin: 12px 0; }
      h3 { margin: 8px 0; }
      .btn { display:block; width:100%%; box-sizing:border-box; margin-top:16px; padding:14px 24px; background:#dd1510; color:#fff; border:none; border-radius:8px; font-weight:600; font-size:15px; cursor:pointer; text-decoration:none; text-align:center; }
      .btn:disabled { background:#555; cursor:default; }
      .link { display:inline-block; margin-top:16px; color:#888; font-size:13px; text-decoration:underline; }
      .ok { color:#4ade80; font-size:56px; margin:12px 0; }
      .err { color:#dd1510; font-size:56px; margin:12px 0; }
      .spinner { display:inline-block; width:28px; height:28px; border:3px solid rgba(255,255,255,0.2); border-top-color:#fff; border-radius:50%%; animation:spin 0.9s linear infinite; margin:24px 0; }
      @keyframes spin { to { transform: rotate(360deg); } }
    </style>
  </head>
  <body>
    <div class="card" id="card">
      <div class="brand"><span class="red">Calorie</span>Snap</div>

      <div id="trying">
        <p>Opening the app…</p>
        <div class="spinner"></div>
      </div>

      <div id="fallback" style="display:none;">
        <p>Looks like the app isn't installed on this device.</p>
        <p>Confirm your email here — it will sync to the app automatically.</p>
        <button class="btn" id="confirm">Confirm email</button>
        <a class="link" href="%s">Try opening in the app</a>
      </div>
    </div>

    <script>
      (function(){
        var TOKEN = %q;
        var DEEP = %q;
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
          btn.textContent = 'Confirming…';
          fetch('/api/verify-email', {
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body: JSON.stringify({token: TOKEN})
          }).then(function(r){ return r.json().then(function(d){ return {ok:r.ok, d:d}; }); })
          .then(function(res){
            var card = document.getElementById('card');
            if (res.ok && res.d && res.d.ok) {
              card.innerHTML = '<div class="brand"><span class="red">Calorie</span>Snap</div>' +
                '<div class="ok">&#10003;</div>' +
                '<h3>Email confirmed</h3>' +
                '<p>You can close this page. The app will sync automatically.</p>';
            } else {
              card.innerHTML = '<div class="brand"><span class="red">Calorie</span>Snap</div>' +
                '<div class="err">&#10005;</div>' +
                '<h3>Verification failed</h3>' +
                '<p>The link may have expired. Request a new one from the app.</p>';
            }
          }).catch(function(){
            btn.disabled = false;
            btn.textContent = 'Try again';
          });
        };
      })();
    </script>
  </body>
</html>`, safeHref, token, appURL)

	c.Header("Content-Type", "text/html; charset=utf-8")
	c.String(http.StatusOK, body)
}
