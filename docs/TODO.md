# Musubi - to do

The single to-do list. Last updated 2026-11-18 (live: backend 00148-ct9 rel-20261118-3, frontend 00154-j5z rel-20261118-2). Tick an item off or delete it once it is done and checked.
Decisions, how things work and deploy history live in the project memory notes, not here.

Sections: 1 Go-live (do next) · 2 Security and access · 3 Operations · 4 Data and platform · 5 Product: Contracts ·
6 Product: Campaigns · 7 Product: everything else · 8 Documentation · 9 Not wanted / decided against · 10-11 Done recently

---

## 1. Go-live: domain and extension (do next)
Domain is `econz.cloud`; the app will be `<name>.econz.cloud` (frontend only; the backend keeps its run.app URL).
**Route (decided 2026-11-17):** Cloud Run domain mapping is out (needs Search Console ownership, which Pardhesh does not
have; the admin controls the DNS). Instead: a global external Application Load Balancer in front of the frontend, with a
Google-managed certificate. The admin only adds one A record. Global static IP **`econz-crm-ip` = `34.110.191.42`** is
reserved (not attached to anything yet).

**Status 2026-11-20: hostname is `musubi.econz.ai`** (note: `econz.ai`, not `econz.cloud`). Load balancer BUILT (steps 2 below):
NEG `econz-crm-frontend-neg` -> backend service `econz-crm-frontend-bes` -> URL map `econz-crm-urlmap` -> HTTPS proxy
`econz-crm-https-proxy` (managed cert `econz-crm-cert` for musubi.econz.ai, PROVISIONING) -> forwarding rules
`econz-crm-https-fr` (443) and `econz-crm-http-fr` (80, 301 redirect via `econz-crm-redirect-map`), all on `econz-crm-ip`.
**2026-11-22: DNS record in, cert ACTIVE, `https://musubi.econz.ai` serves the frontend (200, deep routes 200, http redirects).**
Done the same day: browser key referrers + Firebase authorized domains (musubi.econz.ai added, `localhost` removed), backend
rev 00160-4wf with `CORS_ALLOWED_ORIGINS` (musubi + the two old run.app origins) and `FRONTEND_URL=https://musubi.econz.ai`
(rollback 00159-25q), us-central1 frontend deleted, tester guide URL updated. The OAuth client needed NO change (sign-in is
a Firebase popup on testing-pardhesh.firebaseapp.com; Google connect is a server-side redirect via the backend).
STILL TO DO: step 5 (end-to-end sign-in test on the new address), then the extension.

Order:
- [ ] **1. Admin picks the application name** and creates the DNS A record `<name>.econz.cloud -> 34.110.191.42`
      (DNS-only if the DNS host proxies; allow `pki.goog` if there are CAA records). Can be done before the load balancer exists.
- [ ] **2. Build the load balancer** (needs the name): serverless NEG -> `econz-crm-frontend` (asia-south1), global backend
      service, URL map, managed certificate for `<name>.econz.cloud`, target HTTPS proxy, forwarding rule on 443 bound to
      `econz-crm-ip`, plus an HTTP->HTTPS redirect on 80. The certificate stays PROVISIONING until the A record is visible
      (usually 15-60 min). About 18 USD a month. Additive: the run.app URLs keep working throughout.
- [ ] **3. Verify:** `https://<name>.econz.cloud` serves the frontend, valid certificate, deep routes return 200, HTTP redirects.
- [ ] **4. Point the app at the new origin:** backend `CORS_ALLOWED_ORIGINS` and `FRONTEND_URL` (also the signing-link base;
      redeploy the backend, ideally with the next release), Firebase authorized domains (add the new one and remove
      `localhost`), and two console-only edits: the OAuth client's authorized JavaScript origins and the Firebase browser key's
      website restrictions (`https://<name>.econz.cloud/*`). `apiBaseUrl` stays on the backend run.app URL, so no frontend
      rebuild. Users sign in again after the cutover. **Keep the old asia-south1 frontend** (its address is in signing links
      already emailed to customers).
