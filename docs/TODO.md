# Musubi - to do

The single to-do list. Last updated 2026-11-23, late evening. **Live: backend 00165-ttm (rel-20261123-5), frontend 00175-tv4 (rel-20261123-9), schema V78;
everything committed and pushed, git tree clean.** Rollback targets: backend 00164-n9r, frontend 00173-rch (the V78 migration only adds a permission, so rolling
the code back is safe). Tick an item off or delete it once it is done and checked.
Decisions, how things work and deploy history live in the project memory notes, not here.

Sections: 1 Go-live (do next) · 2 Security and access · 3 Operations · 4 Data and platform · 5 Product: Contracts ·
6 Product: Campaigns · 7 Product: everything else · 8 Documentation · 9 Not wanted / decided against · 10-11 Done recently

---

## 0. Remaining, in the order to do them
**Next few days (small, in your hands)**
1. [ ] **Switch on the testers** at Admin > Extension access (only Super Admins have it now), and give them extension **3.7.1**
       (`extension-dist/musubi-extension-3.7.1.zip`; extract over the old folder and click reload on the card). Older versions (3.5, 3.6) show errors.
2. [ ] **Look at what was deployed today** in both themes (nobody has seen it in a browser yet): the redesigned Extension access page (fixed frame,
       scrolling list, search, 10 per page), the new sidebar icons, "Musubi Assist" naming, the roomy white email paper in dark mode, the navy
       extension tab in Gmail and Calendar. Tell me what still looks wrong and I fix it.
3. [ ] **Send one test alert** (Monitoring > Alerting > Notification channels > Musubi alerts > Send test) so you know the email arrives and is not in spam.
4. [ ] **Privacy page contact details:** give me Econz's postal address and a privacy email if legal wants them on https://musubi.econz.ai/privacy.

**Chrome Web Store and everyone-gets-it rollout** (details in section 1)
5. [ ] Register the Web Store developer account (US$5, company Google account); create the reviewer test account (switched on, fake contacts); record a 2-minute
       video; take 1 to 5 screenshots; a support email.
6. [ ] Upload the zip as a Private item, submit, wait for review; then keep the extension ID (or add the new one to `CORS_ALLOWED_EXTENSION_IDS`).
7. [ ] Ask the Workspace admin to force-install the extension for the organisation by ID. From then on updates are: bump the version, upload, review.

**Before real production use** (not before test users, decided 2026-11-23)
8. [ ] Second project owner. 9. [ ] A dedicated database user instead of `postgres`. 10. [ ] Baseline migration (`V1`) and then clear the fake data
       (manual backup first). 11. [ ] Real list prices, Google Cloud SKUs, agreement wording check, sales incentive rule, signer designation (section 5).
12. [ ] Remove the legacy browser Google token path once everyone has connected Google (section 2). 13. [ ] Re-add `localhost` to Firebase and CORS only if you want local sign-in.

**When time allows**
14. [ ] Spring Boot 3.5 upgrade: test on a clone of the production database, then merge (branch `chore/spring-boot-3.5`, section 4).
15. [ ] Campaigns: footer postal address and bounce detection (section 6). 16. [ ] Support / Tickets is still sample data (section 7).
17. [ ] Smaller security items: single-use OAuth `state`, tests for the email-send and meeting-create access checks, remove Sheets/Drive scopes from the
       consent screen, Cloud Armor (section 2). 18. [ ] Frontend unit tests (none exist), tester guide screen names check, extension sign-in refresh, optional
       backend behind the load balancer as `api.musubi.econz.ai`.

---

