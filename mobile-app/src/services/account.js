// Resolves Firebase Auth UID → 7-digit publicId, performs lazy migration of
// legacy users keyed by UID into the new users/{publicId} layout, and exposes
// a single async getter the rest of the app uses for Firestore paths.

import {
  doc, getDoc, getDocs, setDoc, deleteDoc,
  collection, runTransaction, writeBatch,
} from "firebase/firestore";
import { auth, db } from "../pages/firebase-config";

const PAD = 7;
const SUBCOLLECTIONS = ["meals", "products", "normHistory"];
const cacheKey = (uid) => `_cs_account_id_${uid}`;
// Server-managed fields that Firestore rules forbid client writes for. We
// strip these when copying a legacy users/{uid} doc into users/{publicId}
// — otherwise the create/update is rejected and migration leaves the user
// stuck with no migrated doc.
const FORBIDDEN_USER_KEYS = [
  "premium", "premiumPlan", "premiumExpiresAt",
  "photoLimit", "editLimit", "blocked",
];

let _currentAccountId = null;
let _currentFirebaseUid = null;
let _resolveInflight = null;

const fmt = (n) => String(n).padStart(PAD, "0");

function loadFromCache(uid) {
  try { return localStorage.getItem(cacheKey(uid)) || null; } catch { return null; }
}
function saveToCache(uid, publicId) {
  try { localStorage.setItem(cacheKey(uid), publicId); } catch { /* ignore */ }
}

async function readIndex(firebaseUid) {
  try {
    const snap = await getDoc(doc(db, "firebase_uid_index", firebaseUid));
    if (snap.exists()) return snap.data().publicId || null;
  } catch { /* ignore */ }
  return null;
}

async function allocate(firebaseUid) {
  const counterRef = doc(db, "counters", "users");
  const indexRef = doc(db, "firebase_uid_index", firebaseUid);
  return runTransaction(db, async (tx) => {
    const idxSnap = await tx.get(indexRef);
    if (idxSnap.exists() && idxSnap.data().publicId) return idxSnap.data().publicId;
    const counterSnap = await tx.get(counterRef);
    const nextSeq = (counterSnap.exists() ? Number(counterSnap.data().seq) || 0 : 0) + 1;
    const publicId = fmt(nextSeq);
    tx.set(counterRef, { seq: nextSeq }, { merge: true });
    tx.set(indexRef, { publicId, firebaseUid }, { merge: true });
    return publicId;
  });
}

async function copyAndDeleteSubcollection(oldUid, publicId, subName) {
  const oldRef = collection(db, "users", oldUid, subName);
  const snap = await getDocs(oldRef);
  if (snap.empty) return;
  const items = snap.docs.map((d) => ({ id: d.id, data: d.data() }));

  for (let i = 0; i < items.length; i += 400) {
    const slice = items.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const it of slice) {
      batch.set(doc(db, "users", publicId, subName, it.id), it.data);
    }
    await batch.commit();
  }
  for (let i = 0; i < items.length; i += 400) {
    const slice = items.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const it of slice) {
      batch.delete(doc(db, "users", oldUid, subName, it.id));
    }
    await batch.commit();
  }
}

// Idempotent: ensures users/{publicId} exists with at least firebaseUid and
// publicId, then migrates any leftover legacy users/{firebaseUid} doc and
// subcollections. Safe to call on every cold resolve — recovers from prior
// half-migrations where the index was written but the doc copy failed
// (e.g. legacy doc had `premium` and the rules denied the create).
async function ensureUserDoc(firebaseUid, publicId) {
  const newRef = doc(db, "users", publicId);
  // Minimal write first. setDoc(...{ merge: true }) is idempotent: creates
  // the doc if missing (with only firebaseUid+publicId — no forbidden keys,
  // passes the create rule), or merges these fields into an existing doc.
  // After this, all subsequent reads/writes on users/{publicId} satisfy the
  // firebaseUid-match rule.
  try {
    await setDoc(newRef, { firebaseUid, publicId }, { merge: true });
  } catch (e) {
    console.warn("[account] minimal user-doc write failed:", e);
  }

  const oldRef = doc(db, "users", firebaseUid);
  let oldSnap;
  try { oldSnap = await getDoc(oldRef); } catch { return; }
  if (!oldSnap.exists()) return;

  const safe = { ...oldSnap.data() };
  for (const k of FORBIDDEN_USER_KEYS) delete safe[k];
  safe.firebaseUid = firebaseUid;
  safe.publicId = publicId;
  try {
    await setDoc(newRef, safe, { merge: true });
  } catch (e) {
    console.warn("[account] legacy data copy failed:", e);
  }

  for (const sub of SUBCOLLECTIONS) {
    try { await copyAndDeleteSubcollection(firebaseUid, publicId, sub); }
    catch (e) { console.warn(`[account] subcoll ${sub} migration failed:`, e); }
  }

  try { await deleteDoc(oldRef); } catch { /* may already be gone */ }
}

async function doResolve(firebaseUser) {
  const firebaseUid = firebaseUser.uid;
  const cached = loadFromCache(firebaseUid);
  if (cached) {
    _currentAccountId = cached;
    _currentFirebaseUid = firebaseUid;
    // Background-verify the cache against Firestore index — no-op on hit.
    readIndex(firebaseUid).then((publicId) => {
      if (publicId && publicId !== cached) {
        saveToCache(firebaseUid, publicId);
        _currentAccountId = publicId;
      }
    }).catch(() => { /* ignore */ });
    return cached;
  }

  let publicId = await readIndex(firebaseUid);
  if (!publicId) {
    publicId = await allocate(firebaseUid);
  }
  // Always run on cold resolve. allocate() is idempotent (returns existing
  // publicId if the index was already written), and ensureUserDoc() recovers
  // any half-migrated state where the index pointed to a publicId but the
  // corresponding users/{publicId} doc was never written or only partially
  // populated. Cheap when there's nothing to do — one tiny write.
  await ensureUserDoc(firebaseUid, publicId);

  saveToCache(firebaseUid, publicId);
  _currentAccountId = publicId;
  _currentFirebaseUid = firebaseUid;
  return publicId;
}

export async function ensureAccount(firebaseUser) {
  if (!firebaseUser) return null;
  if (_currentFirebaseUid === firebaseUser.uid && _currentAccountId) {
    return _currentAccountId;
  }
  if (_resolveInflight) return _resolveInflight;
  _resolveInflight = doResolve(firebaseUser).finally(() => { _resolveInflight = null; });
  return _resolveInflight;
}

export async function getAccountId() {
  const u = auth.currentUser;
  if (!u) return null;
  if (_currentAccountId && _currentFirebaseUid === u.uid) return _currentAccountId;
  return ensureAccount(u);
}

export function clearAccountCache() {
  if (_currentFirebaseUid) {
    try { localStorage.removeItem(cacheKey(_currentFirebaseUid)); } catch { /* ignore */ }
  }
  _currentAccountId = null;
  _currentFirebaseUid = null;
  _resolveInflight = null;
}

// Resolves an arbitrary firebaseUid (e.g. one received via deep-link verify
// where auth.currentUser may not yet be the same user) to its publicId,
// allocating one if needed. Doesn't run ensureUserDoc — callers in this
// path (verify/reset bridges) only need the publicId to write a single
// field; the full doc bootstrap happens once auth.currentUser settles and
// ensureAccount() runs from the auth listener.
export async function accountIdForFirebaseUid(firebaseUid) {
  if (!firebaseUid) return null;
  const existing = await readIndex(firebaseUid);
  if (existing) return existing;
  return allocate(firebaseUid);
}
