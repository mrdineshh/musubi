# Musubi - to do

The single to-do list. Last updated 2026-12-08. **Live: backend 00192-zgp, frontend 00212-m8d (rel-20261208-3: only the campaign
owner changes a campaign; rel-20261208-2: Home team box shows the team's deals, smaller Profile > Home tab; rel-20261208-1: Home page
replaces the Dashboard); `main` = `dev` at the release commit, tag `rel-20261208-3`; schema V86.** Rollback targets: backend 00191-46l
(00190-m9g before the Home fix), frontend 00211-zcq. Work is committed on `dev`; a release merges `dev` into `main` and deploys from `main` (see `CLAUDE.md`).
**To check:** the "Round 2026-12-08" list in section 0.
Tick an item off or delete it once it is done and checked.
Decisions, how things work and deploy history live in the project memory notes, not here.

Sections: 1 Go-live · 2 Security and access · 3 Operations · 4 Data and platform · 5 Product: Contracts ·
6 Product: Campaigns · 7 Product: everything else · 8 Documentation · 9 Not wanted / decided against · 10-11 Done recently

---

## 0. Remaining, in the order to do them
**Round 2026-12-08 (LIVE 2026-12-08; to check)**
- [ ] **Home page** (rel-20261208-1): open Home as a rep, a manager with several teams, RevOps, Marketing and an admin. Figures are real and
      your own; no reply-needed emails, no tasks, no Ask Musubi; lists scroll inside their boxes; the team switcher is on the right.
- [ ] **Team box** (rel-20261208-2): a manager's team box counts every deal whose Assigned team is that team, whoever owns it (same as the
      admin view). The table "Open deals in this team" lists deal, stage, value, close date and status, soonest close date first; a row
      opens the deal only if you may see it. Sujeeth's team no longer shows a row per person.
- [ ] **Profile > Home tab** (rel-20261208-2): text and spacing match the other Profile tabs; change sections, quick actions, stalled days
      and teams, Save, then check Home follows; Reset goes back to the role's default.
- [ ] **Campaign editing is owner-only** (rel-20261208-3): open someone else's campaign as another Marketing person and as an admin. You see
      it and its results but no Edit, Delete, status, audience, email, journey, approve or send buttons; the owner still has them all.
      A campaign manager can still hand a campaign to someone else (who then becomes its only editor).

**Tested by the user 2026-12-03: all good (deployed 2026-12-01 and 2-12)**
- [x] **Word copy** of an order and an NDA in Google Docs (changed 2026-12-01: borders now have a thickness and colour, signature and title
      boxes are narrower and centred like the PDF). Check boxes, borders and the signature area against the PDF.
- [x] **Sending approval:** a campaign with a journey cannot be activated, resumed or scheduled until its owner clicks **Approve sending** on the
      Journey tab (banner, greyed buttons). "Enterprise Sales Campaign" (paused) lost its automatic approval (V81) and needs one before resuming.
      A manager sees the owner's name and no approve button.
- [x] **Live journey view** (run a small journey to your own addresses, waits of a few minutes, one condition): glowing cards where people are,
      waiting people on the Wait card, Yes/No split on the condition, tinted path, "How far along" percentage and finishing date, refresh without
      reloading; pause turns the cards amber; clicking the line at the bottom of a glowing card lists the people (shared dialog style).
- [x] **End date warning:** an end date shorter than the journey's waits shows a warning in the designer and, once running, in "How far along".
- [x] **Gemini with campaign context:** "write the first email" without describing the campaign; a follow-up for people who clicked, with
      **Same design as** the first email; **Write with Gemini** on an empty journey step, then save the journey. Check that answers use the
      campaign's details and invent no facts or links. (Real Gemini answers have not been seen yet.)
- [x] **Campaign whose dates have passed:** the list and the page say "Dates have passed", Activate is greyed out, "Change dates" opens the form.
- [x] **Reminder:** give a draft a start date at least two days ahead, then leave it unscheduled: the day before it, between 9:00 and 9:15 IST,
      its owner gets one in-app notification (no email).

