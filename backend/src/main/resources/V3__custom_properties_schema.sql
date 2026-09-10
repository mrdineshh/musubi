-- Custom property definitions (one row per field the admin creates)
CREATE TABLE IF NOT EXISTS custom_properties (
    id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    entity_type    VARCHAR(20)  NOT NULL CHECK (entity_type IN ('COMPANY','CONTACT','DEAL')),
    label          VARCHAR(255) NOT NULL,
    internal_name  VARCHAR(100) NOT NULL,
    data_type      VARCHAR(20)  NOT NULL CHECK (data_type IN ('TEXT','NUMBER','BOOLEAN','DATE','DATETIME','URL','PHONE','ENUM')),
    enum_options   JSONB,
    is_required    BOOLEAN NOT NULL DEFAULT FALSE,
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    display_order  INT     NOT NULL DEFAULT 0,
    description    TEXT,
    created_by     UUID REFERENCES users(id),
    created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (entity_type, internal_name)
);

-- EAV value storage (one row per property per entity record)
CREATE TABLE IF NOT EXISTS custom_property_values (
    id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    property_id    UUID NOT NULL REFERENCES custom_properties(id) ON DELETE CASCADE,
    entity_id      UUID NOT NULL,
    entity_type    VARCHAR(20) NOT NULL CHECK (entity_type IN ('COMPANY','CONTACT','DEAL')),
    value_text     TEXT,
    value_number   DECIMAL(19,6),
    value_boolean  BOOLEAN,
    value_date     DATE,
    value_datetime TIMESTAMP,
    created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (property_id, entity_id)
);

-- Fast lookup of all values for a given record
CREATE INDEX IF NOT EXISTS idx_cpv_entity ON custom_property_values (entity_type, entity_id);
-- Fast lookup of all values for a given property definition
CREATE INDEX IF NOT EXISTS idx_cpv_property ON custom_property_values (property_id);
-- Fast lookup of definitions by entity type
CREATE INDEX IF NOT EXISTS idx_cp_entity_type ON custom_properties (entity_type, display_order);
