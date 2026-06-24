# Gramix backend — Cloud Run deployment guide

Target project: `gramix-dev`  
Target platform: **Google Cloud Run**  
Container port: `8010`

---

## 1. Build & push

```bash
cd backend-go

# Choose the Artifact Registry region closest to your users, e.g. europe-west1.
REGION=europe-west1
REPO=$REGION-docker.pkg.dev/gramix-dev/gramix-backend

gcloud auth configure-docker $REGION-docker.pkg.dev

docker build -t $REPO:latest .
docker push $REPO:latest
```

---

## 2. Deploy to Cloud Run

```bash
REGION=europe-west1

gcloud run deploy gramix-backend \
  --project=gramix-dev \
  --region=$REGION \
  --image=$REGION-docker.pkg.dev/gramix-dev/gramix-backend:latest \
  --platform=managed \
  --allow-unauthenticated \
  --port=8010 \
  --service-account=gramix-backend-run@gramix-dev.iam.gserviceaccount.com \
  --set-secrets="BREVO_API_KEY=brevo-api-key:latest,JWT_SECRET=jwt-secret:latest" \
  --set-env-vars="VERIFY_URL_BASE=https://verify.gramix.xyz/verify,RESET_URL_BASE=https://api.gramix.xyz/reset,EMAIL_FROM=Gramix <noreply@gramix.xyz>,APP_SCHEME=gramix://verify,PORT=8010" \
  --max-instances=20 \
  --memory=512Mi \
  --cpu=1 \
  --concurrency=80 \
  --timeout=300 \
  --no-cpu-throttling
```

> Replace `gramix-backend-run@gramix-dev.iam.gserviceaccount.com` with the
> service account you created for this service.

To enable Telegram alerts, add the optional secrets:

```bash
  --update-secrets="TELEGRAM_TOKEN=telegram-token:latest,TELEGRAM_CHAT_ID=telegram-chat-id:latest"
```

---

## 3. Environment variables

| Variable | Required | Secret | Purpose |
|----------|----------|--------|---------|
| `BREVO_API_KEY` | **Yes** | **Yes** | Sends all transactional emails via Brevo. |
| `JWT_SECRET` | **Yes** | **Yes** | Signs email-verification and password-reset tokens. Must be strong and unique per environment. |
| `VERIFY_URL_BASE` | **Yes** | No | Public HTTPS URL of the verification bridge page (e.g. `https://verify.gramix.xyz/verify`). |
| `RESET_URL_BASE` | **Yes** | No | Public HTTPS URL of the password-reset bridge page (e.g. `https://api.gramix.xyz/reset`). |
| `EMAIL_FROM` | **Yes** | No | Sender header for emails (e.g. `Gramix <noreply@gramix.xyz>`). |
| `APP_SCHEME` | **Yes** | No | Deep-link scheme used in bridge pages (e.g. `gramix://verify`). |
| `PORT` | No | No | HTTP port the server binds to. Defaults to `8010`. |
| `TELEGRAM_TOKEN` | No | **Yes** | Telegram bot token for ops alerts. No-op if unset. |
| `TELEGRAM_CHAT_ID` | No | **Yes** | Destination chat for Telegram alerts. No-op if unset. |

`GOOGLE_APPLICATION_CREDENTIALS` is **not required** on Cloud Run and should not
be set. Cloud Run uses the attached service account via Workload Identity / the
metadata server, which is what the Firebase Admin SDK auto-detects.

---

## 4. IAM / Workload Identity

Grant the Cloud Run service account the roles it needs:

```bash
SA=gramix-backend-run@gramix-dev.iam.gserviceaccount.com

gcloud projects add-iam-policy-binding gramix-dev \
  --member="serviceAccount:$SA" \
  --role="roles/firebase.sdkAdminServiceAgent"

# Or more granular:
# roles/datastore.user   -> Firestore read/write
# roles/firebaseauth.admin -> Firebase Auth user read/write/update
```

For local development you may set `GOOGLE_APPLICATION_CREDENTIALS` to the path
of a downloaded service-account JSON, but **never commit that JSON** and **never
mount it into the Cloud Run container**.

---

## 5. Smoke test

```bash
curl -X POST https://$(gcloud run services describe gramix-backend \
  --project=gramix-dev --region=$REGION --format='value(status.url)')/api/analyze \
  -H "Content-Type: application/json" \
  -d '{"text":"apple"}'
```
