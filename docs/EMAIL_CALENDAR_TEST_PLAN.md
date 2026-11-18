# Email and Calendar: test plan

Run on the deployed app (never locally: shared database). Tell Claude the **test ID and the time** when you start each
one ("T3.2 now"), so the Cloud Run logs can be matched to it. Write down what you see; "expected" is what the system is
designed to do. Anything that differs is a bug or a missing business rule: note it, do not work around it.

## 0. Set up (once)

| Name | Who | Needs |
|---|---|---|
| **U1** | Sales rep, Google **connected** (server-side) | own Gmail |
| **U2** | Another sales rep, Google **connected** | own Gmail |
| **U3** | Sales rep, Google **NOT connected** | signs in with Google but never pressed "Connect Google" |
| **ADM** | Admin | |
| **MKT** | Marketing user, connected | for campaign mail |
| **U4** | A throwaway user you can delete (T9) | connected |
| **Ext** | An outside mailbox you control (personal Gmail) | plays "the customer" |

Records: **C1** contact whose email is Ext, owned by U1. **C2** contact (second outside address) owned by U2. **C3** contact
with an address that exists on no mailbox (for bounce/odd cases). **Co1** a company with C1 attached. **D1** a deal for Co1.
Keep a second contact **C4** whose email is U2's own address (a colleague).

Chrome extension installed for U1 (T7, T8). Note the time zone you use.

---

## 1. Connecting Google (profile > Google Integrations)

| ID | Steps | Expected |
|---|---|---|
| T1.1 | U1: press Connect Google, approve everything. | Back on profile with "connected". Status shows Gmail and Calendar connected, watches active, scopes complete. |
| T1.2 | U1: connect but **untick one scope** (e.g. Calendar). | Refused with a "scope missing" message; nothing is connected; the grant is revoked at Google. |
| T1.3 | U1: try to connect with a **different Google account** than the CRM email. | Refused ("account mismatch"); grant revoked. |
| T1.4 | U1: cancel on the Google consent screen. | Back on profile with a "denied" notice, nothing connected. |
| T1.5 | U1: Disconnect. Then check Google account permissions page. | Status "not connected"; watches stopped; app no longer listed under the Google account's third-party access. |
| T1.6 | U1: Reconnect. Send yourself a mail from Ext first while disconnected, then reconnect. | After reconnect the mail sent while disconnected is picked up (history cursor is kept: nothing skipped). |
| T1.7 | In the Google account, remove the app's access, then open the CRM profile. | Within about a minute the profile shows "reconnect needed"; no feature fails silently first. |
| T1.8 | U3: leave unconnected; open profile. | Shows not connected; features that need Google ask to connect or fall back to the Google sign-in (see T2.5). |

## 2. Sending email from the CRM

