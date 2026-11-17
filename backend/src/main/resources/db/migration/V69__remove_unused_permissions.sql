-- =============================================================================
-- V69: Remove permissions that nothing in the application checks
--
-- An audit of every permission against the backend checks and the frontend showed these were only assignable
-- switches that do nothing, which suggests protection that is not there. Access they were meant to describe is
-- controlled elsewhere: record sharing by role and record ownership, team changes by team.manage_members and
-- team.manage_primary_team, email threads by activity.*, dashboards and reports by *.view and visibility.
-- They are removed from roles and from individual users first.
-- =============================================================================

DELETE FROM user_permissions
WHERE permission_id IN (SELECT id FROM permissions WHERE name IN (
    'activity.email.send', 'dashboard.create', 'dashboard.delete', 'dashboard.edit', 'dashboard.manage',
    'dashboard.view_all_records', 'email.thread.reply', 'report.view_all_records', 'settings.manage',
    'sharing.manage_users', 'sharing.manage_teams', 'team.assign_records', 'team.assign_users', 'team.view_members',
    'user.manage', 'user.manage_roles', 'view.admin'));

DELETE FROM role_permissions
WHERE permission_id IN (SELECT id FROM permissions WHERE name IN (
    'activity.email.send', 'dashboard.create', 'dashboard.delete', 'dashboard.edit', 'dashboard.manage',
    'dashboard.view_all_records', 'email.thread.reply', 'report.view_all_records', 'settings.manage',
    'sharing.manage_users', 'sharing.manage_teams', 'team.assign_records', 'team.assign_users', 'team.view_members',
    'user.manage', 'user.manage_roles', 'view.admin'));

DELETE FROM permissions WHERE name IN (
    'activity.email.send', 'dashboard.create', 'dashboard.delete', 'dashboard.edit', 'dashboard.manage',
    'dashboard.view_all_records', 'email.thread.reply', 'report.view_all_records', 'settings.manage',
    'sharing.manage_users', 'sharing.manage_teams', 'team.assign_records', 'team.assign_users', 'team.view_members',
    'user.manage', 'user.manage_roles', 'view.admin');
