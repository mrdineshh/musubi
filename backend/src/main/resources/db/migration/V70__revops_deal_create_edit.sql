-- =============================================================================
-- V70: RevOps and RevOps Admin may create and edit deals
--
-- Both roles already see every deal (unrestricted visibility), so deal.edit lets them edit any deal. They still cannot
-- delete deals or reassign a deal's owner (no deal.delete / deal.assign_owner): a deal they create is owned by them.
-- =============================================================================

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name IN ('deal.create', 'deal.edit')
WHERE r.id IN ('00000000-0000-0000-0000-000000000007',   -- REVOPS
               '00000000-0000-0000-0000-000000000008')   -- REVOPS_ADMIN
ON CONFLICT DO NOTHING;
