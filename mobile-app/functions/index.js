const functions = require('firebase-functions');
const admin = require('firebase-admin');
admin.initializeApp();

const db = admin.firestore();

// ─── Telegram bot wiring ───────────────────────────────────────────────────
// Create mobile-app/functions/.env (gitignored) with:
//   TELEGRAM_TOKEN=123456:abc...
//   TELEGRAM_CHAT_ID=-1001234567890
//   TELEGRAM_ADMIN_IDS=111111111,222222222
// Then `firebase deploy --only functions` picks them up automatically.
// After deploy, register the webhook once (URL is printed in deploy output):
//   curl "https://api.telegram.org/bot$TOKEN/setWebhook?url=https://<region>-<project>.cloudfunctions.net/telegramWebhook"
const TG_TOKEN = process.env.TELEGRAM_TOKEN || '';
const TG_CHAT_ID = process.env.TELEGRAM_CHAT_ID || '';
const TG_ADMIN_IDS = new Set(
    String(process.env.TELEGRAM_ADMIN_IDS || '').split(',').map((s) => s.trim()).filter(Boolean)
);

async function tgSend(chatId, text) {
    if (!TG_TOKEN) {
        console.warn('[tg] token missing, skipping send');
        return;
    }
    const url = `https://api.telegram.org/bot${TG_TOKEN}/sendMessage`;
    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
    });
    if (!res.ok) {
        console.error('[tg] send failed:', res.status, await res.text());
    }
}

// Fires on users/{uid} doc create — the RegisterPage writes this doc right
// after createUserWithEmailAndPassword, so it's the earliest reliable hook.
exports.onUserCreate = functions.firestore
    .document('users/{uid}')
    .onCreate(async (snap, context) => {
        if (!TG_CHAT_ID) return;
        const data = snap.data() || {};
        // Skip phantom docs — RegisterPage always writes email+language
        // together before any other field. Missing email means someone
        // else (e.g., a verify write) created the doc; not a real signup.
        if (!data.email) return;
        const uid = context.params.uid;
        const lang = data.language || '?';
        const msg = `👤 <b>New user</b>\nemail: <code>${data.email}</code>\nlang: ${lang}\nuid: <code>${uid}</code>`;
        try { await tgSend(TG_CHAT_ID, msg); } catch (e) { console.error('[onUserCreate] tg error:', e); }
    });

// Billing budget alerts — Pub/Sub topic `billing-alerts` receives messages
// from a GCP Billing Budget when thresholds (e.g. 50/90/100%) are crossed.
// Deduplicates per-month-per-threshold via a Firestore marker so re-delivery
// doesn't spam the chat.
exports.onBillingAlert = functions.pubsub
    .topic('billing-alerts')
    .onPublish(async (message) => {
        if (!TG_CHAT_ID) return;
        let payload = {};
        try {
            const raw = Buffer.from(message.data || '', 'base64').toString('utf8');
            payload = JSON.parse(raw);
        } catch (e) {
            console.error('[onBillingAlert] bad payload:', e);
            return;
        }
        const thresh = payload.alertThresholdExceeded;
        if (thresh == null) return; // skip routine cost updates
        const cost = Number(payload.costAmount || 0);
        const budget = Number(payload.budgetAmount || 0);
        const name = payload.budgetDisplayName || '(unnamed)';
        const currency = payload.currencyCode || 'USD';

        const yearMonth = String(payload.costIntervalStart || '').slice(0, 7) || new Date().toISOString().slice(0, 7);
        const markerId = `${yearMonth}_${Math.round(thresh * 100)}`;
        const markerRef = db.collection('billing_alerts').doc(markerId);
        const marker = await markerRef.get();
        if (marker.exists) return;
        await markerRef.set({
            sentAt: admin.firestore.FieldValue.serverTimestamp(),
            budget: name, cost, budgetAmount: budget, currency, threshold: thresh,
        });

        const pct = Math.round(thresh * 100);
        const msg = `💸 <b>Billing alert</b>\nbudget: <b>${name}</b>\nspent: <b>${cost.toFixed(2)} ${currency}</b> / ${budget.toFixed(2)} ${currency} (${pct}%)`;
        try { await tgSend(TG_CHAT_ID, msg); } catch (e) { console.error('[onBillingAlert] tg error:', e); }
    });

// Telegram webhook — handles /block <uid>, /unblock <uid>, /status.
// Only users whose Telegram id is in TG_ADMIN_IDS can run block commands.
exports.telegramWebhook = functions.https.onRequest(async (req, res) => {
    try {
        const update = req.body || {};
        const msg = update.message || update.edited_message;
        if (!msg || !msg.text) { res.status(200).send('ok'); return; }

        const fromId = String(msg.from && msg.from.id || '');
        const chatId = msg.chat && msg.chat.id;
        const text = String(msg.text).trim();

        // Parse "/command arg" — also tolerates "/command@BotName arg".
        const m = text.match(/^\/(\w+)(?:@\w+)?(?:\s+(.+))?$/);
        if (!m) { res.status(200).send('ok'); return; }
        const cmd = m[1].toLowerCase();
        const arg = (m[2] || '').trim();

        if (cmd === 'status') {
            await tgSend(chatId, 'CalorieSnap bot: online ✅');
            res.status(200).send('ok');
            return;
        }

        if (cmd === 'block' || cmd === 'unblock') {
            if (!TG_ADMIN_IDS.has(fromId)) {
                await tgSend(chatId, '⛔ Not authorized.');
                res.status(200).send('ok');
                return;
            }
            if (!arg) {
                await tgSend(chatId, `Usage: /${cmd} <uid>`);
                res.status(200).send('ok');
                return;
            }
            const blocked = cmd === 'block';
            try {
                await db.collection('users').doc(arg).set({ blocked }, { merge: true });
                await tgSend(chatId, `${blocked ? '🚫 Blocked' : '✅ Unblocked'} uid <code>${arg}</code>`);
            } catch (e) {
                await tgSend(chatId, `Error: ${e.message || e}`);
            }
            res.status(200).send('ok');
            return;
        }

        res.status(200).send('ok');
    } catch (e) {
        console.error('[telegramWebhook]', e);
        res.status(200).send('ok'); // always 200 so Telegram doesn't retry-loop
    }
});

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
