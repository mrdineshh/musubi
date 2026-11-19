-- =============================================================================
-- V72: The renewal manager is gone; the account manager does it all
--
-- In practice the same person held both roles, so a company now has one manager: the account manager. They approve its
-- orders (renewals included), own its renewal deals and receive the manager's copy of contract emails.
--
-- 1. A company that has a renewal manager but no account manager: that person becomes its account manager.
-- 2. Open renewal deals owned by a renewal manager who is not the account manager move to the account manager
--    (written to the deal's ownership history, as the application does when an account team changes).
-- 3. The remaining renewal manager rows are removed, and the table accepts only the account manager role.
-- =============================================================================

UPDATE company_account_team t
   SET role = 'ACCOUNT_MANAGER'
 WHERE t.role = 'RENEWAL_MANAGER'
   AND NOT EXISTS (SELECT 1 FROM company_account_team a
                    WHERE a.company_id = t.company_id AND a.role = 'ACCOUNT_MANAGER');

CREATE TEMP TABLE moved_renewal_deals ON COMMIT DROP AS
SELECT d.id AS deal_id, rm.user_id AS previous_owner_id, am.user_id AS new_owner_id
  FROM deals d
  JOIN company_account_team rm ON rm.company_id = d.company_id AND rm.role = 'RENEWAL_MANAGER'
  JOIN company_account_team am ON am.company_id = d.company_id AND am.role = 'ACCOUNT_MANAGER'
 WHERE d.deal_owner_id = rm.user_id
   AND am.user_id <> rm.user_id
   AND COALESCE(d.deal_stage, '') NOT IN ('Closed Won', 'Closed Lost')
   AND d.id IN (SELECT renewal_deal_id FROM contract_line_items WHERE renewal_deal_id IS NOT NULL);

UPDATE deals d
   SET deal_owner_id = m.new_owner_id,
       updated_at    = CURRENT_TIMESTAMP
  FROM moved_renewal_deals m
 WHERE d.id = m.deal_id;

INSERT INTO record_owner_history (object_type, record_id, previous_owner_id, new_owner_id, changed_by, change_reason)
SELECT 'DEAL', deal_id, previous_owner_id, new_owner_id, new_owner_id, 'The renewal manager role was removed; the account manager owns renewals'
  FROM moved_renewal_deals;

DELETE FROM company_account_team WHERE role = 'RENEWAL_MANAGER';

ALTER TABLE company_account_team DROP CONSTRAINT IF EXISTS company_account_team_role_check;

ALTER TABLE company_account_team
    ADD CONSTRAINT company_account_team_role_check CHECK (role IN ('ACCOUNT_MANAGER'));
