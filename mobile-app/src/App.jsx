import React, { useEffect, useRef, useState } from "react";
import { BrowserRouter as Router, Routes, Route, useNavigate, useLocation } from "react-router-dom";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db } from "./pages/firebase-config";
import i18n from "./i18n/index.js";
import { useTranslation } from "react-i18next";

import LoginPage    from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import BiometricPage from "./pages/BiometricPage";
import MainPage     from "./pages/MainPage";
import StatsPage    from "./pages/StatsPage";
import HistoryPage  from "./pages/HistoryPage";
import ProfilePage      from "./pages/ProfilePage";
import ManualEntryPage from "./pages/ManualEntryPage";
import VerifyEmailModal from "./components/VerifyEmailModal";
import BlockedModal from "./components/BlockedModal";
import { VerifyModalContext } from "./contexts/VerifyModalContext";

const API_BASE = "http://51.20.191.109:8010/api";
const PENDING_KEY = "caloriesnap_verified_uid";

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
    await setDoc(doc(db, "users", uid), { emailVerified: true }, { merge: true });
    localStorage.removeItem(PENDING_KEY);
    return true;
  } catch {
    return false;
  }
}

function AppRoutes() {
  const { t } = useTranslation();
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [verifyResult, setVerifyResult] = useState(null); // { ok: bool }
  const [verifyModal, setVerifyModal] = useState({ show: false, email: "", uid: "" });
  const [blockedModal, setBlockedModal] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const listenerHandleRef = useRef(null);

  const showVerifyModal = (email, uid) =>
    setVerifyModal({ show: true, email: email || "", uid: uid || "" });
  const hideVerifyModal = () => setVerifyModal({ show: false, email: "", uid: "" });

  const handleVerificationSuccess = async (uid) => {
    localStorage.setItem(PENDING_KEY, uid);
    const applied = await applyVerifiedFlag(uid);
    hideVerifyModal();
    setVerifyResult({ ok: true });
    if (applied) {
      try {
        const snap = await getDoc(doc(db, "users", uid));
        const completed = snap.exists() && snap.data().profileCompleted === true;
        navigate(completed ? "/main" : "/biometric", { replace: true });
      } catch {
        navigate("/biometric", { replace: true });
      }
    }
  };

  const handleDeepLink = async (url) => {
    if (!url) return;
    if (!url.startsWith("caloriesnap://verify")) return;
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

  useEffect(() => {
    const unsub = auth.onAuthStateChanged(async (user) => {
      if (user) {
        let profileCompleted = true; // assume completed on error, to not block
        let emailVerified = true;    // legacy users without the flag are considered verified
        let blocked = false;
        try {
          const pendingUid = localStorage.getItem(PENDING_KEY);
          if (pendingUid === user.uid) {
            await applyVerifiedFlag(user.uid);
          }

          const snap = await getDoc(doc(db, "users", user.uid));
          const userData = snap.data();
          profileCompleted = userData?.profileCompleted === true;
          emailVerified = userData?.emailVerified !== false;
          blocked = userData?.blocked === true;
          const lang = userData?.language;
          if (lang) {
            localStorage.setItem("caloriesnap_lang", lang);
            i18n.changeLanguage(lang);
          }
        } catch { /* ignore */ }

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
            if (path !== "/biometric") navigate("/biometric", { replace: true });
          } else if (path === "/" || path === "/register") {
            navigate("/main", { replace: true });
          }
        }
      } else {
        hideVerifyModal();
      }
      setIsCheckingAuth(false);
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (isCheckingAuth) {
    return <div className="page loading-screen"><h2>CalorieSnap...</h2></div>;
  }

  const direction = location.state?.direction;
  const animClass = direction === 'left' ? 'slide-in-right' : direction === 'right' ? 'slide-in-left' : '';

  return (
    <VerifyModalContext.Provider value={{ show: showVerifyModal, hide: hideVerifyModal }}>
      <div key={location.key} className={`page-anim-wrapper${animClass ? ' ' + animClass : ''}`}>
        <Routes>
          <Route path="/"          element={<LoginPage />} />
          <Route path="/register"  element={<RegisterPage />} />
          <Route path="/biometric" element={<BiometricPage />} />
          <Route path="/main"      element={<MainPage />} />
          <Route path="/stats"     element={<StatsPage />} />
          <Route path="/history"   element={<HistoryPage />} />
          <Route path="/profile"      element={<ProfilePage />} />
          <Route path="/manual-entry" element={<ManualEntryPage />} />
        </Routes>

        <VerifyEmailModal
          isOpen={verifyModal.show}
          email={verifyModal.email}
          uid={verifyModal.uid}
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
                  background: "#dd1510", color: "#fff", border: "none",
                  padding: "10px 24px", borderRadius: 8, fontSize: 15, fontWeight: 600,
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
