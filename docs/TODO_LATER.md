# Deferred items ("see later")

Last updated 2026-10-23. Tick items off or delete them as they are done.

## Monitoring and operations
- [ ] **Alert email address.** `deploy/ops-setup.sh monitoring` needs `ALERT_EMAIL` (uptime check + alerts for 5xx, slow
      requests, restarts, Cloud Scheduler failures). Not run yet because no address has been chosen.
      Run it from **PowerShell / Cloud Shell, not Git Bash** (Git Bash rewrites `/paths`).
- [ ] Test one Cloud SQL backup restore on `econz-crm-prod` (clone it, check the data, delete the clone). Backups, PITR (now
      14 backups / 7 days of logs once `ops-setup.sh sql` is run) and deletion protection are already enabled.
- [ ] `deploy/ops-setup.sh sql` (longer backup retention) - not run yet.
- [ ] Create the Cloud Build trigger for `cloudbuild.yaml` (needs the GitHub repo connected) so deploys stop being manual.

## Security
- [ ] **Content-Security-Policy**: currently report-only (`frontend/security-headers.conf`). After a clean test pass
      (sign-in, Google connect, reports, assistant, no console warnings) rename the header to `Content-Security-Policy`.
- [ ] **Pin the Chrome extension ID** (`CORS_ALLOWED_EXTENSION_IDS`) when the extension is published. Until then any
      `chrome-extension://` origin is accepted (a signed-in user's token is still required). Unpacked IDs differ per
      machine; the published ID is stable. If testers keep loading it unpacked, add a fixed `key` to `manifest.json`.
- [ ] Firebase API key: restricted to Identity Toolkit + Token Service, localhost referrer removed (done). The
      unrestricted "API key 1" in the Google Cloud project: check what uses it, delete or restrict it.
- [ ] Cloud Armor / edge rate limiting for unauthenticated traffic (only a per-user cap exists today).

## Platform
- [x] Separate databases created 2026-10-23: `econz-crm` (dev/test) and `econz-crm-prod` (clone).
- [ ] **Switch the live app to `econz-crm-prod`** when development settles (command in `deploy/README.md`, Databases).
      Right now the live Cloud Run backend uses the DEV database `econz-crm`; `econz-crm-prod` is a snapshot from
      2026-10-23 and will be stale - re-clone from `econz-crm` right before switching so it has the latest data.
      Do this BEFORE testers start entering data they care about.
- [ ] Decide when to delete the old production-era data in `econz-crm` or keep it as the dev database (it still has
      deletion protection and backups; it also still holds Gmail/Calendar watch state - harmless while no backend uses it).
- [ ] **Spring Boot upgrade** 3.3.13 -> 3.5.x with spring-cloud-gcp 7.4.x. A first attempt broke
      `CalendarEventWorkerTest` (protobuf `NoClassDefFoundError`); do it in a staging environment.
- [ ] Flyway OSS 10.22 only lists PostgreSQL up to 17 (Cloud SQL is 18): it works with a warning; upgrade Flyway when a
      version supports 18.
- [ ] A baseline migration (`V1`) generated with `pg_dump` from the real schema, so an EMPTY database can be built
      from scratch (the old SQL in `db/legacy` cannot).

## Product
- [ ] Campaigns, Contracts, Support/Tickets and the notification bell show sample data (kept on purpose, to be built).
- [ ] Login still auto-connects Google using a browser token (`connectGoogleServices`) although the server-side Google
      connection exists; review whether that legacy path is still needed.
- [ ] `POST /api/v1/gmail/watch` returns 500 when Google rejects the token; it should return the same "reconnect"
      status as the import path.
- [ ] Frontend bundle budget warning: `activity-composer.component.ts` styles are 39 kB (budget 32 kB).

## Documentation
- [ ] Fill in the feedback destination in `docs/TESTER_GUIDE.md` (section 6) - currently a placeholder.
- [ ] Verify the tester guide's screen names (Profile / Connect Google / Admin > Users) against the real UI.
- [ ] Package the `extension/` folder for testers (not needed yet).
