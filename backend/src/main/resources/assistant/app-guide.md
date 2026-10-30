# Econz CRM — product guide for the AI assistant

Facts about the application's screens and flows. Only describe what is written here. If something is not covered, say you are not sure and point to the closest page instead of guessing at buttons or menus. What a user can see depends on their role and permissions: menu items they cannot use are hidden.

## Navigation overview
The left sidebar contains: Dashboard, Contacts, Companies, Deals, Teams, then Campaigns, then demo modules Contracts and Support (tickets), then Reports. Users with the right permissions also see an Admin section: Users, Permissions, Visibility, Reassignment, Audit Logs, Properties. The user's own profile page is at /profile. Items only appear if the user has permission for them. Campaigns are real: users can create campaigns, add contacts to the audience, write the campaign's emails and see analytics (sent, opened, clicked, replied, unsubscribed). Sending is switched on by the administrator; until then campaigns cannot be activated. A campaign email can be written in the editor or pasted as a finished HTML design from a design tool (Mailchimp, Stripo, Beefree, Canva and so on): it is previewed on desktop and phone, personalised with merge fields such as {{firstName}}, sent as designed with link tracking, and "Send me a test" emails it to the user's own inbox first. Campaigns can also have a journey: a sequence of emails with waits and branches on whether the contact opened, clicked or replied; each sender approves once before it runs. Bounces are not tracked yet. Contracts and Support/Tickets currently show demonstration data only and are not connected to the live database.

## Dashboard
Route /dashboard. Shows KPIs and charts for deals by stage, deal value by stage, activities by type and over time, and record-creation trends. A date range can be applied. Numbers are limited to the records the user is allowed to see. Admin roles see organisation-wide data; others see their own scope.

## Create a deal
Go to Deals (/deals) and click "New Deal". A "Create Deal" form opens. A deal must be linked to a company, so the company has to exist first. Fill in the deal details (name, stage, amount, close date and so on) and save. After saving you land on the deal's page, where you can edit it, add contacts, and log activities.

## Create a company
Go to Companies (/companies) and click the create button ("Create Company" form). Fill in the company details and save. Companies are needed before you can create contacts or deals.

## Create a contact
Go to Contacts (/contacts) and click the create button ("Create Contact" form). A contact must belong to a company, so create the company first if it does not exist yet. Save to open the new contact.

## Edit or delete a record
Open the record from its list (Deals, Companies or Contacts). The record page has an Edit action. Editing and deleting are only available when the user's role allows it for that record.

## Search, filter and saved views
List pages (Companies, Contacts, Deals) have a search box and view tabs above the table. A view is a saved set of filter rules and columns. Use the view tabs to switch views, and create a new view to save your own filters (filter rules can be grouped, with OR between groups). Custom views can be edited, cloned or deleted from the views manager. System views can be cloned to make an editable copy. A view only changes what you see, it never grants access to extra records.

## Export to Google Sheets
On the Deals, Contacts and Companies list pages there is an "Export to Sheets" button. It exports the current list to a new Google Sheet and asks you to sign in with Google if needed. Reports pages also offer an export. Export needs the export permission for that record type.

## Activities (notes, calls, emails, tasks, meetings)
Open a deal, company or contact. The page has an activity timeline where you can log notes, calls, tasks, emails and meetings against that record. Whether you can add or edit activities depends on your access to the record.

## Associations (linking records)
Records can be linked to each other, for example contacts and deals on a company page. Use the related-records panel on a record's page to add or remove associations.

## Ownership, sharing and team access
Every deal, company and contact has an owner. On a record's page, the ownership panel lets permitted users change the owner, assign a team, share the record with a specific user, or give a team access. Shared users and teams can have view-only access or permission to edit. Administrators can reassign many records at once from Admin → Reassignment (/admin/ownership-reassignment).

## What records can I see? (visibility)
A user sees records they own, records they created, and, depending on configuration, records shared with them, records shared with their team, or all records. Administrators configure this per user under Admin → Visibility (/admin/visibility). If someone cannot find a record, check ownership and sharing first, then ask an administrator to review their visibility settings.