**Round 2026-12-07 (LIVE 2026-12-07; tested by the user 2026-12-07: all good)**
- [x] **Campaign links on musubi.econz.ai** (rel-20261207-3, backend 00188-z7z): the load balancer sends `/api/v1/public/campaign/*` to
      the backend; `CAMPAIGN_PUBLIC_BASE_URL=https://musubi.econz.ai`, `TRUSTED_PROXY_IPS=34.110.191.42`. Send a small campaign to
      yourself: hover the unsubscribe link (musubi.econz.ai), open it (confirmation page), opens and clicks still counted. Do not
      delete that campaign before testing (see "Next"). Older emails keep their run.app links, which still work.
- [x] **Property type icons** (rel-20261207-3, frontend 00210-xhb): New Property dialog and the properties table use line icons.
- [x] **Phone layout** (rel-20261207-1, frontend 00208-hjs): open the site on a phone. Check: record pages scroll as one page (Edit / Delete
      stay at the top); list tables slide sideways with the name column pinned; the search icon in the header opens search; the bell opens
      a full-width panel; the menu drawer; Musubi Assist is a round button bottom right; Teams cards show their buttons without hovering;
      on an iPhone, tapping a text box does not zoom the page. The laptop view should look unchanged.
- [x] **"A new version of Musubi is available"** (rel-20261207-2, frontend 00209-zh6): after the NEXT frontend deploy, an open tab shows
      the notice within about 5 minutes (at once when you switch back to the tab); Reload loads the new version, Later hides it for
      30 minutes. Tabs opened before 00209 do not have the notice yet. `theme-init.js` is no longer cached for a year.

**Round 2026-12-04b (LIVE 2026-12-04, rel-20261204-4; tested by the user 2026-12-04: all good)**
- [x] Record Visibility: a person waiting for a role shows "View only, awaiting a role" and its own note (full view, cannot change anything),
      no longer the administrators' wording. Access itself is unchanged (intended).
