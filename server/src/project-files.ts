import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { pool } from "./db";
const folder =
  process.env.UPLOAD_DIR ||
  new URL("../../.local/project-files/", import.meta.url).pathname;
const key = (params: unknown) =>
  z.object({ id: z.string().min(1).max(80) }).parse(params).id;
export async function projectRoutes(app: FastifyInstance) {
  app.patch("/api/projects/:id/archive", async (req, reply) => {
    const id = key(req.params);
    const { archived } = z
      .object({ archived: z.boolean() })
      .strict()
      .parse(req.body);
    const r = await pool.query(
      "UPDATE projects SET archived=$2 WHERE id=$1 RETURNING id",
      [id, archived],
    );
    if (!r.rowCount)
      return reply.code(404).send({ error: "Проект не найден." });
    return { id };
  });
  app.delete("/api/projects/:id", async (req, reply) => {
    const id = key(req.params);
    const files = await pool.query(
      "SELECT id FROM project_files WHERE project_id=$1",
      [id],
    );
    const r = await pool.query(
      "DELETE FROM projects WHERE id=$1 RETURNING id",
      [id],
    );
    if (!r.rowCount)
      return reply.code(404).send({ error: "Проект не найден." });
    await Promise.all(
      files.rows.map((f) => unlink(join(folder, f.id)).catch(() => {})),
    );
    return { id };
  });
  for (const [entity, table, foreignKey, fileRoute] of [
    ["projects", "project_files", "project_id", "project-files"],
    ["plans", "plan_files", "plan_id", "plan-files"],
  ] as const) {
    app.get(`/api/${entity}/:id/files`, async (req) => ({
      files: (
        await pool.query(
          `SELECT id,name,size,created_at FROM ${table} WHERE ${foreignKey}=$1 ORDER BY created_at DESC`,
          [key(req.params)],
        )
      ).rows,
    }));
    app.post(
      `/api/${entity}/:id/files`,
      { bodyLimit: 7500000 },
      async (req, reply) => {
        const project = key(req.params);
        const body = z
          .object({
            name: z.string().min(1).max(240),
            data: z
              .string()
              .min(4)
              .max(7000000)
              .regex(/^[A-Za-z0-9+/]*={0,2}$/),
          })
          .strict()
          .parse(req.body);
        const bytes = Buffer.from(body.data, "base64");
        if (bytes.length === 0 || bytes.length > 5242880)
          return reply
            .code(400)
            .send({ error: "Файл должен быть от 1 байта до 5 МБ." });
        if (
          !(await pool.query(`SELECT 1 FROM ${entity} WHERE id=$1`, [project]))
            .rowCount
        )
          return reply.code(404).send({ error: "Проект или план не найден." });
        const id = randomUUID();
        await mkdir(folder, { recursive: true });
        await writeFile(join(folder, id), bytes, { flag: "wx", mode: 0o600 });
        try {
          await pool.query(
            `INSERT INTO ${table}(id,${foreignKey},name,size) VALUES($1,$2,$3,$4)`,
            [id, project, body.name, bytes.length],
          );
        } catch (e) {
          await unlink(join(folder, id));
          throw e;
        }
        return reply.code(201).send({ id });
      },
    );
    app.get(`/api/${fileRoute}/:id`, async (req, reply) => {
      const id = key(req.params);
      const r = await pool.query(`SELECT name FROM ${table} WHERE id=$1`, [id]);
      if (!r.rowCount)
        return reply.code(404).send({ error: "Файл не найден." });
      return reply
        .type("application/octet-stream")
        .header("X-Content-Type-Options", "nosniff")
        .header(
          "Content-Disposition",
          "attachment; filename*=UTF-8''" + encodeURIComponent(r.rows[0].name),
        )
        .send(await readFile(join(folder, id)));
    });
    app.delete(`/api/${fileRoute}/:id`, async (req, reply) => {
      const id = key(req.params);
      const r = await pool.query(
        `DELETE FROM ${table} WHERE id=$1 RETURNING id`,
        [id],
      );
      if (!r.rowCount)
        return reply.code(404).send({ error: "Файл не найден." });
      await unlink(join(folder, id)).catch(() => {});
      return { id };
    });
  }
}