- [ ] **5. End-to-end test** on the new address: sign in, connect Google, data loads, email/calendar sync, signing link, sign out.
- [ ] **6. Cleanup:** delete the unused `us-central1` frontend (`econz-crm-frontend`, created 2026-11-16 for the abandoned
      Cloud Run mapping route); update the tester guide URL.
- [ ] Later, optional: put the backend behind the same load balancer as `api.<name>.econz.cloud` (same IP, one more DNS line
      and certificate name); Cloud Armor in front.
- [ ] **Extension: renamed to Musubi (2026-11-22, with new icons, popup, Gmail and Calendar launchers).** The hosts below are
      STILL OLD: add `https://musubi.econz.ai/*` to `host_permissions` and the `crm-bridge.js` match, check `config.js`, and
      drop the old run.app frontend hosts, before anyone installs it. Original item: put the new domain in `host_permissions` and the `crm-bridge.js` match in `extension/manifest.json`
      **before** distributing (adding hosts later forces users to re-approve), set it in `extension/config.js`, drop
      the old `xeuhfncoxa` / `asia-south1` frontend hosts. The ID is fixed by the manifest `key`
      (`pegacmfnmobhnobaambpmjfnlldamppp`) and is already pinned in `CORS_ALLOWED_EXTENSION_IDS`.
- [ ] **Decide how testers get the extension:** zipped folder + "Load unpacked" (fixed ID, works now), or Chrome Web Store
      as Private (needs privacy policy, permission justifications, screenshots; the Store assigns its own key, so copy it
      into the manifest and update `CORS_ALLOWED_EXTENSION_IDS`), later "private to domain" or Workspace force-install.
      Optional: a server-side switch so only approved users see the sidebar.
- [ ] **Package the `extension/` folder** for testers once the domain is in it.
- [ ] Update the sign-in URL in `docs/TESTER_GUIDE.md` to the new domain.

## 2. Security and access
- [ ] **Second project owner.** Only `pardhesh.m@econz.net` is owner, so the secrets cannot be recovered if that account is lost.
- [ ] **Remove the legacy browser-supplied Google token path** (`GoogleTokenService.resolveForRequest` /
      `rememberClientToken`, the login-time `connectGoogleServices` popup that asks for Gmail/Calendar scopes and keeps the
      token in `sessionStorage`). Since 2026-11-17 the path is SAFE (Google must confirm the token belongs to the user's own
      account, see `GoogleTokenService.belongsToUser`) but it still exists because not every user has connected Google on the
      server. Remove it once everyone has connected (check `user_oauth_tokens` for rows without a refresh token).
- [ ] **Database user.** The backend connects as `postgres` (superuser). Create a dedicated user with only the rights the app
      needs (Flyway needs DDL rights, so either a separate migration user or a owner-level app user) and switch `DB_USERNAME`.
- [ ] **Remove `localhost` from Firebase Authentication > Settings > Authorized domains** before production (it lets a sign-in
      popup run from a local copy of the app). Found in the 2026-11-18 review.
- [ ] Email/calendar hardening, smaller items from the 2026-11-17 review: make the OAuth `state` nonce single-use; stop hardcoding `pardhesh.m@econz.net` as bootstrap
      admin and fallback owner (`UserService.isBootstrapAdminEmail`, `AdminService.deleteUser`); unit tests for the new access
      checks on email send and meeting create.
- [ ] Campaign sending is ON in production (`CAMPAIGN_SENDING_ENABLED=true`) while the Campaigns section still lists a postal
      address in the footer and bounce detection as open: confirm that is intended before real sends.
- [ ] **"API key 1"** (Vertex AI only, no app restriction): find what uses it, then delete or restrict it. Also the Gemini
      keys `connecter_project` and `synthetic_data_project` if they are not used.
- [ ] Cloud Armor / edge rate limiting (optional now). Since 2026-11-18 the app itself limits per client address: 60/min for the
      signing page, unsubscribe and the OAuth callback, 1200/min for campaign open/click links (`PublicRateLimiter`,
      `API_RATE_LIMIT_*` settings), on top of the 600/min per signed-in user. Google's pushes are verified by token instead.
      The in-app limit is per Cloud Run instance; an edge rule would add a global cap and block floods before they cost CPU.
