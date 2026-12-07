# Deploying Musubi

## Pipeline (`cloudbuild.yaml`)
unit tests + frontend build -> images tagged with the commit -> deploy both services straight to live ->
health check (`/actuator/health/readiness` is UP and the API answers 401 without a token).

One-time trigger setup (needs a connected GitHub/Cloud Source repo, so run it yourself):

    gcloud builds triggers create github --name=econz-crm-main --repo-owner=<owner> --repo-name=<repo> \
      --branch-pattern='^main$' --build-config=cloudbuild.yaml --region=asia-south1 --project=testing-pardhesh

The Cloud Build service account needs `roles/run.admin`, `roles/iam.serviceAccountUser` (on the runtime service
account) and Storage access for the image registry. Manual run: `gcloud builds submit --config cloudbuild.yaml
--region asia-south1 --project testing-pardhesh`. Rollback is unchanged:
`gcloud run services update-traffic <svc> --to-revisions <previous-revision>=100`.

## Database
**Live database (since 2026-11-16): Cloud SQL `econz-crm-prod`** (PostgreSQL 18, database `econz_crm`, a clone of the old
`econz-crm`; 14 backups and 7 days of point-in-time logs). The Cloud Run backend runs as service account
`econz-crm-run@testing-pardhesh.iam.gserviceaccount.com` and selects the database with `SPRING_DATASOURCE_URL` plus
`--set-cloudsql-instances`. The old `econz-crm` instance is no longer used by the live app (stopped, to be deleted).
**Never run a local backend against `econz-crm-prod`.** For major changes: `gcloud sql instances clone econz-crm-prod
econz-crm-test`, point the local backend at it (`SPRING_DATASOURCE_URL`, and `ALLOW_PLAINTEXT_TOKENS=true`), test, deploy,
then delete the clone. Do not test Google/Gmail flows or campaign sending on a clone. Take a manual backup before a risky
deploy: `gcloud sql backups create --instance econz-crm-prod`.

**When you do need a production database:** `gcloud sql instances clone econz-crm econz-crm-prod` (copies data, users and
settings exactly), then update the live service with
`--set-cloudsql-instances=<project>:asia-south1:econz-crm-prod` (quote the value in PowerShell) and
`--update-env-vars "SPRING_DATASOURCE_URL=jdbc:postgresql:///econz_crm?cloudSqlInstance=testing-pardhesh:asia-south1:econz-crm-prod&socketFactory=com.google.cloud.sql.postgres.SocketFactory"`.
Check afterwards (`/actuator/health/readiness`, startup log shows the new instance).
Keep Gmail/Calendar watches, Pub/Sub and Scheduler on the production backend only.

### Gmail / Calendar while developing
The Google integrations (watches, sync cursors, tokens) are shared state keyed to the live backend's URL. Test them on the
**deployed app** (build, deploy, try it), not on a local run, which can overwrite watch channels/tokens and leave the
live app missing notifications. Local runs are fine for everything that does not touch Google.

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

## Campaign sending

Campaigns can be built without any of this; **nothing is sent until sending is switched on.** To enable it on the live backend:

1. Env vars on the backend service: `CAMPAIGN_SENDING_ENABLED=true` and `CAMPAIGN_PUBLIC_BASE_URL=https://musubi.econz.ai`
   (no trailing slash; the unsubscribe and open/click links in every email point at `<url>/api/v1/public/campaign/...`; with it unset,
   queueing is refused). The load balancer `econz-crm-urlmap` sends `/api/v1/public/campaign/*` to the backend
   (`econz-crm-backend-bes`, serverless NEG `econz-crm-backend-neg`); everything else goes to the frontend. Also set
   `TRUSTED_PROXY_IPS=34.110.191.42` (the load balancer's address) so per-visitor limits on those pages see the visitor, not the
   load balancer. Links sent earlier with the run.app address keep working.
2. Two Cloud Scheduler jobs, every minute, like the other jobs (OIDC token, same service account and audience):
   `POST <backend>/api/v1/internal/jobs/campaign-send` (delivers queued emails, at most ~40 per run, `app.campaigns.batch-size`) and
   `POST <backend>/api/v1/internal/jobs/campaign-journey-tick` (moves contacts through journeys and queues their next email).
   A third job, `POST <backend>/api/v1/internal/jobs/google-connection-check` every 10 minutes (`crm-google-connection-check`), asks
   Google whether each user's saved connection still works, so a dead one is flagged for reconnect within minutes.
   A job `POST <backend>/api/v1/internal/jobs/workflow-check` every 15 minutes (`crm-workflow-check`, `*/15 * * * *`) runs the read-only
   checks for quietly stuck work (sync, campaigns, contracts, events) and records what it finds on the Bugs page (Auto-detected).
   Both campaign jobs are needed for campaigns with a journey; manual "Send to audience" only needs `campaign-send`.
3. Every email of a campaign is sent from the **campaign owner's own Gmail** (an email no longer has a sender of its own), and
   replies come back to that same Gmail. Only the owner starts a send or approves a journey, and the owner must have connected Google.
   Per-sender daily cap is Gmail's own: 500 recipients per rolling 24 h for @gmail.com/@googlemail.com senders, 2000 for any other (Workspace) domain.
   Only campaign sends are counted; the sender's normal Gmail use shares the same Google quota.

4. Open/click tracking and the unsubscribe page use public URLs under `<backend>/api/v1/public/campaign/` (no login). They
   must be reachable from the internet, i.e. the backend service must allow unauthenticated invocation for those paths.
   Opens are approximate (mail apps preload or block images) and clicks can be triggered by mail scanners; analytics count
   people, not events. Replies are attributed automatically when the contact answers on the same conversation.
   Bounces are not tracked yet.

Local runs share the production database and Google connections: keep `CAMPAIGN_SENDING_ENABLED` off locally.
