# Deploying Econz CRM

## Pipeline (`cloudbuild.yaml`)
unit tests + frontend build -> images tagged with the commit -> deploy both services as a **no-traffic `candidate`** ->
health check (`/actuator/health/readiness` is UP and the API answers 401 without a token) -> promote only when
`_PROMOTE=true`.

One-time trigger setup (needs a connected GitHub/Cloud Source repo, so run it yourself):

    gcloud builds triggers create github --name=econz-crm-main --repo-owner=<owner> --repo-name=<repo> \
      --branch-pattern='^main$' --build-config=cloudbuild.yaml --region=asia-south1 --project=testing-pardhesh

The Cloud Build service account needs `roles/run.admin`, `roles/iam.serviceAccountUser` (on the runtime service
account) and Storage access for the image registry. Manual run: `gcloud builds submit --config cloudbuild.yaml
--region asia-south1 --project testing-pardhesh`. Rollback is unchanged:
`gcloud run services update-traffic <svc> --to-revisions <previous-revision>=100`.

## Database
There is one Cloud SQL instance, **`econz-crm`** (PostgreSQL 18, database `econz_crm`). The live Cloud Run backend and
local runs both use it (the default in `application.yml`), so be careful with destructive scripts. All current data is
test data. A separate production instance was created and deleted on 2026-10-23 because it was not needed yet.

**When you do need a production database:** `gcloud sql instances clone econz-crm econz-crm-prod` (copies data, users and
settings exactly), then deploy a no-traffic candidate with
`--set-cloudsql-instances=<project>:asia-south1:econz-crm-prod` (quote the value in PowerShell) and
`--update-env-vars "SPRING_DATASOURCE_URL=jdbc:postgresql:///econz_crm?cloudSqlInstance=testing-pardhesh:asia-south1:econz-crm-prod&socketFactory=com.google.cloud.sql.postgres.SocketFactory"`.
Check the candidate (`/actuator/health/readiness`, startup log shows the new instance), then promote.
Keep Gmail/Calendar watches, Pub/Sub and Scheduler on the production backend only.

### Gmail / Calendar while developing
The Google integrations (watches, sync cursors, tokens) are shared state keyed to the live backend's URL. Test them on a
**deployed candidate revision** (`--no-traffic --tag candidate`), not on a local run, which can overwrite watch
channels/tokens and leave the live app missing notifications. Local runs are fine for everything that does not touch Google.

## Database migrations (Flyway)
Migrations run automatically at backend start-up from `backend/src/main/resources/db/migration` (`V36__...`, `V37__...`).
- Existing databases are adopted at baseline version 35 on first start; nothing in them is changed except a new
  `flyway_schema_history` table and the V36 migration.
- Flyway holds a Postgres advisory lock, so several instances starting together are safe.
- Never edit a migration that has been applied; add a new version. Old SQL is kept in `db/legacy` for reference only
  (it cannot rebuild an empty database - create the production DB by cloning/exporting the current one, which carries
  `flyway_schema_history` with it).
- Disable with `FLYWAY_ENABLED=false` if a database must not be touched.

## Tests
`mvn test` runs the fast unit tests only. Tests tagged `integration` need a database and are skipped; run them against a
**non-production** database with `mvn test -DexcludedGroups=none`.

## Health endpoints
`/actuator/health/liveness` (process up) and `/actuator/health/readiness` (also checks the database). No details are
exposed and no other actuator endpoint is enabled.

## Operations (`ops-setup.sh`)
`sql` (longer backup retention; backups, PITR and deletion protection are already enabled), `run` (min/max instances, startup + liveness probes),
`monitoring` (uptime check, 5xx / latency / restart alerts by email). Read the script before running; each part changes
live resources. Remember to test one backup restore.
