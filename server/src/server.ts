import { cashOpeningRoutes } from "./cash-opening";
import { authRoutes } from "./auth";
import { dateRangeFields, readRange } from "./date-range";
import { projectRoutes } from "./project-files";
import { assistantRoutes } from "./assistant";
import Fastify from "fastify";
import { z } from "zod";
import { pool } from "./db";
import { buildReport } from "./report";
import type { Entry } from "../../shared/types";
import { financeRoutes, InputError } from "./finance";
const production = process.env.NODE_ENV === "production";
const app = Fastify({
  logger: true,
  trustProxy: production ? (_address: string, hop: number) => hop === 0 : false,
});
await authRoutes(app);
const filterSchema = z
  .object({
    ...dateRangeFields,
    organization: z.string().max(40).default("all"),
    project: z.string().max(40).default("all"),
    period: z.enum(["year", "q1", "q2", "q3", "q4"]).default("year"),
    scenario: z.string().min(1).max(80).default("base"),
  })
  .strict();
app.setErrorHandler((error, request, reply) => {
  request.log.error({ err: error }, "Request failed");
  if (error instanceof z.ZodError) {
    const issue = error.issues[0];
    const labels: Record<string, string> = {
      organization_id: "Организация",
      project_id: "Объект",
      name: "Название",
      id_code: "Код",
      location: "Место работ",
      starts_on: "Дата начала",
      ends_on: "Дата окончания",
      amount_minor: "Сумма",
      category_code: "Статья",
      account_id: "Счёт",
      to_account_id: "Счёт получателя",
      scenario_id: "Сценарий",
      recognition_date: "Дата признания",
      paid_on: "Дата оплаты",
      planned_on: "Дата строки плана",
      description: "Описание",
      lines: "Строки плана",
      period: "Период",
      note: "Примечание",
    };
    return reply.code(400).send({
      error:
        issue && /[А-Яа-яЁё]/.test(issue.message)
          ? issue.message
          : `Проверьте поле «${labels[String(issue?.path.at(-1))] || "Данные"}»: значение не заполнено или имеет неверный формат.`,
    });
  }
  if (error instanceof InputError)
    return reply.code(400).send({ error: error.message });
  const code = (error as { code?: string }).code;
  if (code === "23505")
    return reply
      .code(409)
      .send({ error: "Запись с таким кодом уже существует." });
  if (code === "23503" || code === "23514")
    return reply
      .code(400)
      .send({ error: "Проверьте связанные записи, даты и суммы." });
  reply.code(500).send({
    error:
      "Не удалось загрузить данные. Проверьте подключение к PostgreSQL и повторите запрос.",
  });
});
app.get("/api/health", async () => {
  await pool.query("SELECT 1");
  return {
    status: "ok",
    mode: production ? "hosted-demo" : "local-demo",
    integrations: "not-connected",
  };
});
app.get("/api/bootstrap", async (req) => {
  const organizations = await pool.query(
    "SELECT * FROM organizations ORDER BY id",
  );
  const projects = await pool.query(
    "SELECT *, starts_on::text, ends_on::text FROM projects ORDER BY id",
  );
  if (req.user?.role === "logist")
    return {
      organizations: organizations.rows,
      projects: projects.rows.map((p) => ({ ...p, budget_minor: null })),
      categories: [],
      scenarios: [],
      counterparties: [],
      accounts: [],
      cashCategories: [],
      demo: true,
      assistantEnabled: false,
    };
  const categories = await pool.query(
    "SELECT * FROM categories ORDER BY sort_order",
  );
  const scenarios = await pool.query("SELECT * FROM scenarios ORDER BY id");
  const counterparties = await pool.query(
    "SELECT * FROM counterparties ORDER BY name",
  );
  const accounts = await pool.query(
    "SELECT *,opening_on::text FROM bank_accounts ORDER BY organization_id,id",
  );
  const cashCategories = await pool.query(
    "SELECT * FROM cash_categories ORDER BY activity,code",
  );
  return {
    assistantEnabled: process.env.ASSISTANT_ENABLED !== "false",
    organizations: organizations.rows,
    projects: projects.rows.map((p) => ({
      ...p,
      budget_minor: p.budget_minor === null ? null : Number(p.budget_minor),
    })),
    categories: categories.rows,
    scenarios: scenarios.rows,
    counterparties: counterparties.rows,
    accounts: accounts.rows.map((a) => ({
      ...a,
      opening_minor: Number(a.opening_minor),
    })),
    cashCategories: cashCategories.rows,
    demo: true,
  };
});
async function dataset(
  organization: string,
  project: string,
  scenario = "base",
) {
  const result = await pool.query(
    "SELECT e.*,recognition_date::text FROM entries e WHERE e.deleted_at IS NULL AND recognition_date>='2026-01-01' AND recognition_date<'2027-01-01' AND ($1='all' OR organization_id=$1) AND ($2='all' OR project_id=$2) AND (kind='actual' OR (scenario_id=$3 AND EXISTS(SELECT 1 FROM plans p WHERE p.id=e.plan_id AND p.status='approved'))) ORDER BY e.recognition_date,e.id",
    [organization, project, scenario],
  );
  return result.rows.map((e) => ({
    ...e,
    amount_minor: Number(e.amount_minor),
    vat_minor: Number(e.vat_minor || 0),
  })) as Entry[];
}
app.get("/api/report", async (request) => {
  const q = filterSchema.parse(request.query);
  const entries = await dataset(q.organization, q.project, q.scenario);
  const categories = await pool.query(
    "SELECT * FROM categories WHERE report_type='pnl' ORDER BY sort_order",
  );
  const projects = await pool.query(
    "SELECT *,starts_on::text,ends_on::text FROM projects WHERE ($1='all' OR organization_id=$1) AND ($2='all' OR id=$2) ORDER BY id",
    [q.organization, q.project],
  );
  return buildReport(
    entries,
    categories.rows,
    projects.rows,
    q.period,
    readRange(q),
  );
});
app.get("/api/entries", async (request) => {
  const q = filterSchema
    .extend({
      codes: z.string().max(500),
      month: z
        .string()
        .regex(/^2026-(0[1-9]|1[0-2])$/)
        .optional(),
    })
    .parse(request.query);
  const entries = await dataset(q.organization, q.project);
  const range = readRange(q);
  const [a, b] = {
    year: [1, 11],
    q1: [1, 3],
    q2: [4, 6],
    q3: [7, 9],
    q4: [10, 11],
  }[q.period];
  return {
    entries: entries.filter(
      (e) =>
        e.kind === "actual" &&
        (!range ||
          (e.recognition_date >= range.from &&
            e.recognition_date <= range.to)) &&
        q.codes.split(",").includes(e.category_code) &&
        (q.month
          ? e.recognition_date.startsWith(q.month)
          : Number(e.recognition_date.slice(5, 7)) >= a &&
            Number(e.recognition_date.slice(5, 7)) <= b),
    ),
    demo: true,
  };
});
app.get("/api/history", async (req) => {
  const q = filterSchema.parse(req.query),
    range = readRange(q);
  const [a, b] = (
    { year: [1, 11], q1: [1, 3], q2: [4, 6], q3: [7, 9], q4: [10, 11] } as const
  )[q.period];
  const from = (range?.from || `2026-${String(a).padStart(2, "0")}-01`).replace(
    "2026",
    "2025",
  );
  const to = (
    range?.to || new Date(Date.UTC(2026, b, 0)).toISOString().slice(0, 10)
  ).replace("2026", "2025");
  const result = await pool.query(
    "SELECT p.*,paid_on::text FROM payments p WHERE paid_on>=$3 AND paid_on<=$4 AND ($1='all' OR organization_id=$1) AND ($2='all' OR project_id=$2) AND to_account_id IS NULL ORDER BY p.paid_on,p.id",
    [q.organization, q.project, from, to],
  );
  const months = Array.from(
    { length: Number(to.slice(5, 7)) - Number(from.slice(5, 7)) + 1 },
    (_, i) => `2025-${String(Number(from.slice(5, 7)) + i).padStart(2, "0")}`,
  );
  const series = months.map((month) => ({
    month,
    inflow: result.rows
      .filter((p) => p.paid_on.startsWith(month) && p.direction === "income")
      .reduce((s, p) => s + Number(p.amount_minor), 0),
    outflow: result.rows
      .filter((p) => p.paid_on.startsWith(month) && p.direction === "expense")
      .reduce((s, p) => s + Number(p.amount_minor), 0),
  }));
  const accruals = await pool.query(
    "SELECT e.*,recognition_date::text,c.direction FROM entries e JOIN categories c ON c.code=e.category_code WHERE e.kind='actual' AND e.deleted_at IS NULL AND recognition_date>=$3 AND recognition_date<=$4 AND ($1='all' OR e.organization_id=$1) AND ($2='all' OR e.project_id=$2)",
    [q.organization, q.project, from, to],
  );
  const revenue = accruals.rows
    .filter(
      (e) => e.direction === "income" && e.category_code !== "other_income",
    )
    .reduce((s, e) => s + Number(e.amount_minor), 0);
  const costs = accruals.rows
    .filter((e) => e.direction === "expense")
    .reduce((s, e) => s + Number(e.amount_minor), 0);
  const otherIncome = accruals.rows
    .filter((e) => e.category_code === "other_income")
    .reduce((s, e) => s + Number(e.amount_minor), 0);
  return {
    pnl: { revenue, costs, otherIncome, profit: revenue + otherIncome - costs },
    year: 2025,
    from,
    to,
    source: "synthetic-history",
    count: result.rowCount,
    months: series.map((m) => ({ ...m, net: m.inflow - m.outflow })),
  };
});
await financeRoutes(app);
await cashOpeningRoutes(app);
await projectRoutes(app);
await assistantRoutes(app);
if (process.env.SERVE_CLIENT === "true") {
  const { default: fastifyStatic } = await import("@fastify/static");
  const { fileURLToPath } = await import("node:url");
  await app.register(fastifyStatic, {
    root: fileURLToPath(new URL("../../client/dist/", import.meta.url)),
  });
  app.setNotFoundHandler((req, reply) => {
    if (
      req.url.startsWith("/api/") ||
      req.url.startsWith("/assets/") ||
      req.method !== "GET"
    )
      return reply.code(404).send({ error: "Не найдено." });
    return reply.header("Cache-Control", "no-store").sendFile("index.html");
  });
}
await app.listen({
  host: process.env.API_HOST || (production ? "0.0.0.0" : "127.0.0.1"),
  port: Number(process.env.PORT || process.env.API_PORT || 3001),
});
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, async () => {
    await app.close();
    await pool.end();
    process.exit(0);
  });
