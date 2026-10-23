# Econz CRM - Tester onboarding and support runbook (for admins)

## Before inviting testers
- [ ] Production-like database ready, or testers told that data may be reset (see below).
- [ ] Latest `main` deployed (see `deploy/README.md`); `/actuator/health/readiness` is UP.
- [ ] Monitoring alerts configured (`deploy/ops-setup.sh monitoring`).
- [ ] Feedback channel chosen and filled into `docs/TESTER_GUIDE.md` (section 6).
- [ ] The `extension/` folder zipped and shared (testers load it unpacked - see the guide).

## Adding a tester
Login is by invitation: an email that is not in the user list is rejected.
1. Sign in as an Admin / Super Admin and open **Admin > Users**.
2. Create the user with their **@econz.net** email and a role:

| Role | Use for |
| --- | --- |
| `VIEWER` | Read-only: records, dashboards, reports. |
| `SALES_REPRESENTATIVE` | Daily work: create/edit records, activities, send email. No delete/export/assign owner. |
| `SALES_MANAGER` | Everything a rep does plus export, owner assignment, team data, all email threads. |
| `ADMIN` | Operational admin: manages users (not Super Admins), custom properties, visibility. |
| `SUPER_ADMIN` | Platform owner: roles, permissions, settings. Keep to one or two people. |

3. Optionally add them to a team (**Teams**) so team sharing works.
4. Send them `docs/TESTER_GUIDE.md`.

The OAuth consent screen is **Internal**, so only accounts in the Econz Google Workspace can sign in or connect Gmail.

## Known behaviours to tell testers
- Changing a Google password revokes the CRM's Gmail/Calendar access: reconnect from **Profile**.
- Campaigns, Contracts, Support and the notification bell are sample-data previews.
- The Chrome extension is unpacked, so its ID differs per machine. The backend accepts any extension origin for now
  (it still requires a signed-in user). Pin `CORS_ALLOWED_EXTENSION_IDS` when the extension is published.

## Triage when a tester reports a problem
Logs live in Cloud Logging (project `testing-pardhesh`, service `econz-crm-backend`). Match the tester's time and email.

    gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="econz-crm-backend" AND severity>=WARNING' --project testing-pardhesh --freshness=1h --limit 50

| Symptom | Usual cause |
| --- | --- |
| "Not registered" at sign-in | User not created in Admin > Users, or email typo |
| Contact created but email not imported | Google connection revoked (look for Gmail `401`); user reconnects in Profile |
| Extension sidebar empty / 403 | Not signed in to the CRM in that Chrome profile, or `CORS_ALLOWED_EXTENSION_IDS` set to a different ID |
| 429 "Too many requests" | Per-user rate cap (600/min per instance); report it, something is looping |
| Sign-in popup shows a Google password-change page | Workspace policy forced a reset: not a CRM issue |

## Resetting test data
The live app currently uses the dev database `econz-crm` (production data in `econz-crm-prod` is a stale snapshot until you switch). To wipe test
data later, clone a clean copy and switch the backend to it (procedure in `deploy/README.md`, section Databases).
If you want a fresh start before go-live, take the clone first, then clear the records you don't want to keep.

## Deploy and rollback
See `deploy/README.md`. Roll back with
`gcloud run services update-traffic <service> --to-revisions <previous-revision>=100 --region asia-south1 --project testing-pardhesh`.
