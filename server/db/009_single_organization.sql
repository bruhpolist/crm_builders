BEGIN;
-- Keep IDs, amounts and account balances; only consolidate their organization owner.
DO $$ BEGIN
  IF (SELECT count(DISTINCT currency) FROM organizations)>1 THEN
    RAISE EXCEPTION 'Cannot merge organizations with different currencies';
  END IF;
  IF EXISTS(SELECT 1 FROM external_mappings GROUP BY provider,entity_type,external_id HAVING count(*)>1) THEN
    RAISE EXCEPTION 'Resolve conflicting external mappings before consolidating organizations';
  END IF;
END $$;
INSERT INTO organizations(id,name,currency)
VALUES('o1',COALESCE((SELECT name FROM organizations ORDER BY id LIMIT 1),'СтройГрупп'),COALESCE((SELECT currency FROM organizations ORDER BY id LIMIT 1),'BYN')) ON CONFLICT DO NOTHING;
CREATE TEMP TABLE org_migration_fks ON COMMIT DROP AS
 SELECT conrelid::regclass AS relation,conname,condeferrable,condeferred FROM pg_constraint WHERE contype='f' AND confrelid IN ('projects'::regclass,'bank_accounts'::regclass);
DO $$ DECLARE c record; BEGIN
 FOR c IN SELECT * FROM org_migration_fks LOOP
  EXECUTE format('ALTER TABLE %s ALTER CONSTRAINT %I DEFERRABLE INITIALLY IMMEDIATE',c.relation,c.conname);
 END LOOP;
END $$;
SET CONSTRAINTS ALL DEFERRED;
UPDATE projects SET organization_id='o1' WHERE organization_id<>'o1';
UPDATE entries SET organization_id='o1' WHERE organization_id<>'o1';
UPDATE payments SET organization_id='o1' WHERE organization_id<>'o1';
UPDATE plans SET organization_id='o1' WHERE organization_id<>'o1';
UPDATE bank_accounts SET organization_id='o1' WHERE organization_id<>'o1';
UPDATE bank_accounts SET name=name||CASE WHEN id LIKE 'o1-%' THEN ' · Основной' ELSE ' · Дополнительный' END WHERE id IN ('o1-main','o1-reserve','o2-main','o2-reserve') AND name IN ('Расчётный счёт','Резервный счёт');
UPDATE external_mappings SET organization_id='o1' WHERE organization_id<>'o1';
DELETE FROM organizations WHERE id<>'o1';
UPDATE organizations SET name='СтройГрупп' WHERE id='o1' AND name='СтройГрупп · Минск';
SET CONSTRAINTS ALL IMMEDIATE;
DO $$ DECLARE c record; BEGIN
 FOR c IN SELECT * FROM org_migration_fks LOOP
  EXECUTE format('ALTER TABLE %s ALTER CONSTRAINT %I %s',c.relation,c.conname,CASE WHEN c.condeferrable THEN 'DEFERRABLE INITIALLY '||CASE WHEN c.condeferred THEN 'DEFERRED' ELSE 'IMMEDIATE' END ELSE 'NOT DEFERRABLE' END);
 END LOOP;
END $$;
ALTER TABLE organizations ADD CONSTRAINT single_organization CHECK(id='o1');
ALTER TABLE projects ALTER COLUMN organization_id SET DEFAULT 'o1';
ALTER TABLE entries ALTER COLUMN organization_id SET DEFAULT 'o1';
ALTER TABLE payments ALTER COLUMN organization_id SET DEFAULT 'o1';
ALTER TABLE plans ALTER COLUMN organization_id SET DEFAULT 'o1';
ALTER TABLE bank_accounts ALTER COLUMN organization_id SET DEFAULT 'o1';
INSERT INTO schema_migrations(version) VALUES ('009_single_organization');
COMMIT;
