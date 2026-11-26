BEGIN;
ALTER TABLE plans ADD COLUMN created_by text REFERENCES app_users(id);
ALTER TABLE plans ADD COLUMN links jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(links)='array');
CREATE TABLE plan_files(id text PRIMARY KEY,plan_id text NOT NULL REFERENCES plans ON DELETE CASCADE,name text NOT NULL,size integer NOT NULL CHECK(size>0 AND size<=5242880),created_at timestamptz NOT NULL DEFAULT now());
INSERT INTO schema_migrations(version) VALUES ('008_plan_registry');
COMMIT;
