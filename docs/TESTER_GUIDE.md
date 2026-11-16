# Econz CRM - Tester Guide

Thank you for testing. This page tells you how to get started and how to report problems.

## 1. Sign in
1. Open the CRM: **https://econz-crm-frontend-399149856825.asia-south1.run.app**
2. Click **Sign in with Google** and use your **@econz.net** account.
3. If you see "Your email address is not registered", ask the person who invited you to add your account - access is by invitation only.

## 2. Connect Google (needed for email and calendar sync)
1. Open **Profile** (top right), then **Google Integrations**, and find the **Google connection** section (**Google account** card).
   If a yellow banner at the top says "Google connection needs attention", its **Connect Google** button does the same thing.
2. Click **Connect Google** and accept the Gmail and Calendar permissions.
3. The card should now show your Google email as connected.

> **What you are allowing:** the CRM reads your Gmail (to log emails with CRM contacts) and can send mail as you (used only for campaigns you send and emails you send from the CRM). It also reads and writes your Google Calendar. You can disconnect any time from the same card, and revoke access at https://myaccount.google.com/permissions.

> **If you ever change your Google password**, Google disconnects the CRM. Open **Profile** and click **Reconnect Google**. The extension, the banner and the Profile page will tell you when this is needed.

## 3. Install the Chrome extension (Gmail and Google Calendar)
1. Get the `extension` folder from the person who invited you and keep it somewhere permanent.
2. In Chrome open `chrome://extensions`, turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `extension` folder.
4. Pin the extension, open **Gmail**, and sign in to the CRM once (open the CRM site in another tab while signed in).
5. Open an email: the Econz sidebar shows whether the sender is already a contact. You can create a contact from an email, and the whole conversation is added to the CRM.

If the sidebar says **Connect Google in CRM > Profile**, do step 2 above.

## 4. What to try
- Create and edit companies, contacts and deals; assign owners; add notes, calls, tasks.
- Open a contact opened from an email: the conversation should appear on the contact.
- Contracts: create an order or NDA, send it for review and signature, and follow the steps.
- Campaigns: build an audience and a campaign (sending only works once it is switched on).
- Schedule a meeting and check it appears in Google Calendar (and the reverse).
- Reports: build a report, save it, reopen it.
- **Econz Assist** (the AI assistant): ask questions about your CRM data.
- Dashboard numbers match what you can see in the lists.

## 5. Things you may notice (these are expected)
- **Support / Tickets** shows sample data. It is a preview of a future feature, not real records.
- This is a test system: the data in it is fake, and it may be cleared before go-live.
- You only see records you own, created, or that were shared with you, depending on your role.

## 6. Reporting a problem
Please include:
- what you were doing and what you expected;
- what happened instead (a screenshot helps);
- the **time** (we match it to server logs) and your email address;
- the page address, if it is a web-app problem.

Send it to: **<fill in: channel / email / form>**

Do not include passwords or other secrets in reports.
