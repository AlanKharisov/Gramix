import React, { useEffect, useRef, useState, lazy, Suspense } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate, useNavigate, useLocation } from "react-router-dom";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db } from "./pages/firebase-config";
import i18n from "./i18n/index.js";
import { useTranslation } from "react-i18next";

import VerifyEmailModal from "./components/VerifyEmailModal";
import BlockedModal from "./components/BlockedModal";
import { VerifyModalContext } from "./contexts/VerifyModalContext";
import { ensureAccount, accountIdForFirebaseUid, clearAccountCache } from "./services/account";
import { touchLastActive } from "./services/userMetrics";
import { API_BASE } from "./config";
import { gramixStorage, STORAGE_KEYS } from "./utils/storage";
// import { initRevenueCat } from "./services/purchases";

// Auth/onboarding pages stay lazy — they're cold-load only and not part of
// the hub the user navigates between after login.
const WelcomePage = lazy(() => import("./pages/WelcomePage"));
const LoginPage = lazy(() => import("./pages/LoginPage"));
const RegisterPage = lazy(() => import("./pages/RegisterPage"));
const BiometricPage = lazy(() => import("./pages/BiometricPage"));
const BiometricSetupPage = lazy(() => import("./pages/BiometricSetupPage"));

// Hub triplet eager-loaded so swipes/taps between them never hit the chunk
// downloader. Adds ~70 kB gzipped to the initial bundle, eliminates the
// 3-5 s "Gramix..." flash users were hitting between hub pages.
import MainPage from "./pages/MainPage";
import StatsPage from "./pages/StatsPage";
import ProfilePage from "./pages/ProfilePage";
import ManualEntryPage from "./pages/ManualEntryPage";

function PageLoader() {
  return (
    <div style={{ 
      display: "flex", 
      alignItems: "center", 
      justifyContent: "center", 
      height: "100vh", 
      background: "#0E1410",
      color: "#8C9690"
    }}>
      <div className="loading-spinner" style={{
        width: 40, height: 40,
        border: "3px solid #1F2823",
        borderTopColor: "#0E9B8E",
        borderRadius: "50%",
        animation: "spin 0.8s linear infinite"
      }} />
    </div>
  );
}

const PENDING_KEY = STORAGE_KEYS.VERIFIED_UID;
const LAST_ROUTE_KEY = STORAGE_KEYS.LAST_ROUTE;

async function applyVerifiedFlag(uid) {
  // Deep-link cold launches arrive before Firebase Auth has restored the
  // persisted session, so currentUser is null for the first second or two.
  // Wait up to 5 s for it to settle on the matching uid before giving up.
  let current = auth.currentUser;
  let waited = 0;
  while ((!current || current.uid !== uid) && waited < 5000) {
    await new Promise((r) => setTimeout(r, 100));
    current = auth.currentUser;
    waited += 100;
  }
  if (!current || current.uid !== uid) return false;
  try {
    const accountId = await ensureAccount(current);
    if (!accountId) return false;
    await setDoc(doc(db, "users", accountId), { emailVerified: true }, { merge: true });
    gramixStorage.remove(PENDING_KEY);
    return true;
  } catch {
    return false;
  }
}

