import { authConfig, roles } from "./auth-config";
import type { FastifyInstance } from "fastify";
import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { z } from "zod";
import { pool } from "./db";
export type AuthUser = {
  id: string;
  username: string;
  role: "admin" | "logist" | "financier";
};
declare module "fastify" {
  interface FastifyRequest {
    user: AuthUser | null;
  }
}
export const hashPassword = (password: string) => {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + scryptSync(password, salt, 64).toString("hex");
};
export function verifyPassword(password: string, hash: string) {
  const [salt, value] = hash.split(":");
  if (!salt || !value) return false;
  const actual = scryptSync(password, salt, 64);
  const expected = Buffer.from(value, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const cookie = (req: { headers: { cookie?: string } }) =>
  req.headers.cookie
    ?.split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith("crm_session="))
    ?.slice(12);
export function canAccess(
  role: AuthUser["role"],
  method: string,
  path: string,
) {
  if (role === "admin") return true;
  if (path.startsWith("/api/auth/")) return true;
  if (role === "logist")
    return (
      (method === "GET" && path === "/api/bootstrap") ||
      (/^\/api\/projects\/[^/]+\/files$/.test(path) &&
        ["GET", "POST"].includes(method)) ||
      (/^\/api\/project-files\/[^/]+$/.test(path) &&
        ["GET", "DELETE"].includes(method)) ||
      (path === "/api/projects" && method === "POST") ||
      (/^\/api\/projects\/[^/]+(?:\/archive)?$/.test(path) &&
        method === "PATCH")
    );
  return !(method === "DELETE" && /^\/api\/projects\/[^/]+$/.test(path));
}
export async function authRoutes(app: FastifyInstance) {
  const config = authConfig();
  for (const role of roles) {
    const password = config.passwords[role];
    const existing = (
      await pool.query(
        "SELECT id,password_hash FROM app_users WHERE username=$1",
        [role],
      )
    ).rows[0];
    if (!existing)
      await pool.query(
        "INSERT INTO app_users(id,username,password_hash,role) VALUES($1,$1,$2,$1)",
        [role, hashPassword(password)],
      );
    else if (
      config.production &&
      !verifyPassword(password, existing.password_hash)
    ) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(
          "UPDATE app_users SET password_hash=$2 WHERE id=$1",
          [existing.id, hashPassword(password)],
        );
        await client.query("DELETE FROM app_sessions WHERE user_id=$1", [
          existing.id,
        ]);
        await client.query("COMMIT");
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    }
  }
  app.decorateRequest("user", null);
  const attempts = new Map<string, { count: number; until: number }>();
  app.addHook("onRequest", async (req, reply) => {
    const path = req.url.split("?")[0];
    if (!path.startsWith("/api/")) return;
    if (
      !["GET", "HEAD"].includes(req.method) &&
      req.headers.origin &&
      !(
        config.production
          ? [config.origin]
          : [
              "http://127.0.0.1:5173",
              "http://127.0.0.1:3001",
              "http://localhost:5173",
              "http://localhost:3001",
            ]
      ).includes(req.headers.origin)
    )
      return reply
        .code(403)
        .send({ error: "Запрос с этого адреса не разрешён." });
    if (path === "/api/health" || path === "/api/auth/login") return;
    const token = cookie(req);
    if (token) {
      const result = await pool.query(
        "SELECT u.id,u.username,u.role FROM app_sessions s JOIN app_users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()",
        [digest(token)],
      );
      req.user = result.rows[0] || null;
    }
    if (!req.user) return reply.code(401).send({ error: "Войдите в CRM." });
    if (!canAccess(req.user.role, req.method, path))
      return reply
        .code(403)
        .send({ error: "У этой роли нет доступа к разделу или действию." });
  });
  app.post("/api/auth/login", async (req, reply) => {
    const { username, password } = z
      .object({
        username: z.string().trim().min(1).max(80),
        password: z.string().min(1).max(200),
      })
      .strict()
      .parse(req.body);
    const now = Date.now(),
      key = req.ip + ":" + username;
    let attempt = attempts.get(key);
    if (attempt && attempt.until > now && attempt.count >= 10)
      return reply
        .code(429)
        .send({ error: "Слишком много попыток. Повторите через 10 минут." });
    if (!attempt || attempt.until <= now)
      attempt = { count: 0, until: now + 600000 };
    if (attempts.size > 1000) attempts.clear();
    attempts.set(key, attempt);
    const user = (
      await pool.query("SELECT * FROM app_users WHERE username=$1", [username])
    ).rows[0];
    const valid = verifyPassword(
      password,
      user?.password_hash || "0000000000000000:" + "0".repeat(128),
    );
    if (!user || !valid) {
      attempt.count++;
      return reply.code(401).send({ error: "Неверный логин или пароль." });
    }
    attempts.delete(key);
    await pool.query("DELETE FROM app_sessions WHERE expires_at<=now()");
    const token = randomBytes(32).toString("hex");
    await pool.query(
      "INSERT INTO app_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '8 hours')",
      [digest(token), user.id],
    );
    reply.header(
      "Set-Cookie",
      `crm_session=${token}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=28800${config.production ? "; Secure" : ""}`,
    );
    return { user: { id: user.id, username: user.username, role: user.role } };
  });
  app.get("/api/auth/me", async (req) => ({ user: req.user }));
  app.post("/api/auth/logout", async (req, reply) => {
    const token = cookie(req);
    if (token)
      await pool.query("DELETE FROM app_sessions WHERE token_hash=$1", [
        digest(token),
      ]);
    reply.header(
      "Set-Cookie",
      `crm_session=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0${config.production ? "; Secure" : ""}`,
    );
    return { ok: true };
  });
}
