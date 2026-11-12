-- Ownership history records every owner change. Its object_type check was written for companies, contacts and deals (V8) and
-- never widened, so handing on a contract (and a campaign) failed when the history row was written, rolling the whole change back.
-- Idempotent: the constraint is dropped if it is there and put back with all five types. NOT VALID keeps the migration from
-- re-reading old rows; every new row is still checked.

ALTER TABLE record_owner_history DROP CONSTRAINT IF EXISTS record_owner_history_object_type_check;

ALTER TABLE record_owner_history
    ADD CONSTRAINT record_owner_history_object_type_check
    CHECK (object_type IN ('COMPANY', 'CONTACT', 'DEAL', 'CAMPAIGN', 'CONTRACT')) NOT VALID;