function AppRoutes() {
  const { t } = useTranslation();
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [verifyResult, setVerifyResult] = useState(null); // { ok: bool }
  const [verifyModal, setVerifyModal] = useState({ show: false, email: "", uid: "", initialError: false });
  const [blockedModal, setBlockedModal] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const listenerHandleRef = useRef(null);
  const routeRestoredRef = useRef(false);

  const showVerifyModal = (email, uid, initialError = false) =>
    setVerifyModal({ show: true, email: email || "", uid: uid || "", initialError });
  const hideVerifyModal = () => setVerifyModal({ show: false, email: "", uid: "", initialError: false });

  const handleVerificationSuccess = async (uid) => {
    gramixStorage.set(PENDING_KEY, uid);
    const applied = await applyVerifiedFlag(uid);
    hideVerifyModal();
    setVerifyResult({ ok: true });
    if (applied) {
      try {
        const accountId = await accountIdForFirebaseUid(uid);
        const snap = accountId ? await getDoc(doc(db, "users", accountId)) : null;
        const data = snap?.exists() ? snap.data() : null;
        const completed = data?.profileCompleted === true;
        navigate(completed ? "/main" : "/biometric", { replace: true });
      } catch {
        navigate("/biometric", { replace: true });
      }
    }
  };

  const handleDeepLink = async (url) => {
    if (!url) return;
    if (!url.startsWith("gramix://verify")) return;
    let token = null;
    try {
      const u = new URL(url);
      token = u.searchParams.get("token");
    } catch { /* ignore */ }
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/verify-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok && data.uid) {
        await handleVerificationSuccess(data.uid);
      } else {
        setVerifyResult({ ok: false });
      }
    } catch {
      setVerifyResult({ ok: false });
    }
  };

  // Capacitor deep-link listener
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const mod = await import("@capacitor/app");
        if (cancelled) return;
        const handle = await mod.App.addListener("appUrlOpen", ({ url }) => handleDeepLink(url));
        listenerHandleRef.current = handle;
        const launch = await mod.App.getLaunchUrl().catch(() => null);
        if (launch?.url) handleDeepLink(launch.url);
      } catch {
        // Web/dev has no native runtime — skip.
      }
    })();
    return () => {
      cancelled = true;
      try { listenerHandleRef.current?.remove?.(); } catch { /* ignore */ }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Android system back button: dispatch appBack event so the active page can
  // close its topmost modal. If nothing consumes it — hub-aware fallback:
  // /main and / exit the app (root); /stats and /profile go back to /main with
  // replace (no history pile-up); everything else does navigate(-1).
  useEffect(() => {
    let cancelled = false;
    let handle;
    (async () => {
      try {
        const mod = await import("@capacitor/app");
        if (cancelled) return;
        handle = await mod.App.addListener("backButton", () => {
          const evt = new CustomEvent("appBack", { cancelable: true });
          const notHandled = window.dispatchEvent(evt);
          if (!notHandled) return;
          const path = window.location.pathname;
          if (path === "/main" || path === "/") {
            mod.App.exitApp();
          } else if (path === "/stats" || path === "/profile") {
            navigate("/main", { replace: true });
          } else {
            navigate(-1);
          }
        });
      } catch {
        // Web/dev has no native runtime — skip.
      }
    })();
    return () => {
      cancelled = true;
      try { handle?.remove?.(); } catch { /* ignore */ }
    };
  }, [navigate]);

  useEffect(() => {
    const unsub = auth.onAuthStateChanged(async (user) => {
      if (user) {
        let profileCompleted = false;
        let emailVerified = false;
        let blocked = false;
        let docOk = false;
        try {
          const accountId = await ensureAccount(user);
          const pendingUid = gramixStorage.get(PENDING_KEY);
          if (pendingUid === user.uid) {
            await applyVerifiedFlag(user.uid);
          }

          const snap = accountId ? await getDoc(doc(db, "users", accountId)) : null;
          if (snap?.exists()) {
            const userData = snap.data();
            docOk = true;
            profileCompleted = userData.profileCompleted === true;
            // Legacy users without the field are treated as verified.
            emailVerified = userData.emailVerified !== false;
            blocked = userData.blocked === true;

            if (!blocked && emailVerified) touchLastActive();

            const lang = userData.language;
            if (lang) {
              gramixStorage.set(STORAGE_KEYS.LANG, lang);
              i18n.changeLanguage(lang);
            }
          }
        } catch (err) {
          console.error("[auth] user-doc read failed:", err);
        }

        if (!docOk) {
          // Doc not yet written (mid-registration) or read failed — let the
          // current page (RegisterPage / VerifyEmailModal) handle the next
          // step. Never auto-promote to /main on missing/error reads.
          setIsCheckingAuth(false);
          return;
        }

        if (blocked) {
          hideVerifyModal();
          setBlockedModal(true);
          try { await auth.signOut(); } catch { /* ignore */ }
          navigate("/", { replace: true });
        } else if (!emailVerified) {
          showVerifyModal(user.email || "", user.uid);
        } else {
          hideVerifyModal();
          const path = window.location.pathname;
          if (!profileCompleted) {
            if (path !== "/biometric" && path !== "/body-bio") navigate("/biometric", { replace: true });
          } else if (path === "/" || path === "/login" || path === "/register") {
            navigate("/main", { replace: true });
          }
        }
      } else {
        hideVerifyModal();
        gramixStorage.remove(LAST_ROUTE_KEY);
        routeRestoredRef.current = false;
        clearAccountCache();
      }
      setIsCheckingAuth(false);
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // App launch defaults to /main — last-route restoration intentionally disabled.

  if (isCheckingAuth) {
    return <div className="page loading-screen"><h2><span className="mechanical-g">G</span>ramix...</h2></div>;
  }

  const direction = location.state?.direction;
  const animClass = direction === 'left' ? 'slide-in-right' : direction === 'right' ? 'slide-in-left' : '';

  return (
    <VerifyModalContext.Provider value={{ show: showVerifyModal, hide: hideVerifyModal }}>
      <div key={location.key} className={`page-anim-wrapper${animClass ? ' ' + animClass : ''}`}>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/"          element={<WelcomePage />} />
            <Route path="/login"     element={<LoginPage />} />
            <Route path="/register"  element={<RegisterPage />} />
            <Route path="/biometric"  element={<BiometricSetupPage />} />
          <Route path="/body-bio"   element={<BiometricPage />} />
          {/* <Route path="/onboarding" element={<OnboardingPage />} /> */}
          <Route path="/main"      element={<MainPage />} />
          <Route path="/stats"     element={<StatsPage />} />
          <Route path="/history"   element={<Navigate to="/stats" replace />} />
          <Route path="/profile"      element={<ProfilePage />} />
          <Route path="/manual-entry" element={<ManualEntryPage />} />
          {/* <Route path="/subscription" element={<SubscriptionPage />} /> */}
          </Routes>
        </Suspense>

        <VerifyEmailModal
          isOpen={verifyModal.show}
          email={verifyModal.email}
          uid={verifyModal.uid}
          initialError={verifyModal.initialError}
          onVerified={() => handleVerificationSuccess(verifyModal.uid)}
          onBack={hideVerifyModal}
        />

        <BlockedModal
          isOpen={blockedModal}
          onClose={() => setBlockedModal(false)}
        />

        {verifyResult && (
          <div
            onClick={() => setVerifyResult(null)}
            style={{
              position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)",
              display: "flex", alignItems: "center", justifyContent: "center",
              zIndex: 9000, padding: 20,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                background: "#1c1c1e", padding: "32px 24px", borderRadius: 16,
                maxWidth: 340, textAlign: "center", color: "#fff",
              }}
            >
              <div style={{ fontSize: 48, marginBottom: 12 }}>
                {verifyResult.ok ? "✓" : "✕"}
              </div>
              <h3 style={{ margin: "0 0 8px 0" }}>
                {verifyResult.ok ? t("email_verified") : t("verification_failed")}
              </h3>
              <p style={{ color: "#bbb", fontSize: 14, margin: "0 0 20px 0" }}>
                {verifyResult.ok ? t("email_verified_desc") : t("verification_failed_desc")}
              </p>
              <button
                onClick={() => setVerifyResult(null)}
                style={{
                  background: "var(--brand-mint)", color: "var(--bg-base)", border: "none",
                  padding: "10px 24px", borderRadius: 12, fontSize: 15, fontWeight: 700,
                }}
              >
                {t("ok")}
              </button>
            </div>
          </div>
        )}
      </div>
    </VerifyModalContext.Provider>
  );
}

function App() {
  return (
    <Router>
      <AppRoutes />
    </Router>
  );
}

export default App;
