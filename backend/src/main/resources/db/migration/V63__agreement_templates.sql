-- Agreement templates, edited by RevOps admins in Contracts > Templates. Every save is a new version and old versions are
-- kept: a contract records the version its documents were drawn with, so a signed agreement never changes when the
-- wording is edited later. Each product category carries the annexures its products bring (Google Workspace: support
-- guidelines, SLA, terms of service, features). The first versions are written by the application from the built-in text.
CREATE TABLE IF NOT EXISTS agreement_templates (
    id          UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
    kind        VARCHAR(10)   NOT NULL CHECK (kind IN ('ORDER', 'NDA')),
    version     INT           NOT NULL,
    body        TEXT          NOT NULL,
    note        VARCHAR(500),
    created_by  UUID          REFERENCES users(id) ON DELETE SET NULL,
    created_at  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_agreement_template_version UNIQUE (kind, version)
);

ALTER TABLE product_categories ADD COLUMN IF NOT EXISTS annexure_text TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS template_id UUID REFERENCES agreement_templates(id) ON DELETE SET NULL;
