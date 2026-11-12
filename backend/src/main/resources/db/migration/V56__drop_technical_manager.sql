-- The technical manager on a customer's account team was only ever stored and shown: nothing in contracts, renewals,
-- notifications or access looks at it. The role is removed. Rows that already hold it are deleted first, otherwise loading
-- those companies' account teams would fail on a role the application no longer knows.

DELETE FROM company_account_team WHERE role = 'TECHNICAL_MANAGER';

ALTER TABLE company_account_team DROP CONSTRAINT IF EXISTS company_account_team_role_check;

ALTER TABLE company_account_team
    ADD CONSTRAINT company_account_team_role_check CHECK (role IN ('ACCOUNT_MANAGER', 'RENEWAL_MANAGER'));
