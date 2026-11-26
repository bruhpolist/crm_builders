BEGIN;
ALTER TABLE entries ADD COLUMN vat_rate_bps integer NOT NULL DEFAULT 0 CHECK(vat_rate_bps BETWEEN 0 AND 10000);
ALTER TABLE entries ADD COLUMN vat_minor bigint NOT NULL DEFAULT 0 CHECK(vat_minor>=0 AND vat_minor<=1000000000000);
ALTER TABLE plans ADD COLUMN vat_rate_bps integer NOT NULL DEFAULT 0 CHECK(vat_rate_bps BETWEEN 0 AND 10000);
INSERT INTO schema_migrations(version) VALUES ('006_vat');
COMMIT;