- [ ] In the OAuth consent screen remove any Sheets / Drive scope (`drive.file`, `spreadsheets`) and disable the Sheets and
      Drive APIs if nothing else uses them (the app stopped asking for them on 2026-11-02).
- [ ] **Know and tell users:** the app asks for `gmail.readonly` and `gmail.send` (whole mailbox, send as the user), so anyone
      who can run the backend or read the database and key can reach connected mailboxes. The tester guide says so.
- [ ] The OAuth consent screen is **Internal** (only Workspace users can sign in). If testers are outside the Workspace,
      publish as External with test users or go through verification.
- [ ] Add `http://localhost:4200/*` back to the Firebase API key referrers, and to CORS, **only** when real data goes into
      prod and you want local sign-in (removed on purpose for now).

## 3. Operations
- [ ] Monitoring and alerts: **skipped on purpose for now.** When wanted, run `deploy/ops-setup.sh monitoring` from Cloud
      Shell (needs the gcloud alpha/beta components, not installed locally) with `ALERT_EMAIL=pardhesh.m@econz.net`.
- [ ] A Cloud Scheduler failure alert (part of the monitoring script).
- [ ] Re-check costs in the billing console once testers use the assistant (Vertex AI is the usage-based part).
- Not wanted: auto deploy from GitHub (a Cloud Build trigger). Deploys stay manual.

## 4. Data and platform
- [ ] **Clear the fake data** in `econz-crm-prod` just before real use. Needs the baseline migration below so an empty
      database can be rebuilt; take a manual backup first (`gcloud sql backups create --instance econz-crm-prod`).
- [ ] A baseline migration (`V1`) generated with `pg_dump` from the real schema, so an EMPTY database can be built from
      scratch (the old SQL in `db/legacy` cannot).
- [ ] **Spring Boot upgrade** is DONE on branch `chore/spring-boot-3.5` (Boot 3.5.16, spring-cloud-gcp 7.4.10, firebase-admin 9.12.0;
      the old `gax` pins were what broke Pub/Sub: removed). All 753 unit tests pass. STILL TO DO before merging to `main`: boot it
      against a clone of `econz-crm-prod`, click through sign-in, Gmail/Calendar sync (on the deployed clone, not locally), contracts
      PDF, campaigns and the assistant, then merge and deploy.
- [ ] Flyway OSS 10.22 only lists PostgreSQL up to 17 (Cloud SQL is 18): works with a warning; upgrade when a version supports 18.
- Working rule: one live database, `econz-crm-prod`. For major changes clone it to a temporary instance, test there, deploy,
  delete the clone (see `deploy/README.md`). Never run a local backend against prod; no Google flows on a clone.

## 5. Product: Contracts
**Waiting on Pardhesh**
- [ ] **Real list prices.** The 78 Orbit SKUs have SAMPLE prices (marked as sample). Replace them with Econz's real list price
      per plan and currency before go-live (Products & rates, open a SKU).
- [ ] **Google Cloud SKUs.** Not in the catalogue yet (e.g. Compute Engine). Need the list and, if Google Cloud orders print
      their own annexures, their text (category dialog on Products & rates).
- [ ] **Check the agreement wording.** Read the order and NDA previews on Contracts > Templates and edit if needed
      (legal form from the PAN, foreign customers by country, Flex "month-to-month", NDA term filled in; Bill To is not printed).
- [ ] **Sales incentive.** The deal type percentage (PSNB 20, BT 2, Renewal 5) is treated as the partner discount off list price,
      as in the Orbit form. If there is also a separate sales incentive, give the rule.
- [ ] Signer designation: confirm the Econz signer's designation (profile "Designation") is filled in.

**Still to test in the browser** (built 2026-11-16, not exercised): "Send back unchanged", select-text comments (quote),
customer decline, phone numbers.

**Parked on purpose**
- [ ] **Orbit data import.** The `import_refs` table is ready; needs a sample export from Orbit when the time comes.

