# Econz CRM — product guide for the AI assistant

Facts about the application's screens and flows. Only describe what is written here. If something is not covered, say you are not sure and point to the closest page instead of guessing at buttons or menus. What a user can see depends on their role and permissions: menu items they cannot use are hidden.

## Navigation overview
The left sidebar contains: Dashboard, Contacts, Companies, Deals, Teams, then Campaigns, then Contracts and Support (tickets, demonstration only), then Reports. Users with the right permissions also see an Admin section: Users, Permissions, Visibility, Reassignment, Audit Logs, Properties. The user's own profile page is at /profile. Items only appear if the user has permission for them. Campaigns are real: users can create campaigns, add contacts to the audience, write the campaign's emails and see analytics (sent, opened, clicked, replied, unsubscribed). Sending is switched on by the administrator; until then campaigns cannot be activated. A campaign email can be written in the editor or pasted as a finished HTML design from a design tool (Mailchimp, Stripo, Beefree, Canva and so on): it is previewed on desktop and phone, personalised with merge fields such as {{firstName}}, sent as designed with link tracking, and "Send me a test" emails it to the user's own inbox first. Campaigns can also have a journey: a sequence of emails with waits and branches on whether the contact opened, clicked or replied; each sender approves once before it runs. Bounces are not tracked yet. Contracts is a real module (orders and NDAs, with signing). Hovering the Contracts icon shows its sections: Overview, Create order, Create NDA, Orders, NDAs, Board view, Documents and, for administrators of contracts, Products & rates. Support/Tickets still shows demonstration data only and is not connected to the live database.

## Dashboard
Route /dashboard. Opens with KPI cards (companies, contacts, deals, top line, bottom line, open deals, win rate, average deal value, and campaign figures for people who can see campaigns), then charts: deals by stage, deal value by stage, activities by type (a donut: hover a slice or legend row to highlight it), activities over time, record-creation trends, and for admins role, owner, team and email-activity breakdowns. Hovering any trend chart or email-activity column shows the exact figure for that day. Pick a date range (Today, Last 7 or 30 days, This month, Last month, This year, or a custom range) at the top right and press Refresh to reload; the figures also update on their own when records change. Numbers are limited to the records the user is allowed to see: admin roles see organisation-wide data, sales managers see their managed teams, others see their own scope. Cards that match a predefined report have a View report link. Works in both light and dark theme (the sun/moon switch in the header).

## Create a deal
Go to Deals (/deals) and click "New Deal". A "Create Deal" form opens. A deal must be linked to a company, so the company has to exist first. Fill in the deal details (name, stage, amount, close date and so on) and save. After saving you land on the deal's page, where you can edit it, add contacts, and log activities.

## Create a company
Go to Companies (/companies) and click the create button ("Create Company" form). Fill in the company details and save. Companies are needed before you can create contacts or deals.

## Create a contact
Go to Contacts (/contacts) and click the create button ("Create Contact" form). A contact must belong to a company, so create the company first if it does not exist yet. Save to open the new contact.

## Edit or delete a record
Open the record from its list (Deals, Companies or Contacts). The record page has an Edit action. Editing and deleting are only available when the user's role allows it for that record.

## Search, filter and saved views
List pages (Companies, Contacts, Deals) have a search box and view tabs above the table. A view is a saved set of filter rules and columns. Use the view tabs to switch views, and create a new view to save your own filters (filter rules can be grouped, with OR between groups). Custom views can be edited, cloned or deleted from the views manager (deleting asks for confirmation and cannot be undone). System views can be cloned to make an editable copy. A view only changes what you see, it never grants access to extra records.

## Activities (notes, calls, emails, tasks, meetings)
Open a deal, company or contact. The page has an activity timeline where you can log notes, calls, tasks, emails and meetings against that record. Whether you can add or edit activities depends on your access to the record.

## Associations (linking records)
Records can be linked to each other, for example contacts and deals on a company page. Use the related-records panel on a record's page to add or remove associations.

## Ownership, sharing and team access
Every deal, company and contact has an owner. On a record's page, the ownership panel lets permitted users change the owner, assign a team, share the record with a specific user, or give a team access. Shared users and teams can have view-only access or permission to edit. In the Share with User and Assign Team dialogs, open the dropdown, type to search by name or email, pick the person or team, optionally add a title, tick Edit Access and/or Activity Access (View access is always on), then confirm. Teams can also be set as the record's primary team there. Administrators can reassign many records at once from Admin → Reassignment (/admin/ownership-reassignment).

## What records can I see? (visibility)
A user sees records they own, records they created, and, depending on configuration, records shared with them, records shared with their team, or all records. Administrators configure this per user under Admin → Visibility (/admin/visibility). If someone cannot find a record, check ownership and sharing first, then ask an administrator to review their visibility settings.