## 1. Go-live: domain and extension (DONE; only extension follow-ups remain)
The app is live at **https://musubi.econz.ai** (frontend only; the backend keeps its run.app URL). Cloud Run domain mapping was not
possible (it needs Search Console ownership, which Pardhesh does not have; the admin controls the DNS), so a global external
Application Load Balancer sits in front of the frontend: NEG `econz-crm-frontend-neg` -> `econz-crm-frontend-bes` -> `econz-crm-urlmap`
-> `econz-crm-https-proxy` (managed certificate `econz-crm-cert`, ACTIVE, valid to 2027-02-18, renews itself) -> forwarding rules
`econz-crm-https-fr` (443) and `econz-crm-http-fr` (80, 301 to https), all on the global static IP `econz-crm-ip` = `34.110.191.42`
(the admin's DNS A record points `musubi.econz.ai` there). Backend CORS and `FRONTEND_URL` use the new origin (the two old run.app
frontend origins are still allowed); Firebase authorized domains and the browser-key referrers include it, and `localhost` was removed.
The OAuth client needed no change (sign-in is a Firebase popup on testing-pardhesh.firebaseapp.com; Google connect is a
server-side redirect through the backend). The old asia-south1 frontend stays for signing links already emailed to customers.

Domain route status:
- [x] 1. Admin picked `musubi.econz.ai` and added the A record (2026-11-20/22).
- [x] 2. Load balancer built (NEG, backend service, URL map, managed cert, HTTPS 443 + HTTP 80 redirect).
- [x] 3. Verified: HTTPS 200, deep routes 200, http redirects, valid Google-issued certificate (renews itself).
- [x] 4. App pointed at the new origin (backend rev 00160-4wf, Firebase authorized domains, browser key referrers).
- [x] 5. End-to-end sign-in test on the new address: passed (user, 2026-11-22; the only oddity was the signing page showing
      "link not valid" after a reload, fixed in `e39cfe0`, deployed 2026-11-22).
- [x] 6. Cleanup: us-central1 frontend deleted, tester guide URL updated. The old asia-south1 frontend stays (old signing links).
- [ ] Later, optional: put the backend behind the same load balancer as `api.musubi.econz.ai` (same IP, one more DNS line and
      certificate name); Cloud Armor in front.

### Extension (Musubi) - tracking
Built and tested 2026-11-23, pushed; the zip is built on demand (`deploy/package-extension.ps1`), not published anywhere:
- [x] Renamed to Musubi; new icons (toolbar, store sizes); popup reads its version from the manifest (3.6.0 since the green/theme update).
- [x] Logo only in Gmail and Calendar: the launcher tab on the right edge shows just the symbol (no name, no tooltip); clicking
      opens the panel, whose header is the symbol too. The name appears only in the popup and the sign-in wording.
- [x] Pointed at the new domain: `config.js` `WEB_BASE=https://musubi.econz.ai`; manifest hosts and the bridge match are
      musubi.econz.ai + the backend; the old run.app frontend hosts are removed. `API_BASE` stays the backend run.app address.
- [x] Works on any computer: ID fixed by the manifest `key` (`pegacmfnmobhnobaambpmjfnlldamppp`, pinned in the backend's
      `CORS_ALLOWED_EXTENSION_IDS`); the background finds the app tab by exact address; installing connects an already-open
      Musubi tab without a reload; `deploy/package-extension.ps1` builds `extension-dist/musubi-extension-<version>.zip`.
- [x] Tested in headless Edge from an extracted copy of the zip (16 checks): ID, config, backend reachable with CORS accepted from
      the extension origin, session handoff from the app page, launchers logo-only and opening, popup version. Gmail, Calendar and
      the app were stand-in pages under their real addresses.
- [x] **Real-account test done by the user (2026-11-23): passed, "good"** (install, sign in, Gmail and Calendar panels, contacts).
- [ ] Known limit: the extension's sign-in lasts about an hour and is renewed only while a Musubi tab is open. If it lapses the
      panel asks to sign in (opens Musubi). Option for later: let the extension refresh quietly in a background tab, or hold a
      refresh token (a security trade-off; not done).
