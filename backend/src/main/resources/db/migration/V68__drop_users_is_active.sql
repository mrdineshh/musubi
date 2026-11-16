-- Users are deleted, never deactivated (V66 stopped the application reading users.is_active). The column is no longer needed.
-- Rolling the application back to a revision from before V66 would need this column again, so roll back no further than
-- the V66 release.
ALTER TABLE users DROP COLUMN IF EXISTS is_active;
