-- Contracts, second step.
--   1. Exchange rates to INR (the reporting currency). Rates are refreshed automatically from a public rates
--      service, or set by hand by a contract manager; a hand-set rate is not overwritten by the refresh. A contract
--      keeps the rate that applied when it was completed (contracts.fx_rate_to_inr, which already exists).
--   2. A limit on how many signing codes can be emailed for one signing link.

CREATE TABLE IF NOT EXISTS contract_fx_rates (
    currency    VARCHAR(3)    PRIMARY KEY CHECK (currency IN ('INR', 'USD', 'AED', 'GBP')),
    rate_to_inr NUMERIC(18,8) NOT NULL CHECK (rate_to_inr > 0),
    source      VARCHAR(10)   NOT NULL CHECK (source IN ('AUTO', 'MANUAL')),
    updated_at  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_by  UUID          REFERENCES users(id) ON DELETE SET NULL
);

-- INR is always 1. The other currencies stay empty until the first refresh or a manager sets them: a made-up rate
-- would silently distort every figure on the dashboard.
INSERT INTO contract_fx_rates (currency, rate_to_inr, source) VALUES ('INR', 1, 'MANUAL')
ON CONFLICT (currency) DO NOTHING;

ALTER TABLE contract_signers ADD COLUMN IF NOT EXISTS codes_sent INT NOT NULL DEFAULT 0;
ALTER TABLE contract_signers ADD COLUMN IF NOT EXISTS codes_window_started_at TIMESTAMP;

-- 3. How the customer signs: ONLINE (the CRM signing page, link and code) or EXTERNAL (the customer signs a clean PDF in
--    their own tool and the signed copy is uploaded here). Switching is possible any time after Econz has signed.
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS signing_method VARCHAR(10) NOT NULL DEFAULT 'ONLINE'
    CHECK (signing_method IN ('ONLINE', 'EXTERNAL'));
