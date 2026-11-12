-- The order form follows the Orbit workflow: every product line has its own subscription plan, payment plan, credit
-- days, domain, dates and prices, and the price chain is
--   list price -> partner price (deal type % off list) -> buy price (extra Google discount) -> selling price -> profit.
-- The deal type percentage is therefore a PARTNER DISCOUNT off the list price (the column keeps its old name,
-- incentive_rate, so nothing has to be rewritten).

-- ─── Catalogue: how a SKU is priced and whether the partner discount applies ──────────────────────────────────────

ALTER TABLE product_skus ADD COLUMN IF NOT EXISTS price_period VARCHAR(10) NOT NULL DEFAULT 'YEAR'
    CHECK (price_period IN ('YEAR', 'MONTH', 'ONE_TIME'));
ALTER TABLE product_skus ADD COLUMN IF NOT EXISTS partner_discount BOOLEAN NOT NULL DEFAULT TRUE;

-- ─── Company: short name used on contracts ───────────────────────────────────────────────────────────────────────

ALTER TABLE company_account_profiles ADD COLUMN IF NOT EXISTS short_name VARCHAR(100);

-- ─── Contract level ──────────────────────────────────────────────────────────────────────────────────────────────

ALTER TABLE contracts ADD COLUMN IF NOT EXISTS customer_short_name VARCHAR(100);
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS customer_tax_type VARCHAR(10)
    CHECK (customer_tax_type IS NULL OR customer_tax_type IN ('PAN', 'GST', 'VAT'));
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS bill_to VARCHAR(12)
    CHECK (bill_to IS NULL OR bill_to IN ('DIRECT', 'RESELLER', 'NUCLEI', 'AGENT', 'CUSTOMER'));
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS cc_emails VARCHAR(1000);

-- ─── Product lines ───────────────────────────────────────────────────────────────────────────────────────────────
-- Existing columns keep their meaning: unit_price = list price of one unit for one price period, quantity,
-- discount_percent = customer discount (list vs selling), line_total = the SELLING price of the whole line.

ALTER TABLE contract_line_items ADD COLUMN IF NOT EXISTS subscription_plan VARCHAR(10) NOT NULL DEFAULT 'M12'
    CHECK (subscription_plan IN ('M12', 'M24', 'M36', 'FLEX', 'ONE_TIME'));
ALTER TABLE contract_line_items ADD COLUMN IF NOT EXISTS payment_plan VARCHAR(12) NOT NULL DEFAULT 'YEARLY'
    CHECK (payment_plan IN ('YEARLY', 'HALF_YEARLY', 'QUARTERLY', 'MONTHLY', 'ONE_TIME'));
ALTER TABLE contract_line_items ADD COLUMN IF NOT EXISTS credit_days INT NOT NULL DEFAULT 0 CHECK (credit_days >= 0);
ALTER TABLE contract_line_items ADD COLUMN IF NOT EXISTS domain_id UUID REFERENCES company_domains(id);
ALTER TABLE contract_line_items ADD COLUMN IF NOT EXISTS start_date DATE;
ALTER TABLE contract_line_items ADD COLUMN IF NOT EXISTS end_date DATE;
ALTER TABLE contract_line_items ADD COLUMN IF NOT EXISTS renewal_date DATE;
ALTER TABLE contract_line_items ADD COLUMN IF NOT EXISTS term_months INT;
ALTER TABLE contract_line_items ADD COLUMN IF NOT EXISTS list_total NUMERIC(19,2);
ALTER TABLE contract_line_items ADD COLUMN IF NOT EXISTS partner_discount_percent NUMERIC(5,2) NOT NULL DEFAULT 0;
ALTER TABLE contract_line_items ADD COLUMN IF NOT EXISTS google_discount_percent NUMERIC(5,2) NOT NULL DEFAULT 0;
ALTER TABLE contract_line_items ADD COLUMN IF NOT EXISTS buy_price NUMERIC(19,2);
ALTER TABLE contract_line_items ADD COLUMN IF NOT EXISTS renewal_deal_id UUID;

CREATE INDEX IF NOT EXISTS idx_contract_lines_domain ON contract_line_items (domain_id) WHERE domain_id IS NOT NULL;

-- Orders made before this change (test data): one line per product with the contract's own domain and dates.
UPDATE contract_line_items l SET
    subscription_plan = CASE WHEN c.term_months = 24 THEN 'M24' WHEN c.term_months = 36 THEN 'M36'
                             WHEN c.term_months IS NULL OR c.term_months = 12 THEN 'M12' ELSE 'FLEX' END,
    domain_id         = c.domain_id,
    start_date        = c.start_date,
    end_date          = c.end_date,
    renewal_date      = CASE WHEN c.end_date IS NULL THEN NULL ELSE c.end_date + 1 END,
    term_months       = COALESCE(c.term_months, 12),
    list_total        = l.quantity * l.unit_price,
    buy_price         = COALESCE(l.unit_cost * l.quantity, l.line_total),
    renewal_deal_id   = c.renewal_deal_id
FROM contracts c
WHERE c.id = l.contract_id AND l.list_total IS NULL;
