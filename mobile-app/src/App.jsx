import React, { useEffect, useState } from "react";
import { BrowserRouter as Router, Routes, Route, useNavigate, useLocation } from "react-router-dom";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "./pages/firebase-config";
import i18n from "./i18n/index.js";

import LoginPage    from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import BiometricPage from "./pages/BiometricPage";
import MainPage     from "./pages/MainPage";
import StatsPage    from "./pages/StatsPage";
import HistoryPage  from "./pages/HistoryPage";
import ProfilePage      from "./pages/ProfilePage";
import ManualEntryPage from "./pages/ManualEntryPage";

function AppRoutes() {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const unsub = auth.onAuthStateChanged(async (user) => {
      if (user) {
        let profileCompleted = true; // assume completed on error, to not block
        try {
          const snap = await getDoc(doc(db, "users", user.uid));
          const userData = snap.data();
          profileCompleted = userData?.profileCompleted === true;
          const lang = userData?.language;
          if (lang) {
            localStorage.setItem("caloriesnap_lang", lang);
            i18n.changeLanguage(lang);
          }
        } catch { /* ignore — keep the default language */ }

        const path = window.location.pathname;
        if (!profileCompleted) {
          // Force user to complete biometric setup before accessing the app
          if (path !== "/biometric") {
            navigate("/biometric", { replace: true });
          }
        } else if (path === "/" || path === "/register") {
          navigate("/main", { replace: true });
        }
      }
      setIsCheckingAuth(false);
    });
    return () => unsub();
  }, []);

  if (isCheckingAuth) {
    return <div className="page loading-screen"><h2>CalorieSnap...</h2></div>;
  }

  const direction = location.state?.direction;
  const animClass = direction === 'left' ? 'slide-in-right' : direction === 'right' ? 'slide-in-left' : '';

  return (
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
    </div>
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
