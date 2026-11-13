-- The catalogue works as Orbit's: a SKU has a list price per subscription plan (12, 24, 36 months, Flex, One-time) and
-- currency, used as it is (no conversion between a yearly and a monthly price). Each SKU says which schedule of the
-- agreement it belongs to: licences (A1), professional services (A2) or technical support (A3). Orbit SKUs have names
-- only, so the code is optional.

-- 1. A price per plan --------------------------------------------------------------------------------------------------
ALTER TABLE product_sku_prices ADD COLUMN IF NOT EXISTS subscription_plan VARCHAR(10) NOT NULL DEFAULT 'M12'
    CHECK (subscription_plan IN ('M12', 'M24', 'M36', 'FLEX', 'ONE_TIME'));

ALTER TABLE product_sku_prices DROP CONSTRAINT IF EXISTS product_sku_prices_pkey;
ALTER TABLE product_sku_prices ADD PRIMARY KEY (sku_id, currency, subscription_plan);

-- an existing price held for every plan alike; give the other committed plans the same figure
INSERT INTO product_sku_prices (sku_id, currency, unit_price, unit_cost, subscription_plan)
SELECT p.sku_id, p.currency, p.unit_price, p.unit_cost, plans.plan
FROM product_sku_prices p
CROSS JOIN (VALUES ('M24'), ('M36')) AS plans(plan)
WHERE p.subscription_plan = 'M12';
ALTER TABLE product_sku_prices ALTER COLUMN subscription_plan DROP DEFAULT;

-- 2. Schedule, optional code --------------------------------------------------------------------------------------------
ALTER TABLE product_skus ADD COLUMN IF NOT EXISTS schedule VARCHAR(30) NOT NULL DEFAULT 'LICENCE'
    CHECK (schedule IN ('LICENCE', 'PROFESSIONAL_SERVICE', 'SUPPORT'));
ALTER TABLE product_skus ALTER COLUMN code DROP NOT NULL;

-- a line keeps the schedule it was sold under, like its other catalogue details
ALTER TABLE contract_line_items ADD COLUMN IF NOT EXISTS schedule VARCHAR(30) NOT NULL DEFAULT 'LICENCE';

-- 3. The test catalogue is retired (kept, because test orders refer to it) ---------------------------------------------
UPDATE product_skus SET active = FALSE WHERE code IN ('101', '102', '103');
UPDATE product_families SET active = FALSE WHERE name = 'Standard Plan';

-- 4. The Orbit SKU list ------------------------------------------------------------------------------------------------
INSERT INTO product_categories (name, position) VALUES ('Google Workspace', 0), ('Microsoft', 1)
ON CONFLICT (name) DO NOTHING;
UPDATE product_categories SET active = TRUE WHERE name IN ('Google Workspace', 'Microsoft');

INSERT INTO product_families (category_id, name, position)
SELECT c.id, f.name, f.pos
FROM (VALUES
    ('Google Workspace', 'Google Workspace Business', 1),
    ('Google Workspace', 'Google Workspace Enterprise', 2),
    ('Google Workspace', 'Google Workspace Frontline', 3),
    ('Google Workspace', 'Google Workspace for Education', 4),
    ('Google Workspace', 'Gemini and AI', 5),
    ('Google Workspace', 'Workspace Add-ons', 6),
    ('Google Workspace', 'Workspace Professional Services', 7),
    ('Google Workspace', 'Workspace Support', 8),
    ('Microsoft', 'Microsoft 365', 1)
) AS f(category, name, pos)
JOIN product_categories c ON c.name = f.category
ON CONFLICT (category_id, name) DO NOTHING;

