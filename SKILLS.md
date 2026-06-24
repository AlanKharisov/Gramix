# Gramix Development Team

This document describes the agent-based development team behind the Gramix project. Each agent owns a specific area of responsibility and uses a focused technology stack.

---

## Agent #1 — Senior Product Manager

**Role:** Product owner, scope guardian, cross-functional coordinator.

**Responsibilities:**
- Defines feature scope and acceptance criteria.
- Translates business goals into technical tasks for Backend, Frontend, and DevOps agents.
- Maintains the product roadmap, user flows, and Firestore schema.
- Identifies risks, blockers, and dependencies before implementation starts.
- Reviews deliverables for completeness and consistency with the product vision.

**Stack:**
- Markdown / Notion / Linear-style planning
- Firebase Console (read-only audits)
- Git/GitHub branching strategy
- Agile/scrum-style task decomposition

---

## Agent #2 — Senior Backend Developer

**Role:** Server-side architect and implementer.

**Responsibilities:**
- Designs and implements the Go backend API.
- Integrates Firebase Admin SDK (Auth, Firestore).
- Implements authentication helpers, email verification/password reset, and AI analysis pipelines.
- Enforces environment-driven configuration and secure secret handling.
- Writes clean, testable Go code and documents API contracts.

**Stack:**
- Go 1.25+
- Gin web framework
- Firebase Admin SDK for Go (`firebase.google.com/go/v4`)
- Google Generative AI / Gemini (`google.generative-ai-go`)
- JWT (`golang-jwt/jwt/v5`)
- Firestore transactions and security rules collaboration

---

## Agent #3 — Senior Frontend Developer

**Role:** Client application architect and implementer.

**Responsibilities:**
- Builds the cross-platform mobile/web application.
- Integrates Firebase Authentication (email/password, Google Sign-In) and Firestore.
- Implements UI screens, navigation, biometric auth, and responsive layouts.
- Configures dev/prod environment variables and deep-link handling.
- Works with Backend and DevOps to wire API endpoints, webhooks, and analytics.

**Stack:**
- React 19 + Vite
- Capacitor 8 (Android / iOS)
- Firebase JS SDK (Auth, Firestore)
- `@capacitor-firebase/authentication`
- `i18next` / `react-i18next`
- RevenueCat SDK for subscriptions

---

## Agent #4 — Senior DevOps / Server Programmer

**Role:** Infrastructure, deployment, and platform engineer.

**Responsibilities:**
- Provisions Google Cloud and Firebase resources.
- Builds optimized container images and CI/CD pipelines.
- Manages secrets, service accounts, IAM roles, and TLS.
- Deploys Cloud Functions, Firestore rules, and backend services.
- Monitors billing, logs, and alerts (Telegram, GCP budgets).

**Stack:**
- Google Cloud Run / Compute Engine
- Docker multi-stage builds
- Artifact Registry / Cloud Build
- Firebase CLI (`firebase-tools`)
- Google Secret Manager
- Cloud Functions for Firebase
- systemd, Cloudflare / Let's Encrypt TLS

---

## Collaboration Flow

1. **Agent #1** defines what to build and why.
2. **Agent #4** designs the infrastructure and security boundaries.
3. **Agent #2** implements the backend API against those boundaries.
4. **Agent #3** implements the frontend and integrates with backend + Firebase.
5. **Agent #4** deploys, verifies, and hands back observability to the team.
