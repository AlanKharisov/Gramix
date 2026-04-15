import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { auth, db } from "./firebase-config";
import { doc, setDoc } from "firebase/firestore";
import "./biometric.css";

export default function BiometricPage() {
  const { t } = useTranslation();
  const [gender, setGender] = useState("male");
  const [age, setAge] = useState("");
  const [height, setHeight] = useState("");
  const [weight, setWeight] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleSave = async () => {
    if (!age || !height || !weight) {
      alert(t("fill_fields_error"));
      return;
    }
    setLoading(true);

    try {
      const user = auth.currentUser;
      const w = parseFloat(weight);
      const h = parseFloat(height);
      const a = parseInt(age);

      let bmr = (gender === "male")
        ? (10 * w) + (6.25 * h) - (5 * a) + 5
        : (10 * w) + (6.25 * h) - (5 * a) - 161;

      const tdee = Math.round(bmr * 1.55);

      const dailyNorm = {
        calories: tdee,
        proteins: Math.round((tdee * 0.25) / 4),
        fats: Math.round((tdee * 0.25) / 9),
        carbs: Math.round((tdee * 0.50) / 4)
      };

      await setDoc(doc(db, "users", user.uid), {
        gender, age: a, height: h, weight: w,
        dailyNorm, profileCompleted: true,
        activityLevel: "moderate"
      }, { merge: true });

      navigate("/main");
    } catch (e) {
      alert(t("save_error") + ": " + e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="biometric-page">
      <header className="biometric-header">
        <div className="header-logo"><span className="red-part">Calorie</span>Snap</div>
        <div className="header-avatar">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="black">
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z"/>
          </svg>
        </div>
      </header>

      <div className="biometric-body">
        <div className="biometric-main">
          <div className="text-center">
            <h1 className="main-title">{t("biometric_title")}</h1>
            <p className="description">{t("biometric_desc")}</p>
          </div>

          <div className="form-container">
            <div className="input-block">
              <label className="input-label">{t("gender")}</label>
              <div className="gender-row">
                <button
                  className={`gender-btn ${gender === "male" ? "active" : ""}`}
                  onClick={() => setGender("male")}
                >{t("male")}</button>
                <button
                  className={`gender-btn ${gender === "female" ? "active" : ""}`}
                  onClick={() => setGender("female")}
                >{t("female")}</button>
              </div>
            </div>

            <div className="input-block">
              <label className="input-label">{t("age")}</label>
              <input
                className="input-field"
                type="number"
                inputMode="numeric"
                placeholder={t("age")}
                value={age}
                onChange={e => setAge(e.target.value)}
              />
            </div>

            <div className="input-block">
              <label className="input-label">{t("height_cm")}</label>
              <input
                className="input-field"
                type="number"
                inputMode="decimal"
                placeholder="cm"
                value={height}
                onChange={e => setHeight(e.target.value)}
              />
            </div>

            <div className="input-block">
              <label className="input-label">{t("weight_kg")}</label>
              <input
                className="input-field"
                type="number"
                inputMode="decimal"
                placeholder="kg"
                value={weight}
                onChange={e => setWeight(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="biometric-footer">
          <button className="save-btn" onClick={handleSave} disabled={loading}>
            {loading ? t("saving") : t("save")}
          </button>
        </div>
      </div>
    </div>
  );
}
