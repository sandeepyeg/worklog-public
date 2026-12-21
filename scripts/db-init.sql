-- Creates a dedicated database and least-privilege role for Worklog.
-- Run once against your existing Postgres container, passing the password as a variable:
--
--   docker exec -i <postgres-container> psql -U postgres \
--     -v app_password='your-strong-password' < scripts/db-init.sql
--
-- The password never gets written to this file or to Git.

CREATE ROLE worklog_app WITH LOGIN PASSWORD :'app_password'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;

CREATE DATABASE worklog OWNER worklog_app;

-- Only the app role (and admins) may connect to this database.
REVOKE CONNECT ON DATABASE worklog FROM PUBLIC;
GRANT CONNECT ON DATABASE worklog TO worklog_app;

\connect worklog

-- Lock down the public schema so only the owner can create objects.
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO worklog_app;
