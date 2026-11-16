-- Contract review: the customer comments on parts of the agreement and sends it back; Econz answers, changes the
-- contract or its wording if needed, and sends it again. Also: a signature can be an uploaded image.

-- 1. A contract the customer sent back with comments waits as CHANGES_REQUESTED.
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
                      'INTERNAL_SIGNED', 'CUSTOMER_SIGNED', 'COMPLETED', 'REJECTED', 'CANCELLED', 'CHANGES_REQUESTED'));

-- how many times the contract has gone to the customer for review and signature (1 = the first time)
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS review_round INT NOT NULL DEFAULT 0;
UPDATE contracts SET review_round = 1
WHERE review_round = 0 AND status IN ('SENT_FOR_SIGNATURE', 'CUSTOMER_SIGNED', 'COMPLETED');

-- 2. A signature can be drawn, typed or an uploaded image.
DO $$
DECLARE c text;
BEGIN
    FOR c IN SELECT conname FROM pg_constraint
             WHERE conrelid = 'contract_signers'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%TYPED%'
    LOOP
        EXECUTE format('ALTER TABLE contract_signers DROP CONSTRAINT %I', c);
    END LOOP;
END $$;

ALTER TABLE contract_signers ADD CONSTRAINT contract_signers_signature_type_check
    CHECK (signature_type IS NULL OR signature_type IN ('DRAWN', 'TYPED', 'UPLOADED'));

-- 3. A contract's own wording: a copy of its template's text, changed for this customer only. Each save is a version;
--    a version with no body means "back to the template's wording".
CREATE TABLE IF NOT EXISTS contract_wording (
    id          UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
    contract_id UUID          NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    version     INT           NOT NULL,
    body        TEXT,
    note        VARCHAR(500),
    created_by  UUID          REFERENCES users(id) ON DELETE SET NULL,
    created_at  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_contract_wording_version UNIQUE (contract_id, version)
);

-- 4. Comments on the agreement, from either side. A comment with no parent opens a thread; replies point to it.
--    anchor_key names the part of the agreement (clause 3.2, a product in Schedule A1...); none means the whole document.
CREATE TABLE IF NOT EXISTS contract_comments (
    id              UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
    contract_id     UUID          NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    parent_id       UUID          REFERENCES contract_comments(id) ON DELETE CASCADE,
    round           INT           NOT NULL,
    anchor_key      VARCHAR(160),
    anchor_label    VARCHAR(200),
    quote           VARCHAR(1000),
    body            VARCHAR(4000) NOT NULL,
    author_side     VARCHAR(10)   NOT NULL CHECK (author_side IN ('CUSTOMER', 'ECONZ')),
    author_user_id  UUID          REFERENCES users(id) ON DELETE SET NULL,
    author_name     VARCHAR(255)  NOT NULL,
    -- an Econz note the customer never sees
    internal        BOOLEAN       NOT NULL DEFAULT FALSE,
    -- the customer's comments stay drafts (only they see them) until they send the contract back
    published       BOOLEAN       NOT NULL DEFAULT TRUE,
    status          VARCHAR(10)   NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'RESOLVED')),
    resolved_by     VARCHAR(255),
    resolved_at     TIMESTAMP,
    created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_contract_comments_contract ON contract_comments (contract_id, created_at);
CREATE INDEX IF NOT EXISTS idx_contract_comments_parent ON contract_comments (parent_id);
