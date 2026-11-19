-- =============================================================================
-- V74: Every company has an account manager
--
-- A company must have an account manager. For the companies that exist today:
--   * a company with no account manager gets the super admin (pardhesh.m@econz.net);
--   * a company whose account manager is dinesh.h@econz.net also moves to the super admin;
--   * a contract waiting for dinesh.h@econz.net's manager approval waits for the new account manager instead.
-- =============================================================================

INSERT INTO company_account_team (company_id, role, user_id, assigned_by)
SELECT c.id, 'ACCOUNT_MANAGER', su.id, su.id
  FROM companies c
  CROSS JOIN (SELECT id FROM users WHERE LOWER(email) = 'pardhesh.m@econz.net' LIMIT 1) su
 WHERE NOT EXISTS (SELECT 1 FROM company_account_team t WHERE t.company_id = c.id AND t.role = 'ACCOUNT_MANAGER');

UPDATE company_account_team t
   SET user_id     = su.id,
       assigned_by = su.id,
       assigned_at = CURRENT_TIMESTAMP
  FROM (SELECT id FROM users WHERE LOWER(email) = 'pardhesh.m@econz.net' LIMIT 1) su
 WHERE t.role = 'ACCOUNT_MANAGER'
   AND t.user_id = (SELECT id FROM users WHERE LOWER(email) = 'dinesh.h@econz.net' LIMIT 1);

UPDATE contracts c
   SET manager_approver_id = t.user_id
  FROM company_account_team t
 WHERE c.status = 'PENDING_MANAGER_APPROVAL'
   AND t.company_id = c.company_id AND t.role = 'ACCOUNT_MANAGER'
   AND c.manager_approver_id IS DISTINCT FROM t.user_id;
