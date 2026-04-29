import React, { useState, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { auth, db } from "./firebase-config";
import { useSwipeNavigation } from "../hooks/useSwipeNavigation";
import { useDailyQuota } from "../hooks/useDailyQuota";
import { useEditQuota } from "../hooks/useEditQuota";
import { learnIngredients, learnIngredient } from "../services/productService";
import { categorizeAndPatchMeal } from "../services/categoryService";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  writeBatch,
} from "firebase/firestore";
import { CapacitorHttp } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";
import "./main.css";
import errorPlateImg from "../assets/plate.png";
import customPenImg from "../assets/pencil.svg"; // Додано: шлях до вашого зображення

const PAGE_ORDER = ["/main", "/stats", "/history"];

const Icons = {
  Profile: () => (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
      <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
    </svg>
  ),
  Camera: () => (
    <svg viewBox="0 0 512 512" width="32" height="32" fill="currentColor">
      <path d="M149.1 64.8L138.7 96H64C28.7 96 0 124.7 0 160V416c0 35.3 28.7 64 64 64H448c35.3 0 64-28.7 64-64V160c0-35.3-28.7-64-64-64H373.3L362.9 64.8C356.4 45.2 338.1 32 317.4 32H194.6c-20.7 0-39 13.2-45.5 32.8zM256 192a96 96 0 1 1 0 192 96 96 0 1 1 0-192z" />
    </svg>
  ),
  Gallery: () => (
    <svg viewBox="0 0 512 512" width="32" height="32" fill="currentColor">
      <path d="M0 96C0 60.7 28.7 32 64 32H448c35.3 0 64 28.7 64 64V416c0 35.3-28.7 64-64 64H64c-35.3 0-64-28.7-64-64V96zM323.8 202.5c-4.5-6.6-11.9-10.5-19.8-10.5s-15.4 3.9-19.8 10.5l-87 127.6L170.7 297c-4.6-5.7-11.5-9-18.7-9s-14.2 3.3-18.7 9l-64 80c-5.8 7.2-6.9 17.1-2.9 25.4s12.4 13.6 21.6 13.6h96 32H424c8.9 0 17.1-4.9 21.2-12.8s3.6-17.4-1.4-24.7l-120-176zM112 192a48 48 0 1 0 0-96 48 48 0 1 0 0 96z" />
    </svg>
  ),
  Pen: () => (
    <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor">
      <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
    </svg>
  ),
};

