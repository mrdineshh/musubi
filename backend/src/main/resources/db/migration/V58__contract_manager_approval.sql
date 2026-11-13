-- A contract now waits for the company's account manager (renewal manager for a renewal) before it goes to RevOps.
DO $$
DECLARE c text;
BEGIN
    FOR c IN SELECT conname FROM pg_constraint
             WHERE conrelid = 'contracts'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%PENDING_APPROVAL%'
    LOOP
        EXECUTE format('ALTER TABLE contracts DROP CONSTRAINT %I', c);
    END LOOP;
END $$;

ALTER TABLE contracts ADD CONSTRAINT contracts_status_check
    CHECK (status IN ('DRAFT', 'PENDING_MANAGER_APPROVAL', 'PENDING_APPROVAL', 'APPROVED', 'SENT_FOR_SIGNATURE',
                      'INTERNAL_SIGNED', 'CUSTOMER_SIGNED', 'COMPLETED', 'REJECTED', 'CANCELLED'));
