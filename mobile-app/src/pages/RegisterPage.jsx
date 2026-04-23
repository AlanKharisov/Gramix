import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { auth, db } from "./firebase-config";
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithCredential,
} from "firebase/auth";
import { FirebaseAuthentication } from "@capacitor-firebase/authentication";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import PrivacyPolicyModal from "../components/PrivacyPolicyModal";
import { useVerifyModal } from "../contexts/VerifyModalContext";
import { startResendCooldown } from "../utils/verifyCooldown";
import "./login.css";

const LANGUAGES = [
  { code: "en", flag: "🇬🇧", name: "English" },
  { code: "es", flag: "🇪🇸", name: "Español" },
  { code: "uk", flag: "🇺🇦", name: "Українська" },
  { code: "ru", flag: "🇷🇺", name: "Русский" },
  { code: "de", flag: "🇩🇪", name: "Deutsch" },
  { code: "ja", flag: "🇯🇵", name: "日本語" },
  { code: "zh", flag: "🇨🇳", name: "中文" },
  { code: "pl", flag: "🇵🇱", name: "Polski" },
];

export default function RegisterPage() {
  const { t, i18n } = useTranslation();
  const [email, setEmail]               = useState("");
  const [password, setPassword]         = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading]           = useState(false);
  const [error, setError]               = useState("");
  const [selectedLang, setSelectedLang] = useState(
    localStorage.getItem("caloriesnap_lang") || "ru"
  );

  // Legal compliance state
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const [policyAgreed, setPolicyAgreed]       = useState(false);
  const [ageConfirmed, setAgeConfirmed]       = useState(false);

  const selectLang = (code) => {
    setSelectedLang(code);
    localStorage.setItem("caloriesnap_lang", code);
    i18n.changeLanguage(code);
  };

  const navigate = useNavigate();
  const { show: showVerifyModal } = useVerifyModal();

  const validateLegal = () => {
    if (!policyAgreed) {
      setError(t("must_agree_policy"));
      return false;
    }
    if (!ageConfirmed) {
      setError(t("must_confirm_age"));
      return false;
    }
    return true;
  };

  const sendVerificationEmail = async (uid, userEmail) => {
    try {
      const res = await fetch("http://51.20.191.109:8010/api/send-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid, email: userEmail, language: selectedLang }),
      });
      if (res.ok) startResendCooldown(uid);
    } catch (e) {
      console.error("send-verification failed:", e);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    if (!validateLegal()) return;
    setLoading(true);
    setError("");
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await setDoc(doc(db, "users", cred.user.uid), {
        email,
        language: selectedLang,
        createdAt: new Date().toISOString(),
        profileCompleted: false,
        emailVerified: false,
        privacyAcceptedAt: serverTimestamp(),
        isOver16: true,
      });
      await sendVerificationEmail(cred.user.uid, email);
      showVerifyModal(email, cred.user.uid);
    } catch {
      setError("Ошибка регистрации.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    if (!validateLegal()) return;
    try {
      const result = await FirebaseAuthentication.signInWithGoogle();
      const idToken = result.credential?.idToken;
      if (!idToken) throw new Error("no_id_token");
      const cred = await signInWithCredential(
        auth,
        GoogleAuthProvider.credential(idToken)
      );
      await setDoc(doc(db, "users", cred.user.uid), {
        email: cred.user.email,
        language: selectedLang,
        createdAt: new Date().toISOString(),
        profileCompleted: false,
        emailVerified: true,
        privacyAcceptedAt: serverTimestamp(),
        isOver16: true,
      }, { merge: true });
      navigate("/biometric");
    } catch {
      setError("Ошибка Google входа.");
    }
  };

  return (
    <div className="page">
      <div className="phone">
        <div className="header-section">
          <div className="logo-image"></div>
          <h1 className="title">
            <span className="red-part">Calorie</span>Snap
          </h1>
          <p className="subtitle">
            Отслеживай свои приемы пищи. Узнай о калориях в каждом кусочке.
          </p>
        </div>

        <form className="form-section" onSubmit={handleRegister}>
          <div className="section-title">Создать аккаунт</div>

          {/* Language selector */}
          <div className="lang-picker-label">Language / Мова / Язык</div>
          <select
            className="lang-select"
            value={selectedLang}
            onChange={(e) => selectLang(e.target.value)}
          >
            {LANGUAGES.map(({ code, flag, name }) => (
              <option key={code} value={code}>{flag} {name}</option>
            ))}
          </select>

          <input
            className="input"
            placeholder="Логин (email)"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            style={{ marginTop: "14px" }}
          />
          <div className="input-container">
            <input
              className="input"
              placeholder="Пароль"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button
              type="button"
              className="password-toggle"
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? "✕" : "👁"}
            </button>
          </div>

          {/* ── Age Gate ── */}
          <label className="checkboxRow">
            <input
              type="checkbox"
              checked={ageConfirmed}
              onChange={(e) => setAgeConfirmed(e.target.checked)}
              style={{ width: 18, height: 18, accentColor: "#dd1510", flexShrink: 0 }}
            />
            {t("confirm_age")}
          </label>

          {/* ── Privacy Policy ── */}
          <label className="checkboxRow">
            <input
              type="checkbox"
              checked={policyAgreed}
              readOnly
              onClick={(e) => {
                // Clicking the checkbox opens the modal if not yet agreed;
                // allows unchecking if already agreed.
                if (policyAgreed) {
                  setPolicyAgreed(false);
                } else {
                  e.preventDefault();
                  setShowPolicyModal(true);
                }
              }}
              style={{ width: 18, height: 18, accentColor: "#dd1510", flexShrink: 0 }}
            />
            <span>
              <button
                type="button"
                className="policy-inline-link"
                onClick={() => setShowPolicyModal(true)}
              >
                {t("read_privacy_policy")}
              </button>
            </span>
          </label>

          {error && <p className="error-text">{error}</p>}

          <button
            className="buttonPrimary"
            type="submit"
            disabled={loading}
          >
            Зарегистрироваться
          </button>
        </form>

        <div className="social-section">
          <div className="divider"></div>
          <button className="google-box-button" type="button" onClick={handleGoogleAuth}>
            <svg className="google-icon-svg" viewBox="0 0 48 48">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24s.92 7.54 2.56 10.78l7.97-6.19z"/>
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
            </svg>
            Google
          </button>
          <div className="footer-link">
            Уже есть аккаунт?{" "}
            <span className="orange-text" onClick={() => navigate("/")}>Войти</span>
          </div>
        </div>
      </div>

      {/* Privacy Policy Modal */}
      <PrivacyPolicyModal
        isOpen={showPolicyModal}
        onClose={() => setShowPolicyModal(false)}
        requireAgree={true}
        onAgree={() => setPolicyAgreed(true)}
      />
    </div>
  );
}
