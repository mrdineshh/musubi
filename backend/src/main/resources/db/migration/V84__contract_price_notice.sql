-- =============================================================================
-- V84: "Prices need updating" notice for the product catalogue.
--
-- One row. An administrator switches it on when the list prices must be reviewed; while it is on, people building an
-- order see a notice that the prices may be out of date. It starts ON because the catalogue still holds sample prices.
-- Additive only: one new table.
-- =============================================================================

CREATE TABLE IF NOT EXISTS contract_price_notice (
    id              SMALLINT PRIMARY KEY CHECK (id = 1),
    needs_update    BOOLEAN   NOT NULL,
    changed_at      TIMESTAMP,
    changed_by_name VARCHAR(255)
);

INSERT INTO contract_price_notice (id, needs_update) VALUES (1, TRUE) ON CONFLICT (id) DO NOTHING;
