# Musubi - Tester Guide

Thank you for testing. This page tells you how to get started and how to report problems.

## 1. Sign in
1. Open the CRM: **https://musubi.econz.ai**
2. Click **Sign in with Google** and use your **@econz.net** account.
3. Any **@econz.net** account can sign in. The first time, you are **view only** (a banner says so): you can look around but not change
   anything. The administrators are told you are waiting; once one of them gives you a role you can work and connect Google.
4. If you are signed out and told your account is deactivated, an administrator has blocked it.

## 2. Connect Google (needed for email and calendar sync)
1. Open **Profile** (top right), then **Google Integrations**, and find the **Google connection** section (**Google account** card).
   If a yellow banner at the top says "Google connection needs attention", its **Connect Google** button does the same thing.
2. Click **Connect Google** and accept the Gmail and Calendar permissions.
3. The card should now show your Google email as connected.

> **What you are allowing:** the CRM reads your Gmail (to log emails with CRM contacts) and can send mail as you (used only for campaigns you send and emails you send from the CRM). It also reads and writes your Google Calendar. You can disconnect any time from the same card, and revoke access at https://myaccount.google.com/permissions.

> **If you ever change your Google password**, Google disconnects the CRM. Open **Profile** and click **Reconnect Google**. The extension, the banner and the Profile page will tell you when this is needed.

## 3. Install the Chrome extension (Gmail and Google Calendar)
1. Get `musubi-extension-<version>.zip` from the person who invited you. Right-click it and **Extract All** into a folder you will
   keep (for example `Documents\Musubi extension`). Do not delete or move that folder afterwards: Chrome loads the extension from it.
2. In Chrome open `chrome://extensions`, turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the extracted folder (the one that contains `manifest.json`).
4. Pin the extension (puzzle-piece icon in the toolbar, then the pin).
5. Open **https://musubi.econz.ai** in a tab and sign in. The extension picks up your sign-in from that page.
6. Open or reload **Gmail** and **Google Calendar**. A small Musubi logo tab appears on the right edge of the page. Click it to open the
   panel; drag it up or down to move it.
7. Open an email: the panel shows whether the sender is already a contact. You can create a contact from an email, and the whole
   conversation is added to Musubi.

If the panel says **Connect Google in CRM > Profile**, follow section 2 above. When you connect, tick every permission Google asks for.

> **The extension is switched on person by person** (an administrator does it under **Extension access** in Musubi). If you installed it
> but no Musubi logo tab appears in Gmail or Calendar after you have signed in at https://musubi.econz.ai, you have not been switched on
> yet: ask the person who invited you. When you are switched on it appears within a few minutes, with nothing to reinstall.

> **Your sign-in in the extension lasts about an hour.** It is renewed automatically while a Musubi tab is open. If the panel asks you to
> sign in again, open https://musubi.econz.ai in any tab (or click the sign-in button in the panel) and it reconnects within seconds.
> To update the extension, extract the new zip over the same folder, then click the reload arrow on its card in `chrome://extensions`.

## 4. What to try
- Create and edit companies, contacts and deals; assign owners; add notes, calls, tasks.
- Open a contact opened from an email: the conversation should appear on the contact.
- Contracts: create an order or NDA, send it for review and signature, and follow the steps.
- Campaigns: build an audience and a campaign (sending only works once it is switched on).
- Schedule a meeting and check it appears in Google Calendar (and the reverse).
- Reports: build a report, save it, reopen it.
- **Musubi Assist** (the AI assistant): ask questions about your CRM data.
- Dashboard numbers match what you can see in the lists.

## 5. Things you may notice (these are expected)
- This is a test system: the data in it is fake, and it may be cleared before go-live.
- Econz team members (@econz.net addresses) cannot be added as contacts: contacts are customers and prospects. Use outside addresses for test contacts, and for a contract's signing authority.
- Once you have a role, you only see records you own, created, or that were shared with you, depending on that role.

## 6. Reporting a problem
Please include:
- what you were doing and what you expected;
- what happened instead (a screenshot helps);
- the **time** (we match it to server logs) and your email address;
- the page address, if it is a web-app problem.

Send it to: **<fill in: channel / email / form>**

Do not include passwords or other secrets in reports.
