# Deferred items ("see later")

Last updated 2026-10-23. Tick items off or delete them as they are done.

## Monitoring and operations
- [ ] **Alert email address.** `deploy/ops-setup.sh monitoring` needs `ALERT_EMAIL` (uptime check + alerts for 5xx, slow
      requests, restarts, Cloud Scheduler failures). Not run yet because no address has been chosen.
      Run it from **PowerShell / Cloud Shell, not Git Bash** (Git Bash rewrites `/paths`).
- [ ] Test one Cloud SQL backup restore on `econz-crm` (clone it, check the data, delete the clone). Backups, PITR (now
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
- [x] A separate production instance was created and deleted on 2026-10-23: not needed yet. One instance, `econz-crm`, serves
      the live app and local development. Create a production clone (procedure in `deploy/README.md`) before real
      users enter data that matters.
- [ ] **Spring Boot upgrade** 3.3.13 -> 3.5.x with spring-cloud-gcp 7.4.x. A first attempt broke
      `CalendarEventWorkerTest` (protobuf `NoClassDefFoundError`); do it in a staging environment.
- [ ] Flyway OSS 10.22 only lists PostgreSQL up to 17 (Cloud SQL is 18): it works with a warning; upgrade Flyway when a
      version supports 18.
- [ ] A baseline migration (`V1`) generated with `pg_dump` from the real schema, so an EMPTY database can be built
      from scratch (the old SQL in `db/legacy` cannot).

## Product
- [ ] Contracts and Support/Tickets show sample data (kept on purpose, to be built).
- [ ] Notifications: the bell is empty (the sample list and the timeline's browser-only notifications were removed on 2026-10-26).
      Needs a backend (table, endpoints, events such as new inbound email, meeting reminder, task assigned, campaign sent).
- [ ] Campaigns: phases 1-4 are built (campaigns, audience, emails, send queue + job, daily cap, unsubscribe, open/click
      tracking, reply attribution, analytics, journeys with per-sender approval). Not yet deployed/enabled: see
      `deploy/README.md` (Campaign sending). Still to build: bounce detection (parse mailer-daemon mail in the sender's
      inbox, or move to a mail provider), scheduling a campaign for its start date, ending a campaign at its end date,
      editing a journey while it runs, audiences from filters/saved views. Also:
      sender consent when journeys send automatically, a postal address in the email footer (CAN-SPAM), a timeline note on
      the contact when they unsubscribe. Plan: `Econz_CRM_Campaigns_Email_Plan.docx`.
- [ ] Login still auto-connects Google using a browser token (`connectGoogleServices`) although the server-side Google
      connection exists; review whether that legacy path is still needed.
- [ ] `POST /api/v1/gmail/watch` returns 500 when Google rejects the token; it should return the same "reconnect"
      status as the import path.
- [ ] Frontend bundle budget warning: `activity-composer.component.ts` styles are 39 kB (budget 32 kB).

## Documentation
- [ ] Fill in the feedback destination in `docs/TESTER_GUIDE.md` (section 6) - currently a placeholder.
- [ ] Verify the tester guide's screen names (Profile / Connect Google / Admin > Users) against the real UI.
- [ ] Package the `extension/` folder for testers (not needed yet).
