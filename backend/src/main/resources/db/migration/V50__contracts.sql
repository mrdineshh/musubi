-- =============================================================================
-- V50: Contracts (orders and NDAs) - phase 1: data model, statuses, account profile and team
--
--   contract_deal_types      - PSNB / BT / RENEWAL with an admin-editable sales incentive rate
--   product_categories / product_families / product_skus / product_sku_prices
--                            - the product catalogue: category > family > SKU, with a price and cost per currency
--   company_domains          - a customer's internet domains (ficknet.com); products are held per domain
--   import_refs              - where a record came from in another system (Orbit), so an import can be repeated safely
--   company_account_profiles - legal and tax details of a customer company
--   company_account_team     - our people on a customer: account, technical and renewal manager
--   contracts                - one table for both kinds (ORDER, NDA); customer and signatory are copied onto the contract
--   contract_line_items      - the SKUs of an order: quantity, price, discount (product mix is derived from the amounts)
--   contract_number_counters - running number per kind / region / year (ORD-IN-2026-0001)
--   contract_events          - the contract's timeline (status changes, edits, sends and signatures)
--   contract_documents / contract_document_data - generated documents (the file bytes live in their own table so lists stay light)
--   contract_signers         - who has to sign (Econz, then the customer), with the signing link, code and audit details
--
-- Additive only: no existing table is touched. Document generation, approval, signing and reminders arrive in later
-- migrations. Permissions are seeded at the end.
-- =============================================================================

CREATE TABLE IF NOT EXISTS contract_deal_types (
    code            VARCHAR(20)   PRIMARY KEY,
    label           VARCHAR(100)  NOT NULL,
    incentive_rate  NUMERIC(5,2)  NOT NULL CHECK (incentive_rate >= 0 AND incentive_rate <= 100),
    active          BOOLEAN       NOT NULL DEFAULT TRUE,
    position        INT           NOT NULL DEFAULT 0
);

INSERT INTO contract_deal_types (code, label, incentive_rate, position) VALUES
    ('PSNB',    'PSNB',    20.00, 1),
    ('BT',      'BT',       2.00, 2),
    ('RENEWAL', 'Renewal',  5.00, 3)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS product_categories (
    id        UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    name      VARCHAR(200) NOT NULL,
    active    BOOLEAN      NOT NULL DEFAULT TRUE,
    position  INT          NOT NULL DEFAULT 0,
    CONSTRAINT uq_product_category_name UNIQUE (name)
);

CREATE TABLE IF NOT EXISTS product_families (
    id           UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    category_id  UUID         NOT NULL REFERENCES product_categories(id) ON DELETE CASCADE,
    name         VARCHAR(200) NOT NULL,
    active       BOOLEAN      NOT NULL DEFAULT TRUE,
    position     INT          NOT NULL DEFAULT 0,
    CONSTRAINT uq_product_family_name UNIQUE (category_id, name)
);

CREATE TABLE IF NOT EXISTS product_skus (
    id         UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    family_id  UUID         NOT NULL REFERENCES product_families(id) ON DELETE CASCADE,
    code       VARCHAR(80)  NOT NULL,
    name       VARCHAR(255) NOT NULL,
    unit       VARCHAR(40),
    active     BOOLEAN      NOT NULL DEFAULT TRUE,
    position   INT          NOT NULL DEFAULT 0,
    CONSTRAINT uq_product_sku_code UNIQUE (code)
);

CREATE INDEX IF NOT EXISTS idx_product_families_category ON product_families (category_id, position);
CREATE INDEX IF NOT EXISTS idx_product_skus_family       ON product_skus (family_id, position);

-- One row per currency a SKU is sold in. unit_cost is what the SKU costs Econz (for margin); it is shown only to
-- people who approve or manage contracts.
CREATE TABLE IF NOT EXISTS product_sku_prices (
    sku_id      UUID          NOT NULL REFERENCES product_skus(id) ON DELETE CASCADE,
    currency    VARCHAR(3)    NOT NULL CHECK (currency IN ('INR', 'USD', 'AED', 'GBP')),
    unit_price  NUMERIC(19,2) NOT NULL CHECK (unit_price >= 0),
    unit_cost   NUMERIC(19,2) CHECK (unit_cost IS NULL OR unit_cost >= 0),
    PRIMARY KEY (sku_id, currency)
);