- [x] Permissions > People: people waiting for a role are no longer listed; only people with a role can be selected.
- [x] Audit log: the table fills the page width.
- [x] In-memory cache: going back to a list, record, contract, dashboard or saved report is instant. Memory only, cleared on sign-out, on any
      change made in this browser, and on any change reported by the live-updates feed (others' edits); records live 3 minutes at most.
      Campaigns, mail, calendar, notifications, permissions, audit logs and bugs are never cached. Check that another person's edit still
      shows up within a few seconds.
- [x] Contracts and campaigns: about 55 subtitles, hints and notes shortened to what the user needs (no flow changes).
- [x] Calendar: reconnecting Google no longer logs "Failed to stop watch channel" (live in backend 00186-29s).

**Next**
- [x] **FIXED 2026-12-07 (rel-20261207-4, V85): unsubscribe links keep working after their campaign or email is deleted** (codes kept in
      `campaign_unsubscribe_links`; the test email's link says it is a test). Links of campaigns deleted before V85 stay dead.
      Original finding: **Unsubscribe links stop working when their campaign is deleted** (found 2026-12-07). Deleting a campaign, or one of its emails,
      cascade-deletes its `campaign_sends` rows, and the unsubscribe link looks its code up there, so every link already sent answers
      "Link not found" (also the one-click List-Unsubscribe that Gmail uses). Seen live: emails sent 2026-12-01 from a campaign deleted
      at 11:41 UTC the same day; their unsubscribe clicks on 12-07 all returned 404. Fix: keep the unsubscribe codes (code, address,
      campaign, sent date) in their own table that a delete does not touch (new migration, backfilled from `campaign_sends`), and give the
      test email's placeholder link a page that says it is a test instead of "Link not found".
- [x] Automatic bug finding phases 2 and 3 are LIVE (2026-12-03, job `crm-workflow-check` every 15 minutes; runs fine on Spring Boot 4). Bugs page checked
      2026-12-04, two open issues (both marked resolved by the user 2026-12-07):
      - "Emails are waiting to be retried for too long" (last seen 2026-12-03 17:45): the emails parked by the deleted-record bug fixed on 12-03; the
        check ran about 60 times since without finding it again. Nothing to fix: mark it resolved.
      - "Failed to stop watch channel" (3 times on 12-04, Google connect callback): reconnecting Google tried to stop the calendar watch that the
        disconnect had already stopped, and Google answered 404. Harmless (a new watch was created each time). FIXED, LIVE and checked 2026-12-04 (00186-29s): a 404
        when stopping a watch is now logged as "already gone" (info), other failures still warn. Mark it resolved.

**Tested by the user 2026-12-01: good**
- [x] Spring Boot 3.5 upgrade on the live site (merged into `main`); the non-admin linking fix; bug finding; the audit log entries.

**Check on the live site** (earlier releases)
- [x] **Sign-in under our own address (2026-11-30, confirmed 2026-12-03):** the window shows musubi.econz.ai. If anyone still sees `redirect_uri_mismatch` on
      2026-12-01, look again. Do not remove either redirect URI.
- [x] Deactivate/Activate, Teams for view-only people, typed signature (confirmed 2026-11-30).
1. [x] **Organisation sign-in** (tested by the user 2026-11-30): an `@econz.net` account that is new to the CRM sees the view-only banner, no admin screens or audit logs, and
       cannot save; an admin gets "New person waiting for a role", assigns a role, and the person can then work and connect Gmail.
2. [x] **Contracts on records (confirmed 2026-12-03):** a contact shows only the contracts they sign; a colleague who signs nothing shows "No contracts on file"; the
       signing authority's name on a contract opens that contact.
3. [x] **Audit logs (confirmed 2026-12-03)** show a record being opened and edited. **Signature:** a drawn one looks the same in the document.
4. [x] **Support removal (confirmed 2026-12-03):** no Support entry in the sidebar, no Support Tickets card on record pages.

**Decide**
- [x] Automatic bug finding (decided 2026-11-30): Super Admins only, no email or other alerts, shown on the Bugs page, kept 90 days,
      assistant questions not recorded.

**Next few days (small, in your hands)**
8. [x] Extension built as a folder (not a zip, decided 2026-11-30): `extension-dist/musubi-extension`, 3.7.3.
9. [x] **Extension tested (2026-12-03):** Sujeeth used it live (created a company and contact and imported a thread; worked), no changes wanted. The user switches new people on at Admin > Extension access when they want to (folder: `extension-dist/musubi-extension`).
10. [x] **Test alert (2026-12-03):** the email arrived (Monitoring has no "Send test" button; Google's verification email was sent to the "Musubi alerts" channel through the API and arrived). Alerts go only to pardhesh.m@econz.net (one email channel, all 9 policies); to add someone, add a second email channel and attach it to the policies.

**Chrome Web Store and everyone-gets-it rollout** (details in section 1)
12. [ ] Register the Web Store developer account (US$5, company Google account); create the reviewer test account (switched on, fake contacts); record a 2-minute
       video; take 1 to 5 screenshots; a support email.
13. [ ] Upload the zip as a Private item, submit, wait for review; then keep the extension ID (or add the new one to `CORS_ALLOWED_EXTENSION_IDS`).
14. [ ] Ask the Workspace admin (we still need to know who that is) to force-install the extension for the organisation by ID. From then on updates
       are: bump the version, upload, review.

**Before real production use** (not before test users, decided 2026-11-23)
15. [x] Second project owner (sujeeth.k, 2026-11-30). 16. [ ] A dedicated database user instead of `postgres`. 17. [ ] Baseline migration (`V1`) and then clear the fake data
       (manual backup first). 18. [ ] Real list prices, Google Cloud SKUs, agreement wording check, sales incentive rule, signer designation,
       real account managers (section 5).
19. [ ] Remove the legacy browser Google token path once everyone has connected Google (section 2).
20. [ ] Close the localhost access opened for the UI changes, once they are finished (section 2).

**When time allows**
21. [x] Spring Boot 4.1.3 is live (2026-12-04) and tested by the user (all screens fine). Logs checked 2026-12-07: clean.
22. [ ] Campaigns: bounce detection (section 6). The footer postal address is live.
23. [x] Tester guide, testing runbook and design system doc brought up to date (2026-11-30).
24. Smaller items (2026-12-04): [x] single-use sign-in `state` (V83, `OAuthStateUse`, live); [x] tests for the email-send and meeting-create access
       checks (6 tests); [x] frontend unit tests (Vitest + jsdom, `npm test`, 21 tests; run in `cloudbuild.yaml`); [x] extension 3.8.0: sign-in renews
       itself (open Musubi tab, else a background tab for a few seconds), tested by the user on a real account; [x] Cloud Armor skipped
       (decided 2026-12-04); [x] Drive and Sheets APIs stay enabled (the user may use them for another project; nothing in Musubi calls them).
       Still open: [ ] the user removes any Sheets/Drive scope from the consent screen in the Google console (section 2); [ ] frontend bundle over its
       size budget; [ ] optional backend behind the load balancer as `api.musubi.econz.ai`.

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
- [x] **Sign-in renewal (extension 3.8.0, 2026-12-04, tested by the user):** the sign-in lasts about an hour. When the server
      turns it down, the extension asks an open Musubi tab for a new one; with none open it opens Musubi in a background tab for a few
      seconds (the browser keeps the person signed in), takes the new sign-in and closes the tab, then repeats the request once. At most
      once in two minutes, never after signing out of the extension on purpose, no refresh token is stored. Checked with 14 scripted
      cases and a real-account test by the user (Gmail open over an hour with no Musubi tab, then a conversation opened: worked).
- [x] **Version 3.7.2 (2026-11-30):** fixes the popup that flickered and tested the connection hundreds of times a minute (seen for people
      not switched on), and open Gmail/Calendar tabs now notice a switch within a few minutes. Includes the current colours.
      Anyone on an older version needs the new zip (extract over the old folder, reload the card).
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
- [x] **Organisation sign-in (deployed 2026-11-27):** any verified `@econz.net` address can sign in; with no role the person is view only
      (companies, contacts, deals, activities, contracts, campaigns, reports, dashboard; no admin screens or audit logs) until an admin
      assigns one. Admins are notified. "Add User" is gone. No Viewer role exists.
- [x] **Blocking a person: Deactivate** (deployed 2026-11-30, V79). Beside Delete on Admin > Users. The account and records stay; the
      person is refused on every request and signed out; running campaigns pause, Google is disconnected, they are not offered as owner,
      manager or team member, and contracts waiting for them go to RevOps. Activate restores sign-in (they connect Google again). Deleting
      still lets them sign up again, so use Deactivate to keep someone out.
- [x] View-only people get no change buttons (2026-11-30): list row Edit/Delete, ownership controls and report Save were the gaps found.
      Hide any other as it is found (the server refuses the change anyway).
- [x] **Second project owner:** `sujeeth.k@econz.net` was given the Owner role on `testing-pardhesh` on 2026-11-30 (beside
      `pardhesh.m@econz.net`). Remove with `gcloud projects remove-iam-policy-binding` if that changes.
- [ ] **Remove the legacy browser-supplied Google token path** (`GoogleTokenService.resolveForRequest` /
      `rememberClientToken`, the login-time `connectGoogleServices` popup that asks for Gmail/Calendar scopes and keeps the
      token in `sessionStorage`). Since 2026-11-17 the path is SAFE (Google must confirm the token belongs to the user's own
      account, see `GoogleTokenService.belongsToUser`) but it still exists because not every user has connected Google on the
      server. Remove it once everyone has connected (check `user_oauth_tokens` for rows without a refresh token).
- [ ] **GO-LIVE SESSION (decided 2026-12-04): do these three together, rehearsed first on a throwaway database:** clear the fake data, the baseline
      `V1` migration (section 4) and the dedicated database user below.
- [ ] **Database user.** The backend connects as `postgres` (superuser). Create a dedicated user with only the rights the app
      needs (Flyway needs DDL rights, so either a separate migration user or a owner-level app user) and switch `DB_USERNAME`.
      DECIDED 2026-11-23: kept as is for the test users; change before real production use.
- [ ] **Close localhost** when the UI changes are finished. `localhost` was removed at go-live (2026-11-22) and opened again on 2026-11-23:
      remove it from Firebase Authorized domains and remove `http://localhost:4200/*` from the browser API key referrers. While it is open,
      local pages use the live backend and live data.
- [x] The hard-coded super admin address is gone (deployed 2026-11-23): the super admin is whoever holds the SUPER_ADMIN role
      (`UserService`/`RbacService` no longer special-case an email; the "fallback owner" of auto-created companies is the oldest
      Super Admin). Replaced the old protections with one rule: the last Super Admin cannot be deleted, demoted or have the role
      removed (`AdminService.requireAnotherSuperAdmin`). V78 gives the role back to the original owner only if nobody holds it, so no
      lockout is possible on deploy.
- [x] Email/calendar hardening (2026-12-04, on `dev`, not released): the OAuth `state` nonce is single-use (V83 `oauth_state_used`); unit tests
      for the access checks on email send and meeting create (`GmailSendAccessTest`, `MeetingServiceUnitTest`).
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
- [x] Cloud Armor / edge rate limiting: SKIPPED (decided 2026-12-04; the API is not behind the load balancer, so it would not protect it). Was: (optional now). Since 2026-11-18 the app itself limits per client address: 60/min for the
      signing page, unsubscribe and the OAuth callback, 1200/min for campaign open/click links (`PublicRateLimiter`,
      `API_RATE_LIMIT_*` settings), on top of the 600/min per signed-in user. Google's pushes are verified by token instead.
      The in-app limit is per Cloud Run instance; an edge rule would add a global cap and block floods before they cost CPU.
- [x] Drive / Sheets on the consent screen: LEFT AS IT IS (decided 2026-12-04). Musubi does not ask for them; Google lists `drive.file` only because
      the sign-in request sets `include_granted_scopes` and the user's account approved it earlier. The Drive and Sheets APIs stay enabled on purpose.
- [x] Consent screen app name set to **Econz** (2026-12-04, in Google Auth Platform > Branding; the project may serve other Econz tools).
- [x] Single-use sign-in state checked on the live site (2026-12-04).
- [x] Extension 3.8.0 sign-in renewal tested by the user (2026-12-04): over an hour with no Musubi tab, then a conversation opened; it worked.
- [ ] **Know and tell users:** the app asks for `gmail.readonly` and `gmail.send` (whole mailbox, send as the user), so anyone
      who can run the backend or read the database and key can reach connected mailboxes. The tester guide says so.
- [x] The OAuth consent screen is **Internal** and stays that way (DECIDED 2026-11-23: only Econz members use Musubi).

## 3. Operations
- [x] **Monitoring and alerts are ON (2026-11-23)**, emailing `pardhesh.m@econz.net` through the notification channel "Musubi alerts" (created with
      `python deploy/monitoring-setup.py`, safe to run again; no Cloud Shell needed). Two uptime checks every 5 minutes (backend health,
      https://musubi.econz.ai/) and nine alert policies: backend down, web app down, certificate under 14 days left, more than 5 server
      errors in 5 minutes, p95 latency above 5 s for 10 minutes, backend crashed or failed a health probe, a Cloud Scheduler job
      failed, database disk above 85 %, database CPU above 90 % for 15 minutes. Where to look: Google Cloud console > Monitoring >
      Alerting. To add a second address or a phone/Chat channel: Alerting > Edit notification channels, then add it to the policies.
- [x] Alert follow-ups (test email received 2026-12-03): send a test notification once (Monitoring > Alerting > Notification channels > Musubi alerts > Send test), and
      tune the thresholds after a week of real use if they are too noisy or too quiet.
- [x] **Audit log retention: 12 months** (deployed 2026-11-30). The hourly `contract-reminders` job deletes older entries and logs
      `AUDIT_LOG_PURGED`; change with `AUDIT_RETENTION_MONTHS` (0 keeps everything). Nothing is that old yet (oldest 2026-10-16).
- [x] **Automatic bug finding, phase 1: DEPLOYED 2026-11-30** (phases 2 and 3 live 2026-12-03; checked 2026-12-04) (V80 `system_issues`). Errors, failed jobs, Google and
      assistant failures (including quietly handled ones), 5xx and 10 s+ requests, web crashes and unanswered or 15 s+ requests are
      grouped into issues on Bugs > **Auto-detected** (Super Admins only; Resolve, Ignore, Reopen, Copy; reopens if seen again; removed
      after 90 days). Free text (log values, our own error messages, browser errors) is reduced to status codes and known technical words (`IssueSanitizer`).
      Switch off with `ISSUES_ENABLED=false`. The audit log records "Assistant response generated", never the question.
      - [x] Audit log: email subject lines are no longer recorded (2026-11-30). Older entries keep theirs: not cleared, the data is
            fake (decided 2026-11-30).
      - [x] Phase 2 BUILT 2026-12-03 (LIVE 2026-12-03): job `workflow-check` (`WorkflowChecks`, read-only, 15 checks):
            Gmail with no live watch / in error, emails parked or given up, calendar with no watch / failing / stuck, campaign emails queued
            6 h+ / stuck sending / 5+ failures a day / journey steps overdue / owner not on Gmail, signed order whose deal is not Closed Won,
            events waiting 30 min+ or dead. Only counts and ids are kept; a lasting problem is noted again only every 6 hours. Request-loop
            detection (`RequestLoopDetector`): the same read by one person over 90 times a minute (timers like change feeds are left out).
            The Cloud Scheduler job `crm-workflow-check` (`*/15 * * * *`) exists. Switch off with `app.issues.checks.enabled=false`.
      - [x] Phase 3 BUILT 2026-12-03 (LIVE 2026-12-03, V82): button **Explain** on each issue gives "What probably happened" in a
            few plain sentences (no fix steps, decided 2026-12-03), made by the assistant from the already cleaned issue text only, saved on the
            issue (`explanation`), at most 30 a day (`app.issues.explain-daily-cap`). No email alerts (decided).
      - [ ] After release: check what the new checks report on the Bugs page and tune thresholds that are too noisy.
- Not wanted: auto deploy from GitHub (a Cloud Build trigger). Deploys stay manual.

## 4. Data and platform
- [ ] **Clear the fake data** in `econz-crm-prod` just before real use (DECIDED 2026-11-23: the fake data stays for the test users;
      real data is not here yet, so this waits). Needs the baseline migration below so an empty
      database can be rebuilt; take a manual backup first (`gcloud sql backups create --instance econz-crm-prod`).
- [ ] A baseline migration (`V1`) generated with `pg_dump` from the real schema, so an EMPTY database can be built from
      scratch (the old SQL in `db/legacy` cannot).
- [x] **Spring Boot 3.5.16** (2026-12-01): tested by the user and merged into `main`. `spring-cloud-gcp-dependencies` is imported so
      the Google libraries are one matched set; do not pin gax or the Google HTTP clients by hand.
- [x] **Spring Boot 4.1.3 is LIVE (2026-12-04, backend 00185-6wx, tag rel-20261204-3).** Spring 7, Hibernate 7.4, Tomcat 11, Flyway 12.4 (so the
      old "Flyway lists PostgreSQL up to 17" item is answered), spring-cloud-gcp 8.3.1. Released without the read-only entity load against the live
      database (the application-default sign-in is blocked by the Workspace admin; decided by the user). Flyway 12 accepted the live migration history
      at start-up. Checked before: 958 unit tests from a clean build; old-vs-new behaviour comparison identical (329 routes); packaged jar healthy.
- [x] Settled (checked 2026-12-07): logs since the release show no application warnings or errors, all scheduled jobs run, the only
      warnings are refused requests (extension sign-in renewals and one outside scan on 2026-12-06, all answered 401/404). The
      `chore/spring-boot-4` branch was deleted (its work is in `main`). Backend 00184-tf9 (Boot 3.5.16) still exists on Cloud Run if ever needed.
- [x] Flyway is now 12.4 (Spring Boot 4 manages it); the old PostgreSQL 17 limit of 10.22 no longer applies.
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
- [x] **"Prices need updating" switch** (LIVE 2026-12-04; V84 `contract_price_notice`): on Products & rates, an
      administrator (contract.manage) turns **Prices need updating** on while the prices are reviewed; while it is on, people creating an order see a
      notice that the prices may be out of date, and people without manage rights see it on Products & rates too. Off = no notice. It starts ON (the
      catalogue still has sample prices). Switching it is written to the audit log (who, on/off), and saving a SKU now lists which prices changed
      (old to new). Replaces the fixed "Sample prices" messages.
- [ ] **Real list prices.** The 78 Orbit SKUs have SAMPLE prices. Replace them with Econz's real list price per plan and currency (Products & rates,
      open a SKU), then turn **Prices need updating** off.
- [ ] **Google Cloud SKUs.** Not in the catalogue yet (e.g. Compute Engine). Need the list and, if Google Cloud orders print
      their own annexures, their text (category dialog on Products & rates).
- [ ] **Check the agreement wording.** Read the order and NDA previews on Contracts > Templates and edit if needed
      (legal form from the PAN, foreign customers by country, Flex "month-to-month", NDA term filled in; Bill To is not printed).
- [ ] **Sales incentive.** The deal type percentage (PSNB 20, BT 2, Renewal 5) is treated as the partner discount off list price,
      as in the Orbit form. If there is also a separate sales incentive, give the rule.
- [ ] **Real account managers.** They were filled in by script (random on 2026-11-13; companies with none or one former holder were later
      moved to a single person). Set the real one on each company, because that person approves its orders.
- [ ] One order had no signing-authority contact linked (checked 2026-11-27), so it appears on no contact's page. Pick the signing authority on it.
- [ ] Signer designation: confirm the Econz signer's designation (profile "Designation") is filled in.

**Contract flows tested by Pardhesh 2026-11-23: good** (send back unchanged, select-text comments, customer decline, phone numbers).

**Parked on purpose**
- [ ] **Orbit data import.** The `import_refs` table is ready; needs a sample export from Orbit when the time comes.

## 6. Product: Campaigns
- [x] **Start and end dates** (2026-12-01): a campaign past its end date cannot be activated, resumed or scheduled and is marked "Dates
      have passed"; a scheduled one that is already over returns to draft and sends nothing; the owner of a draft starting tomorrow is
      reminded in the app (9:00 to 9:15 IST, once per start date). A start date never sends by itself without **Schedule**.
- [x] **Approval is explicit** (2026-12-01): activating never approves for the owner; an approval stays when the journey or emails change
      (decided by the user, not reset). A campaign with no journey activates without one (nothing sends by itself).
- [x] **Journey live view** (2026-12-01): people shown where they stand (last step reached, so a waiting person is on the Wait), glow and
      pause colours, Yes/No split, tinted path, progress percentage (finished and left-early count as done) and finishing date, people list
      per step, end-date warning. No database change; positions come from the step-entry records.
- [x] **Gemini campaign context and writing from a journey step** (2026-12-01): the server reads the campaign details, other emails (text and
      links), an earlier design and the email's place in the journey, for campaigns the user may see; nothing about the audience is shared.
- [ ] Ideas not done: a "why is it stuck" reason on the email card (daily limit, Google disconnected); a person's own path on the audience
      list; Gemini suggesting subject lines in several versions; a conditional check on more than the last email.
- [ ] Bounce detection (parse mailer-daemon mail in the sender's inbox, or move to a mail provider).
- [ ] Decide: keep sending through each owner's Gmail, or move campaigns to an email provider (which would also report bounces).
- [x] Postal address in the campaign email footer (LIVE 2026-12-04; setting `APP_CAMPAIGNS_POSTAL_ADDRESS`; not on the privacy page).
- [x] **Only the owner changes a campaign** (2026-12-08, rel-20261208-3): editing, audience, emails, attachments, journey, approval, status,
      test sends, sending and deleting are the owner's alone; everyone else who can see a campaign, admins and campaign managers included,
      only views it. Handing a campaign over is still a campaign-manager action.
- [x] Sending is ON in production (decided 2026-11-23, see section 2). Setup notes: `deploy/README.md`. Plan: `Econz_CRM_Campaigns_Email_Plan.docx`.

## 7. Product: everything else
- [x] Support / Tickets sample pages removed 2026-11-30.
- [x] Bell: no dot wanted (decided 2026-11-30).
- [x] Teams: view-only people see every active team and its members, and change nothing (deployed 2026-11-30).
- [x] Typed signature: the signing box previews it in the same Times italic as the PDF and agreement view (deployed 2026-11-30).
- [x] Email "+ Link record" offers only related records, like the activity forms (2026-11-30).
- [ ] Email/calendar log noise noted 2026-11-18 (check whether it still happens): dropped client connections logged as errors, a 404
      warning when stopping a calendar watch on reconnect, Gmail watch set up twice per send, three syncs per CRM-created event, a
      page serialisation warning.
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

## 8. Documentation
- [ ] Before a release that maps a new or restored column, check it against the live database: unit tests and the health check do not notice
      a missing one (that broke the first 2026-11-30 release). A test that builds the schema from the migrations needs the baseline (section 4).
- [x] Tester guide sign-in section, testing runbook and design system doc updated (2026-11-30).

## 9. Not wanted / decided against
- Sharing or teams for contracts, report builder and saved views for contracts.
- Auto deploy from GitHub.
- Tester-feedback destination in the tester guide (not needed).
- Importing the last 12 months of mail and meetings when someone connects Google (dropped 2026-12-07: tracking from the moment
  of connecting works well and is enough).

## 10a. Done recently (2026-12-08, all deployed)
- Home page replaces the Dashboard (role-based, real data, Profile > Home tab to customise, V86); the manager's team box shows the team's
  deals rather than a row per person; the Profile > Home tab sized like the other tabs; only a campaign's owner can change it.

## 10a. Done recently (2026-11-24 to 12-01, all deployed)
- 24 to 25: aurora light and dark theme across the app, extension, contract emails and signing page; own calendar, notifications,
  report-a-bug, pagination and pop-up polish; deleting an order removes the deal that was created for it; an activity shows only
  through the record whose timeline you are viewing.
- 27: organisation sign-in with view-only start and admin notification; audit trail of changes, record openings and system jobs; list of
  screen changes (bell, profile, signatures, dashboard, campaigns form, contract filters, template editor, permissions buttons, short
  browser cache for reference lists); a contact shows only the contracts they sign.
- 12-01 and 12-02: Spring Boot 3.5.16; wrong requests answer 400/405 instead of 500; campaign date rules; Word copy table borders and boxes like the
  PDF; explicit sending approval (V81); live journey view; Gemini with campaign context; people list in the shared dialog; one progress bar.
- 30: Support section removed; Deactivate/Activate users (V79); audit logs kept 12 months; view-only people see Teams; typed signature
  font; agreement templates read the same on Windows and Linux builds; automatic bug finding phase 1 (V80); second project owner; sign-in under musubi.econz.ai; extension 3.7.2 popup loop fixed;
  missing Gmail permission asks to reconnect; sign-in no longer sends its token to Gmail setup; popup messages and
  sign-out; related-only "+ Link record" on all activities, with an access check on the server; view-only buttons hidden; smaller CSS; docs updated.

## 10. Done earlier (2026-11-22 and 23)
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
