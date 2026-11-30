# Chrome Web Store: listing text and answers (Musubi extension)

Everything to paste into the Chrome Web Store Developer Dashboard. Items in `[brackets]` need your input.
Upload `extension-dist/musubi-extension-<version>.zip` (build it with `deploy/package-extension.ps1 -Zip`).

## Store listing tab

**Name:** Musubi

**Summary (max 132 characters):**
Save Gmail conversations and Google Calendar meetings to the right customer in Musubi, without leaving Google.

**Category:** Productivity (Workflow & Planning)

**Language:** English

**Description:**

Musubi for Gmail and Google Calendar adds a small side panel next to your email and calendar so your customer records stay up to date
without copying and pasting.

In Gmail
- See at a glance whether the sender is already a customer contact in Musubi, who owns the relationship, and the related company.
- Conversations with known contacts are saved to their Musubi record automatically; for anyone else, save with one click.
- Create a new contact (and company) straight from an email.

In Google Calendar
- Open an event to see which attendees are customers and whether the meeting is already linked in Musubi.
- Add an unknown attendee as a contact with one click, and record the meeting outcome.

Simple and private
- Works only for Econz colleagues who have a Musubi account and have been switched on by an administrator. For everyone else it shows nothing.
- The panel is a small logo tab on the edge of the page: click to open, drag to move.
- Nothing is sold or shared; information goes only to your company's own Musubi servers. See the privacy policy.

You need a Musubi account (https://musubi.econz.ai) and must be signed in to it in the same browser.

**Icon:** `extension/icons/icon128.png` (128x128).
**Screenshots (1280x800 or 640x400, at least 1, up to 5):** to take, with fake data:
1. Gmail with the Musubi panel open on an email from a known contact.
2. Gmail panel for an unknown sender with "Create contact".
3. Google Calendar event with the panel showing customer attendees.
4. The Musubi web app Admin > Extension access page (shows the on/off switch per person).
**Small promo tile (440x280):** optional; Musubi logo on the brand background.

**Official URL / homepage:** https://musubi.econz.ai
**Privacy policy URL:** https://musubi.econz.ai/privacy (live; the page is `frontend/src/app/pages/privacy/privacy-page.component.ts`, keep it in step with PRIVACY_POLICY.md)
**Support URL / email:** [support email address]

## Privacy practices tab

**Single purpose** (one sentence):
Connect a user's open Gmail conversation or Google Calendar event to the corresponding customer record in their company's Musubi CRM.

**Permission justifications**

- `storage`: keeps the user's Musubi sign-in token and profile, the on/off state set by their administrator, and panel position and width, so the panel works after a page reload.
- `scripting`: when the extension is installed or updated while Musubi is already open in a tab, it connects that tab to the extension so the user does not have to reload it. It runs only the extension's own bundled files, only on the Musubi site.
- Host permission `https://mail.google.com/*`: to show the panel in Gmail and read the sender, participants and subject of the conversation the user has open, so it can be matched to a Musubi contact.
- Host permission `https://calendar.google.com/*`: to show the panel in Google Calendar and read the title, organiser and attendees of the open event.
- Host permission `https://musubi.econz.ai/*`: the Musubi web app; the extension receives the user's sign-in session from it and opens it for sign-in.
- Host permission `https://econz-crm-backend-399149856825.asia-south1.run.app/*`: the Musubi API, to which the extension sends the information needed to match and save the conversation or meeting.

**Remote code:** No, I am not using remote code. (All code is in the package; nothing is fetched and executed.)

**Data usage: what the extension handles** (tick these):
- Personally identifiable information: yes (names and email addresses of the people in the conversation or event).
- Authentication information: yes (the Musubi sign-in token, kept in extension storage).
- Personal communications: yes (email subject, text and recipients when the user saves a conversation).
- Website content: yes (the open Gmail conversation or Calendar event).
- Not collected: health, financial and payment information, location, web history, user activity (keystrokes, clicks, scrolling).

**Certifications** (tick all three; they are true):
- I do not sell or transfer user data to third parties outside the approved use cases.
- I do not use or transfer user data for purposes unrelated to the item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

## Distribution tab

**Visibility:** Private. Then choose "Trusted testers" or, if your Google Workspace is set as the publisher group, "Publish to your domain",
so only people in the Econz organisation can see it. (Unlisted is the fallback: anyone with the link can install, but the extension stays
invisible for everyone not switched on in Musubi.)
**Regions:** all regions (or India only if you prefer).
**Pricing:** free.

## Notes for the reviewer (Test instructions field)

Paste this, with the bracketed items filled in:

> Musubi is an internal CRM for [Econz]. Sign-in is restricted to the company's Google Workspace (the OAuth consent screen is Internal), so the
> extension only does something for company accounts that an administrator has switched on. To review, please use this test account:
> [test account email] / [password or how to receive the code], and sign in at https://musubi.econz.ai first (the extension picks up the session from
> that tab). Then open Gmail or Google Calendar: a small Musubi logo tab appears on the right edge; click it to open the panel. A 2-minute
> screen recording is at [video link]. Without an account the extension shows nothing, which is intended.

**Important for review:** because sign-in is Workspace-only, reviewers cannot sign in on their own. Prepare (a) a dedicated test account in the
Econz Workspace that is switched on under Admin > Extension access, with a few fake contacts and a sample email, and (b) a short screen
recording. Do not give a real employee's account.

## After approval

1. Copy the extension ID shown in the dashboard. If it differs from `pegacmfnmobhnobaambpmjfnlldamppp`, add it to the backend setting
   `CORS_ALLOWED_EXTENSION_IDS` (comma-separated, keep the old one until everyone has moved) and redeploy the backend.
2. Send the admin the ID so they can force-install it (Admin console > Devices > Chrome > Apps & extensions > Users & browsers > Add from
   Chrome Web Store, or Add by ID, for the whole organisation or an org unit; set "Force install"; leave "Pin to toolbar" off or on as you prefer).
3. Switch people on at Admin > Extension access.
4. To release an update: raise `version` in `extension/manifest.json`, run `deploy/package-extension.ps1 -Zip`, upload the zip to the same item,
   submit for review. Chrome updates everyone automatically after approval.
