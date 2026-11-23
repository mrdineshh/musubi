#!/usr/bin/env python3
"""
Monitoring and alerting for Musubi (Google Cloud Monitoring), created through the REST API so it needs nothing but
`gcloud auth` (no alpha/beta components, no Cloud Shell). Safe to run again: anything that already exists (matched by
display name) is skipped.

    ALERT_EMAIL=you@example.com python deploy/monitoring-setup.py            # create what is missing
    ALERT_EMAIL=you@example.com python deploy/monitoring-setup.py --dry-run   # only show what would be created

What it creates (all in project PROJECT, default testing-pardhesh):
  * one email notification channel
  * uptime checks: backend /actuator/health/readiness (every 5 min) and the web app https://musubi.econz.ai/ (every 5 min,
    which also proves the load balancer and the certificate work)
  * alert policies (each emails the channel):
      - an uptime check fails (backend or web app), 2 consecutive minutes
      - the web app's TLS certificate has less than 14 days left (it renews itself; this means the renewal broke)
      - backend answered more than 5 requests with a 5xx error in 5 minutes
      - backend p95 latency above 5 s for 10 minutes
      - the backend container crashed or failed its health probe
      - a Cloud Scheduler job failed (the jobs run Gmail/Calendar sync, outbox, campaign sending)
      - the database disk is more than 85 % full
      - the database CPU is above 90 % for 15 minutes
"""
import json
import os
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

PROJECT = os.environ.get("PROJECT", "testing-pardhesh")
BACKEND = os.environ.get("BACKEND", "econz-crm-backend")
SQL_INSTANCE = os.environ.get("SQL_INSTANCE", "econz-crm-prod")
BACKEND_HOST = os.environ.get("BACKEND_HOST", "econz-crm-backend-399149856825.asia-south1.run.app")
WEB_HOST = os.environ.get("WEB_HOST", "musubi.econz.ai")
ALERT_EMAIL = os.environ.get("ALERT_EMAIL", "")
DRY = "--dry-run" in sys.argv

BASE = "https://monitoring.googleapis.com/v3"


def token():
    return subprocess.run(["gcloud", "auth", "print-access-token"], capture_output=True, text=True, check=True,
                          shell=(os.name == "nt")).stdout.strip()


TOKEN = None


