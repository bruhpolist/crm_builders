import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { pool } from "./db";
export async function cashOpeningRoutes(app: FastifyInstance) {
  app.get("/api/cash-opening", async (req) => {
    const { scenario } = z
      .object({ scenario: z.string().min(1).max(80) })
      .strict()
      .parse(req.query);
    return {
      openings: (
        await pool.query(
          "SELECT account_id,opening_minor FROM cash_opening_plans WHERE scenario_id=$1",
          [scenario],
        )
      ).rows.map((r) => ({ ...r, opening_minor: Number(r.opening_minor) })),
    };
  });
  app.post("/api/cash-opening", async (req, reply) => {
    const v = z
      .object({
        scenario: z.string().min(1).max(80),
        openings: z
          .array(
            z
              .object({
                account_id: z.string().min(1).max(80),
                opening_minor: z
                  .number()
                  .int()
                  .min(-1000000000000)
                  .max(1000000000000)
                  .nullable(),
              })
              .strict(),
          )
          .min(1)
          .max(100),
      })
      .strict()
      .parse(req.body);
    if (new Set(v.openings.map((r) => r.account_id)).size !== v.openings.length)
      return reply.code(400).send({ error: "Счета не должны повторяться." });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const row of v.openings) {
        if (row.opening_minor === null)
          await client.query(
            "DELETE FROM cash_opening_plans WHERE scenario_id=$1 AND account_id=$2",
            [v.scenario, row.account_id],
          );
        else
          await client.query(
            "INSERT INTO cash_opening_plans(scenario_id,account_id,opening_minor) VALUES($1,$2,$3) ON CONFLICT(scenario_id,account_id) DO UPDATE SET opening_minor=excluded.opening_minor",
            [v.scenario, row.account_id, row.opening_minor],
          );
      }
      await client.query("COMMIT");
      return { ok: true };
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  });
}
