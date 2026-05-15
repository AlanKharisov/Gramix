// One-off backfill: set users/{publicId}.photoLimit = 10 wherever it's missing
// or < 10. Idempotent — re-running scans but writes nothing on second pass.
//
// Run from mobile-app/functions/ with Application Default Credentials set
// (gcloud auth application-default login):
//   node scripts/backfill-photo-limit.js

const admin = require('firebase-admin');

admin.initializeApp({ projectId: 'photo-calorie-f1a13' });
const db = admin.firestore();

(async () => {
    const PAGE = 400;
    let scanned = 0;
    let updated = 0;
    let lastDoc = null;

    while (true) {
        let q = db.collection('users').orderBy('__name__').limit(PAGE);
        if (lastDoc) q = q.startAfter(lastDoc);
        const snap = await q.get();
        if (snap.empty) break;

        const batch = db.batch();
        let writes = 0;
        for (const docSnap of snap.docs) {
            scanned++;
            const current = Number(docSnap.data().photoLimit || 0);
            if (current >= 10) continue;
            batch.set(docSnap.ref, { photoLimit: 10 }, { merge: true });
            writes++;
        }
        if (writes > 0) {
            await batch.commit();
            updated += writes;
        }
        lastDoc = snap.docs[snap.docs.length - 1];
        if (snap.size < PAGE) break;
    }

    console.log(JSON.stringify({ scanned, updated }));
    process.exit(0);
})().catch((e) => {
    console.error(e);
    process.exit(1);
});
