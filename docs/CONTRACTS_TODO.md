# Contracts: what is left

Last updated 2026-11-16 (all live features tested and accepted). Delete an item once it is done and checked. Everything else about the module (decisions, how it
works, deploy history) is in the project memory notes, not here.

## Waiting on Pardhesh

- [ ] **Real list prices.** The 78 Orbit SKUs are loaded with SAMPLE prices (marked as sample on Products & rates and the
      order form). Replace them with Econz's real list price per plan and currency before go-live (Products & rates, open a SKU).
- [ ] **Google Cloud SKUs.** Not in the catalogue yet (e.g. Compute Engine). Need the list and, if Google Cloud orders print
      their own annexures, their text (category dialog on Products & rates).
- [ ] **Check the agreement wording.** The order and NDA templates were written from the Orbit agreements, with Orbit's
      mistakes fixed (legal form from the PAN, foreign customers by country, no "business of Other", Flex reads
      "month-to-month", NDA term filled in). Read the preview on Contracts > Templates and edit if needed. Bill To is not
      printed, as in Orbit's agreements.
- [ ] **Sales incentive.** The deal type percentage (PSNB 20, BT 2, Renewal 5) is treated as the partner discount off the
      list price, as in the Orbit form. If there is also a separate sales incentive, give the rule and it will be added.

## Parked on purpose

- [ ] **Orbit data import.** Not now. The `import_refs` table is ready for it. Needs a sample export from Orbit when the
      time comes.
- Not wanted: sharing or teams for contracts, report builder and saved views for contracts.

## Housekeeping

