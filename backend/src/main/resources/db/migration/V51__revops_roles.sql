-- =============================================================================
-- V51: RevOps and RevOps Admin roles (contracts)
--
-- REVOPS prepares contracts: creates, edits, sends and deletes drafts. REVOPS_ADMIN does everything REVOPS does and
-- also decides: approves or rejects, signs for Econz, manages the product list, incentive rates and templates.
--
-- Both work on companies, contacts and deals and see all of them (the application gives these roles unrestricted
-- visibility, whatever a stored visibility row says, like Marketing). Neither has campaigns, support, activities,
-- email, user management, ownership reassignment or the audit log. No delete on companies, contacts or deals.
-- Individual per-user grants are left as they are.
-- =============================================================================

INSERT INTO roles (id, name, description)
VALUES ('00000000-0000-0000-0000-000000000007', 'REVOPS',
        'Prepares and sends contracts (orders and NDAs). Sees all companies, contacts, deals and contracts. No campaigns or support.'),
       ('00000000-0000-0000-0000-000000000008', 'REVOPS_ADMIN',
        'Approves and signs contracts and manages products, rates and templates, on top of everything RevOps does. No campaigns or support.')
ON CONFLICT (id) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name IN (
    'company.view', 'company.create', 'company.edit',
    'contact.view', 'contact.create', 'contact.edit',
    'deal.view',
    'dashboard.view',
    'report.view', 'report.create',
    'view.manage',
    'contract.view', 'contract.create', 'contract.edit', 'contract.delete', 'contract.send'
)
WHERE r.id IN ('00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000008')
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000008', id FROM permissions
WHERE name IN ('contract.approve', 'contract.manage')
ON CONFLICT DO NOTHING;
