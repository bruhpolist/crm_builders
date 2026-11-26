import { pool } from "../src/db";
const client = await pool.connect();
try {
  await client.query("BEGIN");
  // Separate deterministic historical records; never replace current-year or user records.
  await client.query(`INSERT INTO entries(id,organization_id,project_id,category_code,scenario_id,counterparty_id,recognition_date,amount_minor,kind,description,source,external_id,plan_id)
 SELECT 'history-2025-'||id,organization_id,project_id,category_code,NULL,counterparty_id,(recognition_date-interval '1 year')::date,round(amount_minor::numeric*(0.81+extract(month from recognition_date)*0.006))::bigint,'actual','Мок 2025 · '||description,'synthetic-history','history-2025-'||id,NULL
 FROM entries WHERE deleted_at IS NULL AND source='synthetic' AND id LIKE 'demo-%' AND kind='actual' AND recognition_date>='2026-01-01' AND recognition_date<'2026-12-01' ON CONFLICT DO NOTHING`);
  await client.query(`INSERT INTO payments(id,organization_id,project_id,paid_on,amount_minor,direction,currency,account_id,to_account_id,category_code,counterparty_id,description,source)
 SELECT 'history-2025-'||id,organization_id,project_id,(paid_on-interval '1 year')::date,round(amount_minor::numeric*(0.81+extract(month from paid_on)*0.006))::bigint,direction,currency,account_id,to_account_id,category_code,counterparty_id,'Мок 2025 · '||description,'synthetic-history'
 FROM payments WHERE source='synthetic' AND (id LIKE 'cash-%' OR id='demo-transfer') AND paid_on>='2026-01-01' AND paid_on<'2026-12-01' ON CONFLICT DO NOTHING`);
  await client.query(`INSERT INTO entries(id,organization_id,project_id,category_code,scenario_id,counterparty_id,recognition_date,amount_minor,kind,description,source,external_id,plan_id)
 SELECT 'history-2025-dec-'||id,organization_id,project_id,category_code,NULL,counterparty_id,'2025-12-15',round(amount_minor::numeric*0.89)::bigint,'actual','Мок декабрь 2025 · '||description,'synthetic-history','history-2025-dec-'||id,NULL FROM entries WHERE deleted_at IS NULL AND source='synthetic' AND id LIKE 'demo-%' AND kind='actual' AND recognition_date>='2026-11-01' AND recognition_date<'2026-12-01' ON CONFLICT DO NOTHING`);
  await client.query(`INSERT INTO payments(id,organization_id,project_id,paid_on,amount_minor,direction,currency,account_id,to_account_id,category_code,counterparty_id,description,source)
 SELECT 'history-2025-dec-'||id,organization_id,project_id,(paid_on-interval '11 months')::date,round(amount_minor::numeric*0.89)::bigint,direction,currency,account_id,to_account_id,category_code,counterparty_id,'Мок декабрь 2025 · '||description,'synthetic-history' FROM payments WHERE source='synthetic' AND id LIKE 'cash-%' AND paid_on>='2026-11-01' AND paid_on<'2026-12-01' ON CONFLICT DO NOTHING`);
  await client.query("COMMIT");
  console.log("Historical synthetic 2025 data seeded; current data preserved.");
} catch (e) {
  await client.query("ROLLBACK");
  throw e;
} finally {
  client.release();
  await pool.end();
}
