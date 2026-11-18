# Econz CRM - to do

The single to-do list. Last updated 2026-11-17. Tick an item off or delete it once it is done and checked.
Decisions, how things work and deploy history live in the project memory notes, not here.

Sections: 1 Go-live (do next) · 2 Security and access · 3 Operations · 4 Data and platform · 5 Product: Contracts ·
6 Product: Campaigns · 7 Product: everything else · 8 Documentation · 9 Not wanted / decided against · 10 Done recently

---

## 1. Go-live: domain and extension (do next)
Domain is `econz.cloud`; the app will be `<name>.econz.cloud` (frontend only; the backend keeps its run.app URL).

- [ ] **Pick the hostname** (for example `crm.econz.cloud`).
- [ ] **DNS and Search Console.** Who can add DNS records, and verify `econz.cloud` in Search Console for
      `pardhesh.m@econz.net` (needed before Cloud Run will map it).
- [ ] **Map the hostname** to the `us-central1` frontend (`econz-crm-frontend`, created 2026-11-16 because domain mappings
      are not available in asia-south1). The asia-south1 frontend stays as a fallback. Add the DNS records Cloud Run
      returns; the certificate takes minutes to an hour.
- [ ] **Update every place that holds the old frontend URL:** backend `CORS_ALLOWED_ORIGINS` and `FRONTEND_URL`
      (also the signing-link base), Firebase authorized domains, Google OAuth authorized JS origins, Firebase API key
      referrers (website restrictions). The OAuth redirect URI and `apiBaseUrl` stay on the backend run.app URL, so no
      frontend rebuild is needed. Users sign in again after the cutover.
- [ ] **Extension.** Put the new domain in `host_permissions` and the `crm-bridge.js` match in `extension/manifest.json`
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

## 10. Done recently (2026-11-16)
- Frontend clone in us-central1; extension has a fixed `key`; extension ID pinned in the backend CORS settings.
- Token encryption fails closed (refuses to start without `GOOGLE_TOKEN_ENC_KEY`, unless `ALLOW_PLAINTEXT_TOKENS=true`).
- Verified 0 plaintext tokens in `user_oauth_tokens`.
- Production database `econz-crm-prod` (clone, 14 backups / 7 days of logs); old `econz-crm` deleted; restore and
  point-in-time clones tested and deleted.
- Backend runs as the dedicated service account `econz-crm-run` (no more project-wide Editor); live backend rev 00143-926.
- `POST /gmail/watch` returns the 409 reconnect answer when Google rejects the token.
- Tester guide corrected; commits pushed to `origin/main`.
