BEGIN;
ALTER TABLE plans ADD COLUMN account_id text REFERENCES bank_accounts;
CREATE TABLE cash_opening_plans(scenario_id text NOT NULL REFERENCES scenarios,account_id text NOT NULL REFERENCES bank_accounts,opening_on date NOT NULL DEFAULT '2026-01-01' CHECK(opening_on='2026-01-01'),opening_minor bigint NOT NULL CHECK(abs(opening_minor)<=1000000000000),PRIMARY KEY(scenario_id,account_id));
-- Explicit starting assumptions for the synthetic base scenario, never for other scenarios.
INSERT INTO cash_opening_plans(scenario_id,account_id,opening_minor) SELECT 'base',id,opening_minor FROM bank_accounts WHERE id IN ('o1-main','o1-reserve','o2-main','o2-reserve') AND EXISTS(SELECT 1 FROM scenarios WHERE id='base') ON CONFLICT DO NOTHING;
UPDATE plans SET account_id=organization_id||'-main' WHERE id IN ('seed-cash-p1','seed-cash-p2','seed-cash-p3','seed-cash-p4') AND report_type='cashflow';
INSERT INTO schema_migrations(version) VALUES ('005_cash_plan_balances');
COMMIT;
