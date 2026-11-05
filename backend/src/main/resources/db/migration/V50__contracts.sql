-- =============================================================================
-- V50: Contracts (orders and NDAs) - phase 1: data model, statuses, account profile and team
--
--   contract_deal_types      - PSNB / BT / RENEWAL with an admin-editable sales incentive rate
--   contract_products        - catalogue of products an order can be based on
--   company_account_profiles - legal and tax details of a customer company
--   company_account_team     - our people on a customer: account, technical and renewal manager
--   contracts                - one table for both kinds (ORDER, NDA); customer and signatory are copied onto the contract
--   contract_line_items      - the products of an order and their share of the contract value
--   contract_number_counters - running number per kind / region / year (ORD-IN-2026-0001)
--   contract_events          - the contract's timeline (status changes, edits, later sends and signatures)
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

CREATE TABLE IF NOT EXISTS contract_products (
    id        UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    name      VARCHAR(200) NOT NULL,
    active    BOOLEAN      NOT NULL DEFAULT TRUE,
    position  INT          NOT NULL DEFAULT 0,
    CONSTRAINT uq_contract_product_name UNIQUE (name)
);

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
    owner_id         UUID          NOT NULL REFERENCES users(id),

    -- deal settings
    region           VARCHAR(10)   NOT NULL CHECK (region IN ('IND', 'US', 'UAE', 'UK')),
    deal_type        VARCHAR(20)   REFERENCES contract_deal_types(code),
    incentive_rate   NUMERIC(5,2),
    currency         VARCHAR(3)    NOT NULL CHECK (currency IN ('INR', 'USD', 'AED', 'GBP')),
    total_value      NUMERIC(19,2) CHECK (total_value IS NULL OR total_value >= 0),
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
CREATE INDEX IF NOT EXISTS idx_contracts_end_date     ON contracts (end_date);

CREATE TABLE IF NOT EXISTS contract_line_items (
    id           UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
    contract_id  UUID          NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    product_id   UUID          REFERENCES contract_products(id) ON DELETE SET NULL,
    product_name VARCHAR(200)  NOT NULL,
    percentage   NUMERIC(5,2)  NOT NULL CHECK (percentage > 0 AND percentage <= 100),
    amount       NUMERIC(19,2),
    position     INT           NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_contract_lines_contract ON contract_line_items (contract_id, position);
CREATE INDEX IF NOT EXISTS idx_contract_lines_product  ON contract_line_items (product_id);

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
