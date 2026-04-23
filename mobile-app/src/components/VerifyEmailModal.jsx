import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../pages/firebase-config";
import {
  startResendCooldown,
  getResendSecondsLeft,
  formatMMSS,
} from "../utils/verifyCooldown";

const API_BASE = "http://51.20.191.109:8010/api";

export default function VerifyEmailModal({ isOpen, email, uid, onVerified, onBack }) {
  const { t } = useTranslation();
  const [resending, setResending] = useState(false);
  const [error, setError] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(0);

  // Live-sync emailVerified across devices: when /api/verify-email writes
  // the flag from any device, this snapshot fires here and dismisses.
  useEffect(() => {
    if (!isOpen || !uid) return;
    const unsub = onSnapshot(doc(db, "users", uid), (snap) => {
      if (snap.exists() && snap.data().emailVerified === true) {
        onVerified?.();
      }
    });
    return () => unsub();
  }, [isOpen, uid, onVerified]);

  // Cooldown ticker
  useEffect(() => {
    if (!isOpen || !uid) return;
    const tick = () => setSecondsLeft(getResendSecondsLeft(uid));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [isOpen, uid]);

  if (!isOpen) return null;

  const resend = async () => {
    if (!uid || !email || secondsLeft > 0) return;
    setResending(true);
    setError("");
    try {
      const lang = localStorage.getItem("caloriesnap_lang") || "en";
      const res = await fetch(`${API_BASE}/send-verification`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid, email, language: lang }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        startResendCooldown(uid);
        setSecondsLeft(getResendSecondsLeft(uid));
      } else {
        setError(t("verification_send_failed"));
      }
    } catch {
      setError(t("verification_send_failed"));
    } finally {
      setResending(false);
    }
  };

  const resendDisabled = resending || secondsLeft > 0;
  const resendLabel = secondsLeft > 0
    ? t("resend_in", { time: formatMMSS(secondsLeft) })
    : (resending ? t("loading") : t("resend_email"));

  return (
    <div
      style={{
        position: "fixed", inset: 0, background: "rgba(0,0,0,0.78)",
        display: "flex", alignItems: "center", justifyContent: "center",
        zIndex: 8500, padding: 20,
      }}
    >
      <div
        style={{
          background: "#1c1c1e", padding: "28px 22px", borderRadius: 16,
          maxWidth: 360, width: "100%", color: "#fff", textAlign: "center",
          boxShadow: "0 10px 40px rgba(0,0,0,0.5)",
        }}
      >
        <div style={{ fontSize: 44, marginBottom: 8 }}>✉️</div>
        <h3 style={{ margin: "0 0 10px 0", fontSize: 18 }}>
          {t("verify_email_title")}
        </h3>
        <p style={{ color: "#bbb", fontSize: 14, lineHeight: 1.4, margin: "0 0 18px 0" }}>
          {t("check_your_inbox")}
          <br />
          <strong style={{ color: "#fff" }}>{email}</strong>
        </p>

        {error && (
          <p style={{ color: "#dd1510", fontSize: 13, margin: "0 0 12px 0" }}>{error}</p>
        )}

        <button
          onClick={resend}
          disabled={resendDisabled}
          style={{
            width: "100%", background: resendDisabled ? "#3a3a3c" : "#dd1510",
            color: "#fff", border: "none",
            padding: "12px", borderRadius: 8, fontSize: 15, fontWeight: 600,
            marginBottom: 10, cursor: resendDisabled ? "default" : "pointer",
            opacity: resendDisabled ? 0.85 : 1,
          }}
        >
          {resendLabel}
        </button>

        <button
          onClick={onBack}
          style={{
            width: "100%", background: "transparent", color: "#bbb",
            border: "1px solid #3a3a3c", padding: "12px", borderRadius: 8,
            fontSize: 15, fontWeight: 600, cursor: "pointer",
          }}
        >
          {t("back")}
        </button>
      </div>
    </div>
  );
}
