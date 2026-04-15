const functions = require('firebase-functions');
const admin = require('firebase-admin');
admin.initializeApp();

const db = admin.firestore();

// Ця функція спрацьовує АВТОМАТИЧНО, коли юзер видаляється з Firebase Auth
exports.onUserDelete = functions.auth.user().onDelete(async (user) => {
    const uid = user.uid;
    const userRef = db.collection('users').doc(uid);

    try {
        // 1. Читаємо профіль і прийоми їжі
        const userDoc = await userRef.get();
        const mealsSnapshot = await userRef.collection('meals').get();

        // 2. Архівуємо профіль (з позначкою 30-денного видалення)
        const scheduledDeletion = new Date();
        scheduledDeletion.setDate(scheduledDeletion.getDate() + 30);

        const profileData = userDoc.exists ? userDoc.data() : {};
        await db.collection('archived_users').doc(uid).set({
            ...profileData,
            email: user.email,
            archivedAt: admin.firestore.FieldValue.serverTimestamp(),
            scheduledDeletionAt: scheduledDeletion,
        });

        // 3. Архівуємо прийоми їжі
        const batch = db.batch();
        mealsSnapshot.forEach((mealDoc) => {
            const archiveMealRef = db
                .collection('archived_users')
                .doc(uid)
                .collection('meals')
                .doc(mealDoc.id);
            batch.set(archiveMealRef, mealDoc.data());
        });
        await batch.commit();

        console.log(`[Success] User ${uid} archived. Scheduled deletion: ${scheduledDeletion.toISOString()}`);

        // 4. Видаляємо дані юзера з основної колекції
        const deleteBatch = db.batch();
        mealsSnapshot.forEach((mealDoc) => {
            deleteBatch.delete(mealDoc.ref);
        });
        await deleteBatch.commit();
        await userRef.delete();

        console.log(`[Success] Live data for ${uid} deleted.`);
    } catch (error) {
        console.error(`[Error] Failed to process deletion for ${uid}:`, error);
    }
});

// Щоденна задача: видаляє архіви, яким виповнилось 30 днів
exports.purgeExpiredArchives = functions.pubsub
    .schedule('every 24 hours')
    .onRun(async () => {
        const now = new Date();
        const expiredSnap = await db
            .collection('archived_users')
            .where('scheduledDeletionAt', '<=', now)
            .get();

        for (const archiveDoc of expiredSnap.docs) {
            const uid = archiveDoc.id;
            try {
                // Видаляємо підколекцію meals
                const mealsSnap = await db
                    .collection('archived_users')
                    .doc(uid)
                    .collection('meals')
                    .get();

                const batch = db.batch();
                mealsSnap.forEach((m) => batch.delete(m.ref));
                await batch.commit();

                // Видаляємо сам архівний документ
                await archiveDoc.ref.delete();
                console.log(`[Purge] Permanently deleted archive for ${uid}`);
            } catch (err) {
                console.error(`[Purge Error] Failed for ${uid}:`, err);
            }
        }
    });
