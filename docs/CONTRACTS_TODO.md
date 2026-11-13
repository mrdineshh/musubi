# Contracts: what is left

Last updated 2026-11-13. Delete an item once it is done and checked. Everything else about the module (decisions, how it
works, deploy history) is in the project memory notes, not here.

## Waiting on Pardhesh

- [ ] **Real list prices.** The 78 Orbit SKUs are loaded with SAMPLE prices (marked as sample on Products & rates and the
      order form). Replace them with Econz's real list price per plan and currency before go-live. Google Cloud SKUs
      (e.g. Compute Engine) are not in the list yet.
- [ ] **Check the agreement wording.** The order and NDA templates were written from the Orbit agreements, with Orbit's
      mistakes fixed (legal form from the PAN, foreign customers by country, no "business of Other", Flex reads
      "month-to-month", NDA term filled in). Read the preview on Contracts > Templates and edit if needed. Bill To is not
      printed, as in Orbit's agreements.
- [ ] **Sales incentive.** The deal type percentage (PSNB 20, BT 2, Renewal 5) is treated as the partner discount off the
      list price, as in the Orbit form. If there is also a separate sales incentive, give the rule and it will be added.

## Built and live, waiting for a test

- [ ] **Customer signs in their own tool.** Switch an order to it (before sending and after), email the clean PDF or send it
      by hand, upload the signed copy (contract completes, renewal deals appear), "the customer will not sign", a
      reminder (document, no link), and a user who is not the manager or an admin must not see the buttons.
- [ ] **Order form end to end.** Two products on different domains including a One-Time one; complete the order and check
      one renewal deal per recurring product; mark one domain "will not renew" and check only that product's deal closes;
      the PDF must show no list, buy or profit figures.
- [ ] **Signing page on a phone.** The document download card and the decline box.
- [ ] **NDA form (restyled like the order form).** Create, submit, approve, sign.
- [ ] **Log noise.** The warning "Unknown event type EMAIL_RECEIVED / EMAIL_THREAD_CREATED, no handler registered" should be
      gone from the backend log (those events are now noted at debug level only).
- [ ] **Exchange rates.** Check the hourly job keeps them fresh (Products & rates shows when each was updated) and that a
      hand-set rate survives a refresh.
- [ ] **Security policy.** Watch the browser console for "Refused to ..." on pages other than the ones already tried
      (Reports, assistant, admin pages). Tell me the message if you see one.

## Parked on purpose

- [ ] **Orbit data import.** Not now. The `import_refs` table is ready for it. Needs a sample export from Orbit when the
      time comes.
- Not wanted: sharing or teams for contracts, report builder and saved views for contracts.

## Housekeeping

