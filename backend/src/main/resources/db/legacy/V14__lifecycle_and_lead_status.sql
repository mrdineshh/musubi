-- V14__lifecycle_and_lead_status.sql
-- Add lead_status column to contacts table and standardize lifecycle stages across companies and contacts

-- 1. Add lead_status column to contacts
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS lead_status VARCHAR(100);

CREATE INDEX IF NOT EXISTS idx_contacts_lead_status ON contacts (lead_status);

-- 2. Randomly update existing companies with new lifecycle stage options
UPDATE companies
SET lifecycle_stage = (
    ARRAY[
        'New',
        'Marketing Qualified',
        'Sales Qualified',
        'Opportunity',
        'Customer'
    ]
)[floor(random() * 5 + 1)];

-- 3. Randomly update existing contacts with new lifecycle stage options
UPDATE contacts
SET lifecycle_stage = (
    ARRAY[
        'New',
        'Marketing Qualified',
        'Sales Qualified',
        'Opportunity',
        'Customer'
    ]
)[floor(random() * 5 + 1)];

-- 4. Randomly update existing contacts with new lead status options
UPDATE contacts
SET lead_status = (
    ARRAY[
        'New',
        'In progress',
        'Connected',
        'Low engagement',
        'High engagement',
        'Re-Marketing',
        'Unqualified drop'
    ]
)[floor(random() * 7 + 1)];