INSERT INTO product_skus (family_id, code, name, schedule, position, partner_discount)
SELECT fam.id, NULL, s.name, s.schedule, s.pos, TRUE
FROM (VALUES
    ('Google Workspace Business', 'Google Workspace Business Starter', 'LICENCE', 1),
    ('Google Workspace Business', 'Google Workspace Business Standard', 'LICENCE', 2),
    ('Google Workspace Business', 'Google Workspace Business Plus', 'LICENCE', 3),
    ('Google Workspace Business', 'Google Workspace Business Starter - Archived User', 'LICENCE', 4),
    ('Google Workspace Business', 'Google Workspace Business Standard - Archived User', 'LICENCE', 5),
    ('Google Workspace Business', 'Google Workspace Business Plus - Archived User', 'LICENCE', 6),
    ('Google Workspace Business', 'G Suite Basic', 'LICENCE', 7),
    ('Google Workspace Enterprise', 'Google Workspace Enterprise Starter', 'LICENCE', 1),
    ('Google Workspace Enterprise', 'Google Workspace Enterprise Standard', 'LICENCE', 2),
    ('Google Workspace Enterprise', 'Google Workspace Enterprise Plus', 'LICENCE', 3),
    ('Google Workspace Enterprise', 'Google Workspace Enterprise Essentials', 'LICENCE', 4),
    ('Google Workspace Enterprise', 'Google Workspace Enterprise Essentials Plus', 'LICENCE', 5),
    ('Google Workspace Enterprise', 'Google Workspace Enterprise Standard - Archive User', 'LICENCE', 6),
    ('Google Workspace Enterprise', 'Google Workspace Enterprise Plus - Archived User', 'LICENCE', 7),
    ('Google Workspace Frontline', 'Google Workspace Frontline Starter', 'LICENCE', 1),
    ('Google Workspace Frontline', 'Google Workspace Frontline Standard', 'LICENCE', 2),
    ('Google Workspace for Education', 'Google Workspace for Education: Teaching and Learning Upgrade', 'LICENCE', 1),
    ('Google Workspace for Education', 'Google Workspace for Education Plus (Staff)', 'LICENCE', 2),
    ('Google Workspace for Education', 'Google Workspace for Education: Teaching and Learning Add-on', 'LICENCE', 3),
    ('Google Workspace for Education', 'Google Workspace for Education Plus', 'LICENCE', 4),
    ('Google Workspace for Education', 'Education Google AI Pro for Education', 'LICENCE', 5),
    ('Google Workspace for Education', 'Google AI Pro for Education', 'LICENCE', 6),
    ('Gemini and AI', 'Gemini Business - Legacy', 'LICENCE', 1),
    ('Gemini and AI', 'Gemini Enterprise - Legacy', 'LICENCE', 2),
    ('Gemini and AI', 'Gemini Enterprise Business Edition', 'LICENCE', 3),
    ('Gemini and AI', 'Gemini Enterprise Standard Edition', 'LICENCE', 4),
    ('Gemini and AI', 'Gemini Enterprise Plus Edition', 'LICENCE', 5),
    ('Gemini and AI', 'AI Ultra Access', 'LICENCE', 6),
    ('Gemini and AI', 'Colab Pro', 'LICENCE', 7),
    ('Gemini and AI', 'Colab Pro+', 'LICENCE', 8),
    ('Workspace Add-ons', 'Cloud Identity Premium', 'LICENCE', 1),
    ('Workspace Add-ons', 'Google Vault', 'LICENCE', 2),
    ('Workspace Add-ons', 'Google Voice Starter', 'LICENCE', 3),
    ('Workspace Add-ons', 'Google Voice Standard', 'LICENCE', 4),
    ('Workspace Add-ons', 'Google Voice Premier', 'LICENCE', 5),
    ('Workspace Add-ons', 'Google Workspace Additional Storage (1TB)', 'LICENCE', 6),
    ('Workspace Add-ons', 'AppSheet Enterprise Standard', 'LICENCE', 7),
    ('Workspace Professional Services', 'GWS - Setup', 'PROFESSIONAL_SERVICE', 1),
    ('Workspace Professional Services', 'GWS - Data Migration', 'PROFESSIONAL_SERVICE', 2),
    ('Workspace Professional Services', 'GWS - Security Management', 'PROFESSIONAL_SERVICE', 3),
    ('Workspace Professional Services', 'GWS - Core IT Training', 'PROFESSIONAL_SERVICE', 4),
    ('Workspace Professional Services', 'Leadership Productivity Training', 'PROFESSIONAL_SERVICE', 5),
    ('Workspace Professional Services', 'Workspace - Administration/Implementation - Engineer', 'PROFESSIONAL_SERVICE', 6),
    ('Workspace Professional Services', 'Workspace - Data Migration - Migration Specialist', 'PROFESSIONAL_SERVICE', 7),
    ('Workspace Professional Services', 'Workspace - Tech Lead - Solution Architect', 'PROFESSIONAL_SERVICE', 8),
    ('Workspace Professional Services', 'Change Management - Transformation Specialist', 'PROFESSIONAL_SERVICE', 9),
    ('Workspace Professional Services', 'Training - GWS/Session (2 Hours) - Trainer', 'PROFESSIONAL_SERVICE', 10),
    ('Workspace Professional Services', 'Workshop - GWS/Session (4 to 6 Hours) - Trainer', 'PROFESSIONAL_SERVICE', 11),
    ('Workspace Professional Services', 'Security Workshop - Security Specialist', 'PROFESSIONAL_SERVICE', 12),
    ('Workspace Support', 'GWS - Essential (Free)', 'SUPPORT', 1),
    ('Workspace Support', 'GWS - Basic Standard Support', 'SUPPORT', 2),
    ('Workspace Support', 'GWS - Advanced Support', 'SUPPORT', 3),
    ('Workspace Support', 'GWS - Premium Support', 'SUPPORT', 4),
    ('Microsoft 365', 'Microsoft 365 Business Basic', 'LICENCE', 1),
    ('Microsoft 365', 'Microsoft 365 Business Standard', 'LICENCE', 2),
    ('Microsoft 365', 'Microsoft 365 Business Premium', 'LICENCE', 3),
    ('Microsoft 365', 'Microsoft 365 Apps for business', 'LICENCE', 4),
    ('Microsoft 365', 'Microsoft Teams Essentials', 'LICENCE', 5),
    ('Microsoft 365', 'M365 Business Basic', 'LICENCE', 6),
    ('Microsoft 365', 'M365 Business Basic (No Teams)', 'LICENCE', 7),
    ('Microsoft 365', 'M365 Business Standard', 'LICENCE', 8),
    ('Microsoft 365', 'M365 Business Standard (No Teams)', 'LICENCE', 9),
    ('Microsoft 365', 'M365 Business Premium', 'LICENCE', 10),
    ('Microsoft 365', 'M365 Apps for Business', 'LICENCE', 11),
    ('Microsoft 365', 'O365 E3 (No Teams)', 'LICENCE', 12),
    ('Microsoft 365', 'Teams Essentials', 'LICENCE', 13),
    ('Microsoft 365', 'Exchange Online (Plan 2)', 'LICENCE', 14),
    ('Microsoft 365', 'Exchange Online Archiving for Exchange Online', 'LICENCE', 15),
    ('Microsoft 365', 'OneDrive for business (Plan 2)', 'LICENCE', 16),
    ('Microsoft 365', 'Office 365 Extra File Storage', 'LICENCE', 17),
    ('Microsoft 365', 'Defender for O365 Plan 1', 'LICENCE', 18),
    ('Microsoft 365', 'Entra ID P2', 'LICENCE', 19),
    ('Microsoft 365', 'Power BI Pro', 'LICENCE', 20),
    ('Microsoft 365', 'Power BI Premium Per User', 'LICENCE', 21),
    ('Microsoft 365', 'Planner Plan 1', 'LICENCE', 22),
    ('Microsoft 365', 'Planner and Project Plan 3', 'LICENCE', 23),
    ('Microsoft 365', 'Planner & Project P3', 'LICENCE', 24),
    ('Microsoft 365', 'Visio Plan 2', 'LICENCE', 25)
) AS s(family, name, schedule, pos)
JOIN product_families fam ON fam.name = s.family
WHERE NOT EXISTS (SELECT 1 FROM product_skus x WHERE x.family_id = fam.id AND x.name = s.name);
