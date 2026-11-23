import Fastify from "fastify";
import { z } from "zod";
import { pool } from "./db";
import { buildReport } from "./report";
import type { Entry } from "../shared/types";
if (process.env.NODE_ENV === "production")
  throw new Error(
    "Demo API has no authentication. Production launch is intentionally disabled.",
  );
const app = Fastify({ logger: true });
const filterSchema = z
  .object({
    organization: z.string().max(40).default("all"),
    project: z.string().max(40).default("all"),
    period: z.enum(["year", "q1", "q2", "q3", "q4"]).default("year"),
  })
  .strict();
app.setErrorHandler((error, request, reply) => {
  request.log.error({ err: error }, "Request failed");
  if (error instanceof z.ZodError)
    return reply
      .code(400)
      .send({
        error: "Некорректные фильтры. Сбросьте фильтры и повторите запрос.",
      });
  reply
    .code(500)
    .send({
      error:
        "Не удалось загрузить данные. Проверьте подключение к PostgreSQL и повторите запрос.",
    });
});
app.get("/api/health", async () => {
  await pool.query("SELECT 1");
  return { status: "ok", mode: "local-demo", integrations: "not-connected" };
});
app.get("/api/bootstrap", async () => {
  const organizations = await pool.query(
    "SELECT * FROM organizations ORDER BY id",
  );
  const projects = await pool.query(
    "SELECT *, starts_on::text, ends_on::text FROM projects ORDER BY id",
  );
  const categories = await pool.query(
    "SELECT * FROM categories ORDER BY sort_order",
  );
  const scenarios = await pool.query("SELECT * FROM scenarios ORDER BY id");
  return {
    organizations: organizations.rows,
    projects: projects.rows,
    categories: categories.rows,
    scenarios: scenarios.rows,
    demo: true,
  };
});
async function dataset(organization: string, project: string) {
  const result = await pool.query(
    "SELECT e.*,recognition_date::text FROM entries e WHERE recognition_date>='2026-01-01' AND recognition_date<'2027-01-01' AND ($1='all' OR organization_id=$1) AND ($2='all' OR project_id=$2) ORDER BY e.recognition_date,e.id",
    [organization, project],
  );
  return result.rows.map((e) => ({
    ...e,
    amount_minor: Number(e.amount_minor),
  })) as Entry[];
}
app.get("/api/report", async (request) => {
  const q = filterSchema.parse(request.query);
  const entries = await dataset(q.organization, q.project);
  const categories = await pool.query(
    "SELECT * FROM categories ORDER BY sort_order",
  );
  const projects = await pool.query(
    "SELECT *,starts_on::text,ends_on::text FROM projects WHERE ($1='all' OR organization_id=$1) AND ($2='all' OR id=$2) ORDER BY id",
    [q.organization, q.project],
  );
  return buildReport(entries, categories.rows, projects.rows, q.period);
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
        q.codes.split(",").includes(e.category_code) &&
        (q.month
          ? e.recognition_date.startsWith(q.month)
          : Number(e.recognition_date.slice(5, 7)) >= a &&
            Number(e.recognition_date.slice(5, 7)) <= b),
    ),
    demo: true,
  };
});
await app.listen({
  host: "127.0.0.1",
  port: Number(process.env.API_PORT || 3001),
});
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, async () => {
    await app.close();
    await pool.end();
    process.exit(0);
  });
