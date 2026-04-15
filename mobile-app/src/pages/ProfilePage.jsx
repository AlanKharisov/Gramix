import React, { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { auth, db } from "./firebase-config";
import { signOut, deleteUser, reauthenticateWithCredential, EmailAuthProvider } from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { PRIVACY_POLICY_URL } from "../config";
import "./profile.css";

const LANGUAGES = [
  { code: 'uk', label: 'Українська' },
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
  { code: 'ru', label: 'Русский' },
  { code: 'de', label: 'Deutsch' },
  { code: 'ja', label: '日本語' },
  { code: 'zh', label: '中文' },
  { code: 'pl', label: 'Polski' },
];

export default function ProfilePage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [loading, setLoading] = useState(true);

  const [data, setData] = useState({
    gender: "male",
    age: 25,
    height: 175,
    weight: 70,
    goal: "maintain",
    language: localStorage.getItem('caloriesnap_lang') || 'ru',
    dailyNorm: { calories: 2000 }
  });

  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged((user) => {
      if (user) fetchUserData(user.uid);
      else navigate("/");
    });
    return () => unsubscribe();
  }, [navigate]);

  const fetchUserData = async (uid) => {
    try {
      const userDoc = await getDoc(doc(db, "users", uid));
      if (userDoc.exists()) {
        setData(prev => ({ ...prev, ...userDoc.data() }));
      }
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const handleSave = async () => {
    const w = parseFloat(data.weight);
    const h = parseFloat(data.height);
    const a = parseInt(data.age);

    let bmr = (data.gender === "male")
      ? (10 * w) + (6.25 * h) - (5 * a) + 5
      : (10 * w) + (6.25 * h) - (5 * a) - 161;

    let tdee = Math.round(bmr * 1.55);

    if (data.goal === "lose") tdee -= 500;
    if (data.goal === "gain") tdee += 500;

    const updatedNorm = {
      calories: tdee,
      proteins: Math.round((tdee * 0.25) / 4),
      fats: Math.round((tdee * 0.25) / 9),
      carbs: Math.round((tdee * 0.50) / 4)
    };

    try {
      await setDoc(doc(db, "users", auth.currentUser.uid), { ...data, dailyNorm: updatedNorm }, { merge: true });
      setData(prev => ({ ...prev, dailyNorm: updatedNorm }));
      localStorage.setItem('caloriesnap_lang', data.language);
      i18n.changeLanguage(data.language);
      alert(t('profile_updated'));
    } catch { alert(t('error')); }
  };

  const performAccountDeletion = async (user) => {
    // The Cloud Function (onUserDelete in functions/index.js) handles archiving
    // and Firestore cleanup automatically when the Auth account is deleted.
    // Client only deletes the Auth account to trigger it.
    await deleteUser(user);
    navigate("/", { replace: true });
  };

  const handleDeleteAccount = async () => {
    if (!window.confirm(t('delete_account_confirm'))) return;

    const user = auth.currentUser;
    if (!user) return;

    try {
      await performAccountDeletion(user);
    } catch (e) {
      if (e.code === "auth/requires-recent-login") {
        // Firebase requires a recent sign-in for sensitive operations.
        // Firestore data is already archived and deleted by the first call —
        // so here we ONLY re-auth and delete the Auth account, not the full flow.
        const password = window.prompt(t('relogin_required'));
        if (!password) return;
        try {
          const credential = EmailAuthProvider.credential(user.email, password);
          await reauthenticateWithCredential(user, credential);
          await deleteUser(user);
          navigate("/", { replace: true });
        } catch (reAuthError) {
          alert(t('error'));
          console.error(reAuthError);
        }
      } else {
        alert(t('error'));
        console.error(e);
      }
    }
  };

  const getIconColor = (path) => location.pathname === path ? "#dd1510" : "#666";

  if (loading) return <div className="loading-screen"><h2>{t('loading')}</h2></div>;

  return (
    <div className="profile-page">
      <div className="profile-phone">

        <header className="main-header">
          <div className="main-header-text"><span className="red-part">Calorie</span>Snap</div>
          <div className="main-profile-btn" onClick={() => navigate("/profile")}>
             <svg viewBox="0 0 24 24" width="24" height="24" fill="#dd1510"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>
          </div>
        </header>

        <div className="profile-fixed-content">
          <div className="spacer-top"></div>

          <div className="bomb-form-card">
            <div className="input-block">
              <label className="label-center">{t('gender')}</label>
              <div className="gender-row-simple">
                <button className={`g-btn-half ${data.gender === 'male' ? 'active' : ''}`} onClick={() => setData({...data, gender: 'male'})}>{t('male')}</button>
                <button className={`g-btn-half ${data.gender === 'female' ? 'active' : ''}`} onClick={() => setData({...data, gender: 'female'})}>{t('female')}</button>
              </div>
            </div>

            <div className="input-block" style={{ marginTop: '10px' }}>
              <label className="label-center">{t('goal')}</label>
              <div className="gender-row-simple">
                <button className={`g-btn-half ${data.goal === 'lose' ? 'active' : ''}`} onClick={() => setData({...data, goal: 'lose'})}>{t('goal_lose')}</button>
                <button className={`g-btn-half ${data.goal === 'maintain' ? 'active' : ''}`} onClick={() => setData({...data, goal: 'maintain'})}>{t('goal_maintain')}</button>
              </div>
            </div>

            <div className="vertical-stack">
              <div className="v-box"><label>{t('age')}</label><input type="number" value={data.age} onChange={e => setData({...data, age: e.target.value})} /></div>
              <div className="v-box"><label>{t('weight_kg')}</label><input type="number" value={data.weight} onChange={e => setData({...data, weight: e.target.value})} /></div>
              <div className="v-box"><label>{t('height_cm')}</label><input type="number" value={data.height} onChange={e => setData({...data, height: e.target.value})} /></div>
            </div>

            <div className="input-block" style={{ marginTop: '10px' }}>
              <label className="label-center">{t('language_label')}</label>
              <select
                className="language-select"
                value={data.language}
                onChange={e => setData({...data, language: e.target.value})}
              >
                {LANGUAGES.map(lang => (
                  <option key={lang.code} value={lang.code}>{lang.label}</option>
                ))}
              </select>
            </div>

            <div className="norm-info-banner">
               {t('your_norm')}: <span>{data.dailyNorm.calories} {t('kcal')}</span>
            </div>

            <button className="bomb-save-btn" onClick={handleSave}>{t('update_profile')}</button>

            {/* Privacy Policy — opens website URL */}
            <button
              className="privacy-policy-btn"
              onClick={() => window.open(PRIVACY_POLICY_URL, '_system')}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" style={{ flexShrink: 0 }}>
                <path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 4l5 2.18V11c0 3.5-2.33 6.79-5 7.93-2.67-1.14-5-4.43-5-7.93V7.18L12 5z"/>
              </svg>
              {t('privacy_policy')}
            </button>
          </div>

          <button className="premium-logout-btn" onClick={() => signOut(auth)}>
            {t('logout')}
          </button>

          <button className="delete-account-btn" onClick={handleDeleteAccount}>
            {t('delete_account')}
          </button>
        </div>

        <nav className="main-bottom-nav">
          <div className="nav-icon-wrapper" onClick={() => navigate("/main")}>
            <svg viewBox="0 0 24 24" width="28" height="28" fill={getIconColor("/main")}><path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z" /></svg>
          </div>
          <div className="nav-icon-wrapper" onClick={() => navigate("/stats")}>
            <svg viewBox="0 0 24 24" width="28" height="28" fill={getIconColor("/stats")}><path d="M5 9.2h3V19H5zM10.6 5h2.8V19h-2.8zm5.6 8H19v6h-2.8z" /></svg>
          </div>
          <div className="nav-icon-wrapper" onClick={() => navigate("/history")}>
            <svg viewBox="0 0 24 24" width="28" height="28" fill={getIconColor("/history")}><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z" /></svg>
          </div>
        </nav>
      </div>
    </div>
  );
}
