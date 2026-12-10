# Musubi - to do

The single to-do list. Last updated 2026-12-10. **Live: backend 00196-qt5, frontend 00214-94n, tag `rel-20261210-2` (frontend `rel-20261208-5`), schema V86;
`main` = `dev`.** Rollback targets: backend 00195-nrl, frontend 00213-jcz. Work is committed on `dev`; a release merges `dev` into
`main` and deploys from `main` (see `CLAUDE.md`).

Nightly Gmail reconciliation (3 AM IST) read every thread twice and ran over the scheduler wait (alert 2026-12-10); rel-20261210-2 reads each once and the scheduler wait is 900 s. Cloud Run request limit is 300 s: if the job nears 250 s, split it per user.

**Tested by the user 2026-12-08: good.** rel-20261208-4 removed the old browser Google token path (Gmail and Calendar use only Profile >
Connect Google); a new person connected and everything worked. rel-20261208-5 makes Connect Google return in a few seconds: the first
calendar import (it took about a minute and was flagged as a slow request) now runs from the Profile page as its own request, and a full
sync skips events with nobody but the user.
- [ ] Ask everyone who has not connected Google yet to click **Connect Google** in Profile (check with the "who is connected" query in
      Cloud SQL Studio: users left-joined to `user_oauth_tokens`; connected = refresh token present and not `reauth_required`).
- [ ] In a later release, remove `Google-Access-Token` from the CORS allowed headers (`WebMvcConfig`); it is kept only for tabs that
      were open on the old frontend.

**Shareable summary:** `docs/Musubi Balance Work.pdf` explains section 1 for people outside the team (built by
`docs/tools/balance_work_pdf.py`). When section 1 changes, update the script's text and rebuild the PDF. It leaves out on purpose:
the sales incentive rule and closing localhost (internal items, still to do below).

Tick an item off or delete it once it is done and checked. Finished work is not kept here: it is in the git history of this file,
and decisions and how things work are in the project memory notes and `deploy/README.md`.

---

## 1. What is left
Decided by the user 2026-12-08: four pieces of work, nothing else.

### 1.1 Publish the extension
The extension is built as a folder (`extension-dist/musubi-extension`), its ID is fixed by the manifest `key`
(`pegacmfnmobhnobaambpmjfnlldamppp`, pinned in `CORS_ALLOWED_EXTENSION_IDS`), and who sees it is set on Admin > Extension access, so
installing it for everyone is harmless. Store texts are drafted in `docs/chrome-web-store/` and the privacy page is live at
https://musubi.econz.ai/privacy.
- [ ] Register a Chrome Web Store developer account (one-time US$5, a company Google account, not a personal one).
- [ ] Create the reviewer test account in the Econz Workspace: switched on under Extension access, with fake contacts (reviewers cannot use
      their own accounts because Musubi is Workspace-only).
- [ ] Record a 2-minute screen recording, take 1 to 5 screenshots, set a support email.
- [ ] Upload the extension, visibility **Private** (domain-only), submit and pass review (a few days, maybe longer because of the Gmail
      host permission).
- [ ] Keep the extension ID: upload the existing key if the Store allows it, otherwise add the new ID to `CORS_ALLOWED_EXTENSION_IDS`
      (comma-separated, both can live side by side).
- [ ] Find the Workspace admin and ask them to force-install it by ID for the organisation (Admin console > Devices > Chrome > Apps &
      extensions > Users & browsers). After that an update is: bump the version, upload, review; Chrome updates everyone within hours.

### 1.2 Our own SMTP server for campaigns
- [ ] Build and run Econz's own SMTP server and send campaign email through it instead of each owner's Gmail (today about 40 a minute
      and 500 a day per sender). It also gives us bounce reports. Sending, unsubscribe links, open/click tracking, the postal address in
      the footer and owner-only control stay as they are.

### 1.3 Contracts with real data, checked by RevOps
- [ ] **Real list prices.** The 78 SKUs have SAMPLE prices. Enter Econz's real list price per plan and currency (Products & rates, open a
      SKU), then turn **Prices need updating** off.
- [ ] **Google Cloud SKUs.** Not in the catalogue yet (e.g. Compute Engine). Need the list and, if Google Cloud orders print their own
      annexures, their text (category dialog on Products & rates).
- [ ] **Sales incentive.** The deal type percentage (PSNB 20, BT 2, Renewal 5) is treated as the partner discount off list price. If there
      is also a separate sales incentive, give the rule.
- [ ] **RevOps checks the documents.** The RevOps team reads the order and NDA previews on Contracts > Templates (legal form from the PAN,
      foreign customers by country, Flex "month-to-month", NDA term filled in; Bill To is not printed); edit what they find.
- [ ] **Connect with Proposal Builder.**

### 1.4 Production rollout with the data import
Rehearse the whole sequence first on a throwaway database (clone of `econz-crm-prod`, see `deploy/README.md`).
- [ ] Manual backup: `gcloud sql backups create --instance econz-crm-prod`.
- [ ] A baseline migration (`V1`) generated with `pg_dump` from the real schema, so an empty database can be built from scratch (the old
      SQL in `db/legacy` cannot).
- [ ] Clear the fake data.
- [ ] Import the real data from HubSpot (the `import_refs` table is ready).
- [ ] Close localhost: remove it from Firebase Authorized domains and remove `http://localhost:4200/*` from the browser API key
      referrers (while it is open, local pages use the live backend and live data).

---

## 2. Rules to keep in mind
- **An Econz address (name@econz.net or any sub-domain) can never become a CRM contact.** Enforced by `InternalContactPolicy` and the
  V77 trigger. Any new place that creates contacts must call the policy. For signing tests use an outside address, not @econz.net.
- Before a release that maps a new or restored column, check it against the live database: unit tests and the health check do not
  notice a missing one.
- One live database, `econz-crm-prod`. For major changes clone it, test there, deploy, delete the clone. Never run a local backend
  against prod; no Google flows on a clone.
- Only a campaign's owner changes, sends or deletes it; everyone else views it. Handing a campaign over is a campaign-manager action.
- The app asks for `gmail.readonly` and `gmail.send`, so anyone who can run the backend or read the database and key can reach connected
  mailboxes. The tester guide says so. The OAuth consent screen stays **Internal**.
- Open Gmail/Calendar tabs need one reload after the extension is installed.

## 3. Not wanted / decided against
- A dedicated database user: the backend keeps connecting as `postgres` (decided 2026-12-08).
- Dropped 2026-12-08: real account managers, the Econz signer's designation, the one order with no signing authority, the Orbit import
  (the import is from HubSpot), the Sheets/Drive consent scope, the frontend bundle size budget, `api.musubi.econz.ai`, re-checking the
  2026-11-18 email/calendar log noise, and the campaign ideas list.
- Sharing or teams for contracts, report builder and saved views for contracts.
- Auto deploy from GitHub (deploys stay manual).
- Cloud Armor (the API is not behind the load balancer).
- Importing the last 12 months of mail and meetings when someone connects Google.
- A tester-feedback destination in the tester guide.
