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
| Instance | Role |
| --- | --- |
| `econz-crm` | **Dev / test.** Default in `application.yml` (local runs). **The live Cloud Run backend is currently pointed here too** while development continues. |
| `econz-crm-prod` | **Production database**, cloned from `econz-crm` on 2026-10-23 (same version, tier, flags, backups, deletion protection, data, users). Not in use until you switch to it. |

The Cloud Run backend has **both** instances attached; the one it uses is chosen by the `SPRING_DATASOURCE_URL` env var.
Check which one is live: `gcloud run services describe econz-crm-backend --region asia-south1 --project testing-pardhesh --format="value(spec.template.spec.containers[0].env)"` and look for `SPRING_DATASOURCE_URL`.

**Switch the live app to production data** (run from PowerShell; deploy as a candidate first, check, then promote):

    gcloud run services update econz-crm-backend --project testing-pardhesh --region asia-south1 --no-traffic --tag candidate --update-env-vars "SPRING_DATASOURCE_URL=jdbc:postgresql:///econz_crm?cloudSqlInstance=testing-pardhesh:asia-south1:econz-crm-prod&socketFactory=com.google.cloud.sql.postgres.SocketFactory"
    # check the candidate: /actuator/health/readiness is UP and the startup log shows "econz-crm-prod"
    gcloud run services update-traffic econz-crm-backend --to-latest --region asia-south1 --project testing-pardhesh

To go back to dev data, use the same command with `cloudSqlInstance=...:econz-crm`. Data written to one instance is not
copied to the other; to refresh `econz-crm-prod` with the latest dev data (or vice versa) clone again
(`gcloud sql instances clone <source> <new-name>`) rather than editing in two places.

Only the production backend may run the Gmail/Calendar watches, Pub/Sub and Scheduler jobs; keep them off for local runs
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
