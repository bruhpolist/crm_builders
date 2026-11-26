BEGIN;
ALTER TABLE entries ADD COLUMN document_date date;
UPDATE entries SET document_date=recognition_date;
ALTER TABLE entries ALTER COLUMN document_date SET NOT NULL;
ALTER TABLE entries ADD COLUMN quantity numeric(20,6) CHECK(quantity>=0 AND quantity<=1000000000000);
ALTER TABLE entries ADD COLUMN nomenclature text NOT NULL DEFAULT '' CHECK(length(nomenclature)<=240);
ALTER TABLE entries ADD COLUMN note text NOT NULL DEFAULT '' CHECK(length(note)<=2000);
ALTER TABLE entries ADD COLUMN updated_at timestamptz;
ALTER TABLE entries ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE entries ADD COLUMN deleted_at timestamptz;
ALTER TABLE entries ADD COLUMN deleted_by text REFERENCES app_users;
CREATE INDEX entries_document_registry ON entries(document_date,organization_id,project_id) WHERE kind='actual';
CREATE FUNCTION entry_registry_defaults() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.document_date IS NULL THEN NEW.document_date:=NEW.recognition_date; END IF;
 IF TG_OP='UPDATE' THEN NEW.updated_at:=now(); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER entries_registry_defaults BEFORE INSERT OR UPDATE ON entries FOR EACH ROW EXECUTE FUNCTION entry_registry_defaults();
INSERT INTO schema_migrations(version) VALUES ('007_document_registry');
COMMIT;
