-- The Viewer role is gone: nobody should hold a read-only-only role. Anyone who still has it becomes a Sales Representative
-- (SALES_REPRESENTATIVE = ...05). Their record-visibility flags are left as they are, so they keep seeing what they saw;
-- an administrator can change role or visibility afterwards. The role's permissions go with it (ON DELETE CASCADE).

UPDATE users
SET role_id = '00000000-0000-0000-0000-000000000005'
WHERE role_id = '00000000-0000-0000-0000-000000000003';

DELETE FROM roles WHERE id = '00000000-0000-0000-0000-000000000003' AND name = 'VIEWER';
