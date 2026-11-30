# Musubi - Tester onboarding and support runbook (for admins)

## Before inviting testers
- [ ] Production-like database ready, or testers told that data may be reset (see below).
- [ ] Latest `main` deployed (see `deploy/README.md`); `/actuator/health/readiness` is UP.
- [ ] Monitoring alerts configured (`python deploy/monitoring-setup.py`).
- [ ] Feedback channel chosen and filled into `docs/TESTER_GUIDE.md` (section 6).
- [ ] The extension folder built (`deploy/package-extension.ps1`) and shared (testers load it unpacked - see the guide).

## Adding a tester
Any **@econz.net** account can sign in. A new person is view only until an administrator gives them a role.
1. Send them `docs/TESTER_GUIDE.md` and ask them to sign in once.
2. As an Admin / Super Admin, open **Admin > Users** (you also get a "New person waiting for a role" notification) and give them a role:

| Role | Use for |
| --- | --- |
| `SALES_REPRESENTATIVE` | Daily work: create/edit records, activities, send email. No delete/assign owner. |
| `SALES_MANAGER` | Everything a rep does plus owner assignment, team data, all email threads. |
| `ADMIN` | Operational admin: manages users (not Super Admins), custom properties, visibility. |
| `SUPER_ADMIN` | Platform owner: roles, permissions, settings. Keep to one or two people. |

3. Optionally add them to a team (**Teams**) so team sharing works.
4. For the extension, switch them on under **Admin > Extension access** and give them the `musubi-extension` folder.

To keep a person out, use **Deactivate** on Admin > Users. Deleting someone does not: they can sign in again as a new person.

The OAuth consent screen is **Internal**, so only accounts in the Econz Google Workspace can sign in or connect Gmail.

## Known behaviours to tell testers
- Changing a Google password revokes the CRM's Gmail/Calendar access: reconnect from **Profile**.
- Contracts, notifications and campaigns are real. **Campaign sending is ON**: a started campaign sends real mail from its owner's
  own Gmail. Econz addresses cannot be added as contacts.
- The Chrome extension has a fixed ID (the manifest `key`), pinned in `CORS_ALLOWED_EXTENSION_IDS`. It shows nothing in Gmail or
  Calendar until the person is switched on under Extension access.

## Triage when a tester reports a problem
Logs live in Cloud Logging (project `testing-pardhesh`, service `econz-crm-backend`). Match the tester's time and email.

    gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="econz-crm-backend" AND severity>=WARNING' --project testing-pardhesh --freshness=1h --limit 50

| Symptom | Usual cause |
| --- | --- |
| Sign-in refused | Not an @econz.net account (sub-domains too), or the account is deactivated |
| Can look but not save | No role yet: give one on Admin > Users |
| "Reconnect Google" right after connecting | A Gmail permission box was left unticked: connect again and tick all |
| No Musubi logo tab in Gmail or Calendar | Not switched on under Extension access, or not signed in at musubi.econz.ai |
| Contact created but email not imported | Google connection revoked (look for Gmail `401`); user reconnects in Profile |
| Extension panel empty / 403 | Sign-in lapsed (open Musubi in a tab), or `CORS_ALLOWED_EXTENSION_IDS` set to a different ID |
| 429 "Too many requests" | Per-user rate cap (600/min per instance); report it, something is looping |
| Sign-in popup shows a Google password-change page | Workspace policy forced a reset: not a CRM issue |

## Resetting test data
There is one database (`econz-crm-prod`, holding test data only for now). To get a clean slate, clear the records you don't want, or take a Cloud SQL
clone/backup first if you want a way back. A separate production instance can be cloned later (see `deploy/README.md`).

## Deploy and rollback
See `deploy/README.md`. Roll back with
`gcloud run services update-traffic <service> --to-revisions <previous-revision>=100 --region asia-south1 --project testing-pardhesh`.
