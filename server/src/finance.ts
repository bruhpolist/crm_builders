import { splitVat } from "../../shared/vat";
import { dateRangeFields, readRange } from "./date-range";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { pool } from "./db";
import { buildCashReport } from "./cashflow";
import { periodBounds } from "./report";
import type {
  BankAccount,
  CashCategory,
  Payment,
  PlanLine,
} from "../../shared/types";

export class InputError extends Error {
  statusCode = 400;
}
const id = z.string().min(1).max(80);
const text = z.string().trim().min(1).max(240);
const date = z.iso
  .date()
  .refine(
    (v) => v >= "2026-01-01" && v < "2027-01-01",
    "Дата должна быть в 2026 году",
  );
const factDate = date.refine(
  (v) => v <= "2026-11-30",
  "Факт доступен по ноябрь 2026",
);
const amount = z.number().int().positive().max(1_000_000_000_000);
const scope = z
  .object({
    ...dateRangeFields,
    organization: id.default("all"),
    project: id.default("all"),
    period: z.enum(["year", "q1", "q2", "q3", "q4"]).default("year"),
  })
  .strict();
const projectSchema = z
  .object({
    organization_id: z.literal("o1").default("o1"),
    id_code: text,
    name: text,
    location: text,
    customer: z.string().trim().max(240).default(""),
    responsible: z.string().trim().max(240).default(""),
    description: z.string().trim().max(5000).default(""),
    budget_minor: z
      .number()
      .int()
      .min(0)
      .max(1000000000000)
      .nullable()
      .default(null),
    status: z.enum(["planned", "active", "paused", "completed"]),
    starts_on: z.iso.date(),
    ends_on: z.iso.date(),
  })
  .strict()
  .refine((v) => v.ends_on >= v.starts_on, "Дата окончания раньше начала");
const lineSchema = z
  .object({ category_code: id, planned_on: date, amount_minor: amount })
  .strict();
export const planSchema = z
  .object({
    account_id: id.nullable().default(null),
    vat_rate_bps: z.number().int().min(0).max(10000).default(0),
    name: text,
    scenario_id: id,
    organization_id: z.literal("o1").default("o1"),
    project_id: id,
    report_type: z.enum(["pnl", "cashflow"]),
    note: z.string().trim().max(2000).default(""),
    links: z
      .array(
        z
          .url()
          .max(2000)
          .refine(
            (v) => /^https?:\/\//i.test(v),
            "Ссылки должны начинаться с https:// или http://",
          ),
      )
      .max(20)
      .default([]),
    lines: z.array(lineSchema).min(1).max(100),
  })
  .strict();
const paymentSchema = z
  .object({
    organization_id: z.literal("o1").default("o1"),
    project_id: id.nullable(),
    paid_on: factDate,
    amount_minor: amount,
    account_id: id,
    to_account_id: id.nullable(),
    category_code: id.nullable(),
    counterparty_id: id.nullable(),
    description: text,
  })
  .strict();
const entrySchema = z
  .object({
    vat_rate_bps: z.number().int().min(0).max(10000).default(0),
    amount_basis: z.enum(["net", "gross"]).default("net"),
    document_date: factDate.optional(),
    quantity: z
      .number()
      .min(0)
      .max(1000000000000)
      .multipleOf(0.000001)
      .nullable()
      .default(null),
    nomenclature: z.string().trim().max(240).default(""),
    note: z.string().trim().max(2000).default(""),
    organization_id: z.literal("o1").default("o1"),
    project_id: id,
    recognition_date: factDate,
    category_code: id,
    counterparty_id: id.nullable(),
    amount_minor: amount,
    description: text,
  })
  .strict();
const numbers = (rows: Record<string, unknown>[]): Record<string, unknown>[] =>
  rows.map((r) => ({
    ...r,
    ...("amount_minor" in r ? { amount_minor: Number(r.amount_minor) } : {}),
    ...("vat_minor" in r ? { vat_minor: Number(r.vat_minor) } : {}),
    ...("opening_minor" in r ? { opening_minor: Number(r.opening_minor) } : {}),
  }));
