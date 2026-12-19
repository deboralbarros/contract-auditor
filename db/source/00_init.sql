-- Application role: owns the `audit` schema (own model), read-only on `src` (source systems).
CREATE ROLE app LOGIN PASSWORD 'app';
CREATE SCHEMA src;
CREATE SCHEMA audit AUTHORIZATION app;
GRANT CONNECT ON DATABASE auditor TO app;
GRANT USAGE ON SCHEMA src TO app;
