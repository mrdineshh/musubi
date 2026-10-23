CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    firebase_uid VARCHAR(128) UNIQUE NOT NULL,
    email VARCHAR(255) NOT NULL,
    name VARCHAR(255),
    profile_picture TEXT,
    phone VARCHAR(50),
    job_role VARCHAR(255),
    location VARCHAR(255),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS companies (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_name VARCHAR(255) NOT NULL,
    domain VARCHAR(255),
    website VARCHAR(500),
    industry VARCHAR(100),
    number_of_employees BIGINT,
    annual_revenue DECIMAL(19,2),
    phone VARCHAR(50),
    address VARCHAR(500),
    city VARCHAR(100),
    state_region VARCHAR(100),
    country_region VARCHAR(100),
    postal_code VARCHAR(30),
    company_type VARCHAR(100),
    lifecycle_stage VARCHAR(100),
    description TEXT,
    linkedin_company_page VARCHAR(500),
    last_contacted TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by UUID REFERENCES users(id),
    updated_by UUID REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS contacts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(50),
    mobile_phone VARCHAR(50),
    job_title VARCHAR(255),
    company_id UUID NOT NULL REFERENCES companies(id),
    lifecycle_stage VARCHAR(100),
    address VARCHAR(500),
    city VARCHAR(100),
    state_region VARCHAR(100),
    country VARCHAR(100),
    postal_code VARCHAR(30),
    time_zone VARCHAR(100),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by UUID REFERENCES users(id),
    updated_by UUID REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS deals (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    deal_name VARCHAR(255) NOT NULL,
    amount DECIMAL(19,2),
    pipeline VARCHAR(100),
    deal_stage VARCHAR(100),
    close_date DATE,
    deal_owner_id UUID REFERENCES users(id),
    deal_type VARCHAR(100),
    top_line DECIMAL(19,2),
    bottom_line DECIMAL(19,2),
    currency VARCHAR(10),
    description TEXT,
    company_id UUID NOT NULL REFERENCES companies(id),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by UUID REFERENCES users(id),
    updated_by UUID REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS deal_contacts (
    deal_id UUID NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
    contact_id UUID NOT NULL REFERENCES contacts(id),
    PRIMARY KEY (deal_id, contact_id)
);

-- Appropriate indexes
CREATE INDEX IF NOT EXISTS idx_companies_domain ON companies(domain);
CREATE INDEX IF NOT EXISTS idx_contacts_email ON contacts(email);
CREATE INDEX IF NOT EXISTS idx_contacts_company_id ON contacts(company_id);
CREATE INDEX IF NOT EXISTS idx_deals_company_id ON deals(company_id);
