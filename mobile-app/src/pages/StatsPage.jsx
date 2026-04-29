import React, { useState, useEffect, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { auth, db } from "./firebase-config";
import { useSwipeNavigation } from "../hooks/useSwipeNavigation";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  writeBatch,
} from "firebase/firestore";
// ВАЖЛИВО: Використовуємо наш ідеальний єдиний файл стилів!
import "./main.css";
import "./stats.css";
import errorPlateImg from "../assets/plate.png";
import {
  categorizeAndPatchMeal,
  runCategoryMigrationOnce,
  getCategoryName,
  UNCATEGORIZED,
} from "../services/categoryService";

const PAGE_ORDER = ['/main', '/stats', '/history'];

const Icons = {
  Profile: () => (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
      <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
    </svg>
  ),
};

export default function StatsPage() {
  const navigate = useNavigate();
  const location = useLocation();

  const navWithDir = (to) => {
    const curr = PAGE_ORDER.indexOf(location.pathname);
    const dest = PAGE_ORDER.indexOf(to);
    navigate(to, { state: { direction: dest > curr ? 'left' : 'right' } });
  };

  const { t, i18n } = useTranslation();
  const f = (num) => Math.round(Number(num || 0) * 10) / 10;
  const getIconColor = (path) =>
    location.pathname === path ? "#dd1510" : "#666";

  const [period, setPeriod] = useState("day");
  const [currentDate, setCurrentDate] = useState(new Date());
  const [calendarDays, setCalendarDays] = useState([]);
  const [selectedDay, setSelectedDay] = useState({
    date: new Date(),
    day: new Date().getDate(),
  });

  const [dailyNorm, setDailyNorm] = useState({
    calories: 2000,
    proteins: 150,
    fats: 80,
    carbs: 300,
  });
  const [periodStats, setPeriodStats] = useState({
    calories: 0,
    proteins: 0,
    fats: 0,
    carbs: 0,
  });
  const [periodMeals, setPeriodMeals] = useState([]);
  const [allMeals, setAllMeals] = useState([]);
  const [mealImagesCache, setMealImagesCache] = useState({});
  const [loading, setLoading] = useState(true);

  // Стейт для оверлею (редагування/видалення)
  const [showResult, setShowResult] = useState(false);
  const [confirmDeleteIngIndex, setConfirmDeleteIngIndex] = useState(null);

  const swipeHandlers = useSwipeNavigation(location.pathname, showResult);
  const [selectedMeal, setSelectedMeal] = useState(null);
  const [inputWeight, setInputWeight] = useState("");
  const [inputName, setInputName] = useState("");
  const [mealImageSrc, setMealImageSrc] = useState(null);
  const [expandedCats, setExpandedCats] = useState({});

  const toggleCategory = (key) =>
    setExpandedCats((prev) => ({ ...prev, [key]: !prev[key] }));

  const categoryStats = useMemo(() => {
    const buckets = new Map();
    for (const meal of periodMeals) {
      for (const ing of meal.ingredients || []) {
        const key = ing?.categoryKey || UNCATEGORIZED;
        if (!buckets.has(key)) {
          buckets.set(key, {
            categoryKey: key,
            totalCalories: 0,
            totalProtein: 0,
            totalFat: 0,
            totalCarbs: 0,
            totalWeight: 0,
            ingredients: [],
          });
        }
        const b = buckets.get(key);
        const cal = Number(ing.cal || ing.calories || 0);
        const p = Number(ing.p || ing.protein || 0);
        const fGr = Number(ing.f || ing.fat || 0);
        const c = Number(ing.c || ing.carbs || 0);
        const w = Number(ing.weight || 0);
        b.totalCalories += cal;
        b.totalProtein += p;
        b.totalFat += fGr;
        b.totalCarbs += c;
        b.totalWeight += w;
        b.ingredients.push({
          name: ing.name || "",
          weight: w,
          calories: cal,
          protein: p,
          fat: fGr,
          carbs: c,
        });
      }
    }
    return [...buckets.values()].sort(
      (a, b) => b.totalCalories - a.totalCalories,
    );
  }, [periodMeals]);

  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged((user) => {
      if (user) fetchUserData(user);
      else navigate("/");
    });
    return () => unsubscribe();
  }, [navigate]);

  useEffect(() => {
    if (allMeals.length >= 0) {
      if (period === "day") generateCalendar(allMeals);
      loadStatsForPeriod(allMeals);
    }
  }, [period, currentDate, selectedDay, allMeals, dailyNorm]);

  const fetchMealImages = async (meals) => {
    if (!meals.length) return;
    const results = await Promise.allSettled(
      meals.map((m) =>
        getDoc(doc(db, "meal_images", m.id)).then((d) => [
          m.id,
          d.exists() ? d.data().image : null,
        ])
      )
    );
    const cache = {};
    results.forEach((r) => {
      if (r.status === "fulfilled") cache[r.value[0]] = r.value[1];
    });
    setMealImagesCache((prev) => ({ ...prev, ...cache }));
  };

  const fetchUserData = async (user) => {
    try {
      const userDoc = await getDoc(doc(db, "users", user.uid));
      if (userDoc.exists() && userDoc.data().dailyNorm)
        setDailyNorm(userDoc.data().dailyNorm);

      const snapshot = await getDocs(
        collection(db, "users", user.uid, "meals"),
      );
      const meals = snapshot.docs.map((d) => ({ ...d.data(), id: d.id }));
      setAllMeals(meals);

      // One-shot backfill of legacy meals (no categoryKey on ingredients).
      // Runs at most once per user; gated by users/{uid}.categoryMigrationDone.
      const lang = localStorage.getItem("caloriesnap_lang") || i18n.language || "ru";
      runCategoryMigrationOnce(user.uid, lang)
        .then(async (res) => {
          if (res?.ran && res.updated > 0) {
            try {
              const reSnap = await getDocs(
                collection(db, "users", user.uid, "meals"),
              );
              setAllMeals(reSnap.docs.map((d) => ({ ...d.data(), id: d.id })));
            } catch (e) {
              console.warn("post-migration refresh failed", e);
            }
          }
        })
        .catch((e) => console.warn("category migration failed", e));
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const loadStatsForPeriod = (mealsToProcess) => {
    let filteredMeals = [];
    if (period === "day") {
      filteredMeals = mealsToProcess.filter(
        (m) =>
          new Date(m.date).toDateString() === selectedDay.date.toDateString(),
      );
    } else {
      const now = new Date();
      let startDate = new Date();
      if (period === "week") startDate.setDate(now.getDate() - 7);
      else if (period === "month") startDate.setMonth(now.getMonth() - 1);
      else if (period === "year") startDate.setFullYear(now.getFullYear() - 1);
      filteredMeals = mealsToProcess.filter(
        (m) => new Date(m.date) >= startDate,
      );
    }

    const total = filteredMeals.reduce(
      (acc, m) => {
        acc.calories += Number(m.calories || 0);
        acc.proteins += Number(m.protein || 0);
        acc.fats += Number(m.fat || 0);
        acc.carbs += Number(m.carbs || 0);
        return acc;
      },
      { calories: 0, proteins: 0, fats: 0, carbs: 0 },
    );

    const sortedMeals = [...filteredMeals].sort(
      (a, b) => new Date(b.date) - new Date(a.date),
    );
    setPeriodStats(total);
    setPeriodMeals(sortedMeals);
    fetchMealImages(sortedMeals);
  };

  const generateCalendar = (mealsToProcess) => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const firstDayOfWeek = firstDay.getDay() === 0 ? 6 : firstDay.getDay() - 1;

    let days = [];
    for (let i = 0; i < firstDayOfWeek; i++) days.push(null);
    for (let d = 1; d <= lastDay.getDate(); d++) {
      const date = new Date(year, month, d);
      const dayMeals = mealsToProcess.filter(
        (m) => new Date(m.date).toDateString() === date.toDateString(),
      );
      const dayCals = dayMeals.reduce((s, m) => s + (m.calories || 0), 0);
      let status =
        dayMeals.length > 0
          ? dayCals > dailyNorm.calories
            ? "over"
            : "good"
          : "empty";
      if (date > new Date()) status = "future";
      days.push({ date, day: d, status });
    }
    setCalendarDays(days);
  };

  const calcPercent = (curr, max) =>
    max === 0 ? 0 : Math.min((curr / max) * 100, 100);
  const getMultiplier = () =>
    period === "week"
      ? 7
      : period === "month"
        ? 30
        : period === "year"
          ? 365
          : 1;
  const targetCals = f(dailyNorm.calories * getMultiplier());

  // ===== ЛОГІКА ОВЕРЛЕЮ (Редагування/Видалення) =====
  const openMealDetails = async (meal) => {
    setSelectedMeal({ ...meal, isNew: false, originalData: meal });
    setInputName(meal.name);
    setInputWeight(meal.weight);
    const cachedImg = meal.id in mealImagesCache ? mealImagesCache[meal.id] : null;
    setMealImageSrc(cachedImg);
    setShowResult(true);
    if (!(meal.id in mealImagesCache)) {
      try {
        const imgDoc = await getDoc(doc(db, "meal_images", meal.id));
        const img = imgDoc.exists() ? imgDoc.data().image : null;
        setMealImageSrc(img);
        setMealImagesCache((prev) => ({ ...prev, [meal.id]: img }));
      } catch {
        setMealImageSrc(null);
      }
    }
  };

  const updateMealWeight = (newWeight) => {
    const baseData = selectedMeal.originalData || selectedMeal;
    if (!baseData || !baseData.weight) return;

    const targetWeight = parseFloat(newWeight);
    if (isNaN(targetWeight) || targetWeight <= 0) return;

    const factor = targetWeight / baseData.weight;

    setSelectedMeal((prev) => ({
      ...prev,
      weight: targetWeight,
      calories: baseData.calories * factor,
      protein: baseData.protein * factor,
      fat: baseData.fat * factor,
      carbs: baseData.carbs * factor,
      ingredients: (baseData.ingredients || []).map((ing) => ({
        ...ing,
        weight: ing.weight * factor,
        cal: ing.cal * factor,
        p: ing.p * factor,
        f: ing.f * factor,
        c: ing.c * factor,
      })),
    }));
  };

  const removeIngredient = (indexToRemove) => {
    if (!selectedMeal || !selectedMeal.ingredients) return;
    setConfirmDeleteIngIndex(indexToRemove);
  };

  const doRemoveIngredient = (indexToRemove) => {
    const removedIng = selectedMeal.ingredients[indexToRemove];
    const updatedIngredients = selectedMeal.ingredients.filter(
      (_, idx) => idx !== indexToRemove,
    );

    const newWeight = Math.max(
      0,
      selectedMeal.weight - (removedIng.weight || 0),
    );
    const newCals = Math.max(0, selectedMeal.calories - (removedIng.cal || 0));
    const newPro = Math.max(0, selectedMeal.protein - (removedIng.p || 0));
    const newFat = Math.max(0, selectedMeal.fat - (removedIng.f || 0));
    const newCarbs = Math.max(0, selectedMeal.carbs - (removedIng.c || 0));

    const updatedMeal = {
      ...selectedMeal,
      weight: newWeight,
      calories: newCals,
      protein: newPro,
      fat: newFat,
      carbs: newCarbs,
      ingredients: updatedIngredients,
      originalData: {
        ...selectedMeal.originalData,
        weight: newWeight,
        calories: newCals,
        protein: newPro,
        fat: newFat,
        carbs: newCarbs,
        ingredients: updatedIngredients,
      },
    };

    setSelectedMeal(updatedMeal);
    setInputWeight(f(newWeight).toString());
    setConfirmDeleteIngIndex(null);
  };

  const saveMeal = async () => {
    if (!selectedMeal) return;
    try {
      const user = auth.currentUser;
      const mealId =
        selectedMeal.id ||
        doc(collection(db, "users", user.uid, "meals")).id;

      const mealData = {
        id: mealId,
        name: inputName,
        calories: f(selectedMeal.calories),
        protein: f(selectedMeal.protein),
        fat: f(selectedMeal.fat),
        carbs: f(selectedMeal.carbs),
        weight: f(selectedMeal.weight),
        date: selectedMeal.date || new Date().toISOString(),
        ingredients:
          selectedMeal.ingredients?.map((ing) => ({
            name: ing.name,
            weight: f(ing.weight),
            cal: f(ing.cal),
            p: f(ing.p),
            f: f(ing.f),
            c: f(ing.c),
            ...(ing.categoryKey ? { categoryKey: ing.categoryKey } : {}),
            ...(ing.ingredientKey ? { ingredientKey: ing.ingredientKey } : {}),
          })) || [],
      };

      const batch = writeBatch(db);
      batch.set(doc(db, "users", user.uid, "meals", mealId), mealData);

      if (mealImageSrc) {
        batch.set(doc(db, "meal_images", mealId), {
          userId: user.uid,
          image: mealImageSrc,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        });
      }

      await batch.commit();
      // Fire-and-forget: enrich saved meal with category/ingredient keys.
      const lang = localStorage.getItem("caloriesnap_lang") || i18n.language || "ru";
      categorizeAndPatchMeal(user.uid, mealId, mealData.ingredients, lang).catch(
        (e) => console.warn("categorizeAndPatchMeal failed", e)
      );
      await fetchUserData(user); // Перезавантажуємо дані, щоб змінити статистику
      setShowResult(false);
    } catch {
      alert(t('save_error'));
    }
  };

  const deleteMeal = async () => {
    if (!selectedMeal) return;
    if (!window.confirm(t('delete_confirm'))) return;
    try {
      const user = auth.currentUser;
      await deleteDoc(doc(db, "users", user.uid, "meals", selectedMeal.id));
      await fetchUserData(user); // Перезавантажуємо дані
      setShowResult(false);
    } catch {
      alert(t('delete_error'));
    }
  };

  if (loading)
    return (
      <div className="page loading-screen">
        <h2>{t('loading')}</h2>
      </div>
    );

  return (
    <div className="stats-page" {...(showResult ? {} : swipeHandlers)}>
      <div className="stats-phone">
        {/* Використовуємо єдиний клас шапки */}
        <header className="main-header">
          <div className="main-header-text">
            <span className="red-part">Calorie</span>Snap
          </div>
          <div
            className="main-profile-btn"
            onClick={() => navigate("/profile")}
          >
            <Icons.Profile />
          </div>
        </header>

        <div className="stats-content">
          <div className="period-selector">
            {["day", "week", "month", "year"].map((p) => (
              <button
                key={p}
                className={period === p ? "active" : ""}
                onClick={() => setPeriod(p)}
              >
                {t(p)}
              </button>
            ))}
          </div>

          {period === "day" && (
            <div className="calendar-card">
              <div className="calendar-nav">
                <h3 style={{ textTransform: 'capitalize' }}>
                  {currentDate.toLocaleString(i18n.language, { month: "long" })}{" "}
                  {currentDate.getFullYear()}
                </h3>
                <div className="nav-btns">
                  <button
                    onClick={() =>
                      setCurrentDate(
                        new Date(
                          currentDate.getFullYear(),
                          currentDate.getMonth() - 1,
                          1,
                        ),
                      )
                    }
                  >
                    {"<"}
                  </button>
                  <button
                    onClick={() =>
                      setCurrentDate(
                        new Date(
                          currentDate.getFullYear(),
                          currentDate.getMonth() + 1,
                          1,
                        ),
                      )
                    }
                  >
                    {">"}
                  </button>
                </div>
              </div>
              <div className="calendar-grid">
                {t('weekdays', { returnObjects: true }).map((d) => (
                  <div key={d} className="weekday">
                    {d}
                  </div>
                ))}
                {calendarDays.map((d, i) => (
                  <div
                    key={i}
                    className={`calendar-day day-${d?.status || ""} ${d && selectedDay.date.toDateString() === d.date.toDateString() ? "selected" : ""}`}
                    onClick={() =>
                      d && d.status !== "future" && setSelectedDay(d)
                    }
                  >
                    {d?.day}
                  </div>
                ))}
              </div>
            </div>
          )}

          <section className="daily-norm-card">
            <h2 className="norm-title">{t('period_norm')}: {targetCals} {t('kcal')}</h2>

            <div
              className={`progress-group ${periodStats.calories > targetCals ? "is-over" : ""}`}
            >
              <div className="macro-info">
                <span>{t('calories')}:</span>
                <span>
                  {f(periodStats.calories)} / {targetCals} {t('kcal')}
                </span>
              </div>
              <div className="progress-bg">
                <div
                  className="progress-fill cal-fill"
                  style={{
                    width: `${calcPercent(periodStats.calories, targetCals)}%`,
                  }}
                ></div>
              </div>
            </div>

            <div
              className={`progress-group ${periodStats.proteins > dailyNorm.proteins * getMultiplier() ? "is-over" : ""}`}
            >
              <div className="macro-info">
                <span>{t('protein')}:</span>
                <span>
                  {f(periodStats.proteins)} /{" "}
                  {f(dailyNorm.proteins * getMultiplier())} {t('grams_unit')}
                </span>
              </div>
              <div className="progress-bg">
                <div
                  className="progress-fill pro-fill"
                  style={{
                    width: `${calcPercent(periodStats.proteins, dailyNorm.proteins * getMultiplier())}%`,
                  }}
                ></div>
              </div>
            </div>

            <div
              className={`progress-group ${periodStats.fats > dailyNorm.fats * getMultiplier() ? "is-over" : ""}`}
            >
              <div className="macro-info">
                <span>{t('fat')}:</span>
                <span>
                  {f(periodStats.fats)} / {f(dailyNorm.fats * getMultiplier())}{" "}
                  {t('grams_unit')}
                </span>
              </div>
              <div className="progress-bg">
                <div
                  className="progress-fill fat-fill"
                  style={{
                    width: `${calcPercent(periodStats.fats, dailyNorm.fats * getMultiplier())}%`,
                  }}
                ></div>
              </div>
            </div>

            <div
              className={`progress-group ${periodStats.carbs > dailyNorm.carbs * getMultiplier() ? "is-over" : ""}`}
            >
              <div className="macro-info">
                <span>{t('carbs')}:</span>
                <span>
                  {f(periodStats.carbs)} /{" "}
                  {f(dailyNorm.carbs * getMultiplier())} {t('grams_unit')}
                </span>
              </div>
              <div className="progress-bg">
                <div
                  className="progress-fill carb-fill"
                  style={{
                    width: `${calcPercent(periodStats.carbs, dailyNorm.carbs * getMultiplier())}%`,
                  }}
                ></div>
              </div>
            </div>
          </section>

          {categoryStats.length > 0 && (
            <section className="category-breakdown">
              <h2 className="cat-section-title">{t('by_category')}</h2>
              {categoryStats.map((cat) => {
                const isOpen = !!expandedCats[cat.categoryKey];
                const displayName =
                  cat.categoryKey === UNCATEGORIZED
                    ? t('uncategorized')
                    : getCategoryName(cat.categoryKey, i18n.language);
                return (
                  <div
                    key={cat.categoryKey}
                    className={`cat-row ${isOpen ? 'open' : ''}`}
                  >
                    <button
                      className="cat-header"
                      onClick={() => toggleCategory(cat.categoryKey)}
                    >
                      <div className="cat-header-left">
                        <span className={`cat-chevron ${isOpen ? 'open' : ''}`}>›</span>
                        <span className="cat-name">{displayName}</span>
                      </div>
                      <div className="cat-header-right">
                        <span className="cat-cals">
                          {f(cat.totalCalories)} {t('kcal')}
                        </span>
                      </div>
                    </button>
                    {isOpen && (
                      <div className="cat-body">
                        <div className="cat-macros">
                          <span>{t('protein_short')}: {f(cat.totalProtein)}</span>
                          <span>{t('fat_short')}: {f(cat.totalFat)}</span>
                          <span>{t('carbs_short')}: {f(cat.totalCarbs)}</span>
                          <span>{f(cat.totalWeight)} {t('grams_unit')}</span>
                        </div>
                        <ul className="cat-ing-list">
                          {cat.ingredients.map((ing, i) => (
                            <li key={i} className="cat-ing-item">
                              <span className="cat-ing-name">{ing.name}</span>
                              <span className="cat-ing-meta">
                                {f(ing.weight)} {t('grams_unit')} · {f(ing.calories)} {t('kcal')}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          )}

          {periodMeals.length > 0 && (
            <div className="meals-list">
              {periodMeals.map((meal, index) => (
                <div
                  key={index}
                  className="meal-card"
                  onClick={() => openMealDetails(meal)}
                >
                  <img
                    src={mealImagesCache[meal.id] || errorPlateImg}
                    alt=""
                    className="meal-card-img"
                  />
                  <div className="meal-card-info">
                    <h3>{meal.name}</h3>
                    <p>{f(meal.calories)} {t('kcal')}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <nav className="main-bottom-nav">
          <div className="nav-icon-wrapper" onClick={() => navWithDir("/main")}>
            <svg viewBox="0 0 24 24" width="28" height="28" fill={getIconColor("/main")}>
              <path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z" />
            </svg>
          </div>
          <div className="nav-icon-wrapper" onClick={() => navWithDir("/stats")}>
            <svg viewBox="0 0 24 24" width="28" height="28" fill={getIconColor("/stats")}>
              <path d="M5 9.2h3V19H5zM10.6 5h2.8V19h-2.8zm5.6 8H19v6h-2.8z" />
            </svg>
          </div>
          <div className="nav-icon-wrapper" onClick={() => navWithDir("/history")}>
            <svg viewBox="0 0 24 24" width="28" height="28" fill={getIconColor("/history")}>
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z" />
            </svg>
          </div>
        </nav>

        {/* ОВЕРЛЕЙ ДЛЯ РЕДАГУВАННЯ СТРАВИ */}
        {showResult && selectedMeal && (
          <div className="result-overlay-full" onTouchStart={(e) => e.stopPropagation()} onTouchMove={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
            <div className="result-full-page">
              <header className="sheet-header">
                <div className="sheet-logo-center">
                  <span className="red-part">Calorie</span>Snap
                </div>
                <button
                  className="sheet-close"
                  onClick={() => setShowResult(false)}
                >
                  ×
                </button>
              </header>

              <div className="sheet-body">
                <div className="sheet-top-info">
                  <img
                    src={mealImageSrc || errorPlateImg}
                    alt=""
                    className="sheet-img"
                  />
                  <div className="sheet-main-stats">
                    <input
                      className="edit-name-input"
                      value={inputName}
                      onChange={(e) => setInputName(e.target.value)}
                    />
                    <h3 className="sheet-cals">
                      {f(selectedMeal.calories)} {t('kcal')}
                    </h3>
                    <p className="sheet-macros-line">
                      {t('weight')}: {f(selectedMeal.weight)} {t('grams_unit')} - {f(selectedMeal.calories)} {t('kcal')}<br/>{t('protein')}: {f(selectedMeal.protein)} {t('grams_unit')} - {t('fat')}: {f(selectedMeal.fat)} {t('grams_unit')} - {t('carbs')}: {f(selectedMeal.carbs)} {t('grams_unit')}
                    </p>
                  </div>
                </div>

                <div className="sheet-divider"></div>

                <div className="weight-editor">
                  <label>{t('exact_weight')}</label>
                  <div className="editor-row">
                    <input
                      type="number"
                      value={inputWeight}
                      onChange={(e) => setInputWeight(e.target.value)}
                    />
                    <button onClick={() => updateMealWeight(inputWeight)}>
                      {t('recalculate')}
                    </button>
                  </div>
                </div>

                <div className="ingredients-section">
                  <h4>{t('ingredients')}</h4>
                  {selectedMeal.ingredients?.map((ing, i) => (
                    <div key={i} className="ing-item">
                      <div className="ing-item-info">
                        <span className="ing-name">{ing.name}</span>
                        <div className="ing-details">
                          <p>
                            {t('weight')}: {f(ing.weight)} {t('grams_unit')} - {f(ing.cal)} {t('kcal')}
                          </p>
                          <p>
                            {t('protein')}: {f(ing.p)} {t('grams_unit')} - {t('fat')}: {f(ing.f)} {t('grams_unit')} - {t('carbs')}: {f(ing.c)} {t('grams_unit')}
                          </p>
                        </div>
                      </div>
                      <div className="ing-actions-col">
                        <button
                          className="remove-ing-btn"
                          onClick={() => removeIngredient(i)}
                        >
                          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                            <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="sheet-footer">
                <div className="action-buttons-row">
                  <button className="delete-meal-btn-v2" onClick={deleteMeal}>
                    {t('delete')}
                  </button>
                  <button className="save-btn-large" onClick={saveMeal}>
                    {t('save')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── Delete ingredient confirm popup ── */}
        {confirmDeleteIngIndex !== null && (
          <div
            className="analyzing-overlay"
            style={{ zIndex: 4100 }}
            onClick={() => setConfirmDeleteIngIndex(null)}
          >
            <div className="ing-edit-modal" onClick={(e) => e.stopPropagation()}>
              <h4>{t("delete_ingredient_confirm")}</h4>
              <div className="manual-entry-actions">
                <button className="manual-cancel-btn" onClick={() => setConfirmDeleteIngIndex(null)}>
                  {t("close")}
                </button>
                <button
                  className="delete-meal-btn-v2"
                  style={{ flex: 2 }}
                  onClick={() => doRemoveIngredient(confirmDeleteIngIndex)}
                >
                  {t("delete")}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
