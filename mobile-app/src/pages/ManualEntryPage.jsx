import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CapacitorHttp } from '@capacitor/core';
import { useDailyQuota } from "../hooks/useDailyQuota";
import "./main.css";
import errorPlateImg from "../assets/plate.png";

export default function ManualEntryPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const { canTakePhoto, incrementQuota, userLimit } = useDailyQuota();

  const [dishName, setDishName] = useState("");
  const [ingredients, setIngredients] = useState([{ name: "", weight: "" }]);
  const [analyzing, setAnalyzing] = useState(false);
  const [validationError, setValidationError] = useState("");
  const [serverError, setServerError] = useState(false);
  const [showDailyLimit, setShowDailyLimit] = useState(false);

  const addIngredient = () => {
    setIngredients(prev => [...prev, { name: "", weight: "" }]);
  };

  const removeIngredient = (index) => {
    setIngredients(prev => prev.filter((_, i) => i !== index));
  };

  const updateIngredient = (index, field, value) => {
    setIngredients(prev => prev.map((ing, i) => i === index ? { ...ing, [field]: value } : ing));
  };

  const handleSubmit = async () => {
    if (!canTakePhoto()) {
      setShowDailyLimit(true);
      return;
    }

    const trimmedDish = dishName.trim();
    const filledIngredients = ingredients.filter(ing => ing.name.trim() && ing.weight);
    if (!trimmedDish || filledIngredients.length === 0) {
      setValidationError(t('fill_fields_error'));
      return;
    }
    setValidationError("");
    setAnalyzing(true);

    const userIngredients = filledIngredients.map(ing => ({
      name: ing.name.trim(),
      grams: parseFloat(ing.weight),
    }));
    const textDescription = `${trimmedDish}: ${userIngredients.map(i => `${i.name} ${i.grams}g`).join(', ')}`;

    try {
      const response = await fetch(`http://51.20.191.109:8010/api/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: textDescription,
          language: localStorage.getItem("caloriesnap_lang") || "ru"
        })
      });

      const data = await response.json();

      if (response.ok) {
        if (!data || data.error === "unrecognized_dish") {
          setServerError(true);
          return;
        }

        const aiIngredients = (data.ingredients || []).map(ing => ({
          name:     ing.name || "Unknown",
          // Синхронізація ваги (перевіряємо всі варіанти)
          weight:   Number(ing.weight_g || ing.weight || ing.grams || 0),
          // Синхронізація макросів (перевіряємо повні та короткі назви)
          calories: Number(ing.calories || ing.cal || 0),
          protein:  Number(ing.protein || ing.p || 0),
          fat:      Number(ing.fat || ing.f || 0),
          carbs:    Number(ing.carbs || ing.c || 0),
          // Дублюємо ключі для сумісності з MainPage
          cal:      Number(ing.calories || ing.cal || 0),
          p:        Number(ing.protein || ing.p || 0),
          f:        Number(ing.fat || ing.f || 0),
          c:        Number(ing.carbs || ing.c || 0)
        }));

        const meal = {
          name:        data.dish_name || data.name || trimmedDish,
          weight:      Number(data.total_weight_g || data.weight || 0),
          calories:    Number(data.calories || 0),
          protein:     Number(data.protein || 0),
          fat:         Number(data.fat || 0),
          carbs:       Number(data.carbs || 0),
          ingredients: aiIngredients,
          image:       null,
          isNew:       true
        };

        incrementQuota();
        navigate("/main", { state: { newMeal: meal, direction: 'right' } });
      } else {
        setValidationError(t('server_error'));
      }
    } catch {
      setValidationError(t('server_error'));
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="manual-entry-page">
      <header className="manual-entry-header">
        <button className="me-back-btn" onClick={() => navigate(-1)}>
          <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
            <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/>
          </svg>
        </button>
        <h1 className="me-title">{t('add_manually')}</h1>
        <div style={{ width: 40 }} />
      </header>

      <div className="me-scroll">
        <div className="me-placeholder-img" style={{ borderRadius: '50%', overflow: 'hidden', width: '80px', height: '80px' }}>
          <img src={errorPlateImg} alt="plate" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} />
        </div>

        <div className="me-field-block">
          <label className="me-field-label">{t('dish_name_label')}</label>
          <input
            className="me-text-input"
            type="text"
            placeholder={t('dish_name_label')}
            value={dishName}
            onChange={e => { setDishName(e.target.value); setValidationError(""); }}
          />
        </div>

        <div className="me-ingredients-section">
          <label className="me-field-label">{t('ingredients')}</label>
          {ingredients.map((ing, i) => (
            <div key={i} className="me-ingredient-row">
              <input
                className="me-text-input me-ing-name"
                type="text"
                placeholder={t('ingredient_name_label')}
                value={ing.name}
                onChange={e => { updateIngredient(i, 'name', e.target.value); setValidationError(""); }}
              />
              <input
                className="me-text-input me-ing-grams"
                type="number"
                placeholder={t('ingredient_grams_label')}
                value={ing.weight}
                onChange={e => { updateIngredient(i, 'weight', e.target.value); setValidationError(""); }}
              />
              {ingredients.length > 1 && (
                <button className="me-remove-btn" onClick={() => removeIngredient(i)}>
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                    <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
                  </svg>
                </button>
              )}
            </div>
          ))}
          <button className="me-add-ingredient-btn" onClick={addIngredient}>
            + {t('add_ingredient')}
          </button>
        </div>

        {validationError && (
          <p className="me-validation-error">{validationError}</p>
        )}

        <div style={{ height: 100 }} />
      </div>

      <div className="me-footer">
        <button className="me-submit-btn" onClick={handleSubmit} disabled={analyzing}>
          {analyzing ? t('analyzing') : t('request_analysis')}
        </button>
      </div>

      {analyzing && (
        <div className="analyzing-overlay">
          <div className="loading-spinner"></div>
          <h2 className="analyzing-text">{t('analyzing')}</h2>
        </div>
      )}

      {serverError && (
        <div className="analyzing-overlay" onClick={() => setServerError(false)}>
          <div className="error-modal-card" onClick={e => e.stopPropagation()}>
            <div className="error-modal-logo">
              <span style={{ color: 'var(--text-primary)' }}>Calorie</span>
              <span style={{ color: '#dd1510' }}>Snap</span>
            </div>
            <div className="error-circle-illustration">
              <img src={errorPlateImg} alt="Не знайдено" className="error-stub-image" />
            </div>
            <h3 className="error-modal-title">{t('unrecognized_dish')}</h3>
            <button className="error-ok-btn" onClick={() => setServerError(false)}>
              {t('ok')}
            </button>
          </div>
        </div>
      )}

      {showDailyLimit && (
        <div className="analyzing-overlay" onClick={() => setShowDailyLimit(false)}>
          <div className="error-modal-card" onClick={e => e.stopPropagation()}>
            <div className="error-modal-logo">
              <span style={{ color: 'var(--text-primary)' }}>Calorie</span>
              <span style={{ color: '#dd1510' }}>Snap</span>
            </div>
            <div className="error-circle-illustration">
              <svg viewBox="0 0 96 96" width="96" height="96" fill="none">
                <circle cx="48" cy="48" r="46" stroke="#dd1510" strokeWidth="2.5" fill="#1c1c1e" />
                <text x="48" y="56" textAnchor="middle" fontSize="36" fill="#dd1510" fontWeight="bold">
                  {userLimit}
                </text>
                <path d="M30 70 Q48 60 66 70" stroke="#555" strokeWidth="2" strokeLinecap="round" fill="none" />
              </svg>
            </div>
            <h3 className="error-modal-title">{t('daily_limit_reached', { limit: userLimit })}</h3>
            <button className="error-ok-btn" onClick={() => setShowDailyLimit(false)}>
              {t('ok')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