## 6. Product: Campaigns
- [ ] Bounce detection (parse mailer-daemon mail in the sender's inbox, or move to a mail provider).
- [ ] A postal address in the email footer (CAN-SPAM; needs the address from Pardhesh).
- [ ] Turn sending on when ready: `CAMPAIGN_SENDING_ENABLED`, `CAMPAIGN_PUBLIC_BASE_URL`, scheduler jobs (see `deploy/README.md`).
      Plan: `Econz_CRM_Campaigns_Email_Plan.docx`.

## 7. Product: everything else
- [ ] Support / Tickets shows sample data (kept on purpose, to be built).
- [ ] **Musubi rebrand: DEPLOY.** Built and committed locally 2026-11-22, NOT deployed (user: hold until more changes are made).
      Together with it, the undeployed signing-page fix (`e39cfe0`: a reload after signing shows the result, not "link not
      valid"). Both frontend and backend need a build and deploy (backend: the contract emails, assistant prompts and the
      Google client name changed). After deploying, check: login in light and dark, the sign-in animation, the header, a
      contract email to a customer (header strip now reads MUSUBI), Musubi Assist.
- [ ] Rebrand leftovers, all optional: customer emails use a text header (MUSUBI), no logo image (mail clients strip
      inline SVG; would need a hosted PNG); the old login styles (`.login-wrapper`, `.login-card`, orbs) are dead CSS in
      `styles.css`, `modern.css` and the generated dark file; the old Econz logo files in `frontend/public` and
      `frontend/src/assets` are unused but kept on purpose (campaign emails may embed them by URL); the in-app colours are
      unchanged by decision (only logo, login, favicon, extension and the sign-in animation follow the new design).
- [ ] The frontend bundle budget warning is back (initial 905 kB vs 700 kB budget; the Musubi logo components and the
      sign-in animation overlay are in the initial bundle). It is a warning, not a failure.
- [ ] No frontend unit-test runner is installed (`ng test` has nothing to run); only the backend (831 tests) is covered.

## 8. Documentation
- [ ] Verify the tester guide's screen names against the real UI once more after the domain change.

## 9. Not wanted / decided against
- Sharing or teams for contracts, report builder and saved views for contracts.
- Auto deploy from GitHub.
- Tester-feedback destination in the tester guide (not needed).
- Alert emails for now (see section 3).

## 10. Done recently (2026-11-17)
- Dashboard redesign (theme-aware palette, chart widgets, compact sizing, four tiles per row); smooth theme switch; dialog and dropdown fixes.
- Permissions audit: 17 unused permissions removed (V69), create buttons and routes follow the permission rules, admin pages open for permission holders, revoked access redirects to the dashboard.
- Profile pictures in Contracts and Campaigns; assistant guide and navigation updated.
- Live updates for the contract form and ownership reassignment; activity-composer styles split (budget warning gone).
- Email/calendar security fixes: browser tokens must belong to the user, send/meeting access checks, Google disconnected when a user is deleted, Pub/Sub verifier fails closed, failed invites reported.
- 2026-11-18 review fixes: sign-in requires a verified email and never re-links an account to another identity; the API
  routes on the normalised path, refuses path tricks and never hands a controller an empty user; per-address limits on
  public endpoints; received emails cannot cover the CRM screen (pinned positioning stripped, body contained); campaign
  limit lowered to 500/day per sender for Workspace too (documented in `application.yml`).
- Email/calendar end-to-end test passed; fixed during it: thread card refresh on replies, large inline images, mail deleted
  in Gmail kept as "Deleted in Gmail", pasted signatures mangled on send.

## 11. Done earlier (2026-11-16)
- Frontend clone in us-central1; extension has a fixed `key`; extension ID pinned in the backend CORS settings.
- Token encryption fails closed (refuses to start without `GOOGLE_TOKEN_ENC_KEY`, unless `ALLOW_PLAINTEXT_TOKENS=true`).
- Verified 0 plaintext tokens in `user_oauth_tokens`.
- Production database `econz-crm-prod` (clone, 14 backups / 7 days of logs); old `econz-crm` deleted; restore and
  point-in-time clones tested and deleted.
- Backend runs as the dedicated service account `econz-crm-run` (no more project-wide Editor); live backend rev 00143-926.
- `POST /gmail/watch` returns the 409 reconnect answer when Google rejects the token.
- Tester guide corrected; commits pushed to `origin/main`.