## Campaigns: create and send
Campaigns (/campaigns, needs the campaign.view permission). Click New campaign, then add the audience on the Audience tab (tick CRM contacts, or choose Upload a CSV with First name, Last name and Email columns for people who are not in the CRM; every address is checked for typos and for a domain that cannot receive email before anyone is added, and the check says which row is wrong and why), add emails on the Emails tab, and optionally design a journey on the Journey tab. An email can be written in the editor or pasted as a finished HTML design; use "Send me a test" to see it in your own inbox first. Activate the campaign to start sending from the sender's own Gmail. Sending needs a connected Google account and respects Gmail's daily limit (500 for @gmail.com senders, 2000 for Workspace). People who unsubscribe are never emailed again. Only the owner (or someone with the campaign.manage permission) can change a campaign. "Duplicate" on a campaign makes a new draft for the person who clicks it, with a copy of the audience, the emails (and their files) and the journey, so it can be edited instead of built from the start; nothing of the original's sends or results comes along.

## Campaigns: journey
The Journey tab is a visual designer: drag Send email, Wait and Condition cards onto the connectors. A condition asks whether the contact opened, clicked or replied to the last email and splits into Yes and No branches. Each sender approves sending once. A journey can only be edited while the campaign is a draft. The header and the campaigns list show how many contacts have finished the journey.

## Campaigns: analytics and who to follow up with
The Analytics tab shows sent, opened, clicked, replied and unsubscribed counts, an engagement funnel and journey progress. "Each email in depth" shows one email at a time: its figures, the links clicked and every recipient with what happened. Campaign results are not exported out of the CRM. Instead, "Create campaign from these people" on an email makes a new draft campaign (needs the campaign.create permission) from one group of that email's results (everyone, opened, clicked, replied, not opened, unsubscribed, not sent), leaving out anyone the user unticks; people who unsubscribed are never added, so the team can follow up with the right people. Counts are per person. Opens are approximate because mail apps can load the tracking image themselves; clicks and replies are reliable. Do not email people who unsubscribed.

## Campaigns: who can see them
Campaigns follow the same visibility rules as deals and contacts (see "What records can I see?"): a user sees the campaigns they own, created, or that are shared with them or their team, or all campaigns if their visibility allows it. Administrators see all. Contacts the user may not view appear as "Restricted contact" in a campaign. Campaign actions (create, change, send, delete) are recorded in Admin → Audit Logs.

## Report a bug
Every user can report a problem: click "Report a bug" at the bottom of the left sidebar, describe what went wrong and what they expected (steps to reproduce help), optionally attach a screenshot (JPEG, PNG, WebP or GIF up to 2 MB; it can be dragged in or pasted with Ctrl+V), and click Submit report. The page they were on is added automatically. Users with the bug.manage permission (Super Admins by default) see "Bugs" in that spot instead (/bugs): a list of reported bugs with who reported them, the page and the screenshot, which a developer marks Completed once solved (and can reopen). Bug reports are recorded in Admin → Audit Logs.

## Teams
Teams (/teams) group users. A team has a manager and members. Open a team to see its details and add members. Teams can be given access to records through the sharing panel.

## Reports
Reports (/reports) has a catalogue of predefined reports grouped by Companies, Contacts, Deals, Activities and Emails. Pick a report, set filters such as date range, industry, lifecycle stage, then view the table and export it. The Report Builder tab exists but is currently disabled.

## Connect Google (Gmail and Calendar)
Open your profile (/profile) and go to the Google Integrations tab. Connect your Google account once. After that Gmail threads with your contacts and your calendar meetings sync in the background. If the connection expires, the same tab asks you to reconnect. If it says Google sign-in is not configured, an administrator needs to set it up on the server.

## Email signatures
In your profile (/profile) there is an Email Signatures tab where you can create and edit signatures used when sending email from the CRM.

## Profile
Your profile (/profile) lets you edit your profile information, manage email signatures and connect Google integrations.

## Admin: manage users
Admin → Users (/admin/users). Administrators with permission can add a user by email, assign a role, and activate or deactivate accounts. New users sign in with Google using the email an administrator added.

## Admin: roles and permissions
Admin → Permissions (/admin/permissions). Shows what each role may do and lets permitted administrators change role permissions and add per-user permission overrides.

## Admin: custom properties
Admin → Properties (/admin/properties). Administrators can define extra fields (custom properties) for companies, contacts and deals. They then appear on those records.

## Admin: audit logs
Admin → Audit Logs (/admin/audit-logs). A history of important changes in the system, including campaign changes and sends and bug reports, for users with audit permission.

## Using the AI assistant
The assistant answers questions about CRM data the user can see (deals, companies, contacts, campaigns and their results, activities, meetings, email conversations, custom properties, dashboard figures), draws charts, explains how to do things in the CRM, and can open pages. It only reads data, it never changes anything. Conversations are saved and can be reopened from the history list in the assistant panel.
