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

## Databases
| Instance | Used by |
| --- | --- |
| `econz-crm-prod` | **Production** (Cloud Run backend, via the `SPRING_DATASOURCE_URL` env var and the service's Cloud SQL connection) |
| `econz-crm` | **Dev / test**: the default in `application.yml`, used by local runs |

`econz-crm-prod` was cloned from `econz-crm` on 2026-10-23 (same version, tier, flags, backup/PITR settings, deletion
protection, data and users). To create another copy: `gcloud sql instances clone econz-crm <new-name>`, then give the
Cloud Run service `--set-cloudsql-instances` and `SPRING_DATASOURCE_URL` for the new instance (deploy it as a
no-traffic candidate first). Rollback to the old database = route traffic to a revision from before 00107.

Only production may run the Gmail/Calendar watches, Pub/Sub and Scheduler jobs; keep them off for local runs
(the defaults already are).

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
