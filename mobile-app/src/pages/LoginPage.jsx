import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { auth, db } from "./firebase-config";
import { signInWithEmailAndPassword } from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";

const PENDING_VERIFIED_KEY = "caloriesnap_verified_uid";
import { NativeBiometric, BiometryType } from "capacitor-native-biometric";
import { useVerifyModal } from "../contexts/VerifyModalContext";
import "./login.css";

const API_BASE = "http://51.20.191.109:8010/api";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [bioType, setBioType] = useState("fingerprint");
  const [loginFailedOnce, setLoginFailedOnce] = useState(false);
  const [resetState, setResetState] = useState(null); // null | "sending" | "sent" | "error"
  const navigate = useNavigate();
  const { show: showVerifyModal } = useVerifyModal();

  useEffect(() => {
    NativeBiometric.isAvailable()
      .then((result) => {
        if (
          result.biometryType === BiometryType.FACE_ID ||
          result.biometryType === BiometryType.FACE_AUTHENTICATION
        ) {
          setBioType("face");
        } else {
          setBioType("fingerprint");
        }
      })
      .catch(() => {});
  }, []);

  const performLogin = async (lEmail, lPassword) => {
    if (!lEmail || !lPassword) return;
    setLoading(true);
    setError("");
    try {
      const userCredential = await signInWithEmailAndPassword(auth, lEmail, lPassword);
      await NativeBiometric.setCredentials({
        username: lEmail, password: lPassword, server: "caloriesnap.app"
      });
      // If a deep-link verification ran while the app was cold and couldn't
      // write the flag (no auth at the time), the uid is sitting in
      // localStorage. Apply it now while we are authenticated.
      const pendingUid = localStorage.getItem(PENDING_VERIFIED_KEY);
      if (pendingUid === userCredential.user.uid) {
        try {
          await setDoc(doc(db, "users", userCredential.user.uid), { emailVerified: true }, { merge: true });
          localStorage.removeItem(PENDING_VERIFIED_KEY);
        } catch { /* fall through; modal will appear if write failed */ }
      }
      const userDoc = await getDoc(doc(db, "users", userCredential.user.uid));
      const data = userDoc.exists() ? userDoc.data() : {};
      if (data.emailVerified === false) {
        showVerifyModal(lEmail, userCredential.user.uid);
      } else {
        navigate(data.profileCompleted ? "/main" : "/biometric");
      }
    } catch {
      setError("Ошибка входа. Проверьте данные.");
      setLoginFailedOnce(true);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email) {
      setError("Введите email, чтобы получить ссылку на сброс пароля.");
      return;
    }
    setResetState("sending");
    setError("");
    try {
      const lang = localStorage.getItem("caloriesnap_lang") || "ru";
      const res = await fetch(`${API_BASE}/send-password-reset`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, language: lang }),
      });
      if (!res.ok) throw new Error("send_failed");
      setResetState("sent");
    } catch {
      setResetState("error");
    }
  };

  const handleBiometric = async () => {
    try {
      await NativeBiometric.verifyIdentity({
        reason: "Вход в CalorieSnap",
        title: "Авторизация",
        subtitle: bioType === "face" ? "Посмотрите на экран" : "Приложите палец"
      });
      const creds = await NativeBiometric.getCredentials({ server: "caloriesnap.app" });
      if (creds) {
        setEmail(creds.username); setPassword(creds.password);
        performLogin(creds.username, creds.password);
      }
    } catch { console.log("Отмена биометрии"); }
  };

  return (
    <div className="page">
      <div className="phone">
        <div className="header-section">
          <div className="logo-image"></div>
          <h1 className="title"><span className="red-part">Calorie</span>Snap</h1>
          <p className="subtitle">Отслеживай свои приемы пищи. Узнай о калориях в каждом кусочке.</p>
        </div>

        <form className="form-section" onSubmit={(e) => { e.preventDefault(); performLogin(email, password); }}>
          <div className="section-title">Войти</div>
          <input className="input" placeholder="Логин" type="email" value={email} onChange={e => setEmail(e.target.value)} required />
          <div className="input-container">
            <input className="input" placeholder="Пароль" type={showPassword ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} required />
            <button type="button" className="password-toggle" onClick={() => setShowPassword(!showPassword)}>
              {showPassword ? "✕" : "👁"}
            </button>
          </div>
          {error && <p style={{color: 'red', textAlign: 'center', fontSize: '0.8rem'}}>{error}</p>}
          <button className="buttonPrimary" type="submit" disabled={loading}>{loading ? "Загрузка..." : "Войти"}</button>

          {loginFailedOnce && (
            <div style={{ textAlign: "center", marginTop: 8 }}>
              {resetState === "sent" ? (
                <p style={{ color: "#4ade80", fontSize: "0.8rem", margin: 0 }}>
                  Если такой email зарегистрирован — ссылка на сброс отправлена.
                </p>
              ) : resetState === "error" ? (
                <p style={{ color: "#ff6b6b", fontSize: "0.8rem", margin: 0 }}>
                  Не удалось отправить. Попробуйте ещё раз.
                </p>
              ) : (
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  disabled={resetState === "sending"}
                  style={{
                    background: "none", border: "none", color: "#aad3ff",
                    fontSize: "0.85rem", textDecoration: "underline", cursor: "pointer", padding: 6,
                  }}
                >
                  {resetState === "sending" ? "Отправка…" : "Забыли пароль?"}
                </button>
              )}
            </div>
          )}
        </form>

        <div className="social-section">
          <button className="fingerprint-area" type="button" onClick={handleBiometric}>
            {bioType === "face" ? (
              <>
                <svg className="fingerprint-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="2" width="20" height="20" rx="4" ry="4"/>
                  <circle cx="9" cy="10" r="1" fill="currentColor" stroke="none"/>
                  <circle cx="15" cy="10" r="1" fill="currentColor" stroke="none"/>
                  <path d="M9 15 Q12 17.5 15 15"/>
                  <line x1="7" y1="2" x2="7" y2="4"/>
                  <line x1="12" y1="2" x2="12" y2="4"/>
                  <line x1="17" y1="2" x2="17" y2="4"/>
                  <line x1="7" y1="20" x2="7" y2="22"/>
                  <line x1="12" y1="20" x2="12" y2="22"/>
                  <line x1="17" y1="20" x2="17" y2="22"/>
                  <line x1="2" y1="7" x2="4" y2="7"/>
                  <line x1="2" y1="12" x2="4" y2="12"/>
                  <line x1="2" y1="17" x2="4" y2="17"/>
                  <line x1="20" y1="7" x2="22" y2="7"/>
                  <line x1="20" y1="12" x2="22" y2="12"/>
                  <line x1="20" y1="17" x2="22" y2="17"/>
                </svg>
                <span className="bio-label">Face ID</span>
              </>
            ) : (
              <>
                <svg className="fingerprint-icon" viewBox="0 0 512 512"><path d="M256 246c-13.3 0-23.1 10.8-23.1 23.1 1.1 72.3-8.1 141.9-27.8 211.5-3.5 10.7 1.4 31.4 22.3 31.4 10.5 0 20.1-6.9 23.1-17.5 13.5-47.9 30.1-125.4 29.5-224.5.6-14.7-10.1-25.4-24-24zM255.2 164.3c-62.1-.2-104 47-103.1 101.1.8 47.9-3.8 95.9-13.4 142.5-2.8 12.1 5.6 25.6 18.6 28.4 12.1 2.6 25.6-5.6 28.4-18.6 10.4-50.1 15.1-101.6 14.4-152.1-5.1-26.8 14.3-53.3 49.7-53.1 31.4.5 57.2 25.4 57.6 55.5.9 47.1-2.8 96.3-10.6 143.5-2.1 12.1 6.7 25.4 19.9 27.6 19.9 3.3 26.8-15.1 27.5-19.9 8.2-49.1 12.1-101.1 11.3-151.1-1.1-54.1-48.1-100.1-105.1-100.9z"/></svg>
                <span className="bio-label">Touch ID</span>
              </>
            )}
          </button>
          <div className="divider"></div>
          <div className="footer-link">Нет аккаунта? <span className="orange-text" onClick={() => navigate("/register")}>Зарегистрироваться</span></div>
        </div>
      </div>
    </div>
  );
}