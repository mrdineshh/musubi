#!/usr/bin/env bash
# One-time production operations setup for Econz CRM. Review each section, then run the ones you want.
# These change live GCP resources - run them deliberately, not unattended.
#
#   export ALERT_EMAIL=you@econz.net
#   bash deploy/ops-setup.sh sql         # longer backup / log retention (backups + PITR are already on)
#   bash deploy/ops-setup.sh run         # min/max instances and health probes
#   bash deploy/ops-setup.sh monitoring  # uptime check + alert policies
set -euo pipefail
# NOTE (Windows): do not run this from Git Bash - it rewrites /actuator/... probe paths into C:/... paths and the
# revision fails its startup probe. Run it from WSL/Linux/Cloud Shell, or paste the gcloud commands into PowerShell.

PROJECT=${PROJECT:-testing-pardhesh}
REGION=${REGION:-asia-south1}
SQL_INSTANCE=${SQL_INSTANCE:-econz-crm-prod}
BACKEND=${BACKEND:-econz-crm-backend}
FRONTEND=${FRONTEND:-econz-crm-frontend}
# Keep (max instances x DB_POOL_SIZE) well under the Cloud SQL connection limit (see application.yml).
MAX_INSTANCES=${MAX_INSTANCES:-2}   # current live value; 2 x 20 pool connections

sql() {
  # Already on (checked 2026-10-23): daily backup, point-in-time recovery, deletion protection.
  # This only lengthens retention: 14 backups and 7 days of transaction logs (was 7 and 1).
  gcloud sql instances patch "$SQL_INSTANCE" --project "$PROJECT"     --retained-backups-count=14 --retained-transaction-log-days=7
  echo "Now TEST A RESTORE: gcloud sql instances clone $SQL_INSTANCE econz-crm-restore-test --project $PROJECT"
  echo "(verify the data, then delete the clone)."
}

run() {
  # Backend: a warm instance (the JVM takes ~15 s to boot), a cap that protects the DB connection limit,
  # and probes so a bad boot never receives traffic and a hung instance is restarted.
  gcloud run services update "$BACKEND" --project "$PROJECT" --region "$REGION" \
    --min-instances=1 --max-instances="$MAX_INSTANCES" \
    --startup-probe=httpGet.path=/actuator/health/readiness,initialDelaySeconds=10,periodSeconds=5,timeoutSeconds=3,failureThreshold=30 \
    --liveness-probe=httpGet.path=/actuator/health/liveness,periodSeconds=30,timeoutSeconds=3,failureThreshold=3
  # Frontend is static nginx: scale to zero is fine, just cap it.
  gcloud run services update "$FRONTEND" --project "$PROJECT" --region "$REGION" --max-instances=5
}

monitoring() {
  # SUPERSEDED (2026-11-23): use `ALERT_EMAIL=you@example.com python deploy/monitoring-setup.py` instead. It needs only
  # `gcloud auth` (no alpha/beta components), is safe to run again, and covers the web app, the certificate and the database too.
  # This older function is kept for reference.
  : "${ALERT_EMAIL:?set ALERT_EMAIL}"
  CHANNEL=$(gcloud beta monitoring channels create --project "$PROJECT" \
    --display-name="Econz CRM alerts" --type=email --channel-labels=email_address="$ALERT_EMAIL" \
    --format='value(name)')

  BACKEND_HOST=$(gcloud run services describe "$BACKEND" --project "$PROJECT" --region "$REGION" \
    --format='value(status.url)' | sed 's#https://##')
  gcloud monitoring uptime create "econz-crm-backend-health" --project "$PROJECT" \
    --resource-type=uptime-url --resource-labels=host="$BACKEND_HOST",project_id="$PROJECT" \
    --protocol=https --path=/actuator/health/readiness --period=5 --timeout=10

  # policy <file-key> <display name> <condition json>
  policy() {
    printf '{ "displayName": "%s", "combiner": "OR", "notificationChannels": ["%s"], "conditions": [ %s ] }\n' \
      "$2" "$CHANNEL" "$3" > "/tmp/policy-$1.json"
    gcloud alpha monitoring policies create --project "$PROJECT" --policy-from-file="/tmp/policy-$1.json"
  }
  local base="resource.type=\\\"cloud_run_revision\\\" AND resource.labels.service_name=\\\"$BACKEND\\\""

  # 5xx responses: more than 5 in 5 minutes.
  policy 5xx "Econz CRM backend 5xx errors" '{
    "displayName": "5xx > 5 per 5 min",
    "conditionThreshold": {
      "filter": "'"$base"' AND metric.type=\"run.googleapis.com/request_count\" AND metric.labels.response_code_class=\"5xx\"",
      "aggregations": [{"alignmentPeriod":"300s","perSeriesAligner":"ALIGN_SUM","crossSeriesReducer":"REDUCE_SUM"}],
      "comparison": "COMPARISON_GT", "thresholdValue": 5, "duration": "0s" } }'

  # Slow requests: p95 latency above 5 s for 10 minutes.
  policy latency "Econz CRM backend slow" '{
    "displayName": "p95 latency > 5 s",
    "conditionThreshold": {
      "filter": "'"$base"' AND metric.type=\"run.googleapis.com/request_latencies\"",
      "aggregations": [{"alignmentPeriod":"300s","perSeriesAligner":"ALIGN_PERCENTILE_95","crossSeriesReducer":"REDUCE_MAX"}],
      "comparison": "COMPARISON_GT", "thresholdValue": 5000, "duration": "600s" } }'

  # Instance starts: more than 3 cold starts / restarts in 10 minutes means a crash loop.
  policy restarts "Econz CRM backend restarting" '{
    "displayName": "more than 3 instance starts in 10 min",
    "conditionThreshold": {
      "filter": "'"$base"' AND metric.type=\"run.googleapis.com/container/startup_latencies\"",
      "aggregations": [{"alignmentPeriod":"600s","perSeriesAligner":"ALIGN_COUNT"}],
      "comparison": "COMPARISON_GT", "thresholdValue": 3, "duration": "0s" } }'

  # Cloud Scheduler job failures (outbox publish, email retry, Gmail/Calendar watch renewal and reconciliation).
  # Log-based, so there are no metric labels to get wrong: Scheduler logs every failed attempt at ERROR.
  printf '{ "displayName": "Econz CRM scheduler job failed", "combiner": "OR", "notificationChannels": ["%s"], "alertStrategy": {"notificationRateLimit": {"period": "3600s"}}, "conditions": [ { "displayName": "scheduler attempt failed", "conditionMatchedLog": { "filter": "resource.type=\\"cloud_scheduler_job\\" AND severity>=ERROR" } } ] }
'     "$CHANNEL" > /tmp/policy-scheduler.json
  gcloud alpha monitoring policies create --project "$PROJECT" --policy-from-file=/tmp/policy-scheduler.json

  echo "Also consider a log-based alert on GOOGLE_REAUTH_REQUIRED if users' Google connections start dropping."
}

case "${1:-}" in
  sql|run|monitoring) "$1" ;;
  *) echo "usage: $0 sql|run|monitoring"; exit 1 ;;
esac
