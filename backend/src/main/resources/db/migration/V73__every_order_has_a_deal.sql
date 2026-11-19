-- =============================================================================
-- V73: Every order has a deal
--
-- Orders made before this release could exist without a deal. Each one now gets a deal, so the pipeline and the amounts say
-- what the order says (the application keeps them in step from now on):
--   * named like the order, for the same company, owned by the order's owner, in the order's currency;
--   * its stage from the order's status: completed or customer-signed -> Closed Won, sent -> Contract Sent, declined by the
--     customer after it was sent -> Closed Lost, cancelled -> Closed Lost, anything else -> Negotiation;
--   * its amount and top line the order's total value, its bottom line the value less the cost, when the order has a value;
--   * its contact the order's signing authority (otherwise the company's first contact);
--   * the type of business (new or existing) is not known for old orders: a renewal is existing business, any other order
--     gets one of the two at random, as agreed, and can be changed on the deal.
-- NDAs are not connected to deals and are left alone.
-- =============================================================================

CREATE TEMP TABLE backfill_order_deals ON COMMIT DROP AS
SELECT c.id                                   AS contract_id,
       uuid_generate_v4()                     AS deal_id,
       c.company_id,
       c.title,
       COALESCE(c.owner_id, c.created_by)     AS owner_id,
       c.created_by,
       c.currency,
       c.total_value,
       c.total_cost,
       c.start_date,
       c.completed_at,
       c.created_at,
       c.status,
       c.sent_at,
       c.deal_type,
       c.signatory_contact_id,
       c.contract_number
  FROM contracts c
 WHERE c.kind = 'ORDER' AND c.deal_id IS NULL;

INSERT INTO deals (id, deal_name, amount, pipeline, deal_stage, close_date, deal_owner_id, deal_type, top_line, bottom_line,
                   currency, description, company_id, created_at, updated_at, created_by, updated_by, contract_draft_created_at)
SELECT b.deal_id,
       LEFT(b.title, 255),
       CASE WHEN b.total_value > 0 THEN b.total_value END,
       CASE WHEN b.deal_type = 'RENEWAL' THEN 'Renewals' ELSE 'Sales Pipeline' END,
       CASE
           WHEN b.status IN ('COMPLETED', 'CUSTOMER_SIGNED') THEN 'Closed Won'
           WHEN b.status = 'SENT_FOR_SIGNATURE'             THEN 'Contract Sent'
           WHEN b.status = 'CANCELLED'                      THEN 'Closed Lost'
           WHEN b.status = 'REJECTED' AND b.sent_at IS NOT NULL THEN 'Closed Lost'
           ELSE 'Negotiation'
       END,
       CASE WHEN b.status = 'COMPLETED' AND b.completed_at IS NOT NULL THEN CAST(b.completed_at AS DATE)
            ELSE COALESCE(b.start_date, CAST(b.created_at AS DATE)) END,
       b.owner_id,
       CASE WHEN b.deal_type = 'RENEWAL' THEN 'Existing Business'
            WHEN random() < 0.5 THEN 'New Business' ELSE 'Existing Business' END,
       CASE WHEN b.total_value > 0 THEN b.total_value END,
       CASE WHEN b.total_value > 0 THEN b.total_value - COALESCE(b.total_cost, 0) END,
       b.currency,
       'Created automatically for the order ' || b.contract_number || '. Its stage and amounts follow the order.',
       b.company_id,
       CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, b.created_by, b.created_by, CURRENT_TIMESTAMP
  FROM backfill_order_deals b;

-- the order's signing authority, else the company's first contact
INSERT INTO deal_contacts (deal_id, contact_id)
SELECT b.deal_id,
       COALESCE(b.signatory_contact_id,
                (SELECT ct.id FROM contacts ct WHERE ct.company_id = b.company_id ORDER BY ct.created_at, ct.id LIMIT 1))
  FROM backfill_order_deals b
 WHERE COALESCE(b.signatory_contact_id,
                (SELECT ct.id FROM contacts ct WHERE ct.company_id = b.company_id ORDER BY ct.created_at, ct.id LIMIT 1)) IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO record_owner_history (object_type, record_id, previous_owner_id, new_owner_id, changed_by, change_reason)
SELECT 'DEAL', b.deal_id, NULL, b.owner_id, b.owner_id, 'Initial assignment'
  FROM backfill_order_deals b
 WHERE b.owner_id IS NOT NULL;

UPDATE contracts c
   SET deal_id = b.deal_id
  FROM backfill_order_deals b
 WHERE c.id = b.contract_id;
