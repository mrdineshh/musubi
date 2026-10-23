# Econz CRM

Web CRM for companies, contacts and deals, with Gmail and Google Calendar sync (Chrome extension + server-side
Google connection), reports, and an AI assistant.

## Stack
- **Frontend**: Angular 21 (`frontend/`), served by nginx
- **Backend**: Java 21, Spring Boot 3.3 (`backend/`)
- **Database**: PostgreSQL on Cloud SQL, schema managed by Flyway
- **Auth**: Firebase Authentication (Google sign-in); users must be pre-registered by an admin
- **Hosting**: Google Cloud Run (`asia-south1`), Pub/Sub + Cloud Scheduler for background work
- **Extension**: Chrome extension for Gmail / Calendar (`extension/`)

## Layout
| Path | What |
| --- | --- |
| `backend/` | Spring Boot API. Migrations in `src/main/resources/db/migration` |
| `frontend/` | Angular app, `nginx.conf` and `security-headers.conf` |
| `extension/` | Chrome extension (load unpacked from `chrome://extensions`) |
| `deploy/` | Deployment runbook and one-time GCP setup (`ops-setup.sh`) |
| `cloudbuild.yaml` | CI: test, build, deploy a no-traffic candidate, health check, optional promote |
| `docs/` | Design and specification documents |

## Local development
Local runs and the deployed app use the **same** Cloud SQL instance (`econz-crm`, all test data), so avoid destructive
scripts. Do not test Gmail/Calendar flows locally: test them on a deployed candidate revision (see
`deploy/README.md`, 'Gmail / Calendar while developing').

Backend (needs `gcloud auth application-default login` and `DB_PASSWORD`; `backend/run-server.ps1` fetches it
from Secret Manager):

    cd backend
    mvn spring-boot:run

Frontend:

    cd frontend
    npm ci --legacy-peer-deps
    npm start          # http://localhost:4200, proxies /api to the backend

## Tests
`mvn test` runs the unit tests. Tests tagged `integration` need a database and are skipped by default; run them
against a non-production database with `mvn test -DexcludedGroups=none`.

## Deploying
See [deploy/README.md](deploy/README.md). Configuration is by environment variables (see
`backend/src/main/resources/application.yml`); secrets live in Secret Manager.
