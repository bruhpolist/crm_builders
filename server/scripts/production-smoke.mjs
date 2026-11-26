// All writes are isolated in a temporary database. Build the client first.
import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { randomUUID, randomBytes } from "node:crypto";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import assert from "node:assert/strict";
config({ path: new URL("../../.env", import.meta.url), quiet: true });
process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const exec = promisify(execFile),
  admin = new pg.Client({ connectionString: process.env.DATABASE_URL }),
  db = "crm_prod_test_" + randomUUID().replaceAll("-", ""),
  connection = new URL(process.env.DATABASE_URL);
connection.pathname = "/" + db;
const secret = randomBytes(24).toString("base64url"),
  origin = "https://production-test.example.com";
const env = {
  ...process.env,
  DATABASE_URL: connection.toString(),
  NODE_ENV: "production",
  APP_ORIGIN: origin,
  ADMIN_PASSWORD: secret,
  LOGIST_PASSWORD: secret,
  FINANCIER_PASSWORD: secret,
  PORT: "0",
  API_HOST: "127.0.0.1",
  SERVE_CLIENT: "true",
  ASSISTANT_ENABLED: "false",
};
let server,
  created = false;
try {
  await admin.connect();
  await admin.query(`CREATE DATABASE "${db}"`);
  created = true;
  await exec(process.execPath, ["--import", "tsx", "scripts/migrate.ts"], {
    env,
  });
  await exec(process.execPath, ["--import", "tsx", "scripts/seed.ts"], { env });
  server = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const root = await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(Error("Production startup timeout")),
      15000,
    );
    let out = "";
    server.stdout.on("data", (chunk) => {
      out += chunk;
      const match = out.match(
        /Server listening at (http:\/\/127\.0\.0\.1:\d+)/,
      );
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    server.once("exit", () => {
      clearTimeout(timer);
      reject(Error("Production server exited"));
    });
  });
  const login = (password, requestOrigin = origin) =>
    fetch(root + "/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", origin: requestOrigin },
      body: JSON.stringify({ username: "admin", password }),
    });
  assert.equal((await fetch(root + "/")).status, 200);
  assert.equal((await fetch(root + "/api/bootstrap")).status, 401);
  assert.equal((await login("admin")).status, 401);
  assert.equal(
    (await login(secret, "https://foreign.example.com")).status,
    403,
  );
  const response = await login(secret);
  assert.equal(response.status, 200);
  assert.ok(response.headers.get("set-cookie").includes("; Secure"));
  const cookie = response.headers.get("set-cookie").split(";")[0];
  const bootstrap = await (
    await fetch(root + "/api/bootstrap", { headers: { cookie } })
  ).json();
  assert.equal(bootstrap.organizations.length, 1);
  assert.equal(bootstrap.assistantEnabled, false);
  assert.equal(
    (await fetch(root + "/api/not-a-route", { headers: { cookie } })).status,
    404,
  );
  assert.equal(
    (
      await fetch(root + "/api/assistant", {
        method: "POST",
        headers: { cookie, origin, "content-type": "application/json" },
        body: "{}",
      })
    ).status,
    503,
  );
  const html = await (await fetch(root + "/")).text();
  const asset = html.match(/src="(\/assets\/[^\"]+\.js)"/)[1];
  assert.equal((await fetch(root + asset)).status, 200);
  console.log(
    "Production smoke passed: static client, protected API, strong login, secure cookie, origin checks and disabled AI.",
  );
} finally {
  if (server && server.exitCode === null) {
    const exited = new Promise((resolve) => server.once("exit", resolve));
    server.kill("SIGTERM");
    await exited;
  }
  if (created)
    await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);
  await admin.end();
}
