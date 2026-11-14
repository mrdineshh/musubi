-- 1. Named agreement templates. A template (for example "Master Sales and Services Agreement" or "Mutual NDA") has a
--    name and its own versions; one template per kind is the default, and an order or NDA can name the one it uses.
CREATE TABLE IF NOT EXISTS agreement_template_docs (
    id           UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
    kind         VARCHAR(10)   NOT NULL CHECK (kind IN ('ORDER', 'NDA')),
    name         VARCHAR(200)  NOT NULL,
    description  VARCHAR(1000),
    is_default   BOOLEAN       NOT NULL DEFAULT FALSE,
    archived     BOOLEAN       NOT NULL DEFAULT FALSE,
    created_by   UUID          REFERENCES users(id) ON DELETE SET NULL,
    created_at   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_agreement_template_doc_name UNIQUE (kind, name)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_agreement_template_doc_default ON agreement_template_docs (kind) WHERE is_default;

-- the versions written so far become the default template of their kind
INSERT INTO agreement_template_docs (kind, name, description, is_default)
SELECT DISTINCT t.kind,
       CASE t.kind WHEN 'NDA' THEN 'Mutual Non-Disclosure Agreement' ELSE 'Master Sales and Services Agreement' END,
       CASE t.kind WHEN 'NDA' THEN 'The standard mutual NDA, written from the Orbit NDAs.'
                   ELSE 'The standard order agreement with Annexure A, written from the Orbit agreements.' END,
       TRUE
FROM agreement_templates t
ON CONFLICT (kind, name) DO NOTHING;

ALTER TABLE agreement_templates ADD COLUMN IF NOT EXISTS doc_id UUID REFERENCES agreement_template_docs(id) ON DELETE CASCADE;
UPDATE agreement_templates t SET doc_id = d.id FROM agreement_template_docs d WHERE d.kind = t.kind AND d.is_default AND t.doc_id IS NULL;
ALTER TABLE agreement_templates ALTER COLUMN doc_id SET NOT NULL;
ALTER TABLE agreement_templates DROP CONSTRAINT IF EXISTS uq_agreement_template_version;
ALTER TABLE agreement_templates ADD CONSTRAINT uq_agreement_template_doc_version UNIQUE (doc_id, version);

ALTER TABLE contracts ADD COLUMN IF NOT EXISTS template_doc_id UUID REFERENCES agreement_template_docs(id) ON DELETE SET NULL;
UPDATE contracts c SET template_doc_id = t.doc_id FROM agreement_templates t WHERE t.id = c.template_id AND c.template_doc_id IS NULL;

-- 2. The first test catalogue (family "Standard Plan" with SKU A, B and C) is deleted. Contract lines keep their own copy
--    of the product name and price, so the test orders that used it are unchanged.
DELETE FROM product_families WHERE name = 'Standard Plan';
