/* eslint-disable no-console */
// One-shot backfill: for every users/{publicId} doc, count its meals
// subcollection and write users/{publicId}.mealsCount.
//
// Prereq:
//   1) `npm i firebase-admin` (one-time, in this scripts folder or root)
//   2) Generate a service account key in Firebase Console:
//      Project settings → Service accounts → Generate new private key
//   3) Save it as ./service-account.json (NOT committed to git).
//
// Run:
//   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json node scripts/backfill-meals-count.js
//
// Re-runnable: only writes when the new count differs from the existing field.

const admin = require('firebase-admin');

if (!admin.apps.length) admin.initializeApp();
const db = admin.firestore();

async function run() {
  const snap = await db.collection('users').get();
  console.log(`Scanning ${snap.size} users…`);

  let touched = 0;
  let unchanged = 0;
  for (const userDoc of snap.docs) {
    const publicId = userDoc.id;
    const existing = Number(userDoc.data().mealsCount ?? -1);

    const countSnap = await db.collection('users').doc(publicId).collection('meals').count().get();
    const actual = countSnap.data().count;

    if (existing === actual) {
      unchanged++;
      continue;
    }
    await userDoc.ref.update({ mealsCount: actual });
    touched++;
    console.log(`  users/${publicId}: ${existing < 0 ? '∅' : existing} → ${actual}`);
  }

  console.log(`\nDone. Updated ${touched}, unchanged ${unchanged}.`);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
