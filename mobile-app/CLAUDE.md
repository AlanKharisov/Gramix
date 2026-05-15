# CalorieSnap — mobile app

Capacitor-wrapped React SPA that analyses meals from photos/text via a Gemini-backed API and stores the history in Firestore. Runs on Android/iOS and also as a Vite dev server.

## Stack
- **UI:** React 19 + react-router-dom 7 + react-i18next (8 languages)
- **Build:** Vite 8
- **Mobile shell:** Capacitor 8 (Android + iOS)
- **Backend:** Firebase Auth + Firestore + Storage; REST API at `http://51.20.191.109:8010/api/analyze` (Gemini-based meal recognition)
- **Native plugins:** `@capacitor/device`, `@capacitor/status-bar`, `capacitor-native-biometric`

## Scripts
```bash
npm run dev        # Vite dev server (browser)
npm run build      # Production bundle → dist/
npm run lint       # ESLint
npx cap sync android   # copy dist/ into android/ + refresh plugins
npx cap open android   # open in Android Studio
```
Typical deploy cycle: `npm run build && npx cap sync android`, then build/run from Android Studio.

## Source layout
```
src/
  App.jsx, main.jsx          # router + bootstrap
  i18n/index.js              # all translations in one file
  pages/                     # route-level screens (MainPage, StatsPage, ...)
    firebase-config.js       # Firebase init (auth + Firestore)
  hooks/
    useDailyQuota.js         # 5 photo analyses / device / day
    useEditQuota.js          # 5 meal edits / user / day
    useSwipeNavigation.js    # left/right swipe between main/stats/history
  services/
    productService.js        # product-DB "training" (per-gram macros)
  components/                # shared React components (policy modal, etc.)
  assets/                    # images, svg icons
```

## Firestore schema
- `users/{uid}` — profile + daily norms, and:
  - `photoLimit` (number) — override for the per-device daily photo quota
  - `editLimit` (number) — override for the daily edit quota
  - `editsUsage: { date: "Mon Apr 17 2026", count: 2 }` — today's edit counter
- `users/{uid}/meals/{mealId}` — saved meals (name, calories, protein, fat, carbs, weight, date, ingredients[])
- `users/{uid}/products/{lang__slug}` — **learned product DB** (one doc per unique product name seen in Gemini responses, scoped to this user only). Stores sample macros plus per-gram fields: `calPerGram`, `proteinPerGram`, `fatPerGram`, `carbsPerGram`. Populated by `services/productService.learnIngredients` after any successful Gemini call; existing docs are never overwritten. **Not used for autocomplete** — see below.
- `meal_images/{mealId}` — base64 photo + TTL expiry (image is split from the meal doc to keep meal reads cheap)
- `devices/{deviceId}` — shared-across-accounts daily photo counter: `{ date, count }`

## Key behaviours worth knowing
- **Photo quota** (`useDailyQuota`) is keyed by **device**, not user — switching accounts on the same phone does NOT reset it. Limit resets at local midnight.
- **Edit quota** (`useEditQuota`) is keyed by **user**. Authoritative store is `localStorage` (`_cs_edits_{uid}` → `{ date, count }`); Firestore (`users/{uid}.editsUsage`) is the cross-device mirror and is written best-effort — if security rules reject the write, the local counter still holds. On load, count = max(localStorage, Firestore). Only `saveMeal` on an existing meal (`isNew === false`) consumes one edit; new meals don't count. UI shows `edits_left` badge in the meal-detail sheet footer; modal `edit_limit_reached` appears if the user saves when the counter is at 0. **Overriding the cap per user**: set `users/{uid}.editLimit` (number) in Firestore — any value > 0 replaces the default 5.
- **Product "training"**: every time the Gemini API returns ingredients (from `processImage`, `processText`, `confirmIngredientRename` in MainPage, and `handleSubmit` in ManualEntryPage), each ingredient is normalised and upserted into `users/{uid}/products/{lang__slug}` iff the doc doesn't exist. Per-gram macros are computed from the sample that arrived.
- **Ingredient autocomplete**: suggestions come from the user's own `users/{uid}/meals/*.ingredients[].name` only — never from the learned-product DB or any cross-user source. MainPage builds the list in `fetchUserData`; ManualEntryPage builds it on auth change.
- **Analyze request safety**: both `MainPage.processImage` and `ManualEntryPage.handleSubmit` wrap `fetch` in an `AbortController` with a 90 s timeout and render a "cancel" button inside the analyzing overlay so a hung Gemini call cannot lock the UI. `processText` / `confirmIngredientRename` use `CapacitorHttp` which already has `connectTimeout`/`readTimeout` of 90 s.
- **Stats aggregation (week/month/year)**: StatsPage computes `combinedIngredients` in `loadStatsForPeriod` when `period !== "day"` — ingredients are grouped by lowercased `name` across every meal in the window, summing weight and macros, sorted by calories. Rendered under the progress bars.
- **Android nav bar colour**: Samsung's three soft keys stay visible; their background matches the in-app card/nav colour `#1c1c1e` (CSS `--card-bg`) via `android:navigationBarColor` + `android:windowLightNavigationBar="false"` in `AppTheme.NoActionBar` (`android/app/src/main/res/values/styles.xml`). `MainActivity.java` is plain `BridgeActivity` — no immersive mode. Needs a Clean + Rebuild in Android Studio for colour changes to take effect (styles are cached).
- **i18n**: all 8 language bundles live in `src/i18n/index.js`. Adding a string? Add it to `en` first, then mirror into `ru`, `uk`, `de`, `ja`, `zh`, `pl`, `es`.
- **StatusBar**: set to `Style.Dark` on MainPage mount. Android only; try/catch on other platforms.
- **HTTP**: `processText` and `confirmIngredientRename` use `CapacitorHttp.post` with 90 s timeouts (long Gemini calls on cellular); `processImage` and ManualEntryPage still use the browser `fetch`. `capacitor.config.json` keeps `CapacitorHttp.enabled: false` globally — the two callers call the CapacitorHttp API directly when they need it. `cleartext: true` + `allowNavigation: ["51.20.191.109"]` are required because the analyze endpoint is HTTP-only.

## Gotchas
- `@capacitor/core@8.3.0` does not match `@capacitor/android@8.2.0` — Capacitor warns on every `cap sync`. Harmless today but worth aligning before a release.
- `processText` references `data.weight.toString()` without a guard; if Gemini returns no weight, the call crashes. Pre-existing.
- `firebase-config.js` ships API keys in plaintext (standard for Firebase web SDK; enforce access via Firestore rules, not key secrecy).
- `dist/assets/index-*.js` is ~800 kB; Vite warns. Code-split if bundle size becomes a problem.

## After every session
After completing any task, update the relevant note in ~/DevVault/Projects/CalorieSnap/
with what was done, what changed, and any new TODOs.