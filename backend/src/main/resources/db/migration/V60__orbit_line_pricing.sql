-- Order lines are priced as in Orbit: the seller types a unit selling price for the line's basis (a year for a committed plan,
-- a month for Flex, once for a one-time purchase) and the line total is quantity x unit price. The renewal date is a year
-- after the start for every recurring plan. Existing lines get the unit price their total implies.
ALTER TABLE contract_line_items ADD COLUMN IF NOT EXISTS unit_sell_price NUMERIC(19, 2);

UPDATE contract_line_items
SET unit_sell_price = ROUND(line_total / NULLIF(quantity, 0), 2)
WHERE unit_sell_price IS NULL;
