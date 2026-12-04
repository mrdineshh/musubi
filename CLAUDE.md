# Musubi (Econz CRM)

Angular 21 frontend (standalone components, signals, OnPush) and Spring Boot 3.5 backend, on Google Cloud Run
(project `testing-pardhesh`, region `asia-south1`). Database: Cloud SQL Postgres, schema managed by Flyway
(`backend/src/main/resources/db/migration`). Live site: https://musubi.econz.ai

Open work and planned features are in `docs/TODO.md`. The design rules for screens are in `docs/DESIGN_SYSTEM.md`.

## Branches and releases

- All work is committed and pushed on **`dev`**. Never deploy from `dev`.
- A release is: fast-forward merge `dev` into `main`, push `main`, deploy from `main`, tag it, then go back to `dev`.
  After a release `dev` and `main` must be identical.
- If a commit lands on `main` directly, fast-forward `dev` onto it.
- Only commit, push or deploy when the user says so.

## Deploying

1. Backend first: `gcloud builds submit backend --tag asia.gcr.io/testing-pardhesh/econz-crm-backend:rel-YYYYMMDD-N --project testing-pardhesh --region asia-south1`,
   then `gcloud run deploy econz-crm-backend --image <that image> --region asia-south1 --project testing-pardhesh --quiet`.
2. Frontend the same way with `frontend` / `econz-crm-frontend`, only when it changed.
3. Deploy straight to live (no no-traffic candidate). Check traffic is 100%, `/actuator/health/readiness` is UP, and the logs have no errors.
4. Tag the release `rel-YYYYMMDD-N` and push the tag. Note the previous revision for rollback.

## Testing

- Backend: `cd backend && mvn -q -o clean test` (all tests must pass).
- Frontend: `npm test -- --watch=false` (Vitest, specs next to the code) and `npx ng build --configuration production`, both from `frontend`.
- The database is shared with production. Never run the `@SpringBootTest` integration tests against it, and never
  test Gmail or Calendar flows from a local machine. Use a throwaway embedded Postgres for SQL checks.
- Production diagnostics are read-only (SELECT only).

## Rules

- No sensitive information in code, logs, audit entries, issue records or commit messages (no email subjects,
  assistant questions, passwords, tokens or personal details). Audit says only "Assistant response generated".
- Automatic bug finding is visible to Super Admins only, sends no email alerts, and keeps 90 days.
- Background work runs as scheduled jobs (`JobRegistry`), not threads: Cloud Run only gives the backend CPU while it serves a request.
- Hand the browser extension over as a folder (`extension-dist/musubi-extension`), never a zip.
- New screens use the shared components and `campaign-theme.css` tokens. Pages are drawn at `zoom: 0.8`, so shared toolbars are scaled back up.
- Flyway migrations are additive and never edited once deployed.