def call(method, path, body=None):
    global TOKEN
    if TOKEN is None:
        TOKEN = token()
    req = urllib.request.Request(f"{BASE}/{path}", method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        sys.exit(f"{method} {path} -> {e.code}: {e.read().decode()[:600]}")


def existing(kind, key="displayName"):
    out = {}
    page = ""
    while True:
        d = call("GET", f"projects/{PROJECT}/{kind}" + (f"?pageToken={page}" if page else ""))
        for item in d.get(kind, []):
            out[item.get(key)] = item
        page = d.get("nextPageToken", "")
        if not page:
            return out


def create(kind, body, label):
    print(("would create " if DRY else "creating ") + label)
    if DRY:
        return {"name": f"projects/{PROJECT}/{kind}/DRY-RUN"}
    return call("POST", f"projects/{PROJECT}/{kind}", body)


def main():
    if not ALERT_EMAIL:
        sys.exit("set ALERT_EMAIL")

    # ── notification channel ────────────────────────────────────────────────
    channels = existing("notificationChannels")
    name = "Musubi alerts"
    ch = channels.get(name) or create("notificationChannels", {
        "type": "email", "displayName": name, "labels": {"email_address": ALERT_EMAIL}}, f"channel {name} -> {ALERT_EMAIL}")
    channel = ch["name"]

    # ── uptime checks ───────────────────────────────────────────────────────
    uptime = existing("uptimeCheckConfigs")

    def check(display, host, path, match=None):
        if display in uptime:
            return uptime[display]["name"].split("/")[-1]
        body = {"displayName": display,
                "monitoredResource": {"type": "uptime_url", "labels": {"project_id": PROJECT, "host": host}},
                "httpCheck": {"path": path, "port": 443, "useSsl": True, "validateSsl": True, "requestMethod": "GET"},
                "period": "300s", "timeout": "10s"}
        if match:
            body["contentMatchers"] = [{"content": match, "matcher": "CONTAINS_STRING"}]
        return create("uptimeCheckConfigs", body, f"uptime check {display}")["name"].split("/")[-1]

    backend_check = check("Musubi backend health", BACKEND_HOST, "/actuator/health/readiness", "UP")
    web_check = check("Musubi web app", WEB_HOST, "/")

    # ── alert policies ──────────────────────────────────────────────────────
    policies = existing("alertPolicies")

    def policy(display, conditions, extra=None):
        if display in policies:
            print(f"exists: {display}")
            return
        body = {"displayName": display, "combiner": "OR", "enabled": True,
                "notificationChannels": [channel], "conditions": conditions}
        body.update(extra or {})
        create("alertPolicies", body, f"policy {display}")

    def uptime_condition(label, check_id):
        return {"displayName": f"{label} is failing", "conditionThreshold": {
            "filter": f'metric.type="monitoring.googleapis.com/uptime_check/check_passed" AND metric.label.check_id="{check_id}" AND resource.type="uptime_url"',
            "aggregations": [{"alignmentPeriod": "300s", "perSeriesAligner": "ALIGN_NEXT_OLDER",
                              "crossSeriesReducer": "REDUCE_COUNT_FALSE", "groupByFields": ["resource.label.*"]}],
            "comparison": "COMPARISON_GT", "thresholdValue": 1, "duration": "120s", "trigger": {"count": 1}}}

    policy("Musubi is down (backend)", [uptime_condition("Backend health check", backend_check)])
    policy("Musubi is down (web app)", [uptime_condition("Web app check", web_check)])

    policy("Musubi certificate about to expire", [{
        "displayName": "TLS certificate has less than 14 days left", "conditionThreshold": {
            "filter": f'metric.type="monitoring.googleapis.com/uptime_check/time_until_ssl_cert_expires" AND metric.label.check_id="{web_check}" AND resource.type="uptime_url"',
            "aggregations": [{"alignmentPeriod": "1200s", "perSeriesAligner": "ALIGN_NEXT_OLDER",
                              "crossSeriesReducer": "REDUCE_MIN", "groupByFields": ["resource.label.*"]}],
            "comparison": "COMPARISON_LT", "thresholdValue": 14, "duration": "0s", "trigger": {"count": 1}}}])

    run = f'resource.type="cloud_run_revision" AND resource.labels.service_name="{BACKEND}"'
    policy("Musubi backend errors (5xx)", [{
        "displayName": "more than 5 server errors in 5 minutes", "conditionThreshold": {
            "filter": f'{run} AND metric.type="run.googleapis.com/request_count" AND metric.labels.response_code_class="5xx"',
            "aggregations": [{"alignmentPeriod": "300s", "perSeriesAligner": "ALIGN_SUM", "crossSeriesReducer": "REDUCE_SUM"}],
            "comparison": "COMPARISON_GT", "thresholdValue": 5, "duration": "0s", "trigger": {"count": 1}}}])

    policy("Musubi backend slow", [{
        "displayName": "p95 latency above 5 s for 10 minutes", "conditionThreshold": {
            "filter": f'{run} AND metric.type="run.googleapis.com/request_latencies"',
            "aggregations": [{"alignmentPeriod": "300s", "perSeriesAligner": "ALIGN_PERCENTILE_95",
                              "crossSeriesReducer": "REDUCE_MAX"}],
            "comparison": "COMPARISON_GT", "thresholdValue": 5000, "duration": "600s", "trigger": {"count": 1}}}])

    # Log-based: Cloud Run logs every crash ("Container called exit") and every failed startup/liveness probe.
    policy("Musubi backend crashing", [{
        "displayName": "backend container crashed or failed its health probe", "conditionMatchedLog": {
            "filter": f'{run} AND severity>=WARNING AND (textPayload:"Container called exit" OR textPayload:"probe failed")'}}],
        {"alertStrategy": {"notificationRateLimit": {"period": "3600s"}}})

    policy("Musubi scheduler job failed", [{
        "displayName": "a Cloud Scheduler attempt failed", "conditionMatchedLog": {
            "filter": 'resource.type="cloud_scheduler_job" AND severity>=ERROR'}}],
        {"alertStrategy": {"notificationRateLimit": {"period": "3600s"}}})

    db = f'resource.type="cloudsql_database" AND resource.labels.database_id="{PROJECT}:{SQL_INSTANCE}"'
    policy("Musubi database disk almost full", [{
        "displayName": "disk more than 85 % full", "conditionThreshold": {
            "filter": f'{db} AND metric.type="cloudsql.googleapis.com/database/disk/utilization"',
            "aggregations": [{"alignmentPeriod": "300s", "perSeriesAligner": "ALIGN_MEAN"}],
            "comparison": "COMPARISON_GT", "thresholdValue": 0.85, "duration": "600s", "trigger": {"count": 1}}}])
    policy("Musubi database busy", [{
        "displayName": "CPU above 90 % for 15 minutes", "conditionThreshold": {
            "filter": f'{db} AND metric.type="cloudsql.googleapis.com/database/cpu/utilization"',
            "aggregations": [{"alignmentPeriod": "300s", "perSeriesAligner": "ALIGN_MEAN"}],
            "comparison": "COMPARISON_GT", "thresholdValue": 0.9, "duration": "900s", "trigger": {"count": 1}}}])

    print("done." if not DRY else "dry run, nothing created.")


if __name__ == "__main__":
    main()
