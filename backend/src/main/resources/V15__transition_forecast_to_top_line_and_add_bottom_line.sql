-- V15__transition_forecast_to_top_line_and_add_bottom_line.sql
-- Add top_line and bottom_line to deals, migrate forecast_amount/amount data, and drop forecast_amount

-- 1. Add top_line and bottom_line columns
ALTER TABLE deals ADD COLUMN IF NOT EXISTS top_line DECIMAL(19,2);
ALTER TABLE deals ADD COLUMN IF NOT EXISTS bottom_line DECIMAL(19,2);

-- 2. Populate top_line from forecast_amount (or fallback to amount if forecast_amount is null)
UPDATE deals
SET top_line = COALESCE(forecast_amount, amount)
WHERE top_line IS NULL;

-- 3. Populate bottom_line with varied realistic margins (10%, 15%, 20%, 25%) lower than top_line
UPDATE deals
SET bottom_line = ROUND(
    top_line * (
        CASE (abs(hashtext(id::text)) % 4)
            WHEN 0 THEN 0.10
            WHEN 1 THEN 0.15
            WHEN 2 THEN 0.20
            ELSE 0.25
        END
    ),
    2
)
WHERE bottom_line IS NULL AND top_line IS NOT NULL;

-- 4. Drop the deprecated forecast_amount column
ALTER TABLE deals DROP COLUMN IF EXISTS forecast_amount;