async function validProject(org: string, project: string) {
  if (
    !(
      await pool.query(
        "SELECT 1 FROM projects WHERE id=$1 AND organization_id=$2",
        [project, org],
      )
    ).rowCount
  )
    throw new InputError("Объект не принадлежит выбранной организации.");
}
async function validCounterparty(id: string | null) {
  if (
    id &&
    !(await pool.query("SELECT 1 FROM counterparties WHERE id=$1", [id]))
      .rowCount
  )
    throw new InputError("Контрагент не найден.");
}
export async function financeRoutes(app: FastifyInstance) {
  app.post("/api/projects", async (req, reply) => {
    const p = projectSchema.parse(req.body);
    if (req.user?.role === "logist" && p.budget_minor !== null)
      return reply
        .code(403)
        .send({ error: "Бюджет доступен только финансовым ролям." });
    const key = randomUUID();
    await pool.query(
      "INSERT INTO projects(id,organization_id,id_code,name,location,status,starts_on,ends_on,customer,responsible,description,budget_minor) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
      [
        key,
        p.organization_id,
        p.id_code,
        p.name,
        p.location,
        p.status,
        p.starts_on,
        p.ends_on,
        p.customer,
        p.responsible,
        p.description,
        p.budget_minor,
      ],
    );
    return reply.code(201).send({ id: key });
  });
  app.patch("/api/projects/:id", async (req) => {
    const key = z.object({ id }).parse(req.params).id;
    // Organization and code stay immutable: financial records already reference them.
    const v = z
      .object({
        name: text,
        location: text,
        customer: z.string().trim().max(240).default(""),
        responsible: z.string().trim().max(240).default(""),
        description: z.string().trim().max(5000).default(""),
        budget_minor: z
          .number()
          .int()
          .min(0)
          .max(1000000000000)
          .nullable()
          .default(null),
        status: z.enum(["planned", "active", "paused", "completed"]),
        starts_on: z.iso.date(),
        ends_on: z.iso.date(),
      })
      .strict()
      .refine((v) => v.ends_on >= v.starts_on, "Дата окончания раньше начала")
      .parse(req.body);
    const r = await pool.query(
      "UPDATE projects SET name=$2,location=$3,status=$4,starts_on=$5,ends_on=$6,customer=$7,responsible=$8,description=$9,budget_minor=CASE WHEN $11::boolean THEN budget_minor ELSE $10 END WHERE id=$1 RETURNING id",
      [
        key,
        v.name,
        v.location,
        v.status,
        v.starts_on,
        v.ends_on,
        v.customer,
        v.responsible,
        v.description,
        v.budget_minor,
        req.user?.role === "logist",
      ],
    );
    if (!r.rowCount) throw new InputError("Объект не найден.");
    return { id: key };
  });
  app.post("/api/counterparties", async (req, reply) => {
    const v = z.object({ name: text }).strict().parse(req.body),
      key = randomUUID();
    await pool.query("INSERT INTO counterparties VALUES($1,$2)", [key, v.name]);
    return reply.code(201).send({ id: key });
  });
  app.post("/api/scenarios", async (req, reply) => {
    const v = z.object({ name: text }).strict().parse(req.body),
      key = randomUUID();
    await pool.query("INSERT INTO scenarios VALUES($1,$2,'draft')", [
      key,
      v.name,
    ]);
    return reply.code(201).send({ id: key });
  });
  app.get("/api/plans", async (req) => {
    const q = scope.omit({ period: true }).parse(req.query);
    const plans = await pool.query(
      "SELECT p.*,p.created_at::text,u.username AS author,(SELECT COALESCE(json_agg(json_build_object('id',f.id,'name',f.name,'size',f.size)),'[]'::json) FROM plan_files f WHERE f.plan_id=p.id) AS documents FROM plans p LEFT JOIN app_users u ON u.id=p.created_by WHERE ($1='all' OR organization_id=$1) AND ($2='all' OR project_id=$2) ORDER BY p.created_at,p.id",
      [q.organization, q.project],
    );
    const ids = plans.rows.map((p) => p.id);
    const pnl = await pool.query(
      "SELECT id,plan_id,category_code,recognition_date::text AS planned_on,amount_minor FROM entries WHERE plan_id=ANY($1::text[])",
      [ids],
    );
    const cash = await pool.query(
      "SELECT id,plan_id,category_code,planned_on::text,amount_minor FROM cash_plan_lines WHERE plan_id=ANY($1::text[])",
      [ids],
    );
    const lines = numbers([...pnl.rows, ...cash.rows]);
    return {
      plans: plans.rows.map((p) => ({
        ...p,
        lines: lines.filter((l) => l.plan_id === p.id),
      })),
    };
  });
  async function writePlan(
    req: { body: unknown; params: unknown; user?: { id: string } | null },
    reply: import("fastify").FastifyReply,
    edit: boolean,
  ) {
    const v = planSchema.parse(req.body);
    await validProject(v.organization_id, v.project_id);
    if (
      v.account_id &&
      (v.report_type !== "cashflow" ||
        !(
          await pool.query(
            "SELECT 1 FROM bank_accounts WHERE id=$1 AND organization_id=$2",
            [v.account_id, v.organization_id],
          )
        ).rowCount)
    )
      throw new InputError("Выберите счёт организации для бюджета ДДС.");
    const key = edit ? z.object({ id }).parse(req.params).id : randomUUID();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      if (edit) {
        const existing = await client.query(
          "SELECT status FROM plans WHERE id=$1 FOR UPDATE",
          [key],
        );
        if (existing.rows[0]?.status !== "draft")
          throw new InputError("Изменять можно только существующий черновик.");
      }
      if (
        !(
          await client.query("SELECT 1 FROM scenarios WHERE id=$1", [
            v.scenario_id,
          ])
        ).rowCount
      )
        throw new InputError("Сценарий не найден.");
      const table = v.report_type === "pnl" ? "categories" : "cash_categories";
      const cs = await client.query(
        `SELECT code FROM ${table}${v.report_type === "pnl" ? " WHERE report_type='pnl' AND NOT EXISTS(SELECT 1 FROM categories child WHERE child.parent_code=categories.code)" : ""}`,
      );
      if (v.lines.some((l) => !cs.rows.some((c) => c.code === l.category_code)))
        throw new InputError(
          "Выберите конечную статью соответствующего отчёта.",
        );
      if (edit) {
        await client.query("DELETE FROM entries WHERE plan_id=$1", [key]);
        await client.query("DELETE FROM cash_plan_lines WHERE plan_id=$1", [
          key,
        ]);
        await client.query(
          "UPDATE plans SET name=$2,scenario_id=$3,organization_id=$4,project_id=$5,report_type=$6,note=$7,account_id=$8,vat_rate_bps=$9 WHERE id=$1",
          [
            key,
            v.name,
            v.scenario_id,
            v.organization_id,
            v.project_id,
            v.report_type,
            v.note,
            v.account_id,
            v.report_type === "pnl" ? v.vat_rate_bps : 0,
          ],
        );
      } else
        await client.query(
          "INSERT INTO plans(id,name,scenario_id,organization_id,project_id,report_type,note,account_id,vat_rate_bps) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
          [
            key,
            v.name,
            v.scenario_id,
            v.organization_id,
            v.project_id,
            v.report_type,
            v.note,
            v.account_id,
            v.report_type === "pnl" ? v.vat_rate_bps : 0,
          ],
        );
      await client.query("UPDATE plans SET links=$2::jsonb WHERE id=$1", [
        key,
        JSON.stringify(v.links),
      ]);
      if (!edit)
        await client.query("UPDATE plans SET created_by=$2 WHERE id=$1", [
          key,
          req.user?.id || null,
        ]);
      for (const l of v.lines) {
        const lineId = randomUUID();
        if (v.report_type === "cashflow")
          await client.query(
            "INSERT INTO cash_plan_lines VALUES($1,$2,$3,$4,$5)",
            [lineId, key, l.category_code, l.planned_on, l.amount_minor],
          );
        else
          await client.query(
            "INSERT INTO entries(id,organization_id,project_id,category_code,scenario_id,recognition_date,amount_minor,kind,description,external_id,plan_id,vat_rate_bps,vat_minor) VALUES($1,$2,$3,$4,$5,$6,$7,'plan',$8,$1,$9,$10,$11)",
            [
              lineId,
              v.organization_id,
              v.project_id,
              l.category_code,
              v.scenario_id,
              l.planned_on,
              l.amount_minor,
              v.name,
              key,
              v.vat_rate_bps,
              splitVat(l.amount_minor, v.vat_rate_bps, "net").vat,
            ],
          );
      }
      await client.query("COMMIT");
      return reply.code(edit ? 200 : 201).send({ id: key });
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }
  app.post("/api/plans", (req, reply) => writePlan(req, reply, false));
  app.put("/api/plans/:id", (req, reply) => writePlan(req, reply, true));
  app.post("/api/plans/:id/approve", async (req) => {
    const key = z.object({ id }).parse(req.params).id;
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const p = (
        await client.query("SELECT * FROM plans WHERE id=$1 FOR UPDATE", [key])
      ).rows[0];
      if (!p || p.status !== "draft")
        throw new InputError("Утвердить можно только черновик.");
      const count = await client.query(
        "SELECT 1 FROM entries WHERE plan_id=$1 UNION ALL SELECT 1 FROM cash_plan_lines WHERE plan_id=$1",
        [key],
      );
      if (!count.rowCount) throw new InputError("В плане нет строк.");
      await client.query("UPDATE plans SET status='approved' WHERE id=$1", [
        key,
      ]);
      await client.query("UPDATE scenarios SET status='approved' WHERE id=$1", [
        p.scenario_id,
      ]);
      await client.query("COMMIT");
      return { id: key };
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  });
  app.get("/api/documents", async (req) => {
    const q = scope
        .extend({ deleted: z.enum(["true", "false"]).default("false") })
        .parse(req.query),
      [a, b] = periodBounds(q.period),
      range = readRange(q);
    const r = await pool.query(
      "SELECT e.*,recognition_date::text,document_date::text FROM entries e WHERE kind='actual' AND (deleted_at IS NOT NULL)=$5 AND recognition_date>=$3 AND recognition_date<=$4 AND ($1='all' OR organization_id=$1) AND ($2='all' OR project_id=$2) ORDER BY e.document_date DESC,e.id",
      [
        q.organization,
        q.project,
        range?.from || `2026-${String(a).padStart(2, "0")}-01`,
        range?.to || new Date(Date.UTC(2026, b, 0)).toISOString().slice(0, 10),
        q.deleted === "true",
      ],
    );
    return {
      entries: numbers(r.rows).map((e) => ({
        ...e,
        quantity: e.quantity === null ? null : Number(e.quantity),
      })),
    };
  });
  app.delete("/api/documents/:id", async (req, reply) => {
    const key = z.object({ id }).parse(req.params).id;
    const r = await pool.query(
      "UPDATE entries SET deleted_at=now(),deleted_by=$2 WHERE id=$1 AND kind='actual' AND deleted_at IS NULL RETURNING id",
      [key, req.user!.id],
    );
    if (!r.rowCount)
      return reply.code(404).send({ error: "Активный документ не найден." });
    return { id: key };
  });
  app.post("/api/documents/:id/restore", async (req, reply) => {
    const key = z.object({ id }).parse(req.params).id;
    const r = await pool.query(
      "UPDATE entries SET deleted_at=NULL,deleted_by=NULL WHERE id=$1 AND kind='actual' AND deleted_at IS NOT NULL RETURNING id",
      [key],
    );
    if (!r.rowCount)
      return reply.code(404).send({ error: "Удалённый документ не найден." });
    return { id: key };
  });
  app.post("/api/documents", async (req, reply) => {
    const v = entrySchema.parse(req.body);
    const tax = splitVat(v.amount_minor, v.vat_rate_bps, v.amount_basis);
    await validProject(v.organization_id, v.project_id);
    await validCounterparty(v.counterparty_id);
    const c = await pool.query(
      "SELECT 1 FROM categories c WHERE code=$1 AND report_type='pnl' AND NOT EXISTS(SELECT 1 FROM categories child WHERE child.parent_code=c.code)",
      [v.category_code],
    );
    if (!c.rowCount) throw new InputError("Выберите конечную статью ОПиУ.");
    const key = randomUUID();
    await pool.query(
      "INSERT INTO entries(id,organization_id,project_id,category_code,counterparty_id,recognition_date,amount_minor,kind,description,external_id,vat_rate_bps,vat_minor,document_date,quantity,nomenclature,note) VALUES($1,$2,$3,$4,$5,$6,$7,'actual',$8,$1,$9,$10,$11,$12,$13,$14)",
      [
        key,
        v.organization_id,
        v.project_id,
        v.category_code,
        v.counterparty_id,
        v.recognition_date,
        tax.net,
        v.description,
        v.vat_rate_bps,
        tax.vat,
        v.document_date || v.recognition_date,
        v.quantity,
        v.nomenclature,
        v.note,
      ],
    );
    return reply.code(201).send({ id: key });
  });
  app.get("/api/cashflow", async (req) => {
    const q = scope
      .extend({ account: id.default("all"), scenario: id.default("base") })
      .parse(req.query);
    const a = await pool.query(
      "SELECT *,opening_on::text FROM bank_accounts WHERE ($1='all' OR organization_id=$1)",
      [q.organization],
    );
    if (q.account !== "all" && !a.rows.some((a) => a.id === q.account))
      throw new InputError("Счёт не принадлежит выбранной организации.");
    const p = await pool.query(
      "SELECT p.*,paid_on::text FROM payments p WHERE ($1='all' OR organization_id=$1) ORDER BY p.paid_on DESC,p.id",
      [q.organization],
    );
    const cs = await pool.query(
      "SELECT * FROM cash_categories ORDER BY activity,code",
    );
    const ls = await pool.query(
      "SELECT l.*,p.account_id,planned_on::text FROM cash_plan_lines l JOIN plans p ON p.id=l.plan_id WHERE p.status='approved' AND p.scenario_id=$3 AND ($1='all' OR p.organization_id=$1) AND ($2='all' OR p.project_id=$2)",
      [q.organization, q.project, q.scenario],
    );
    const openings = await pool.query(
      "SELECT account_id,opening_minor FROM cash_opening_plans WHERE scenario_id=$1",
      [q.scenario],
    );
    return buildCashReport(
      numbers(p.rows) as unknown as Payment[],
      numbers(a.rows) as unknown as BankAccount[],
      cs.rows as CashCategory[],
      numbers(ls.rows) as unknown as PlanLine[],
      q.period,
      q.project,
      q.account,
      readRange(q),
      openings.rows.map((r) => ({
        ...r,
        opening_minor: Number(r.opening_minor),
      })),
    );
  });
  app.post("/api/payments", async (req, reply) => {
    const v = paymentSchema.parse(req.body);
    await validCounterparty(v.counterparty_id);
    const accounts = await pool.query(
      "SELECT id FROM bank_accounts WHERE organization_id=$1",
      [v.organization_id],
    );
    if (
      !accounts.rows.some((a) => a.id === v.account_id) ||
      (v.to_account_id && !accounts.rows.some((a) => a.id === v.to_account_id))
    )
      throw new InputError("Выберите счета одной организации.");
    let direction = "expense";
    if (v.to_account_id) {
      if (
        v.to_account_id === v.account_id ||
        v.project_id ||
        v.category_code ||
        v.counterparty_id
      )
        throw new InputError(
          "Для перевода нужны разные счета; объект, статья и контрагент не указываются.",
        );
    } else {
      if (!v.project_id || !v.category_code)
        throw new InputError("Укажите объект и статью платежа.");
      await validProject(v.organization_id, v.project_id);
      const c = (
        await pool.query(
          "SELECT direction FROM cash_categories WHERE code=$1",
          [v.category_code],
        )
      ).rows[0];
      if (!c) throw new InputError("Статья ДДС не найдена.");
      direction = c.direction;
    }
    const key = randomUUID();
    await pool.query(
      "INSERT INTO payments(id,organization_id,project_id,paid_on,amount_minor,direction,account_id,to_account_id,category_code,counterparty_id,description) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
      [
        key,
        v.organization_id,
        v.project_id,
        v.paid_on,
        v.amount_minor,
        direction,
        v.account_id,
        v.to_account_id,
        v.category_code,
        v.counterparty_id,
        v.description,
      ],
    );
    return reply.code(201).send({ id: key });
  });
}
