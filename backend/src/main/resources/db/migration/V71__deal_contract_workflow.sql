-- =============================================================================
-- V71: Deals and orders work as one workflow
--
-- * A deal that enters Negotiation gets a draft order made for it, once. contract_draft_created_at records that it
--   happened, so moving the deal back and forth never makes a second draft.
-- * NDAs are not connected to deals (they carry no amount): existing NDA -> deal links are removed.
-- * One-time sync: every deal that already has an order takes its stage and amounts from that order, the same way the
--   application keeps them in sync from now on. A deal with an order is also marked so that no draft is made for it.
-- =============================================================================

ALTER TABLE deals ADD COLUMN IF NOT EXISTS contract_draft_created_at TIMESTAMP;

UPDATE contracts SET deal_id = NULL WHERE kind = 'NDA' AND deal_id IS NOT NULL;

-- The order a deal follows: a completed one first, otherwise the most recently changed one that is not cancelled.
WITH linked AS (
    SELECT DISTINCT ON (deal_id) deal_id, status, total_value, total_cost, currency, completed_at
      FROM contracts
     WHERE kind = 'ORDER' AND deal_id IS NOT NULL AND status <> 'CANCELLED'
     ORDER BY deal_id, (status = 'COMPLETED') DESC, updated_at DESC
)
UPDATE deals d
   SET amount      = CASE WHEN l.total_value > 0 THEN l.total_value ELSE d.amount END,
       top_line    = CASE WHEN l.total_value > 0 THEN l.total_value ELSE d.top_line END,
       bottom_line = CASE WHEN l.total_value > 0 THEN l.total_value - COALESCE(l.total_cost, 0) ELSE d.bottom_line END,
       currency    = CASE WHEN l.total_value > 0 THEN l.currency ELSE d.currency END,
       deal_stage  = CASE l.status
                         WHEN 'COMPLETED'          THEN 'Closed Won'
                         WHEN 'CUSTOMER_SIGNED'    THEN 'Closed Won'
                         WHEN 'SENT_FOR_SIGNATURE' THEN 'Contract Sent'
                         WHEN 'CHANGES_REQUESTED'  THEN 'Negotiation'
                         ELSE d.deal_stage
                     END,
       close_date  = CASE WHEN l.status = 'COMPLETED' AND l.completed_at IS NOT NULL
                          THEN CAST(l.completed_at AS DATE) ELSE d.close_date END,
       contract_draft_created_at = COALESCE(d.contract_draft_created_at, CURRENT_TIMESTAMP),
       updated_at  = CURRENT_TIMESTAMP
  FROM linked l
 WHERE d.id = l.deal_id;