export default function MainPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();

  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [serverError, setServerError] = useState(false);
  const [showResult, setShowResult] = useState(false);
  const [selectedMeal, setSelectedMeal] = useState(null);
  const [todayMeals, setTodayMeals] = useState([]);
  const [inputWeight, setInputWeight] = useState("");
  const [inputName, setInputName] = useState("");
  const [showManualEntry, setShowManualEntry] = useState(false);
  const [manualInput, setManualInput] = useState("");
  const [showDailyLimit, setShowDailyLimit] = useState(false);
  const [mealImageSrc, setMealImageSrc] = useState(null);
  const [mealImagesCache, setMealImagesCache] = useState({});
  const [fullscreenImage, setFullscreenImage] = useState(null);
  const [editingIngIndex, setEditingIngIndex] = useState(null);
  const [editingIngName, setEditingIngName] = useState("");
  const [editingIngKcal, setEditingIngKcal] = useState("");
  const [editingIngLoading, setEditingIngLoading] = useState(false);
  const [suggestionsAbove, setSuggestionsAbove] = useState(false);
  const [allIngredientNames, setAllIngredientNames] = useState([]);
  const [confirmDeleteIngIndex, setConfirmDeleteIngIndex] = useState(null);
  const ingInputRef = React.useRef(null);

  const { canTakePhoto, incrementQuota, userLimit } = useDailyQuota();
  const { canEdit, incrementEdit, editsLeft, editLimit } = useEditQuota();
  const [showEditLimit, setShowEditLimit] = useState(false);
  const analyzeAbortRef = React.useRef(null);

  const [dailyNorm, setDailyNorm] = useState({
    calories: 2000,
    proteins: 150,
    fats: 80,
    carbs: 300,
  });
  const [dailyTotal, setDailyTotal] = useState({
    calories: 0,
    proteins: 0,
    fats: 0,
    carbs: 0,
  });

  const f = (num) => Math.round(Number(num || 0) * 10) / 10;
  const getIconColor = (path) =>
    location.pathname === path ? "#dd1510" : "#666";
  const swipeHandlers = useSwipeNavigation(location.pathname, showResult);

  const navWithDir = (to) => {
    const curr = PAGE_ORDER.indexOf(location.pathname);
    const dest = PAGE_ORDER.indexOf(to);
    navigate(to, { state: { direction: dest > curr ? "left" : "right" } });
  };

  useEffect(() => {
    const setStatusBarStyle = async () => {
      try {
        await StatusBar.setStyle({ style: Style.Dark });
      } catch (err) {
        console.warn("StatusBar not supported", err);
      }
    };
    setStatusBarStyle();

    const unsubscribe = auth.onAuthStateChanged((user) => {
      if (user) fetchUserData(user);
      else navigate("/");
    });
    return () => unsubscribe();
  }, [navigate]);

  useEffect(() => {
    const incomingMeal = location.state?.newMeal;
    if (incomingMeal) {
      setSelectedMeal({
        ...incomingMeal,
        isNew: true,
        originalData: incomingMeal,
        id: Date.now().toString(),
      });
      setInputName(incomingMeal.name || t("new_dish"));
      setInputWeight((incomingMeal.weight || "").toString());
      setShowResult(true);
      window.history.replaceState({}, document.title);
    }
  }, []);

  const fetchTodayImages = async (todayMealsList) => {
    if (!todayMealsList.length) return;
    const results = await Promise.allSettled(
      todayMealsList.map((m) =>
        getDoc(doc(db, "meal_images", m.id)).then((d) => [
          m.id,
          d.exists() ? d.data().image : null,
        ])
      )
    );
    const cache = {};
    results.forEach((r) => {
      if (r.status === "fulfilled") {
        const [id, img] = r.value;
        cache[id] = img;
      }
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
      const allMeals = snapshot.docs.map((d) => ({ ...d.data(), id: d.id }));
      const todayFiltered = allMeals.filter(
        (m) => new Date(m.date).toDateString() === new Date().toDateString(),
      );
      setTodayMeals(todayFiltered);
      fetchTodayImages(todayFiltered);
      const ingSet = new Set();
      allMeals.forEach((m) => (m.ingredients || []).forEach((ing) => { if (ing.name) ingSet.add(ing.name); }));
      setAllIngredientNames([...ingSet].sort((a, b) => a.localeCompare(b)));
      const total = todayFiltered.reduce(
        (acc, m) => {
          acc.calories += Number(m.calories || 0);
          acc.proteins += Number(m.protein || 0);
          acc.fats += Number(m.fat || 0);
          acc.carbs += Number(m.carbs || 0);
          return acc;
        },
        { calories: 0, proteins: 0, fats: 0, carbs: 0 },
      );
      setDailyTotal(total);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const compressImage = (base64Str) =>
    new Promise((resolve) => {
      const img = new Image();
      img.src = base64Str;
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const MAX_W = 500;
        let w = img.width,
          h = img.height;
        if (w > MAX_W) {
          h *= MAX_W / w;
          w = MAX_W;
        }
        canvas.width = w;
        canvas.height = h;
        canvas.getContext("2d").drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.3));
      };
    });

  const processImage = async (rawBase64) => {
    incrementQuota();
    setAnalyzing(true);
    setShowResult(false);
    const controller = new AbortController();
    analyzeAbortRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort(), 90000);
    try {
      const compressed = await compressImage(rawBase64);

      const response = await fetch(`http://51.20.191.109:8010/api/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          image: compressed,
          language: localStorage.getItem("caloriesnap_lang") || "ru",
        }),
        signal: controller.signal,
      });

      const data = await response.json();
      if (response.ok) {
        // ... (далі твоя логіка normalizedData, вона правильна)
        const normalizedData = {
          ...data,
          name: data.dish_name || data.name || t("new_dish"),
          weight: Number(data.total_weight_g || data.weight || 0),
          calories: Number(data.calories || 0),
          protein: Number(data.protein || 0),
          fat: Number(data.fat || 0),
          carbs: Number(data.carbs || 0),
          ingredients: (data.ingredients || []).map((ing) => ({
            name: ing.name,
            // Перевіряємо всі можливі ключі для ваги
            weight: Number(ing.weight_g || ing.weight || ing.grams || 0),
            calories: Number(ing.calories || ing.cal || 0),
            protein: Number(ing.protein || ing.p || 0),
            fat: Number(ing.fat || ing.f || 0),
            carbs: Number(ing.carbs || ing.c || 0),
          })),
        };
        setSelectedMeal({
          ...normalizedData,
          image: compressed,
          id: Date.now().toString(),
          originalData: normalizedData,
          isNew: true,
        });
        setInputWeight(normalizedData.weight.toString());
        setInputName(normalizedData.name);
        setShowResult(true);
        learnIngredients(
          normalizedData.ingredients,
          localStorage.getItem("caloriesnap_lang") || "ru",
        );
      } else {
        setServerError(true);
      }
    } catch (e) {
      if (e?.name !== "AbortError") setServerError(true);
    } finally {
      clearTimeout(timeoutId);
      analyzeAbortRef.current = null;
      setAnalyzing(false);
    }
  };

  const cancelAnalysis = () => {
    if (analyzeAbortRef.current) analyzeAbortRef.current.abort();
    setAnalyzing(false);
  };

  const processText = async (textInput) => {
    setShowManualEntry(false);
    setAnalyzing(true);
    setShowResult(false);
    try {
      const response = await CapacitorHttp.post({
        url: `http://51.20.191.109:8010/api/analyze?t=${Date.now()}`,
        headers: { "Content-Type": "application/json" },
        data: {
          text: textInput,
          language: localStorage.getItem("caloriesnap_lang") || "ru",
        },
        connectTimeout: 90000,
        readTimeout: 90000,
      });
      if (response.status === 200) {
        const data = response.data;
        if (
          !data.ingredients ||
          data.ingredients.length === 0 ||
          data.name?.toLowerCase().includes("unknown") ||
          data.name?.toLowerCase().includes("неизвест")
        ) {
          throw new Error("Unrecognized dish");
        }
        setSelectedMeal({
          ...data,
          image: null,
          id: Date.now().toString(),
          originalData: data,
          isNew: true,
        });
        setInputWeight(data.weight.toString());
        setInputName(data.name || t("new_dish"));
        setShowResult(true);
        learnIngredients(
          data.ingredients,
          localStorage.getItem("caloriesnap_lang") || "ru",
        );
      } else {
        setServerError(true);
      }
    } catch {
      setServerError(true);
    } finally {
      setAnalyzing(false);
    }
  };

  const updateMealWeight = (newWeight) => {
    const baseData = selectedMeal.originalData || selectedMeal;
    if (!baseData || !baseData.weight) return;
    const targetWeight = parseFloat(newWeight);
    if (isNaN(targetWeight) || targetWeight <= 0) return;
    if (Math.abs(targetWeight - (selectedMeal.weight || 0)) < 0.01) return;
    // Pure local scaling — no AI call, so it does not consume the edit quota.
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
        cal: (ing.calories || ing.cal || 0) * factor,
        p: (ing.protein || ing.p || 0) * factor,
        f: (ing.fat || ing.f || 0) * factor,
        c: (ing.carbs || ing.c || 0) * factor,
        calories: (ing.calories || ing.cal || 0) * factor,
        protein: (ing.protein || ing.p || 0) * factor,
        fat: (ing.fat || ing.f || 0) * factor,
        carbs: (ing.carbs || ing.c || 0) * factor,
      })),
    }));
  };

  const removeIngredient = (indexToRemove) => {
    if (!selectedMeal || !selectedMeal.ingredients) return;
    setConfirmDeleteIngIndex(indexToRemove);
  };

  const doRemoveIngredient = (indexToRemove) => {
    if (!canEdit()) {
      setConfirmDeleteIngIndex(null);
      setShowEditLimit(true);
      return;
    }
    incrementEdit();
    const removedIng = selectedMeal.ingredients[indexToRemove];
    const updatedIngredients = selectedMeal.ingredients.filter(
      (_, idx) => idx !== indexToRemove,
    );
    const ingCal = removedIng.calories || removedIng.cal || 0;
    const ingPro = removedIng.protein || removedIng.p || 0;
    const ingFat = removedIng.fat || removedIng.f || 0;
    const ingCarb = removedIng.carbs || removedIng.c || 0;
    const newWeight = Math.max(0, selectedMeal.weight - (removedIng.weight || 0));
    const newCals = Math.max(0, selectedMeal.calories - ingCal);
    const newPro = Math.max(0, selectedMeal.protein - ingPro);
    const newFat = Math.max(0, selectedMeal.fat - ingFat);
    const newCarbs = Math.max(0, selectedMeal.carbs - ingCarb);
    setSelectedMeal({
      ...selectedMeal,
      weight: newWeight, calories: newCals, protein: newPro, fat: newFat, carbs: newCarbs,
      ingredients: updatedIngredients,
      originalData: { ...selectedMeal.originalData, weight: newWeight, calories: newCals, protein: newPro, fat: newFat, carbs: newCarbs, ingredients: updatedIngredients },
    });
    setInputWeight(f(newWeight).toString());
    setConfirmDeleteIngIndex(null);
  };

  const openIngredientEdit = (index) => {
    const ing = selectedMeal.ingredients[index];
    setEditingIngIndex(index);
    setEditingIngName(ing.name);
    setEditingIngKcal(String(f(ing.weight || 0)));
    setSuggestionsAbove(false);
  };

  const closeIngredientEdit = () => {
    const ing = selectedMeal.ingredients[editingIngIndex];
    if (!ing.name && !editingIngName.trim()) {
      const updated = selectedMeal.ingredients.filter((_, i) => i !== editingIngIndex);
      setSelectedMeal((prev) => ({
        ...prev,
        ingredients: updated,
        originalData: { ...prev.originalData, ingredients: updated },
      }));
    }
    setEditingIngIndex(null);
  };

  const addNewIngredient = () => {
    const newIng = { name: '', weight: 0, calories: 0, cal: 0, protein: 0, p: 0, fat: 0, f: 0, carbs: 0, c: 0 };
    const updated = [...(selectedMeal.ingredients || []), newIng];
    setSelectedMeal((prev) => ({
      ...prev,
      ingredients: updated,
      originalData: { ...prev.originalData, ingredients: updated },
    }));
    setEditingIngIndex(updated.length - 1);
    setEditingIngName('');
    setEditingIngKcal('0');
    setSuggestionsAbove(false);
  };

  const saveIngredientManually = () => {
    const newKcal = parseFloat(editingIngKcal);
    if (isNaN(newKcal) || newKcal < 0) return;
    const updatedIngredients = [...selectedMeal.ingredients];
    const ing = updatedIngredients[editingIngIndex];
    const oldKcal = ing.calories || ing.cal || 0;
    updatedIngredients[editingIngIndex] = { ...ing, name: editingIngName, calories: newKcal, cal: newKcal };
    const kcalDiff = newKcal - oldKcal;
    const newTotalCals = Math.max(0, selectedMeal.calories + kcalDiff);
    setSelectedMeal((prev) => ({
      ...prev,
      calories: newTotalCals,
      ingredients: updatedIngredients,
      originalData: { ...prev.originalData, calories: newTotalCals, ingredients: updatedIngredients },
    }));
    setEditingIngIndex(null);
  };

  const confirmIngredientRename = async () => {
    const ing = selectedMeal.ingredients[editingIngIndex];
    const editedWeight = parseFloat(editingIngKcal) || 0;
    const oldName = (ing.name || "").trim();
    const newName = editingIngName.trim();
    const nameChanged = oldName.toLowerCase() !== newName.toLowerCase();

    // Only grams changed (or nothing changed) → scale macros locally, no AI call, no edit quota.
    if (!nameChanged) {
      const oldWeight = Number(ing.weight) || 0;
      const ratio = oldWeight > 0 ? editedWeight / oldWeight : 0;
      const oldCal = ing.calories || ing.cal || 0;
      const oldPro = ing.protein || ing.p || 0;
      const oldFat = ing.fat || ing.f || 0;
      const oldCarbs = ing.carbs || ing.c || 0;
      const updatedIngredients = [...selectedMeal.ingredients];
      updatedIngredients[editingIngIndex] = {
        ...ing,
        name: newName,
        weight: editedWeight,
        calories: oldCal * ratio,
        cal: oldCal * ratio,
        protein: oldPro * ratio,
        p: oldPro * ratio,
        fat: oldFat * ratio,
        f: oldFat * ratio,
        carbs: oldCarbs * ratio,
        c: oldCarbs * ratio,
      };
      const newCals = updatedIngredients.reduce((s, i) => s + (i.calories || i.cal || 0), 0);
      const newPro = updatedIngredients.reduce((s, i) => s + (i.protein || i.p || 0), 0);
      const newFat = updatedIngredients.reduce((s, i) => s + (i.fat || i.f || 0), 0);
      const newCarbs = updatedIngredients.reduce((s, i) => s + (i.carbs || i.c || 0), 0);
      const newWeight = updatedIngredients.reduce((s, i) => s + (i.weight || 0), 0);
      setSelectedMeal((prev) => ({
        ...prev,
        calories: newCals,
        protein: newPro,
        fat: newFat,
        carbs: newCarbs,
        weight: newWeight,
        ingredients: updatedIngredients,
        originalData: {
          ...prev.originalData,
          calories: newCals,
          protein: newPro,
          fat: newFat,
          carbs: newCarbs,
          weight: newWeight,
          ingredients: updatedIngredients,
        },
      }));
      setInputWeight(f(newWeight).toString());
      setEditingIngIndex(null);
      return;
    }

    if (!canEdit()) {
      setEditingIngIndex(null);
      setShowEditLimit(true);
      return;
    }
    const lang = localStorage.getItem("caloriesnap_lang") || "ru";
    setEditingIngLoading(true);
    await incrementEdit();
    try {
      const response = await CapacitorHttp.post({
        url: `http://51.20.191.109:8010/api/analyze?t=${Date.now()}`,
        headers: { "Content-Type": "application/json" },
        data: { text: `${editingIngName}, ${editedWeight}г`, language: lang },
        connectTimeout: 90000,
        readTimeout: 90000,
      });
      if (response.status === 200) {
        const data = response.data;
        const updatedIngredients = [...selectedMeal.ingredients];
        updatedIngredients[editingIngIndex] = {
          ...ing,
          name: editingIngName,
          weight: editedWeight,
          calories: Number(data.calories || 0),
          cal: Number(data.calories || 0),
          protein: Number(data.protein || 0),
          p: Number(data.protein || 0),
          fat: Number(data.fat || 0),
          f: Number(data.fat || 0),
          carbs: Number(data.carbs || 0),
          c: Number(data.carbs || 0),
        };
        learnIngredient(
          {
            name: editingIngName,
            weight: editedWeight,
            calories: Number(data.calories || 0),
            protein: Number(data.protein || 0),
            fat: Number(data.fat || 0),
            carbs: Number(data.carbs || 0),
          },
          lang,
        );
        const newCals = updatedIngredients.reduce((s, i) => s + (i.calories || i.cal || 0), 0);
        const newPro = updatedIngredients.reduce((s, i) => s + (i.protein || i.p || 0), 0);
        const newFat = updatedIngredients.reduce((s, i) => s + (i.fat || i.f || 0), 0);
        const newCarbs = updatedIngredients.reduce((s, i) => s + (i.carbs || i.c || 0), 0);
        const newWeight = updatedIngredients.reduce((s, i) => s + (i.weight || 0), 0);
        setSelectedMeal((prev) => ({
          ...prev,
          calories: newCals,
          protein: newPro,
          fat: newFat,
          carbs: newCarbs,
          weight: newWeight,
          ingredients: updatedIngredients,
          originalData: {
            ...prev.originalData,
            calories: newCals,
            protein: newPro,
            fat: newFat,
            carbs: newCarbs,
            weight: newWeight,
            ingredients: updatedIngredients,
          },
        }));
        setInputWeight(f(newWeight).toString());
        setEditingIngIndex(null);
      }
    } catch (e) {
      console.error("Ingredient rename error:", e);
    } finally {
      setEditingIngLoading(false);
    }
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
            // Беремо дані звідти, де вони є
            cal: f(ing.calories || ing.cal),
            p: f(ing.protein || ing.p),
            f: f(ing.fat || ing.f),
            c: f(ing.carbs || ing.c),
            ...(ing.categoryKey ? { categoryKey: ing.categoryKey } : {}),
            ...(ing.ingredientKey ? { ingredientKey: ing.ingredientKey } : {}),
          })) || [],
      };

      const batch = writeBatch(db);
      batch.set(doc(db, "users", user.uid, "meals", mealId), mealData);

      const imageToSave = selectedMeal.image || mealImageSrc;
      if (imageToSave) {
        batch.set(doc(db, "meal_images", mealId), {
          userId: user.uid,
          image: imageToSave,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        });
      }

      await batch.commit();
      // Cache image locally so the meal card renders it immediately after refresh
      if (imageToSave) {
        setMealImagesCache((prev) => ({ ...prev, [mealId]: imageToSave }));
      }
      // Fire-and-forget: enrich saved meal with category/ingredient keys.
      const lang = localStorage.getItem("caloriesnap_lang") || "ru";
      categorizeAndPatchMeal(user.uid, mealId, mealData.ingredients, lang).catch(
        (e) => console.warn("categorizeAndPatchMeal failed", e)
      );
      await fetchUserData(user);
      setShowResult(false);
    } catch {
      alert(t("save_error"));
    }
  };

  const deleteMeal = async () => {
    if (!selectedMeal || selectedMeal.isNew) return;
    if (!window.confirm(t("delete_confirm"))) return;
    try {
      const user = auth.currentUser;
      await deleteDoc(doc(db, "users", user.uid, "meals", selectedMeal.id));
      await fetchUserData(user);
      setShowResult(false);
    } catch {
      alert(t("delete_error"));
    }
  };

  const handlePhotoUpload = (capture) => {
    if (!canTakePhoto()) {
      setShowDailyLimit(true);
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    if (capture) input.capture = "environment";
    input.onchange = (e) => {
      const file = e.target.files[0];
      if (file) {
        const reader = new FileReader();
        reader.onloadend = () => processImage(reader.result);
        reader.readAsDataURL(file);
      }
    };
    input.click();
  };

  const calcPercent = (curr, max) =>
    max <= 0 ? 0 : Math.min((curr / max) * 100, 100);

  if (loading)
    return (
      <div className="page loading-screen">
        <h2>CalorieSnap...</h2>
      </div>
    );

  return (
    <div className="main-page" {...(showResult ? {} : swipeHandlers)}>
      <div className="main-phone scroll-container">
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

        <main className="main-content">
          <section className="daily-norm-card">
            <h2 className="norm-title">
              {t("daily_norm")}: {f(dailyNorm.calories)} {t("kcal")}
            </h2>
            <div
              className={`progress-group ${dailyTotal.calories > dailyNorm.calories ? "is-over" : ""}`}
            >
              <div className="macro-info">
                <span>{t("calories")}</span>
                <span>
                  {f(dailyTotal.calories)} / {f(dailyNorm.calories)} {t("kcal")}
                </span>
              </div>
              <div className="progress-bg">
                <div
                  className="progress-fill cal-fill"
                  style={{
                    width: `${calcPercent(dailyTotal.calories, dailyNorm.calories)}%`,
                  }}
                ></div>
              </div>
            </div>
            <div
              className={`progress-group ${dailyTotal.proteins > dailyNorm.proteins ? "is-over" : ""}`}
            >
              <div className="macro-info">
                <span>{t("protein")}:</span>
                <span>
                  {f(dailyTotal.proteins)} / {f(dailyNorm.proteins)}{" "}
                  {t("grams_unit")}
                </span>
              </div>
              <div className="progress-bg">
                <div
                  className="progress-fill pro-fill"
                  style={{
                    width: `${calcPercent(dailyTotal.proteins, dailyNorm.proteins)}%`,
                  }}
                ></div>
              </div>
            </div>
            <div
              className={`progress-group ${dailyTotal.fats > dailyNorm.fats ? "is-over" : ""}`}
            >
              <div className="macro-info">
                <span>{t("fat")}:</span>
                <span>
                  {f(dailyTotal.fats)} / {f(dailyNorm.fats)} {t("grams_unit")}
                </span>
              </div>
              <div className="progress-bg">
                <div
                  className="progress-fill fat-fill"
                  style={{
                    width: `${calcPercent(dailyTotal.fats, dailyNorm.fats)}%`,
                  }}
                ></div>
              </div>
            </div>
            <div
              className={`progress-group ${dailyTotal.carbs > dailyNorm.carbs ? "is-over" : ""}`}
            >
              <div className="macro-info">
                <span>{t("carbs")}:</span>
                <span>
                  {f(dailyTotal.carbs)} / {f(dailyNorm.carbs)} {t("grams_unit")}
                </span>
              </div>
              <div className="progress-bg">
                <div
                  className="progress-fill carb-fill"
                  style={{
                    width: `${calcPercent(dailyTotal.carbs, dailyNorm.carbs)}%`,
                  }}
                ></div>
              </div>
            </div>
          </section>

          <section className="meals-list">
            {todayMeals.map((meal) => (
              <div
                key={meal.id}
                className="meal-card"
                onClick={async () => {
                  setSelectedMeal({
                    ...meal,
                    isNew: false,
                    originalData: meal,
                  });
                  setInputName(meal.name);
                  setInputWeight(meal.weight);
                  // Use cached image for instant display; undefined means not yet fetched
                  const cachedImg = meal.id in mealImagesCache ? mealImagesCache[meal.id] : undefined;
                  setMealImageSrc(cachedImg ?? null);
                  setShowResult(true);
                  // Only fetch from Firestore if not already in cache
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
                }}
              >
                <img
                  src={mealImagesCache[meal.id] || errorPlateImg}
                  alt=""
                  className="meal-card-img"
                />
                <div className="meal-card-info">
                  <h3>{meal.name}</h3>
                  <p>
                    {f(meal.calories)} {t("kcal")}
                  </p>
                </div>
              </div>
            ))}
          </section>
        </main>

        <div className="fab-container">
          <button
            className="fab-btn pen"
            onClick={() => {
              if (!canTakePhoto()) {
                setShowDailyLimit(true);
                return;
              }
              navigate("/manual-entry");
            }}
          >
            <img src={customPenImg} alt="Pen" />
          </button>
          <button
            className="fab-btn camera"
            onClick={() => handlePhotoUpload(true)}
          >
            <Icons.Camera />
          </button>
          <button
            className="fab-btn gallery"
            onClick={() => handlePhotoUpload(false)}
          >
            <Icons.Gallery />
          </button>
        </div>

        <nav className="main-bottom-nav">
          <div className="nav-icon-wrapper" onClick={() => navWithDir("/main")}>
            <svg
              viewBox="0 0 24 24"
              width="28"
              height="28"
              fill={getIconColor("/main")}
            >
              <path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z" />
            </svg>
          </div>
          <div
            className="nav-icon-wrapper"
            onClick={() => navWithDir("/stats")}
          >
            <svg
              viewBox="0 0 24 24"
              width="28"
              height="28"
              fill={getIconColor("/stats")}
            >
              <path d="M5 9.2h3V19H5zM10.6 5h2.8V19h-2.8zm5.6 8H19v6h-2.8z" />
            </svg>
          </div>
          <div
            className="nav-icon-wrapper"
            onClick={() => navWithDir("/history")}
          >
            <svg
              viewBox="0 0 24 24"
              width="28"
              height="28"
              fill={getIconColor("/history")}
            >
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z" />
            </svg>
          </div>
        </nav>

        {/* ── Analyzing spinner ── */}
        {analyzing && (
          <div className="analyzing-overlay">
            <div className="loading-spinner"></div>
            <h2 className="analyzing-text">{t("analyzing")}</h2>
            <button className="analyzing-cancel-btn" onClick={cancelAnalysis}>
              {t("close")}
            </button>
          </div>
        )}

        {/* ── Unrecognized dish error modal ── */}
        {serverError && (
          <div
            className="analyzing-overlay"
            onClick={() => setServerError(false)}
          >
            <div
              className="error-modal-card"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="error-modal-logo">
                <span style={{ color: "var(--text-primary)" }}>Calorie</span>
                <span style={{ color: "#dd1510" }}>Snap</span>
              </div>
              <div className="error-circle-illustration">
                <img
                  src={errorPlateImg}
                  alt="Не знайдено"
                  className="error-stub-image"
                />
              </div>
              <h3 className="error-modal-title">{t("unrecognized_dish")}</h3>
              <button
                className="error-ok-btn"
                onClick={() => setServerError(false)}
              >
                {t("ok")}
              </button>
            </div>
          </div>
        )}

        {/* ── Daily photo limit modal ── */}
        {showDailyLimit && (
          <div
            className="analyzing-overlay"
            onClick={() => setShowDailyLimit(false)}
          >
            <div
              className="error-modal-card"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="error-modal-logo">
                <span style={{ color: "var(--text-primary)" }}>Calorie</span>
                <span style={{ color: "#dd1510" }}>Snap</span>
              </div>
              <div className="error-circle-illustration">
                <svg viewBox="0 0 96 96" width="96" height="96" fill="none">
                  <circle
                    cx="48"
                    cy="48"
                    r="46"
                    stroke="#dd1510"
                    strokeWidth="2.5"
                    fill="#1c1c1e"
                  />
                  <text
                    x="48"
                    y="56"
                    textAnchor="middle"
                    fontSize="36"
                    fill="#dd1510"
                    fontWeight="bold"
                  >
                    {userLimit}
                  </text>
                  <path
                    d="M30 70 Q48 60 66 70"
                    stroke="#555"
                    strokeWidth="2"
                    strokeLinecap="round"
                    fill="none"
                  />
                </svg>
              </div>
              <h3 className="error-modal-title">{t("daily_limit_reached", { limit: userLimit })}</h3>
              <button
                className="error-ok-btn"
                onClick={() => setShowDailyLimit(false)}
              >
                {t("ok")}
              </button>
            </div>
          </div>
        )}

        {/* ── Edit limit reached modal ── */}
        {showEditLimit && (
          <div
            className="analyzing-overlay"
            style={{ zIndex: 4200 }}
            onClick={() => setShowEditLimit(false)}
          >
            <div
              className="error-modal-card"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="error-modal-logo">
                <span style={{ color: "var(--text-primary)" }}>Calorie</span>
                <span style={{ color: "#dd1510" }}>Snap</span>
              </div>
              <div className="error-circle-illustration">
                <svg viewBox="0 0 96 96" width="96" height="96" fill="none">
                  <circle cx="48" cy="48" r="46" stroke="#dd1510" strokeWidth="2.5" fill="#1c1c1e" />
                  <text x="48" y="56" textAnchor="middle" fontSize="36" fill="#dd1510" fontWeight="bold">
                    {editLimit}
                  </text>
                </svg>
              </div>
              <h3 className="error-modal-title">
                {t("edit_limit_reached", { limit: editLimit })}
              </h3>
              <button
                className="error-ok-btn"
                onClick={() => setShowEditLimit(false)}
              >
                {t("ok")}
              </button>
            </div>
          </div>
        )}

        {/* ── Manual text entry modal ── */}
        {showManualEntry && (
          <div
            className="analyzing-overlay"
            onClick={() => setShowManualEntry(false)}
          >
            <div
              className="manual-entry-card"
              onClick={(e) => e.stopPropagation()}
            >
              <p className="manual-entry-label">{t("manual_entry_hint")}</p>
              <textarea
                className="manual-entry-textarea"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                rows={5}
                autoFocus
              />
              <div className="manual-entry-actions">
                <button
                  className="manual-cancel-btn"
                  onClick={() => setShowManualEntry(false)}
                >
                  {t("close")}
                </button>
                <button
                  className="manual-submit-btn"
                  onClick={() => processText(manualInput)}
                  disabled={!manualInput.trim()}
                >
                  {t("analyze")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Meal detail overlay ── */}
        {showResult && selectedMeal && (
          <div
            className="result-overlay-full"
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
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
                  {(selectedMeal.isNew ? selectedMeal.image : mealImageSrc) ? (
                    <img
                      src={selectedMeal.isNew ? selectedMeal.image : mealImageSrc}
                      alt=""
                      className="sheet-img"
                      style={{ cursor: "zoom-in" }}
                      onClick={() => setFullscreenImage(selectedMeal.isNew ? selectedMeal.image : mealImageSrc)}
                    />
                  ) : (
                    <img
                      src={errorPlateImg}
                      alt="No photo"
                      className="sheet-img"
                    />
                  )}
                  <div className="sheet-main-stats">
                    <input
                      className="edit-name-input"
                      value={inputName}
                      onChange={(e) => setInputName(e.target.value)}
                    />
                    <h3 className="sheet-cals">
                      {f(selectedMeal.calories)} {t("kcal")}
                    </h3>
                    <p className="sheet-macros-line">
                      {t("weight")}: {f(selectedMeal.weight)} {t("grams_unit")}{" "}
                      - {f(selectedMeal.calories)} {t("kcal")}
                      <br />
                      {t("protein")}: {f(selectedMeal.protein)}{" "}
                      {t("grams_unit")} - {t("fat")}: {f(selectedMeal.fat)}{" "}
                      {t("grams_unit")} - {t("carbs")}: {f(selectedMeal.carbs)}{" "}
                      {t("grams_unit")}
                    </p>
                  </div>
                </div>

                <div className="sheet-divider"></div>

                <div className="weight-editor">
                  <label>{t("exact_weight")}</label>
                  <div className="editor-row">
                    <input
                      type="number"
                      value={inputWeight}
                      onChange={(e) => setInputWeight(e.target.value)}
                    />
                    <button onClick={() => updateMealWeight(inputWeight)}>
                      {t("recalculate")}
                    </button>
                  </div>
                </div>

                <div className="ingredients-section">
                  <h4>{t("ingredients")}</h4>
                  {selectedMeal.ingredients?.map((ing, i) => (
                    <div key={i} className="ing-item">
                      <div className="ing-item-info">
                        <span className="ing-name">{ing.name}</span>
                        <div className="ing-details">
                          <p>
                            {t("weight")}: {f(ing.weight)} {t("grams_unit")} -{" "}
                            {f(ing.calories || ing.cal)} {t("kcal")}
                          </p>
                          <p>
                            {t("protein")}: {f(ing.protein || ing.p)}{" "}
                            {t("grams_unit")} - {t("fat")}:{" "}
                            {f(ing.fat || ing.f)} {t("grams_unit")} -{" "}
                            {t("carbs")}: {f(ing.carbs || ing.c)}{" "}
                            {t("grams_unit")}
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
                        <div className="ing-action-divider" />
                        <button
                          className="edit-ing-btn"
                          onClick={() => openIngredientEdit(i)}
                        >
                          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                            <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  ))}
                  <button className="me-add-ingredient-btn" style={{ marginTop: '8px' }} onClick={addNewIngredient}>
                    + {t("add_ingredient")}
                  </button>
                </div>
              </div>

              <div className="sheet-footer">
                <div className="edits-left-badge">
                  {t("edits_left", { left: editsLeft, limit: editLimit })}
                </div>
                <div className="action-buttons-row">
                  {!selectedMeal.isNew && (
                    <button className="delete-meal-btn-v2" onClick={deleteMeal}>
                      {t("delete")}
                    </button>
                  )}
                  <button className="save-btn-large" onClick={saveMeal}>
                    {t("save")}
                  </button>
                </div>
              </div>

            </div>
          </div>
        )}

        {/* ── Ingredient edit popup (fixed, above everything) ── */}
        {editingIngIndex !== null && (
          <div
            className="analyzing-overlay"
            style={{ zIndex: 4000, paddingBottom: '50vh' }}
            onClick={() => !editingIngLoading && closeIngredientEdit()}
          >
            <div className="ing-edit-modal" onClick={(e) => e.stopPropagation()}>
              <h4>{t("edit_ingredient")}</h4>
              <div className="me-ingredient-row">
                <div className="ing-search-wrapper me-ing-name">
                  <input
                    ref={ingInputRef}
                    className="me-text-input"
                    value={editingIngName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditingIngName(val);
                      if (ingInputRef.current) {
                        const rect = ingInputRef.current.getBoundingClientRect();
                        setSuggestionsAbove(rect.bottom + 165 > window.innerHeight);
                      }
                    }}
                    autoFocus
                    placeholder={t('ingredient_name_label')}
                  />
                  {(() => {
                    const sugg = editingIngName.trim().length > 0
                      ? allIngredientNames.filter((n) =>
                          n.toLowerCase().includes(editingIngName.toLowerCase()) &&
                          n.toLowerCase() !== editingIngName.toLowerCase()
                        ).slice(0, 6)
                      : [];
                    return sugg.length > 0 ? (
                      <div className={`ing-search-suggestions${suggestionsAbove ? " above" : ""}`}>
                        {sugg.map((name) => (
                          <div
                            key={name}
                            className="ing-suggestion-item"
                            onMouseDown={(e) => { e.preventDefault(); setEditingIngName(name); }}
                          >
                            {name}
                          </div>
                        ))}
                      </div>
                    ) : null;
                  })()}
                </div>
                <input
                  type="number"
                  className="me-text-input me-ing-grams"
                  value={editingIngKcal}
                  onChange={(e) => setEditingIngKcal(e.target.value)}
                  min="0"
                  placeholder={t('ingredient_grams_label')}
                />
              </div>
              {editingIngLoading ? (
                <div className="ing-edit-loading">
                  <div className="loading-spinner"></div>
                </div>
              ) : (
                <div className="manual-entry-actions">
                  <button className="manual-cancel-btn" onClick={closeIngredientEdit}>
                    {t("close")}
                  </button>
                  <button
                    className="manual-submit-btn"
                    onClick={confirmIngredientRename}
                    disabled={!editingIngName.trim()}
                  >
                    {t("apply")}
                  </button>
                </div>
              )}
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
                  className="ing-delete-confirm-btn"
                  onClick={() => doRemoveIngredient(confirmDeleteIngIndex)}
                >
                  {t("delete")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Fullscreen photo popup ── */}
        {fullscreenImage && (
          <div className="photo-fullscreen-overlay" onClick={() => setFullscreenImage(null)}>
            <button className="photo-fullscreen-close" onClick={() => setFullscreenImage(null)}>×</button>
            <img
              src={fullscreenImage}
              alt=""
              className="photo-fullscreen-img"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        )}
      </div>
    </div>
  );
}
