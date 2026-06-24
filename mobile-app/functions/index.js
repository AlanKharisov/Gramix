const functions = require('firebase-functions');
const admin = require('firebase-admin');
admin.initializeApp();

const db = admin.firestore();

// Resolve a Firebase Auth UID to the 7-digit publicId used as the Firestore
// doc key under users/{publicId}. Returns null if no mapping exists yet.
async function resolvePublicId(firebaseUid) {
    if (!firebaseUid) return null;
    try {
        const snap = await db.collection('firebase_uid_index').doc(firebaseUid).get();
        if (snap.exists) {
            const id = snap.data().publicId;
            return id || null;
        }
    } catch (e) {
        console.warn('[resolvePublicId] lookup failed:', e);
    }
    return null;
}

// Accepts either a publicId ("0000007") or a Firebase Auth UID and returns
// the publicId. Lets admin /block commands still take legacy uid form.
async function toPublicId(arg) {
    if (!arg) return null;
    if (/^\d{7}$/.test(arg)) return arg;
    return (await resolvePublicId(arg)) || arg;
}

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

// Fires when users/{publicId}.email transitions from absent to present.
// onWrite (not onCreate) is required because account.js's ensureUserDoc
// writes a minimal {firebaseUid, publicId} stub before RegisterPage's full
// write — onCreate would fire on the stub (no email yet) and never re-fire
// when email is added in the subsequent update.
exports.onUserCreate = functions.firestore
    .document('users/{publicId}')
    .onWrite(async (change, context) => {
        const before = change.before.exists ? (change.before.data() || {}) : {};
        const after = change.after.exists ? (change.after.data() || {}) : {};
        // Doc deleted — nothing to announce.
        if (!change.after.exists) return;
        // Only the moment email first appears counts as a "new user". Skips
        // the firebaseUid+publicId stub write and skips later profile saves.
        if (!after.email || before.email) return;
        const publicId = context.params.publicId;

        // Grant the baseline 10-photo daily quota to every new account. The
        // mobile client reads users/{publicId}.photoLimit and falls back to
        // its built-in default (5) when the field is missing, so writing it
        // server-side lets us raise the cap without an app update.
        try {
            await db.collection('users').doc(publicId).set(
                { photoLimit: 10 }, { merge: true }
            );
        } catch (e) {
            console.error('[onUserCreate] photoLimit set failed:', e);
        }

        if (!TG_CHAT_ID) return;
        const lang = after.language || '?';
        const name = String(after.email).split('@')[0];
        const msg = `👤 <b>New user</b>\nname: <code>${name}</code>\nlang: ${lang}\nid: <code>${publicId}</code>`;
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
                const publicId = await toPublicId(arg);
                await db.collection('users').doc(publicId).set({ blocked }, { merge: true });
                await tgSend(chatId, `${blocked ? '🚫 Blocked' : '✅ Unblocked'} <code>${publicId}</code>`);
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

// ─── RevenueCat webhook ─────────────────────────────────────────────────────
// RevenueCat posts subscription events here (INITIAL_PURCHASE, RENEWAL,
// CANCELLATION, EXPIRATION, REFUND, …). We mirror the entitlement state into
// users/{uid} (`premium`, `premiumPlan`, `premiumExpiresAt`, `photoLimit`,
// `editLimit`) and trigger the welcome email via the Go backend.
//
// Configure in mobile-app/functions/.env:
//   RC_WEBHOOK_SECRET=<long random string>     # paste same value in RC Dashboard → Project → Webhooks → Authorization header
//   BACKEND_BASE=https://GRAMIX_BACKEND_URL    # Gramix dev Go backend that sends the Brevo email
// In RC Dashboard create a webhook with Authorization header:
//   Authorization: Bearer <RC_WEBHOOK_SECRET>
//
// We also rely on `app_user_id` being set to the Firebase uid by the client —
// see purchases.js `Purchases.configure({ appUserID: uid })`.
const RC_WEBHOOK_SECRET = process.env.RC_WEBHOOK_SECRET || '';
const BACKEND_BASE = process.env.BACKEND_BASE || 'https://GRAMIX_BACKEND_URL';

// Map RC product identifiers → our internal plan key + premium quota deltas.
const RC_PLAN_MAP = {
    'gramix_premium:monthly': { plan: 'monthly', months: 1 },
    'gramix_premium:yearly':  { plan: 'yearly',  months: 12 },
};

const RC_GRANT_EVENTS  = new Set(['INITIAL_PURCHASE', 'RENEWAL', 'PRODUCT_CHANGE', 'UNCANCELLATION']);
const RC_REVOKE_EVENTS = new Set(['EXPIRATION', 'CANCELLATION', 'REFUND', 'BILLING_ISSUE']);

async function backendNotifyWelcome(payload) {
    try {
        const res = await fetch(`${BACKEND_BASE}/api/subscription/welcome`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        if (!res.ok) console.error('[rc] welcome email failed:', res.status, await res.text());
    } catch (e) {
        console.error('[rc] welcome email error:', e);
    }
}

exports.revenueCatWebhook = functions.https.onRequest(async (req, res) => {
    try {
        // Auth: shared secret in Authorization header (RC sends it on every event).
        const authHeader = req.get('authorization') || '';
        const expected = RC_WEBHOOK_SECRET ? `Bearer ${RC_WEBHOOK_SECRET}` : '';
        if (!expected || authHeader !== expected) {
            console.warn('[rc] auth failed');
            res.status(401).send('unauthorized');
            return;
        }

        const event = (req.body || {}).event;
        if (!event || !event.type) { res.status(200).send('ok'); return; }

        const firebaseUid = event.app_user_id;
        if (!firebaseUid) { res.status(200).send('no uid'); return; }

        const productId = event.product_id || '';
        const planMeta = RC_PLAN_MAP[productId];
        const expiresMs = Number(event.expiration_at_ms || 0);
        const expiresAt = expiresMs ? new Date(expiresMs).toISOString() : null;

        const publicId = await resolvePublicId(firebaseUid);
        if (!publicId) { res.status(200).send('no publicId'); return; }
        const userRef = db.collection('users').doc(publicId);

        if (RC_GRANT_EVENTS.has(event.type)) {
            const update = {
                premium: true,
                premiumPlan: planMeta ? planMeta.plan : null,
                premiumExpiresAt: expiresAt,
                photoLimit: 10,
                editLimit: 10,
            };
            await userRef.set(update, { merge: true });

            // Welcome email only on INITIAL_PURCHASE — we don't want to spam on renewals.
            if (event.type === 'INITIAL_PURCHASE') {
                const userSnap = await userRef.get();
                const data = userSnap.exists ? userSnap.data() : {};
                if (data.email && planMeta) {
                    await backendNotifyWelcome({
                        email: data.email,
                        plan: planMeta.plan,
                        language: data.language || 'en',
                        expiresAt: expiresAt,
                    });
                }
            }
        } else if (RC_REVOKE_EVENTS.has(event.type)) {
            // Drop the user back to the baseline free tier on revoke. We keep
            // photoLimit at 10 (the universal baseline) rather than deleting
            // the field — otherwise the client would fall back to its built-in
            // default of 5 and the user would silently lose photos.
            await userRef.set({
                premium: false,
                premiumExpiresAt: expiresAt,
                photoLimit: 10,
                editLimit: admin.firestore.FieldValue.delete(),
            }, { merge: true });
        }

        res.status(200).send('ok');
    } catch (e) {
        console.error('[revenueCatWebhook]', e);
        // 200 — RevenueCat retries on non-2xx; for code bugs we don't want a retry-loop.
        res.status(200).send('ok');
    }
});

// Ця функція спрацьовує АВТОМАТИЧНО, коли юзер видаляється з Firebase Auth
exports.onUserDelete = functions.auth.user().onDelete(async (user) => {
    const firebaseUid = user.uid;
    const publicId = await resolvePublicId(firebaseUid);
    // No publicId yet means the account never finished migration/registration —
    // nothing to archive. Still drop the index entry if it exists.
    if (!publicId) {
        try { await db.collection('firebase_uid_index').doc(firebaseUid).delete(); }
        catch (e) { /* ignore */ }
        return;
    }
    const userRef = db.collection('users').doc(publicId);

    try {
        // 1. Читаємо профіль і прийоми їжі
        const userDoc = await userRef.get();
        const mealsSnapshot = await userRef.collection('meals').get();

        // 2. Архівуємо профіль (з позначкою 30-денного видалення)
        const scheduledDeletion = new Date();
        scheduledDeletion.setDate(scheduledDeletion.getDate() + 30);

        const profileData = userDoc.exists ? userDoc.data() : {};
        await db.collection('archived_users').doc(publicId).set({
            ...profileData,
            firebaseUid,
            email: user.email,
            archivedAt: admin.firestore.FieldValue.serverTimestamp(),
            scheduledDeletionAt: scheduledDeletion,
        });

        // 3. Архівуємо прийоми їжі
        const batch = db.batch();
        mealsSnapshot.forEach((mealDoc) => {
            const archiveMealRef = db
                .collection('archived_users')
                .doc(publicId)
                .collection('meals')
                .doc(mealDoc.id);
            batch.set(archiveMealRef, mealDoc.data());
        });
        await batch.commit();

        console.log(`[Success] User ${publicId} archived. Scheduled deletion: ${scheduledDeletion.toISOString()}`);

        // 4. Видаляємо дані юзера з основної колекції
        const deleteBatch = db.batch();
        mealsSnapshot.forEach((mealDoc) => {
            deleteBatch.delete(mealDoc.ref);
        });
        await deleteBatch.commit();
        await userRef.delete();

        // 5. Видаляємо запис у firebase_uid_index
        try { await db.collection('firebase_uid_index').doc(firebaseUid).delete(); }
        catch (e) { console.warn('[onUserDelete] index cleanup failed:', e); }

        console.log(`[Success] Live data for ${publicId} deleted.`);
    } catch (error) {
        console.error(`[Error] Failed to process deletion for ${publicId}:`, error);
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