-- A customer's internet domains. A company can have several; its subscriptions, quotes and renewals belong to a domain.
CREATE TABLE IF NOT EXISTS company_domains (
    id          UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id  UUID         NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    domain      VARCHAR(255) NOT NULL,
    status      VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'LOST')),
    lost_reason VARCHAR(500),
    created_by  UUID         REFERENCES users(id) ON DELETE SET NULL,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_company_domain_lower CHECK (domain = lower(domain))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_company_domain ON company_domains (domain);
CREATE INDEX IF NOT EXISTS idx_company_domains_company ON company_domains (company_id);

-- Where a record came from in another system (for example Orbit). An import looks a record up here first, so running
-- it twice updates instead of duplicating.
CREATE TABLE IF NOT EXISTS import_refs (
    source_system  VARCHAR(40)  NOT NULL,
    entity_type    VARCHAR(40)  NOT NULL,
    source_ref     VARCHAR(255) NOT NULL,
    record_id      UUID         NOT NULL,
    imported_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (source_system, entity_type, source_ref)
);

CREATE INDEX IF NOT EXISTS idx_import_refs_record ON import_refs (entity_type, record_id);

CREATE TABLE IF NOT EXISTS company_account_profiles (
    company_id        UUID         PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
    legal_name        VARCHAR(255),
    gst_number        VARCHAR(50),
    vat_number        VARCHAR(50),
    pan_number        VARCHAR(50),
    tax_notes         VARCHAR(500),
    legal_address     VARCHAR(1000),
    industry          VARCHAR(100),
    region            VARCHAR(10)  CHECK (region IS NULL OR region IN ('IND', 'US', 'UAE', 'UK')),
    default_currency  VARCHAR(3)   CHECK (default_currency IS NULL OR default_currency IN ('INR', 'USD', 'AED', 'GBP')),
    default_vat_percent NUMERIC(5,2) CHECK (default_vat_percent IS NULL OR (default_vat_percent >= 0 AND default_vat_percent <= 100)),
    updated_by        UUID         REFERENCES users(id) ON DELETE SET NULL,
    updated_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS company_account_team (
    id          UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id  UUID        NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    role        VARCHAR(30) NOT NULL CHECK (role IN ('ACCOUNT_MANAGER', 'TECHNICAL_MANAGER', 'RENEWAL_MANAGER')),
    user_id     UUID        NOT NULL REFERENCES users(id),
    assigned_by UUID        REFERENCES users(id) ON DELETE SET NULL,
    assigned_at TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_account_team_role UNIQUE (company_id, role)
);

CREATE INDEX IF NOT EXISTS idx_account_team_user ON company_account_team (user_id);

CREATE TABLE IF NOT EXISTS contract_number_counters (
    kind        VARCHAR(10) NOT NULL,
    region      VARCHAR(10) NOT NULL,
    year        INT         NOT NULL,
    last_value  INT         NOT NULL DEFAULT 0,
    PRIMARY KEY (kind, region, year)
);

CREATE TABLE IF NOT EXISTS contracts (
    id               UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
    contract_number  VARCHAR(40)   NOT NULL,
    kind             VARCHAR(10)   NOT NULL CHECK (kind IN ('ORDER', 'NDA')),
    title            VARCHAR(255)  NOT NULL,
    status           VARCHAR(30)   NOT NULL DEFAULT 'DRAFT'
                     CHECK (status IN ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'SENT_FOR_SIGNATURE',
                                       'INTERNAL_SIGNED', 'CUSTOMER_SIGNED', 'COMPLETED', 'REJECTED', 'CANCELLED')),
    rejection_reason VARCHAR(1000),

    -- who it is with
    company_id       UUID          NOT NULL REFERENCES companies(id),
    deal_id          UUID          REFERENCES deals(id) ON DELETE SET NULL,
    domain_id        UUID          REFERENCES company_domains(id) ON DELETE SET NULL,
    -- the Deal created for the next term when the order was completed (one per order, so it is never made twice)
    renewal_deal_id  UUID          REFERENCES deals(id) ON DELETE SET NULL,
    -- whose Gmail sent the contract to the customer; the signing code and reminders go out the same way
    signing_sender_id UUID         REFERENCES users(id) ON DELETE SET NULL,
    owner_id         UUID          NOT NULL REFERENCES users(id),

    -- deal settings
    region           VARCHAR(10)   NOT NULL CHECK (region IN ('IND', 'US', 'UAE', 'UK')),
    deal_type        VARCHAR(20)   REFERENCES contract_deal_types(code),
    incentive_rate   NUMERIC(5,2),
    currency         VARCHAR(3)    NOT NULL CHECK (currency IN ('INR', 'USD', 'AED', 'GBP')),
    total_value      NUMERIC(19,2) CHECK (total_value IS NULL OR total_value >= 0),
    total_cost       NUMERIC(19,2),
    acv              NUMERIC(19,2),
    fx_rate_to_inr   NUMERIC(18,8),
    start_date       DATE,
    end_date         DATE,
    term_months      INT           CHECK (term_months IS NULL OR term_months > 0),

    -- customer details, copied from the company when the contract is made
    customer_name      VARCHAR(255) NOT NULL,
    customer_industry  VARCHAR(100),
    customer_address   VARCHAR(1000),
    customer_tax_id    VARCHAR(100),
    vat_percent        NUMERIC(5,2) CHECK (vat_percent IS NULL OR (vat_percent >= 0 AND vat_percent <= 100)),

    -- customer signing authority
    signatory_contact_id UUID       REFERENCES contacts(id) ON DELETE SET NULL,
    signatory_name       VARCHAR(255),
    signatory_email      VARCHAR(255),
    signatory_phone      VARCHAR(50),
    signatory_designation VARCHAR(255),
    signatory_address    VARCHAR(1000),

    -- NDA terms (NULL for orders)
    nda_mutual              BOOLEAN,
    nda_confidentiality_years INT   CHECK (nda_confidentiality_years IS NULL OR nda_confidentiality_years > 0),
    nda_governing_law       VARCHAR(255),
    nda_purpose             VARCHAR(1000),

    description      TEXT,
    sent_at          TIMESTAMP,
    completed_at     TIMESTAMP,
    created_by       UUID          REFERENCES users(id) ON DELETE SET NULL,
    updated_by       UUID          REFERENCES users(id) ON DELETE SET NULL,
    created_at       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT uq_contract_number UNIQUE (contract_number),
    CONSTRAINT contracts_dates_check CHECK (start_date IS NULL OR end_date IS NULL OR end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_contracts_kind_status  ON contracts (kind, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contracts_company      ON contracts (company_id);
CREATE INDEX IF NOT EXISTS idx_contracts_owner        ON contracts (owner_id);
CREATE INDEX IF NOT EXISTS idx_contracts_deal         ON contracts (deal_id);
CREATE INDEX IF NOT EXISTS idx_contracts_domain       ON contracts (domain_id);
CREATE INDEX IF NOT EXISTS idx_contracts_end_date     ON contracts (end_date);

CREATE TABLE IF NOT EXISTS contract_line_items (
    id               UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
    contract_id      UUID          NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    sku_id           UUID          REFERENCES product_skus(id) ON DELETE SET NULL,
    -- what the line said when it was written, so a later catalogue change never alters a contract
    sku_code         VARCHAR(80),
    product_name     VARCHAR(255)  NOT NULL,
    category_name    VARCHAR(200),
    family_name      VARCHAR(200),
    quantity         NUMERIC(19,4) NOT NULL CHECK (quantity > 0),
    unit_price       NUMERIC(19,2) NOT NULL CHECK (unit_price >= 0),
    discount_percent NUMERIC(5,2)  NOT NULL DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 100),
    unit_cost        NUMERIC(19,2),
    line_total       NUMERIC(19,2) NOT NULL,
    position         INT           NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_contract_lines_contract ON contract_line_items (contract_id, position);
CREATE INDEX IF NOT EXISTS idx_contract_lines_sku      ON contract_line_items (sku_id);

CREATE TABLE IF NOT EXISTS contract_events (
    id           UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    contract_id  UUID         NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    event_type   VARCHAR(40)  NOT NULL,
    from_status  VARCHAR(30),
    to_status    VARCHAR(30),
    actor_id     UUID         REFERENCES users(id) ON DELETE SET NULL,
    actor_name   VARCHAR(255),
    detail       VARCHAR(1000),
    created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_contract_events_contract ON contract_events (contract_id, created_at DESC);

CREATE TABLE IF NOT EXISTS contract_documents (
    id           UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    contract_id  UUID         NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    label        VARCHAR(120) NOT NULL,
    stage        VARCHAR(30)  NOT NULL,
    file_name    VARCHAR(255) NOT NULL,
    content_type VARCHAR(80)  NOT NULL DEFAULT 'application/pdf',
    size_bytes   INT          NOT NULL,
    sha256       CHAR(64)     NOT NULL,
    created_by   UUID         REFERENCES users(id) ON DELETE SET NULL,
    created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_contract_documents_contract ON contract_documents (contract_id, created_at DESC);

CREATE TABLE IF NOT EXISTS contract_document_data (
    document_id  UUID  PRIMARY KEY REFERENCES contract_documents(id) ON DELETE CASCADE,
    data         BYTEA NOT NULL
);

-- One INTERNAL signer (the Head of RevOps) and one CUSTOMER signer per contract. Only a hash of the signing link, the
-- emailed code and the signing session is stored, never the values themselves.
CREATE TABLE IF NOT EXISTS contract_signers (
    id                  UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    contract_id         UUID         NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    role                VARCHAR(10)  NOT NULL CHECK (role IN ('INTERNAL', 'CUSTOMER')),
    user_id             UUID         REFERENCES users(id) ON DELETE SET NULL,
    name                VARCHAR(255) NOT NULL,
    email               VARCHAR(255) NOT NULL,
    designation         VARCHAR(255),
    status              VARCHAR(10)  NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SIGNED')),
    token_hash          CHAR(64),
    token_expires_at    TIMESTAMP,
    otp_hash            CHAR(64),
    otp_expires_at      TIMESTAMP,
    otp_attempts        INT          NOT NULL DEFAULT 0,
    session_hash        CHAR(64),
    session_expires_at  TIMESTAMP,
    signature_type      VARCHAR(10)  CHECK (signature_type IS NULL OR signature_type IN ('DRAWN', 'TYPED')),
    signature_text      VARCHAR(255),
    signature_png       BYTEA,
    signed_at           TIMESTAMP,
    signed_ip           VARCHAR(64),
    signed_user_agent   VARCHAR(500),
    document_sha256     CHAR(64),
    last_viewed_at      TIMESTAMP,
    reminders_sent      INT          NOT NULL DEFAULT 0,
    last_reminder_at    TIMESTAMP,
    created_at          TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_contract_signer_role UNIQUE (contract_id, role)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_contract_signer_token ON contract_signers (token_hash) WHERE token_hash IS NOT NULL;

-- ─── Permissions ─────────────────────────────────────────────────────────────

INSERT INTO permissions (id, name, description, module) VALUES
    (uuid_generate_v4(), 'contract.view',    'View orders and NDAs',                                  'CONTRACT'),
    (uuid_generate_v4(), 'contract.create',  'Create orders and NDAs',                                'CONTRACT'),
    (uuid_generate_v4(), 'contract.edit',    'Edit own contracts while they are in draft',            'CONTRACT'),
    (uuid_generate_v4(), 'contract.delete',  'Delete draft contracts',                                'CONTRACT'),
    (uuid_generate_v4(), 'contract.approve', 'Approve or reject contracts and sign for Econz',        'CONTRACT'),
    (uuid_generate_v4(), 'contract.send',    'Send contracts for signature and send reminders',       'CONTRACT'),
    (uuid_generate_v4(), 'contract.manage',  'Manage products, deal types, templates and any contract','CONTRACT')
ON CONFLICT (name) DO NOTHING;

-- SUPER_ADMIN (…0), ADMIN (…1) and SALES_MANAGER (…4): everything except approve (granted per person: Head of RevOps).
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name LIKE 'contract.%'
WHERE r.id IN ('00000000-0000-0000-0000-000000000000',
               '00000000-0000-0000-0000-000000000001')
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name IN ('contract.view', 'contract.create', 'contract.edit', 'contract.delete', 'contract.send')
WHERE r.id = '00000000-0000-0000-0000-000000000004'
ON CONFLICT DO NOTHING;

-- SALES_REPRESENTATIVE (…5): view, create, edit, send. USER (…2) and VIEWER (…3): view only.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name IN ('contract.view', 'contract.create', 'contract.edit', 'contract.send')
WHERE r.id = '00000000-0000-0000-0000-000000000005'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name = 'contract.view'
WHERE r.id IN ('00000000-0000-0000-0000-000000000002',
               '00000000-0000-0000-0000-000000000003')
ON CONFLICT DO NOTHING;
