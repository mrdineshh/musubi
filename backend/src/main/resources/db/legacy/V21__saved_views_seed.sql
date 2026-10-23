-- =============================================================================
-- V21: Saved Views — System View Seeds
--
-- Creates read-only system views (is_system = TRUE, sharing_level = EVERYONE)
-- that are seeded from a designated SUPER_ADMIN user.
--
-- Seed strategy:
--   • Finds the first active SUPER_ADMIN as the created_by value.
--   • Checks existence by (name, object_type) to ensure idempotency.
--   • Inserts filter groups and filter conditions for system views.
--   • Inserts view.manage and view.admin permissions and maps to roles.
-- =============================================================================

DO $$
DECLARE
    v_admin_id UUID;
    v_view_id  UUID;
    v_group_id UUID;
BEGIN
    SELECT u.id INTO v_admin_id
    FROM users u
    JOIN roles r ON u.role_id = r.id
    WHERE r.name = 'SUPER_ADMIN' AND u.is_active = TRUE
    ORDER BY u.created_at ASC
    LIMIT 1;

    IF v_admin_id IS NULL THEN
        SELECT u.id INTO v_admin_id FROM users u WHERE u.is_active = TRUE ORDER BY u.created_at ASC LIMIT 1;
    END IF;

    IF v_admin_id IS NULL THEN
        RAISE NOTICE 'V21: No active user found — skipping system view seed.';
        RETURN;
    END IF;

    -- ═════════════════════════════════════════════════════════════════════════
    -- 1. COMPANY SYSTEM VIEWS
    -- ═════════════════════════════════════════════════════════════════════════

    -- All Companies
    IF NOT EXISTS (SELECT 1 FROM crm_views WHERE object_type = 'COMPANY' AND name = 'All Companies') THEN
        INSERT INTO crm_views (id, object_type, name, is_system, sharing_level, sort_field, sort_direction, created_by, updated_by)
        VALUES (uuid_generate_v4(), 'COMPANY', 'All Companies', TRUE, 'EVERYONE', 'createdAt', 'desc', v_admin_id, v_admin_id);
    END IF;

    -- My Companies
    IF NOT EXISTS (SELECT 1 FROM crm_views WHERE object_type = 'COMPANY' AND name = 'My Companies') THEN
        v_view_id := uuid_generate_v4();
        v_group_id := uuid_generate_v4();
        INSERT INTO crm_views (id, object_type, name, is_system, sharing_level, sort_field, sort_direction, created_by, updated_by)
        VALUES (v_view_id, 'COMPANY', 'My Companies', TRUE, 'EVERYONE', 'createdAt', 'desc', v_admin_id, v_admin_id);

        INSERT INTO crm_view_filter_groups (id, view_id, group_order)
        VALUES (v_group_id, v_view_id, 0);

        INSERT INTO crm_view_filters (id, view_id, filter_group_id, property_key, operator, value, filter_order)
        VALUES (uuid_generate_v4(), v_view_id, v_group_id, '__CURRENT_USER_OWNER__', 'equals', NULL, 0);
    END IF;

    -- Unassigned Companies
    IF NOT EXISTS (SELECT 1 FROM crm_views WHERE object_type = 'COMPANY' AND name = 'Unassigned Companies') THEN
        v_view_id := uuid_generate_v4();
        v_group_id := uuid_generate_v4();
        INSERT INTO crm_views (id, object_type, name, is_system, sharing_level, sort_field, sort_direction, created_by, updated_by)
        VALUES (v_view_id, 'COMPANY', 'Unassigned Companies', TRUE, 'EVERYONE', 'createdAt', 'desc', v_admin_id, v_admin_id);

        INSERT INTO crm_view_filter_groups (id, view_id, group_order)
        VALUES (v_group_id, v_view_id, 0);

        INSERT INTO crm_view_filters (id, view_id, filter_group_id, property_key, operator, value, filter_order)
        VALUES (uuid_generate_v4(), v_view_id, v_group_id, '__UNASSIGNED_OWNER__', 'is_unknown', NULL, 0);
    END IF;

    -- Recently Created Companies
    IF NOT EXISTS (SELECT 1 FROM crm_views WHERE object_type = 'COMPANY' AND name = 'Recently Created') THEN
        v_view_id := uuid_generate_v4();
        v_group_id := uuid_generate_v4();
        INSERT INTO crm_views (id, object_type, name, is_system, sharing_level, sort_field, sort_direction, created_by, updated_by)
        VALUES (v_view_id, 'COMPANY', 'Recently Created', TRUE, 'EVERYONE', 'createdAt', 'desc', v_admin_id, v_admin_id);

        INSERT INTO crm_view_filter_groups (id, view_id, group_order)
        VALUES (v_group_id, v_view_id, 0);

        INSERT INTO crm_view_filters (id, view_id, filter_group_id, property_key, operator, value, filter_order)
        VALUES (uuid_generate_v4(), v_view_id, v_group_id, 'createdAt', 'this_month', NULL, 0);
    END IF;

    -- ═════════════════════════════════════════════════════════════════════════
    -- 2. CONTACT SYSTEM VIEWS
    -- ═════════════════════════════════════════════════════════════════════════

    -- All Contacts
    IF NOT EXISTS (SELECT 1 FROM crm_views WHERE object_type = 'CONTACT' AND name = 'All Contacts') THEN
        INSERT INTO crm_views (id, object_type, name, is_system, sharing_level, sort_field, sort_direction, created_by, updated_by)
        VALUES (uuid_generate_v4(), 'CONTACT', 'All Contacts', TRUE, 'EVERYONE', 'createdAt', 'desc', v_admin_id, v_admin_id);
    END IF;

    -- My Contacts
    IF NOT EXISTS (SELECT 1 FROM crm_views WHERE object_type = 'CONTACT' AND name = 'My Contacts') THEN
        v_view_id := uuid_generate_v4();
        v_group_id := uuid_generate_v4();
        INSERT INTO crm_views (id, object_type, name, is_system, sharing_level, sort_field, sort_direction, created_by, updated_by)
        VALUES (v_view_id, 'CONTACT', 'My Contacts', TRUE, 'EVERYONE', 'createdAt', 'desc', v_admin_id, v_admin_id);

        INSERT INTO crm_view_filter_groups (id, view_id, group_order)
        VALUES (v_group_id, v_view_id, 0);

        INSERT INTO crm_view_filters (id, view_id, filter_group_id, property_key, operator, value, filter_order)
        VALUES (uuid_generate_v4(), v_view_id, v_group_id, '__CURRENT_USER_OWNER__', 'equals', NULL, 0);
    END IF;

    -- Unassigned Contacts
    IF NOT EXISTS (SELECT 1 FROM crm_views WHERE object_type = 'CONTACT' AND name = 'Unassigned Contacts') THEN
        v_view_id := uuid_generate_v4();
        v_group_id := uuid_generate_v4();
        INSERT INTO crm_views (id, object_type, name, is_system, sharing_level, sort_field, sort_direction, created_by, updated_by)
        VALUES (v_view_id, 'CONTACT', 'Unassigned Contacts', TRUE, 'EVERYONE', 'createdAt', 'desc', v_admin_id, v_admin_id);

        INSERT INTO crm_view_filter_groups (id, view_id, group_order)
        VALUES (v_group_id, v_view_id, 0);

        INSERT INTO crm_view_filters (id, view_id, filter_group_id, property_key, operator, value, filter_order)
        VALUES (uuid_generate_v4(), v_view_id, v_group_id, '__UNASSIGNED_OWNER__', 'is_unknown', NULL, 0);
    END IF;

    -- Recently Created Contacts
    IF NOT EXISTS (SELECT 1 FROM crm_views WHERE object_type = 'CONTACT' AND name = 'Recently Created') THEN
        v_view_id := uuid_generate_v4();
        v_group_id := uuid_generate_v4();
        INSERT INTO crm_views (id, object_type, name, is_system, sharing_level, sort_field, sort_direction, created_by, updated_by)
        VALUES (v_view_id, 'CONTACT', 'Recently Created', TRUE, 'EVERYONE', 'createdAt', 'desc', v_admin_id, v_admin_id);

        INSERT INTO crm_view_filter_groups (id, view_id, group_order)
        VALUES (v_group_id, v_view_id, 0);

        INSERT INTO crm_view_filters (id, view_id, filter_group_id, property_key, operator, value, filter_order)
        VALUES (uuid_generate_v4(), v_view_id, v_group_id, 'createdAt', 'this_month', NULL, 0);
    END IF;

    -- ═════════════════════════════════════════════════════════════════════════
    -- 3. DEAL SYSTEM VIEWS
    -- ═════════════════════════════════════════════════════════════════════════

    -- All Deals
    IF NOT EXISTS (SELECT 1 FROM crm_views WHERE object_type = 'DEAL' AND name = 'All Deals') THEN
        INSERT INTO crm_views (id, object_type, name, is_system, sharing_level, sort_field, sort_direction, created_by, updated_by)
        VALUES (uuid_generate_v4(), 'DEAL', 'All Deals', TRUE, 'EVERYONE', 'createdAt', 'desc', v_admin_id, v_admin_id);
    END IF;

    -- My Deals
    IF NOT EXISTS (SELECT 1 FROM crm_views WHERE object_type = 'DEAL' AND name = 'My Deals') THEN
        v_view_id := uuid_generate_v4();
        v_group_id := uuid_generate_v4();
        INSERT INTO crm_views (id, object_type, name, is_system, sharing_level, sort_field, sort_direction, created_by, updated_by)
        VALUES (v_view_id, 'DEAL', 'My Deals', TRUE, 'EVERYONE', 'createdAt', 'desc', v_admin_id, v_admin_id);

        INSERT INTO crm_view_filter_groups (id, view_id, group_order)
        VALUES (v_group_id, v_view_id, 0);

        INSERT INTO crm_view_filters (id, view_id, filter_group_id, property_key, operator, value, filter_order)
        VALUES (uuid_generate_v4(), v_view_id, v_group_id, '__CURRENT_USER_OWNER__', 'equals', NULL, 0);
    END IF;

    -- Open Deals
    IF NOT EXISTS (SELECT 1 FROM crm_views WHERE object_type = 'DEAL' AND name = 'Open Deals') THEN
        v_view_id := uuid_generate_v4();
        v_group_id := uuid_generate_v4();
        INSERT INTO crm_views (id, object_type, name, is_system, sharing_level, sort_field, sort_direction, created_by, updated_by)
        VALUES (v_view_id, 'DEAL', 'Open Deals', TRUE, 'EVERYONE', 'createdAt', 'desc', v_admin_id, v_admin_id);

        INSERT INTO crm_view_filter_groups (id, view_id, group_order)
        VALUES (v_group_id, v_view_id, 0);

        INSERT INTO crm_view_filters (id, view_id, filter_group_id, property_key, operator, value, filter_order)
        VALUES (uuid_generate_v4(), v_view_id, v_group_id, 'dealStage', 'is_none_of', '["Closed Won","Closed Lost"]', 0);
    END IF;

    -- Closed Won
    IF NOT EXISTS (SELECT 1 FROM crm_views WHERE object_type = 'DEAL' AND name = 'Closed Won') THEN
        v_view_id := uuid_generate_v4();
        v_group_id := uuid_generate_v4();
        INSERT INTO crm_views (id, object_type, name, is_system, sharing_level, sort_field, sort_direction, created_by, updated_by)
        VALUES (v_view_id, 'DEAL', 'Closed Won', TRUE, 'EVERYONE', 'createdAt', 'desc', v_admin_id, v_admin_id);

        INSERT INTO crm_view_filter_groups (id, view_id, group_order)
        VALUES (v_group_id, v_view_id, 0);

        INSERT INTO crm_view_filters (id, view_id, filter_group_id, property_key, operator, value, filter_order)
        VALUES (uuid_generate_v4(), v_view_id, v_group_id, 'dealStage', 'equals', '"Closed Won"', 0);
    END IF;

    -- Closed Lost
    IF NOT EXISTS (SELECT 1 FROM crm_views WHERE object_type = 'DEAL' AND name = 'Closed Lost') THEN
        v_view_id := uuid_generate_v4();
        v_group_id := uuid_generate_v4();
        INSERT INTO crm_views (id, object_type, name, is_system, sharing_level, sort_field, sort_direction, created_by, updated_by)
        VALUES (v_view_id, 'DEAL', 'Closed Lost', TRUE, 'EVERYONE', 'createdAt', 'desc', v_admin_id, v_admin_id);

        INSERT INTO crm_view_filter_groups (id, view_id, group_order)
        VALUES (v_group_id, v_view_id, 0);

        INSERT INTO crm_view_filters (id, view_id, filter_group_id, property_key, operator, value, filter_order)
        VALUES (uuid_generate_v4(), v_view_id, v_group_id, 'dealStage', 'equals', '"Closed Lost"', 0);
    END IF;

    RAISE NOTICE 'V21: Seeded system views for user %', v_admin_id;
END $$;

-- ═════════════════════════════════════════════════════════════════════════
-- 4. VIEW PERMISSIONS
-- ═════════════════════════════════════════════════════════════════════════

INSERT INTO permissions (id, name, description, module)
VALUES
    (uuid_generate_v4(), 'view.manage', 'Create, edit, clone and delete own saved views', 'VIEW'),
    (uuid_generate_v4(), 'view.admin',  'Edit and delete any user''s saved views',        'VIEW')
ON CONFLICT (name) DO NOTHING;

-- Grant view.manage to all roles that have any *.view permission
INSERT INTO role_permissions (role_id, permission_id)
SELECT DISTINCT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE p.name = 'view.manage'
ON CONFLICT DO NOTHING;

-- Grant view.admin to SUPER_ADMIN and ADMIN
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name IN ('SUPER_ADMIN', 'ADMIN')
  AND p.name = 'view.admin'
ON CONFLICT DO NOTHING;
