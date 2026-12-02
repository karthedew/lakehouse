-- Polaris relational-jdbc expects this schema before the realm is bootstrapped.
-- Runs only when Postgres initializes an empty data directory.
CREATE SCHEMA IF NOT EXISTS polaris_schema;