## Contracts: overview and dashboard
Contracts > Overview shows the contracts dashboard: ARR (the annual contract value of completed orders that are in force today), growth against a year ago, value booked in the last 12 months, orders waiting for approval or signature, active customers, contracts ending within 60 days, the monthly ARR trend, ARR by product category, region and deal type, the biggest customers and the next renewals. All amounts are in INR, converted at the exchange rate saved when the contract was completed (today's rate for contracts still in progress). Users see only the contracts they are allowed to see. A currency with no exchange rate is left out of the totals and named on the page; a contract manager sets rates in Contracts > Products & rates.

## Contracts: create an order or NDA
Open Contracts > Orders or NDAs and use the create button. An order is made in three steps. Step 1: deal settings (Econz entity India, UAE, UK or US; deal type PSNB, BT or Renewal; currency; bill to), then the customer (an existing account fills in from its legal profile; company name, short name, PAN or GST number, industry, address) and the signing authority (name, email, mobile, designation and optional CC addresses). Step 2: one block per product with its subscription plan (12, 24 or 36 months, Flex or One-Time), payment plan (yearly, half yearly, quarterly, monthly or one-time), credit limit (0 to 60 days), domain, SKU and quantity. The form then shows the list price, the partner price (the deal type's percentage off the list price), the buy price (after the extra Google discount the seller may type in), and the selling price the seller types in, with the total profit, margin % and the customer discount. Start, end and renewal dates follow the plan and can be changed. A One-Time product has no renewal and is not counted in ARR. Step 3 is a review with a checklist of anything missing. Save it as a draft, then Submit for approval. The deal type percentage is a discount off the list price (the partner discount), not a sales incentive. Only the Head of RevOps (the people who hold contract approval) approve, reject or sign for Econz. Contracts can be found under Orders, NDAs or on the Board view, and every document made for a contract is under Documents.

## Contracts: agreement wording, documents and prices
The documents customers sign are drawn from the agreement templates in Contracts > Templates (RevOps admins and admins): an order agreement (Master Sales and Services Agreement with Annexure A) and a mutual NDA. The CRM fills in the customer, products, prices and dates; every save is a new version and a contract keeps the version its first document used. Each product category can add its own annexures (Google Workspace: support guidelines, SLA, terms of service, features). Schedule A1 lists licences, A2 professional services and A3 technical support, each with unit price x quantity, GST/VAT and a grand total. The contract page has a Word copy button for an editable .docx of the agreement. In Contracts > Products & rates each SKU has a list price per plan (12, 24, 36 months, Flex, One-time) and currency; the prices loaded now are samples, not Econz's real prices.

## Contracts: approval, signing and sending
Approval comes first. The company's account manager (its renewal manager for a Renewal deal) approves or rejects the contract before RevOps; if they sent it themselves, or the company has none, that step is skipped, and a warning on the draft says so. Then the Head of RevOps approves (or rejects with a reason, after which the owner reopens, changes and resubmits). Then Econz signs (draw, type or upload an image of their signature; their profile Designation is printed under it and is required), then Send to customer emails the customer a signing link and the PDF, with a copy to the account or renewal manager. The customer opens the link, confirms their email with a six-digit code, reads the agreement as a page and either signs (draw, type or upload a signature image), sends it back with comments, or declines with a reason. Comments work like comments in Word: the customer points at a clause, a product in a schedule or selected words and writes what they want changed; their comments stay private drafts until they send it back. The contract then shows Changes requested, and the sender and the account manager are told. On the contract's Review & comments page Econz replies, resolves threads and can write internal notes the customer never sees; then either Send back unchanged (same document, a new link, the next review round) or Reopen to change it (back to Draft: change the details on the form, or this contract's own wording on the Review page's Wording tab, which RevOps changes for this customer only, with versions and a comparison; the contract is then approved and signed again and goes out as a revised version). Threads carry on across rounds. A declined contract comes back as Rejected with the reason shown, and the owner can reopen it for changes. Send reminder emails the customer a fresh link (the old link stops working); reminders also go out automatically every few days, a few times. When the customer signs, the contract is Completed, the signed copy is emailed to the customer and the manager, and a renewal deal is created for each recurring product on its renewal date.

## Contracts: renewals and lost customers
When an order is completed, each recurring product (not One-Time ones) gets its own renewal deal, due on that product's renewal date and owned by the renewal manager (or the account manager). Customer will not renew, next to a domain on the contract page, marks that domain as lost and closes the renewal deals of its products; Reactivate on the company page makes the domain usable again.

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
Reports (/reports) has two tabs. Predefined Reports is a catalogue grouped by Companies, Contacts and Deals (the Deals group is only shown to people who can view deals): pick a report on the left, set filters such as date range, industry, lifecycle stage, stage or owner, then Apply Filters to see the table or chart. Report Builder lets users build their own report (choose the data, columns, filters and grouping), run it and save it to reopen later. There is no Activities group in the predefined list; for activity or email questions the assistant can run the figures itself and chart them.

## Connect Google (Gmail and Calendar)
Open your profile (/profile) and go to the Google Integrations tab. Connect your Google account once. After that Gmail threads with your contacts and your calendar meetings sync in the background. If the connection expires, the same tab asks you to reconnect. If it says Google sign-in is not configured, an administrator needs to set it up on the server.

## Email signatures
In your profile (/profile) there is an Email Signatures tab. Choose Create Signature, give it a name, write it in the editor (bold, colours, links, logo image by URL), and watch the Live preview underneath. Tick Use as my default signature to add it automatically to new emails and replies. Signatures can be edited, set as default or deleted later from the same tab.

## Profile
Your profile (/profile) lets you edit your profile information, manage email signatures and connect Google integrations.

## Admin: manage users
Admin → Users (/admin/users). Administrators with permission can add a user by email, assign a role, and delete the account of someone who has left (after handing their records on in Reassignment). New users sign in with Google using the email an administrator added.

## Admin: roles and permissions
Admin → Permissions (/admin/permissions). Shows what each role may do and lets permitted administrators change role permissions and add per-user permission overrides.

## Admin: custom properties
Admin → Properties (/admin/properties). Administrators can define extra fields (custom properties) for companies, contacts and deals. They then appear on those records.

## Admin: audit logs
Admin → Audit Logs (/admin/audit-logs). A history of important changes in the system, including campaign changes and sends and bug reports, for users with audit permission.

## Using the AI assistant
The assistant answers questions about CRM data the user can see (deals, companies, contacts, campaigns and their results, activities, meetings, email conversations, custom properties, dashboard figures), draws charts, explains how to do things in the CRM, and can open pages. It only reads data, it never changes anything. Conversations are saved and can be reopened from the history list in the assistant panel.
