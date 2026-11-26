BEGIN;
CREATE TABLE bank_accounts (
  id text PRIMARY KEY, organization_id text NOT NULL REFERENCES organizations,
  name text NOT NULL, currency char(3) NOT NULL DEFAULT 'BYN' CHECK(currency='BYN'),
  opening_on date NOT NULL DEFAULT '2026-01-01' CHECK(opening_on='2026-01-01'),
  opening_minor bigint NOT NULL CHECK(abs(opening_minor)<=1000000000000),
  UNIQUE(id, organization_id)
);
CREATE TABLE cash_categories (
  code text PRIMARY KEY, name text NOT NULL,
  activity text NOT NULL CHECK(activity IN ('operating','investing','financing')),
  direction text NOT NULL CHECK(direction IN ('income','expense'))
);
ALTER TABLE payments ALTER COLUMN project_id DROP NOT NULL;
ALTER TABLE payments ADD COLUMN account_id text REFERENCES bank_accounts;
ALTER TABLE payments ADD COLUMN to_account_id text REFERENCES bank_accounts;
ALTER TABLE payments ADD COLUMN category_code text REFERENCES cash_categories;
ALTER TABLE payments ADD COLUMN counterparty_id text REFERENCES counterparties;
ALTER TABLE payments ADD COLUMN description text NOT NULL DEFAULT '';
ALTER TABLE payments ADD COLUMN source text NOT NULL DEFAULT 'synthetic';
ALTER TABLE payments ADD CONSTRAINT payment_account_org FOREIGN KEY(account_id,organization_id) REFERENCES bank_accounts(id,organization_id);
ALTER TABLE payments ADD CONSTRAINT transfer_account_org FOREIGN KEY(to_account_id,organization_id) REFERENCES bank_accounts(id,organization_id);
-- No payment records existed in the original demo. An incompatible database must fail migration rather than silently invent account mappings.
ALTER TABLE payments ALTER COLUMN account_id SET NOT NULL;
ALTER TABLE payments ADD CONSTRAINT payment_shape CHECK(
  (to_account_id IS NULL AND category_code IS NOT NULL AND project_id IS NOT NULL)
  OR (to_account_id IS NOT NULL AND to_account_id<>account_id AND category_code IS NULL AND project_id IS NULL AND direction='expense')
);
ALTER TABLE payments ADD CONSTRAINT payment_amount_range CHECK(amount_minor<=1000000000000);
ALTER TABLE payments ADD CONSTRAINT payment_demo_currency CHECK(currency='BYN');
ALTER TABLE payments ADD CONSTRAINT payment_demo_date CHECK(paid_on>='2026-01-01' AND paid_on<='2026-11-30');
CREATE INDEX payments_report ON payments(paid_on,organization_id,project_id);
CREATE TABLE plans (
  id text PRIMARY KEY, name text NOT NULL, scenario_id text NOT NULL REFERENCES scenarios,
  organization_id text NOT NULL REFERENCES organizations, project_id text NOT NULL,
  report_type text NOT NULL CHECK(report_type IN ('pnl','cashflow')),
  status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','approved')),
  note text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(project_id,organization_id) REFERENCES projects(id,organization_id)
);
ALTER TABLE entries ADD COLUMN plan_id text REFERENCES plans;
CREATE TABLE cash_plan_lines (
  id text PRIMARY KEY, plan_id text NOT NULL REFERENCES plans,
  category_code text NOT NULL REFERENCES cash_categories, planned_on date NOT NULL,
  amount_minor bigint NOT NULL CHECK(amount_minor>0 AND amount_minor<=1000000000000),
  CHECK(planned_on>='2026-01-01' AND planned_on<'2027-01-01')
);
INSERT INTO plans(id,name,scenario_id,organization_id,project_id,report_type,status)
  SELECT 'seed-plan-'||id,'Бюджет 2026 · '||name,'base',organization_id,id,'pnl','approved' FROM projects
  WHERE EXISTS(SELECT 1 FROM entries WHERE project_id=projects.id AND kind='plan');
UPDATE entries SET plan_id='seed-plan-'||project_id WHERE kind='plan';
ALTER TABLE entries ADD CONSTRAINT entry_plan_link CHECK((kind='actual' AND plan_id IS NULL) OR (kind='plan' AND plan_id IS NOT NULL));
INSERT INTO schema_migrations(version) VALUES ('002_finance');
COMMIT;
