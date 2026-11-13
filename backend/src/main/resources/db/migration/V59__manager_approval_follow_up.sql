-- Follow-up of the account manager's approval step: who the contract is waiting for, since when, and which nudges went out.
ALTER TABLE contracts
    ADD COLUMN IF NOT EXISTS manager_approver_id   UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS manager_wait_since    TIMESTAMP,
    ADD COLUMN IF NOT EXISTS manager_reminded_at   TIMESTAMP,
    ADD COLUMN IF NOT EXISTS manager_escalated_at  TIMESTAMP;