- [ ] Open mail/calendar tabs need one reload after installing (Chrome does not inject into already-open Google pages).
- [x] **Who sees the extension is now chosen in Musubi (deployed 2026-11-23).** Admin > **Extension access**: one switch per person,
      search, "has it / does not" filter, bulk on/off for the people shown. Behind it is the permission `extension.use` (V78; only Super
      Admins have it by default, and always; a role can be given it too under Permissions). The server enforces it: every endpoint that
      exists only for the extension (`/api/v1/email/extension/**`, calendar `context` and `sync-event`) answers 403 `EXTENSION_NOT_ENABLED`
      to anyone not switched on. The extension (3.7.0) asks `GET /api/v1/email/extension/access` and shows nothing at all (no logo tab, no
      calls) unless the answer is yes; the answer is re-checked every few minutes and on every sign-in, so a change in Musubi shows up in
      Gmail and Calendar within minutes, with nothing to update or reinstall. The popup says "not switched on" when that is the case.
      A new person: install, open Musubi once and sign in, then the logo tab appears (the extension must know who they are first).
      NOTE: testers who have an older version (3.5/3.6) will get errors once V78 is live until they are switched on and updated.
- [x] **Store paperwork drafted 2026-11-23:** `docs/chrome-web-store/PRIVACY_POLICY.md` (fill in the legal entity name, postal address and
      privacy email, then publish at https://musubi.econz.ai/privacy: the page is built and live at https://musubi.econz.ai/privacy, deployed 2026-11-23; it names Econz IT Services Private Limited and points to the Musubi administrators, with no postal address or privacy email yet: add them if legal wants them) and
      `docs/chrome-web-store/STORE_LISTING.md` (name, summary, description, single purpose, a justification for every permission, the data-usage
      answers, visibility, reviewer notes, and the steps after approval). Removed the unused `activeTab` permission from the manifest so the
      review has less to question. Launcher tab (Gmail and Calendar) is now dark navy instead of blue so the logo no longer melts into it
      (extension 3.7.1; the zip is rebuilt).
- [ ] **For the Store review you need:** a dedicated test account in the Econz Workspace, switched on under Extension access, with fake contacts
      (reviewers cannot sign in with their own accounts because Musubi is Workspace-only), a 2-minute screen recording, 1 to 5 screenshots,
      a support email, and the privacy page live.
- [ ] **Distribution plan (decide and do):** Chrome Web Store, visibility **Private**/domain-only, plus the Workspace admin **force-installing**
      it for the whole organisation in the Admin console (Devices > Chrome > Apps & extensions > Users & browsers > add by extension ID).
      Result: nobody installs anything by hand, updates reach everyone automatically (publish a new version; Chrome updates within hours),
      and because who sees it is decided by the Extension access page, installing it for everyone is harmless (it stays invisible).
      Steps: (1) register a Chrome Web Store developer account (one-time US$5; use a company Google account, not a personal one);
      (2) write and host a privacy policy page (can be a page on musubi.econz.ai) and the permission justifications (storage, scripting,
      activeTab, Gmail and Calendar and Musubi hosts); (3) screenshots; (4) upload `extension-dist/musubi-extension-<version>.zip`,
      set visibility Private (or Unlisted), submit; review takes a few days and can be longer because of the Gmail host permission;
      (5) keep the extension ID: upload the existing key (the manifest `key`) when the Store allows it, otherwise add the new ID to
      `CORS_ALLOWED_EXTENSION_IDS` (comma-separated, so both can live side by side during the switch); (6) ask the Workspace admin to
      force-install it by ID for the organisation (or an org unit). Fallback while waiting for review: the zip + Load unpacked, as today.
      Self-hosted CRX force-install is possible but needs managed browsers and our own update server: not recommended.

## 2. Security and access
- [ ] **Second project owner.** Only `pardhesh.m@econz.net` is owner, so the secrets cannot be recovered if that account is lost.
      DECIDED 2026-11-23: do it before real production use, not before test users.
- [ ] **Remove the legacy browser-supplied Google token path** (`GoogleTokenService.resolveForRequest` /
      `rememberClientToken`, the login-time `connectGoogleServices` popup that asks for Gmail/Calendar scopes and keeps the
      token in `sessionStorage`). Since 2026-11-17 the path is SAFE (Google must confirm the token belongs to the user's own
      account, see `GoogleTokenService.belongsToUser`) but it still exists because not every user has connected Google on the
      server. Remove it once everyone has connected (check `user_oauth_tokens` for rows without a refresh token).
- [ ] **Database user.** The backend connects as `postgres` (superuser). Create a dedicated user with only the rights the app
      needs (Flyway needs DDL rights, so either a separate migration user or a owner-level app user) and switch `DB_USERNAME`.
      DECIDED 2026-11-23: kept as is for the test users; change before real production use.
- [x] `localhost` removed from Firebase Authorized domains (2026-11-22). Re-add it only when you want local sign-in (see below).
- [x] The hard-coded super admin address is gone (deployed 2026-11-23): the super admin is whoever holds the SUPER_ADMIN role
      (`UserService`/`RbacService` no longer special-case an email; the "fallback owner" of auto-created companies is the oldest
      Super Admin). Replaced the old protections with one rule: the last Super Admin cannot be deleted, demoted or have the role
      removed (`AdminService.requireAnotherSuperAdmin`). V78 gives the role back to the original owner only if nobody holds it, so no
      lockout is possible on deploy.
- [ ] Email/calendar hardening, smaller items from the 2026-11-17 review: make the OAuth `state` nonce single-use; unit tests for the
      new access checks on email send and meeting create.
- [x] **Campaign sending stays ON in production (DECIDED 2026-11-23)** (`CAMPAIGN_SENDING_ENABLED=true`; Scheduler jobs `crm-campaign-send`
      and `crm-campaign-journey-tick` run every minute). Nothing goes out unless a campaign owner starts a campaign or approves a
      journey; mail is sent from that person's own Gmail (about 40 a minute, 500 a day per sender), with an unsubscribe link at
      `CAMPAIGN_PUBLIC_BASE_URL` and open/click tracking. Still missing (section 6): the footer's postal address and bounce detection.
- [x] **"API key 1" deleted 2026-11-23.** It was a Vertex AI key tied to the service account `vertex-express@`, restricted to the Vertex AI API
      only. Nothing used it: the backend reaches Vertex with its own service account (Application Default Credentials, `GeminiClient`),
      no key exists in the repo, the extension or the Cloud Run settings, and the web app uses a different key (the Firebase browser key).
      A deleted key can be brought back for 30 days: `gcloud services api-keys undelete 3fe426fb-539e-48ba-937b-b0eeb93e5a5d`.
- [x] The two Gemini keys `connecter_project` and `synthetic_data_project` were deleted too (2026-11-23, at Pardhesh's request). Only the Firebase
      browser key is left. Restorable for 30 days: `gcloud services api-keys undelete 8bb3402a-98e3-48fd-87d4-7165428468ea` (connecter_project) /
      `91076be4-2de5-432a-8508-65a16aa7ba00` (synthetic_data_project).
- [ ] Cloud Armor / edge rate limiting (optional now). Since 2026-11-18 the app itself limits per client address: 60/min for the
      signing page, unsubscribe and the OAuth callback, 1200/min for campaign open/click links (`PublicRateLimiter`,
      `API_RATE_LIMIT_*` settings), on top of the 600/min per signed-in user. Google's pushes are verified by token instead.
      The in-app limit is per Cloud Run instance; an edge rule would add a global cap and block floods before they cost CPU.
- [ ] In the OAuth consent screen remove any Sheets / Drive scope (`drive.file`, `spreadsheets`) and disable the Sheets and
      Drive APIs if nothing else uses them (the app stopped asking for them on 2026-11-02).
- [ ] **Know and tell users:** the app asks for `gmail.readonly` and `gmail.send` (whole mailbox, send as the user), so anyone
      who can run the backend or read the database and key can reach connected mailboxes. The tester guide says so.
- [x] The OAuth consent screen is **Internal** and stays that way (DECIDED 2026-11-23: only Econz members use Musubi).
- [ ] Add `http://localhost:4200/*` back to the Firebase API key referrers, and to CORS, **only** when real data goes into
      prod and you want local sign-in (removed on purpose for now).

## 3. Operations
- [x] **Monitoring and alerts are ON (2026-11-23)**, emailing `pardhesh.m@econz.net` through the notification channel "Musubi alerts" (created with
      `python deploy/monitoring-setup.py`, safe to run again; no Cloud Shell needed). Two uptime checks every 5 minutes (backend health,
      https://musubi.econz.ai/) and nine alert policies: backend down, web app down, certificate under 14 days left, more than 5 server
      errors in 5 minutes, p95 latency above 5 s for 10 minutes, backend crashed or failed a health probe, a Cloud Scheduler job
      failed, database disk above 85 %, database CPU above 90 % for 15 minutes. Where to look: Google Cloud console > Monitoring >
      Alerting. To add a second address or a phone/Chat channel: Alerting > Edit notification channels, then add it to the policies.
- [ ] Alert follow-ups: send a test notification once (Monitoring > Alerting > Notification channels > Musubi alerts > Send test), and
      tune the thresholds after a week of real use if they are too noisy or too quiet.
- [ ] Re-check costs in the billing console once testers use the assistant (Vertex AI is the usage-based part).
- Not wanted: auto deploy from GitHub (a Cloud Build trigger). Deploys stay manual.

## 4. Data and platform
- [ ] **Clear the fake data** in `econz-crm-prod` just before real use (DECIDED 2026-11-23: the fake data stays for the test users;
      real data is not here yet, so this waits). Needs the baseline migration below so an empty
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
- **GROUND RULE (2026-11-23): an Econz team address (name@econz.net, or any sub-domain such as @demo.econz.net) can never become a CRM
  contact.** Enforced in three layers: `InternalContactPolicy` (backend, domains in `app.contacts.blocked-domains` /
  `CONTACTS_BLOCKED_DOMAINS`, default `econz.net`) is called first in the contact form (create, and a change of email), the Gmail and
  Calendar extension (create contact, and the "add attendee as contact" button, which goes through the same service) and the contract
  form's signing authority; the API answers 400 `INTERNAL_CONTACT_NOT_ALLOWED` with a plain message the screens and the extension show;
  and a database trigger (`V77`, `trg_contacts_block_internal_email`) refuses any insert, or change of email, to such an address as a
  last safety net. An unchanged legacy address still saves (so old contacts stay editable). Any NEW place that creates contacts must
  call the policy.
- [x] DECIDED 2026-11-23: contacts that already have an Econz address are **kept** (not deleted); the rule only stops new ones.
- [x] DECIDED 2026-11-23: campaign audiences are **not** restricted; an Econz address can still be imported into an audience.
- [ ] Customer signing authority can no longer be an Econz address (it would become a contact). For signing tests use an outside
      address (a personal Gmail), not @econz.net.
- [x] **Din-Ratti Private Limited removed from production (2026-11-23)**: the company, its 6 contacts (one was
      pardhesh.m@econz.net), 3 deals, contract ORD-IN-2026-0009, 6 email activities, 5 email threads, and every audit, notification,
      owner-history, share and pending-event row pointing at them. Nothing was shared with another company. Run as one transaction
      after a dry run; totals afterwards: 106 companies, 151 contacts, 178 deals, 8 contracts, 107 activities, 7 users. No manual backup
      was taken (the user said the data is fake); the 14 automatic backups and 7-day point-in-time logs still hold the old rows.
      The contract numbering counter was not rewound, so the next order skips 0009's slot only if it was the latest.

## 5. Product: Contracts
**Waiting on Pardhesh** (2026-11-23: real data is not available yet, so these wait)
- [ ] **Real list prices.** The 78 Orbit SKUs have SAMPLE prices (marked as sample). Replace them with Econz's real list price
      per plan and currency before go-live (Products & rates, open a SKU).
- [ ] **Google Cloud SKUs.** Not in the catalogue yet (e.g. Compute Engine). Need the list and, if Google Cloud orders print
      their own annexures, their text (category dialog on Products & rates).
- [ ] **Check the agreement wording.** Read the order and NDA previews on Contracts > Templates and edit if needed
      (legal form from the PAN, foreign customers by country, Flex "month-to-month", NDA term filled in; Bill To is not printed).
- [ ] **Sales incentive.** The deal type percentage (PSNB 20, BT 2, Renewal 5) is treated as the partner discount off list price,
      as in the Orbit form. If there is also a separate sales incentive, give the rule.
- [ ] Signer designation: confirm the Econz signer's designation (profile "Designation") is filled in.

**Contract flows tested by Pardhesh 2026-11-23: good** (send back unchanged, select-text comments, customer decline, phone numbers).

**Parked on purpose**
- [ ] **Orbit data import.** The `import_refs` table is ready; needs a sample export from Orbit when the time comes.

## 6. Product: Campaigns
- [ ] Bounce detection (parse mailer-daemon mail in the sender's inbox, or move to a mail provider).
- [ ] A postal address in the email footer (CAN-SPAM; needs the address from Pardhesh).
- [x] Sending is ON in production (decided 2026-11-23, see section 2). Setup notes: `deploy/README.md`. Plan: `Econz_CRM_Campaigns_Email_Plan.docx`.

## 7. Product: everything else
- [ ] Support / Tickets shows sample data (kept on purpose, to be built).
- [x] **Musubi theme redesign 2026-11-23** (in-app colours now follow the logo and login page, Light and Dark; one token file `frontend/src/styles/tokens.css`, dark override files deleted; 0 low-contrast text of 7,138 checked). Rules and rollback: `docs/DESIGN_SYSTEM.md`. Rollback tag `pre-musubi-theme`, frontend revision `00167-vxp`. Lint: `node frontend/scripts/check-colors.js`.
      **DEPLOYED**: frontend `econz-crm-frontend-00169-hrp` (rel-20261123-3; fixes: neutral modal scrim, emails on white in dark; earlier 00168-96j). Awaiting user review; if disliked, roll back. Campaign sending stays ON (decided).
- [x] **Design step 1 + localhost 2026-11-23**: light = cream + blue + green, dark = lighter navy + blue + green (tokens only). DEPLOYED frontend `00176-nvn` (rollback `00171-hz4`). **Localhost is ON for the UI series**: `cd frontend && npm start` -> http://localhost:4200, /api is proxied to the LIVE backend (same data as musubi.econz.ai; Origin stripped, no CORS change). `localhost` was added to the Firebase authorized domains and the browser API key referrers (`http://localhost:4200/*`). Remove both again when the UI series is finished. `npm run start:local` uses a backend on port 8080 instead (never against the prod DB).
- [x] **Green accent + mails/sign page/extension 2026-11-23**: logo green is the secondary accent (`--accent*` tokens: header ribbon, active nav, toggles, checkboxes, faint canvas wash; buttons/confirm/delete/status unchanged). Contract mails (`ContractMailer`), the signing page and the Chrome extension (now 3.6.0, zip `extension-dist/musubi-extension-3.6.0.zip`; testers must reload/replace it) use the Musubi palette. DEPLOYED: frontend `00171-hz4` (email editor text fix; earlier 00170-swn), backend `00163-4rt` (rollback `00169-hrp` / `00162-5mx`).
- [x] **2026-11-23 round DEPLOYED**: frontend `econz-crm-frontend-00167-vxp`, backend `econz-crm-backend-00162-5mx` (both image
      rel-20261123-1; V77 applied; trigger proven on the live database). Rollback: frontend `00166-9mf`, backend `00161-hj4`
      (V77 only adds a trigger, so rolling back the code is safe; the trigger stays and is harmless).
- [x] **Musubi rebrand DEPLOYED 2026-11-22** (frontend `econz-crm-frontend-00166-9mf`, image rel-20261122-1; backend
      `econz-crm-backend-00161-hj4`, image rel-20261122-1; includes the signing-page fix `e39cfe0`; pushed to origin/main at
      `848a6f9`). Rollback: frontend `00165-zqr`, backend `00160-4wf` (no database change, so rollback is safe).
      Checked after deploy: title and icons live, new login text in the live bundle, readiness UP, no errors, CORS accepts
      musubi.econz.ai and the extension ID and refuses a stranger origin. User tested it: good.
- [x] User test pass of the rebrand, login, animation and extension: done 2026-11-23, results good. New findings go here, one line each.
- [x] Dead login CSS removed 2026-11-23 (`.login-wrapper`, `.login-card`, orbs, `.btn-google` and friends: 110 lines in `styles.css` and
      `styles/modern.css`; the generated dark file no longer exists). Nothing used them.
- [ ] Rebrand leftovers, all optional: customer emails use a text header (MUSUBI), no logo image (mail clients strip
      inline SVG; would need a hosted PNG); the old Econz logo files in `frontend/public` and
      `frontend/src/assets` are unused but kept on purpose (campaign emails may embed them by URL); the in-app colours now follow
      the Musubi design (see the theme redesign line above).
- [x] Frontend bundle budget: **fixed.** Initial bundle is now 646 kB against the 700 kB budget (it was 905 kB before the theme rework
      removed the generated dark-mode stylesheet). The build now has no warnings at all (four Angular template warnings fixed too).
- [ ] No frontend unit-test runner is installed (`ng test` has nothing to run); only the backend (846 tests) is covered.

## 8. Documentation
- [ ] Verify the tester guide's screen names against the real UI once more after the domain change.

## 9. Not wanted / decided against
- Sharing or teams for contracts, report builder and saved views for contracts.
- Auto deploy from GitHub.
- Tester-feedback destination in the tester guide (not needed).
- Alert emails for now (see section 3).

## 10. Done recently (2026-11-22 and 23)
- 2026-11-23, committed (to be deployed by Pardhesh): wide emails scroll sideways inside their white paper (activity cards and the Emails tab) instead of being cut off at the right edge.
- 2026-11-23 evening (all deployed): per-person extension access (V78, Admin > Extension access, extension 3.7.1 with a navy launcher tab and no `activeTab`
  permission); the hard-coded super admin address removed (the last Super Admin cannot be deleted or demoted); monitoring and alerts to
  pardhesh.m@econz.net (2 uptime checks, 9 policies, `deploy/monitoring-setup.py`); all three unused API keys deleted (restorable 30 days); dead login CSS
  removed and the bundle under budget (646 kB, no build warnings); public privacy page at /privacy and the Web Store listing text
  (`docs/chrome-web-store/`); Extension access page redesigned; sidebar icons now describe their pages; assistant renamed "Musubi Assist"; dark-mode email
  paper padding and rounded corners.
- 2026-11-23 round: login page now fits any window with no scrolling (checked at 18 sizes in both themes, including 1279x643 and
  phones); the assistant was called "Musubi Assistant" (renamed "Musubi Assist" later the same day); the Gemini writing box can be dragged anywhere on the screen
  (double-click the header to put it back, arrow keys move it) and its dark-theme text is no longer green; the ground rule above.
- Domain live: `https://musubi.econz.ai` (load balancer, managed certificate, Firebase and CORS updated), end-to-end sign-in tested.
- Signing page: a reload after signing no longer shows "link not valid" (deployed 2026-11-22).
- Musubi rebrand built: logo, login page (light and dark), sign-in animation, header, favicon, product name in the app, emails,
  assistant ("Musubi Assistant") and docs (deployed 2026-11-22).
- Extension ready for testers (see the Extension tracker in section 1): renamed, logo-only launchers, new domain, zip builder,
  tested from an extracted zip.

## 10b. Done earlier (2026-11-17)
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
