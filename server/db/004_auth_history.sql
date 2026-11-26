BEGIN;
CREATE TABLE app_users(id text PRIMARY KEY,username text UNIQUE NOT NULL,password_hash text NOT NULL,role text NOT NULL CHECK(role IN ('admin','logist','financier')));
CREATE TABLE app_sessions(token_hash text PRIMARY KEY,user_id text NOT NULL REFERENCES app_users ON DELETE CASCADE,expires_at timestamptz NOT NULL);
CREATE INDEX app_sessions_expiry ON app_sessions(expires_at);
ALTER TABLE payments DROP CONSTRAINT payment_demo_date;
ALTER TABLE payments ADD CONSTRAINT payment_demo_date CHECK(paid_on>='2025-01-01' AND paid_on<='2026-11-30');
INSERT INTO schema_migrations(version) VALUES ('004_auth_history');
COMMIT;
