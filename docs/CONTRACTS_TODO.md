# Contracts: what is left

Last updated 2026-11-12. Delete an item once it is done and checked. Everything else about the module (decisions, how it
works, deploy history) is in the project memory notes, not here.

## Waiting on Pardhesh

- [ ] **Agreement templates (orders and NDAs), as PDF or Word.** The PDF only has a placeholder paragraph where the legal
      terms go (`ContractPdfRenderer.terms()`). When they arrive: put the terms in, and add a Word (DOCX) download next to the
      PDF. Decide at the same time where **Bill To** (Direct, Reseller, Nuclei, Agent, Customer) belongs in the template;
      today it is only printed in the order facts.
- [ ] **The real product list.** For each SKU: category, family, code, name, list price per currency, what the price
      covers (per unit per year, per month, or once) and whether the partner discount applies. Enter it in
      Contracts > Products & rates. The catalogue only has test entries today.
- [ ] **Confirm how the selling price works.** It is treated as the total for the whole product line (quantity and plan
      length included), not a price per unit. Say so if Orbit does it differently.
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

- [ ] Push `main` to GitHub (`origin`). The branch was merged locally; pushing needs Pardhesh's go-ahead.
- [ ] Delete the merged `feature/contracts` branch once main is pushed.