| ID | Steps | Expected |
|---|---|---|
| T2.1 | U1: on C1, Email tab: new email to C1 with subject and body, send. | Arrives in Ext's inbox **from U1's address**; appears on C1's timeline and on Co1 (company) with full content; one thread created. |
| T2.2 | U1: send with **Cc** and **Bcc** (Cc: U2, Bcc: another address you own). | Cc visible to Ext; Bcc not visible to Ext; both receive it. |
| T2.3 | U1: send with a signature picked (profile signature) and with the default signature. | Signature appended once; the CRM copy shows it. |
| T2.4 | U1: send with 2 attachments (one image, one PDF, one over 10 MB). | Small ones arrive; the big one is handled with a clear message (limit) not a silent failure. Attachments downloadable from the CRM timeline. |
| T2.5 | **U3**: send an email to C1 with only the Google sign-in token. | Sends (from U3's own Gmail). If it fails, note the exact message: this tests the new "token must belong to you" rule. |
| T2.6 | U1: send with **no association** on a new thread. | Refused: at least one CRM record is required. |
| T2.7 | U1: send to **two** recipients, one a known contact (C1) and one unknown. | Logged on C1; the unknown address is not turned into a contact. |
| T2.8 | U1: send with an HTML-heavy body, emoji and an `&`/`<` in the subject. | Renders correctly at Ext, subject intact, CRM copy sanitised. |

## 3. Replies, reply-all, forward

| ID | Steps | Expected |
|---|---|---|
| T3.1 | Ext replies to T2.1. | Within about a minute the reply appears on C1 in the **same thread**; the Gmail push shows in the logs. |
| T3.2 | U1: reply from the CRM thread. | Arrives threaded under the same conversation at Ext; the CRM thread shows it once (not twice). |
| T3.3 | U1: reply-all on a thread with Cc. | All original recipients included; the sender not duplicated. |
| T3.4 | U1: forward the thread to U2. | Arrives with forwarded content/attachments; logged as a new outbound item. |
| T3.5 | **Team collaboration:** U2 replies in a thread U1 started. | U1 (the thread initiator) and other CRM writers are Cc'd automatically; the thread shows both users' messages. |
| T3.6 | **Security:** as U2 (no access to C1), call reply on C1's thread id (ask Claude to do a request, or use a thread U2 cannot see). | Refused ("no access to this conversation"). Nothing sent. |
| T3.7 | **Security:** U2 sends a new email with an association to **C1** (a record U2 cannot access). | Refused ("no access to that record"). |

## 4. Inbound mail and one-copy rule

| ID | Steps | Expected |
|---|---|---|
| T4.1 | Ext sends a **new** mail to U1 (no CRM history). | Logged on C1 automatically, with full content, within about a minute. |
| T4.2 | Ext sends one mail to **both U1 and U2** (both are CRM users). | **One** CRM message (not two); visible to both; per-mailbox copies recorded for each. |
| T4.3 | Ext emails a person who is **not** a CRM contact. | Not stored in the CRM. Logs show only a header-level "unrelated" notification, no body. |
| T4.4 | Ext emails U1 with C1 in Cc only, and again with C1 in Bcc only. | Logged on C1 in both cases (sender, To, Cc or Bcc counts). |
| T4.5 | A mail from C1 to U1 with an attachment. | Logged with the attachment; downloadable. |
| T4.6 | A long thread of 10+ messages, mixed senders. | All messages in order, no duplicates, correct sender names. |
| T4.7 | Delete the mail in Gmail after it was logged. | The CRM copy stays (design: CRM keeps its record); note any difference. |
| T4.8 | Send U1 a mail while the **backend is quiet** for 10+ minutes, then check. | Still arrives (Pub/Sub retry or reconciliation). Note how long it took. |
| T4.9 | Ext sends the same mail twice quickly (two separate messages). | Two CRM messages, not merged, not lost. |

## 5. Who can see what

| ID | Steps | Expected |
|---|---|---|
| T5.1 | U2 opens C1's page. | Cannot see C1's emails unless C1 is owned by, shared with, or team-visible to U2. |
| T5.2 | U1 shares C1 with U2 (Edit/Activity access). | U2 now sees the thread and may log activity; removing the share removes access. |
| T5.3 | ADM opens C1's thread. | Visible (admin). |
| T5.4 | MKT opens C1's page. | Marketing sees contacts but **cannot send email from a contact page** (campaign only). Confirm the button is absent or refused. |
| T5.5 | Change C1's owner from U1 to U2. | U2 gains access; mail history stays on the record. |
| T5.6 | Associate a thread with a second record (Co1/D1) from the thread view, then remove it. | Appears/disappears on that record; the thread itself remains. |

## 6. Calendar: creating and changing meetings (CRM to Google)

| ID | Steps | Expected |
|---|---|---|
| T6.1 | U1: on C1, schedule a meeting with a title, time, time zone, C1 as attendee, **Add Google Meet**. | Appears in U1's Google Calendar; **C1 (Ext) receives a Google invitation**; Meet link present in both; shows on C1's timeline. |
| T6.2 | U1: add an **optional** attendee and an unknown external address. | Both invited; the CRM shows the optional/unknown types correctly. |
| T6.3 | U1: edit the time. | Google event moves; attendees get the update; CRM shows the new time. |
| T6.4 | U1: cancel the meeting. | Event cancelled in Google; attendees notified; CRM outcome/status cancelled. |
| T6.5 | U2 (not organiser) tries to edit or cancel U1's meeting. | Refused ("only the organiser"). |
| T6.6 | U1: meeting for a time zone different from yours (e.g. Asia/Kolkata vs your PC zone). | Correct local times in Google and in the CRM. |
| T6.7 | **Failure case:** U1 revokes the Google grant (T1.7), then schedules a meeting. | Saved in the CRM; a **warning says it was NOT added to Google Calendar and no invitations were sent** (new behaviour). |
| T6.8 | **Security:** schedule a meeting with an association to a record the user cannot access. | Refused **before** any Google invitation goes out. |
| T6.9 | U3 (unconnected): schedule a meeting. | Saved in the CRM; note whether it asks to connect or uses the sign-in token. |
| T6.10 | U1: set the meeting outcome (completed / no-show / rescheduled). | Outcome saved on the CRM timeline; does not alter Google. |
| T6.11 | Add an attendee to the CRM contacts from the meeting ("add attendee as contact"). | New contact created and linked; the attendee row shows the contact. |

## 7. Calendar: changes made in Google (Google to CRM)

| ID | Steps | Expected |
|---|---|---|
| T7.1 | In Google Calendar (not the CRM) create an event for tomorrow with C1 as guest. | Within about a minute it appears in the CRM on C1's timeline (matched by email), via the calendar push. |
| T7.2 | In Google, move that event. | CRM time updates. |
| T7.3 | In Google, delete it. | CRM shows it cancelled/removed. |
| T7.4 | In Google, change guest response (Ext accepts/declines). | CRM attendee status updates. |
| T7.5 | Event with **no CRM contact** as guest. | Not logged (nothing to attach to), or logged per design: note which. |
| T7.6 | Recurring event with a CRM contact. | Each occurrence handled; no flood or duplicates; note behaviour. |
| T7.7 | All-day event. | Shown as all-day, not as a wrong time. |
| T7.8 | Leave the app idle 15 minutes, then create an event in Google. | Still synced (watch alive or reconciliation catches it). |

## 8. Chrome extension (U1)

| ID | Steps | Expected |
|---|---|---|
| T8.1 | Open Gmail, open a thread with C1. | Sidebar shows C1, Co1, D1 (resolve). No data is uploaded by merely opening it. |
| T8.2 | Open a thread with an **unknown** sender. | Sidebar offers Add contact / Add company (domain match suggests the company). |
| T8.3 | Add the sender as a contact (and create the company). | Contact and company created; the **whole thread** is imported on the server side from U1's own Gmail; visible in the CRM. |
| T8.4 | "Store in CRM" on a thread with an existing contact. | Thread logged once; pressing again does not duplicate. |
| T8.5 | "Loop in owner" for a contact owned by U2. | U2 is Cc'd/notified; the sidebar confirms. |
| T8.6 | Open Google Calendar, open an event with a CRM contact. | Sidebar shows the contact, past meetings for them; "sync event" imports it; outcome can be set. |
| T8.7 | Sign out of the CRM, then use the sidebar. | Asks to sign in; no stale data shown. |
| T8.8 | Sign in as U3 and use the sidebar. | Works through the Google sign-in token, or asks to connect: note which. |

## 9. Users, removal and security

| ID | Steps | Expected |
|---|---|---|
| T9.1 | ADM deletes **U4** (connected, with a Gmail watch). | U4's grant disappears from U4's Google account permissions; the logs show the Gmail and Calendar watches stopped; no later pushes for U4 cause errors. |
| T9.2 | After T9.1 send mail to U4's address from Ext. | Ignored quietly in the logs (no error loop). |
| T9.3 | Change a role / remove `activity.create` from U1 while U1 is on a contact page. | Send button/Email tab refused; U1 redirected or told they lack permission. |
| T9.4 | U3 submits an email while signed in as U3 with **a token from another Google account** (needs a test tool, ask Claude). | Refused; logs show "Refused a browser-supplied Google token". |
| T9.5 | Call the Gmail webhook URL without a token (ask Claude to curl). | 401. |

## 10. Reliability and recovery

| ID | Steps | Expected |
|---|---|---|
| T10.1 | Look at profile status after a few hours: last sync time, pending retries, "gave up" count. | Sync recent; retries 0; nothing given up. |
| T10.2 | Over a day, check that the Gmail watch and Calendar watch renew (profile expiry dates move forward). | Both renew before expiry without action. |
| T10.3 | Send 20 mails to U1 within a minute (script or manual). | All logged once each, in order; the CRM stays responsive (webhook concurrency limit may answer 503 and Pub/Sub retries: fine). |
| T10.4 | Check for a mail Gmail shows but the CRM lacks, a day later. | Reconciliation found it. Any miss is a bug. |

## 11. Campaign mail (MKT)

| ID | Steps | Expected |
|---|---|---|
| T11.1 | Marketing sends a test email ("Send me a test"). | Arrives at the user's own inbox with merge fields filled. |
| T11.2 | Run a small campaign to 2 contacts (Ext and U2). | Sent from the **campaign owner's** mailbox; counted as sent; not shown in the normal email activity charts. |
| T11.3 | Open the email at Ext; click a link. | Opened and clicked counts increase; the click redirects correctly. |
| T11.4 | Ext replies to the campaign mail. | Reply counted; appears as a normal reply on the contact. |
| T11.5 | Ext presses **Unsubscribe**. | Marked unsubscribed; the next send skips Ext. |
| T11.6 | Send to a non-existent address (C3). | Bounce is **not tracked yet** (known gap): note what the campaign shows. |
| T11.7 | Campaign owner's Google connection expired mid-campaign. | Sending pauses with a clear reason, not silent failure. |

---

## How we run it

1. Do the sections in order (1, 2, 3, 4, 6, 7, then the rest). Start with T1 and T2.5 because they use the newest code.
2. Say "T2.5 now, user U3" when you start. Claude reads the logs for that minute and reports what happened.
3. After each section tell Claude "pass", or what differed. Anything that differs from "Expected" is logged as a bug
   or as a missing rule (decide which together).
4. At the end: list of bugs, list of missing business rules, then fixes in priority order.
