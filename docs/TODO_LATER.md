# Deferred items ("see later")

Last updated 2026-11-16. Tick items off or delete them as they are done.

## Production go-live checklist (do these together)
Found in the 2026-11-02 log and security review (logs healthy, no leak found). Items marked "see below" are already
listed further down; they are repeated here so the whole go-live set is in one place.

**Blockers**
- [x] **Separated 2026-11-16:** live backend (rev 00143-926) uses `econz-crm-prod`; the old `econz-crm` is stopped and can be deleted.
      Original note, kept for context: **Separate the development database from production.** Today local runs and the live app share `econz-crm`. A local
      backend without `GOOGLE_TOKEN_ENC_KEY` writes users' Google tokens in plaintext into that shared database, and
      runs the background Gmail/Calendar sync with real users' tokens. Give development its own database (clone, see
      `deploy/README.md`).
- [x] **Make token encryption fail closed** (done 2026-11-16, not deployed yet). `TokenCrypto` now refuses to start without
      `GOOGLE_TOKEN_ENC_KEY` unless `ALLOW_PLAINTEXT_TOKENS=true`. The live service already has the key. Local runs now need
      one of the two (and must not point at a shared DB with real tokens).
- [x] (verified 0 on 2026-11-16) **Verify no plaintext tokens exist.** Run against the database (expect 0):
      `SELECT count(*) FROM user_oauth_tokens WHERE access_token NOT LIKE 'enc1:%' OR refresh_token NOT LIKE 'enc1:%';`
- [ ] **Pin the Chrome extension ID** (`CORS_ALLOWED_EXTENSION_IDS`) once the extension is published (see Security below).

**Soon after**
- [ ] **Dedicated Cloud Run service account** (plan: `econz-crm-run@testing-pardhesh.iam.gserviceaccount.com` with
      cloudsql.client, aiplatform.user, pubsub.publisher/subscriber, logging.logWriter, monitoring.metricWriter,
      cloudtrace.agent, and secretAccessor on the four secrets; Firebase only verifies tokens, needs no role). The backend runs as the default compute service account, which has
      project-wide Editor. Create one that can only reach Cloud SQL, the three secrets (`GOOGLE_TOKEN_ENC_KEY`,
      `GOOGLE_OAUTH_STATE_SECRET`, DB password) and Pub/Sub; deploy with `--service-account`.
- [ ] **Second project owner.** Only `pardhesh.m@econz.net` is owner, so the secrets cannot be recovered if that account
      is lost.
- [ ] **Remove the legacy browser-supplied Google token path** (`GoogleTokenService.resolveForRequest` /
      `rememberClientToken`) once everyone has connected on the server (see Product below).

**Domain and extension rollout**
- [ ] Frontend now also runs in us-central1 (`econz-crm-frontend`, created 2026-11-16, no domain yet) because Cloud Run domain
      mappings need it. Backend and Cloud SQL stay in asia-south1. The domain is `econz.cloud`; hostname still to choose.
      The extension has a fixed `key` in `manifest.json` (ID `pegacmfnmobhnobaambpmjfnlldamppp`): pin
      `CORS_ALLOWED_EXTENSION_IDS` to it. If the extension is later published to the Web Store, copy the Store's key
      instead and update the ID.
- [ ] Custom domain (waiting for approval). Add it next to the old one, then cut over: DNS / Cloud Run mapping or load
      balancer, Firebase authorized domains, Google OAuth origins and redirect URI, `CORS_ALLOWED_ORIGINS`,
      `environment.prod.ts` `apiBaseUrl`, `FRONTEND_URL`, Gmail push and Calendar webhook URLs. Users sign in again after.
- [ ] Extension: put the new domain in `host_permissions` and the `crm-bridge.js` match **before** publishing (adding
      hosts later forces users to re-approve), set it in `extension/config.js`, drop the old `xeuhfncoxa` host.
- [ ] Publish the extension to the Chrome Web Store as **Private** (trusted testers = the pilot users) first, later
      "private to domain" or Workspace admin force-install by group. Needs a privacy policy, permission justifications
      and screenshots. Optional: a server-side switch so only approved users see the sidebar.

**Also for go-live (already listed below):** alert email + `ops-setup.sh monitoring`, `ops-setup.sh sql`, a tested
backup restore, the unrestricted "API key 1", and the tester-guide feedback destination.

**After the Export to Sheets removal (2026-11-02):** in the Google Cloud console remove any Sheets / Drive scope (`drive.file`, `spreadsheets`) from the OAuth consent screen, and disable the Google Sheets API and Google Drive API for the project if nothing else uses them. The app no longer asks for them.

**Know and tell users:** the app asks for `gmail.readonly` and `gmail.send` (whole mailbox, send as the user), so anyone
who can run the backend or read the database and key can reach connected mailboxes. Tell pilot users plainly.

## Monitoring and operations
- [ ] **Alert email address.** `deploy/ops-setup.sh monitoring` needs `ALERT_EMAIL` (uptime check + alerts for 5xx, slow
      requests, restarts, Cloud Scheduler failures). Not run yet because no address has been chosen.
      Run it from **PowerShell / Cloud Shell, not Git Bash** (Git Bash rewrites `/paths`).
- [ ] Test one Cloud SQL backup restore on `econz-crm` (clone it, check the data, delete the clone). Backups, PITR (now
      14 backups / 7 days of logs once `ops-setup.sh sql` is run) and deletion protection are already enabled.
- [ ] `deploy/ops-setup.sh sql` (longer backup retention) - not run yet.
- Not wanted: auto deploy from GitHub (a Cloud Build trigger). Deploys stay manual.

## Security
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
- [ ] Support/Tickets shows sample data (kept on purpose, to be built).
- [ ] Campaigns: still to build: bounce detection (parse mailer-daemon mail in the sender's inbox, or move to a mail
      provider) and a postal address in the email footer (CAN-SPAM; needs the address from Pardhesh).
      Plan: `Econz_CRM_Campaigns_Email_Plan.docx`.
- [ ] Live updates for the contract form and for ownership reassignment (the other pages update on their own).
- [ ] Login still auto-connects Google using a browser token (`connectGoogleServices`) although the server-side Google
      connection exists; review whether that legacy path is still needed.
- [x] `POST /api/v1/gmail/watch` now returns the 409 GOOGLE_REAUTH_REQUIRED answer when Google rejects the token
      (2026-11-16, not deployed yet).
- [ ] Frontend bundle budget warning: `activity-composer.component.ts` styles are 39 kB (budget 32 kB).

## Documentation
- [ ] Fill in the feedback destination in `docs/TESTER_GUIDE.md` (section 6) - currently a placeholder.
- [ ] Verify the tester guide's screen names (Profile / Connect Google / Admin > Users) against the real UI.
- [ ] Package the `extension/` folder for testers (not needed yet).
