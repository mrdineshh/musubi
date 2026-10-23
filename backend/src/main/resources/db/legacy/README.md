Historical SQL (schema.sql and V2..V35). NOT run by Flyway.

These were applied by hand / by the old DatabaseMigrationRunner and are kept for reference only - the chain is
not replayable on an empty database (duplicate version numbers, gaps, order-dependent seeds). Existing databases
are adopted by Flyway at baseline version 35. New schema changes go in ../migration as V36, V37, ...
