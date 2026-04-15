import { initializeApp } from "firebase/app";
import { initializeAuth, indexedDBLocalPersistence } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyCmk3QQEmgMjtn1kpSqOBVXrcJmawtij_w",
  authDomain: "photo-calorie-f1a13.firebaseapp.com",
  projectId: "photo-calorie-f1a13",
  storageBucket: "photo-calorie-f1a13.firebasestorage.app",
  messagingSenderId: "732042817372",
  appId: "1:732042817372:web:650351b88c6a942bf39b99",
  measurementId: "G-WN8VQNBC7F"
};

const app = initializeApp(firebaseConfig);
export const auth = initializeAuth(app, { persistence: indexedDBLocalPersistence });

export const db = getFirestore(app);