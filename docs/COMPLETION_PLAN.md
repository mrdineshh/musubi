# Musubi: Completion Plan

What remains before Musubi is complete and ready for everyday use across Econz.

Status as of 8 December 2026: the CRM is live at https://musubi.econz.ai and in use by test users. Four pieces of work remain.

---

## 1. Publish the browser extension

The extension (Musubi inside Gmail and Google Calendar) works and has been tested. Today it is installed by hand.

- Register a Chrome Web Store developer account using a company Google account.
- Prepare the review material:
  - a test account for the reviewers, with sample contacts
  - a short screen recording (about 2 minutes)
  - 1 to 5 screenshots
  - a support email address
- Upload the extension as a **Private** item (visible to Econz only) and pass Google's review.
- Ask the Google Workspace admin to install it automatically for everyone in the organisation.
- **Result:** nobody installs anything by hand. Updates reach everyone automatically. Admins still choose who sees it, on the Extension access page.

## 2. Own SMTP server for campaigns

Campaign emails are currently sent from each campaign owner's own Gmail account, which limits volume (about 500 emails a day per person).

- Build and run Econz's own SMTP (mail sending) server.
- Send all campaign emails through it instead of personal Gmail accounts.
- Use it to detect **bounced** emails (addresses that do not exist or reject mail).

## 3. Contracts with real data, checked by RevOps

The contracts module (orders and NDAs) works end to end, but it still uses sample prices.

- Enter the **real list prices** for every product plan and currency.
- Add the **Google Cloud products** (for example Compute Engine), with any annexure text they need.
- Hand the order and NDA documents to the **RevOps team** to check:
  - the wording
  - the layout
  - customer details (legal form, foreign customers, contract terms)
- Fix anything RevOps finds.
- Connect with **Proposal Builder**, one of the Econz applications.

## 4. Production rollout with the data import

Musubi currently holds test data. The final step is to switch to real data.

- Rehearse the whole rollout on a copy of the database first.
- Take a full backup of the live database.
- Make sure every user has clicked **Connect Google** in their Profile, so Gmail and Calendar work for them in Musubi.
- Add a baseline database script, so a clean database can be built from scratch.
- Remove all test data.
- **Import the real data from HubSpot** (companies, contacts, deals and related records).
- Close the developer access that is open during the design work (local testing access).
