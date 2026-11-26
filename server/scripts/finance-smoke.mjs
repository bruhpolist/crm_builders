// Runs all mutations in a temporary database, preserving the user's local demo.
import { config } from "dotenv";
import { fileURLToPath } from "node:url";
config({ path: new URL("../../.env", import.meta.url), quiet: true });
process.chdir(fileURLToPath(new URL("../", import.meta.url)));
import pg from "pg";
import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
const exec = promisify(execFile),
  admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
const db = "crm_finance_test_" + randomUUID().replaceAll("-", "");
const connection = new URL(process.env.DATABASE_URL);
connection.pathname = "/" + db;
const env = {
  ...process.env,
  DATABASE_URL: connection.toString(),
  API_PORT: "0",
  API_HOST: "127.0.0.1",
};
let server;
let root;
let created = false;
let authCookie = "";
const rawFetch = globalThis.fetch;
const fetch = (url, options = {}) =>
  rawFetch(url, {
    ...options,
    headers: {
      ...options.headers,
      ...(authCookie ? { cookie: authCookie } : {}),
    },
  });
async function call(path, body, method = "POST", status = 200) {
  const response = await fetch(
    root + path,
    body === undefined
      ? {}
      : {
          method,
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const data = await response.json();
  assert.equal(
    response.status,
    status,
    `${method} ${path}: ${JSON.stringify(data)}`,
  );
  return data;
}
try {
  await admin.connect();
  await admin.query(`CREATE DATABASE "${db}"`);
  created = true;
  await exec(process.execPath, ["--import", "tsx", "scripts/migrate.ts"], {
    env,
  });
  await exec(process.execPath, ["--import", "tsx", "scripts/seed.ts"], { env });
  await exec(process.execPath, ["--import", "tsx", "scripts/migrate.ts"], {
    env,
  });
  await exec(process.execPath, ["--import", "tsx", "scripts/seed.ts"], { env });
  server = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
    env,
    stdio: ["ignore", "pipe", "ignore"],
  });
  // Read the OS-assigned port from this child; never send test writes to an existing API.
  root = await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Test API startup timed out")),
      15000,
    );
    let output = "";
    server.stdout.on("data", (chunk) => {
      output = (output + chunk.toString()).slice(-4000);
      const match = output.match(
        /Server listening at (http:\/\/127\.0\.0\.1:\d+)/,
      );
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    server.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    server.once("exit", () => {
      clearTimeout(timer);
      reject(new Error("Test API exited before startup"));
    });
  });
  const login = await fetch(root + "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "admin" }),
  });
  assert.equal(login.status, 200);
  authCookie = login.headers.get("set-cookie").split(";")[0];
  assert.equal((await rawFetch(root + "/api/report")).status, 401);
  const loginAs = async (role) => {
    const r = await rawFetch(root + "/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: role, password: role }),
    });
    assert.equal(r.status, 200);
    return r.headers.get("set-cookie").split(";")[0];
  };
  const logistCookie = await loginAs("logist");
  const logistBase = await (
    await rawFetch(root + "/api/bootstrap", {
      headers: { cookie: logistCookie },
    })
  ).json();
  assert.equal(logistBase.accounts.length, 0);
  assert.ok(logistBase.projects.every((p) => p.budget_minor === null));
  for (const url of [
    "/api/report",
    "/api/cashflow",
    "/api/documents",
    "/api/history",
  ])
    assert.equal(
      (await rawFetch(root + url, { headers: { cookie: logistCookie } }))
        .status,
      403,
    );
  assert.equal(
    (
      await rawFetch(root + "/api/auth/logout", {
        method: "POST",
        headers: { cookie: logistCookie },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await rawFetch(root + "/api/auth/me", {
        headers: { cookie: logistCookie },
      })
    ).status,
    401,
  );
  const financierCookie = await loginAs("financier");
  assert.equal(
    (
      await rawFetch(root + "/api/projects/p1", {
        method: "DELETE",
        headers: { cookie: financierCookie },
      })
    ).status,
    403,
  );
  const base = await call("/api/bootstrap");
  assert.equal(base.projects.length, 4);
  assert.equal(base.accounts.length, 4);
  assert.equal(base.organizations.length, 1);
  assert.ok(base.projects.every((p) => p.organization_id === "o1"));
  assert.ok(base.accounts.every((a) => a.organization_id === "o1"));
  const singleOrgClient = new pg.Client({
    connectionString: connection.toString(),
  });
  await singleOrgClient.connect();
  await assert.rejects(
    singleOrgClient.query(
      "INSERT INTO organizations(id,name) VALUES('other','Other')",
    ),
    (e) => e.code === "23514",
  );
  await singleOrgClient.end();

  const report = () => call("/api/report?project=p1&period=q4");
  const cash = (extra = "") =>
    call("/api/cashflow?organization=o1&period=q4" + extra);
  const initial = await report();
  const initialCash = await cash();
  const plan = {
    name: "Test budget",
    scenario_id: "base",
    organization_id: "o1",
    project_id: "p1",
    report_type: "pnl",
    lines: [
      {
        category_code: "construction",
        planned_on: "2026-11-01",
        amount_minor: 12345,
      },
    ],
  };
  const draft = await call("/api/plans", plan, "POST", 201);
  const registryPlan = (await call("/api/plans")).plans.find(
    (p) => p.id === draft.id,
  );
  assert.equal(
    registryPlan.author,
    "admin",
    "plan author comes from authenticated session",
  );
  assert.ok(Number.isFinite(Date.parse(registryPlan.created_at)));
  await call(
    "/api/plans",
    { ...plan, links: ["javascript:alert(1)"] },
    "POST",
    400,
  );
  await call(
    "/api/plans/" + draft.id,
    { ...plan, links: ["https://example.com/spec"] },
    "PUT",
  );
  assert.deepEqual(
    (await call("/api/plans")).plans.find((p) => p.id === draft.id).links,
    ["https://example.com/spec"],
  );
  const planFile = await call(
    `/api/plans/${draft.id}/files`,
    {
      name: "Смета.txt",
      data: Buffer.from("plan attachment").toString("base64"),
    },
    "POST",
    201,
  );
  assert.equal((await call(`/api/plans/${draft.id}/files`)).files.length, 1);
  assert.equal(
    (await call("/api/plans")).plans.find((p) => p.id === draft.id).documents[0]
      .id,
    planFile.id,
  );
  assert.equal(
    await (await fetch(root + "/api/plan-files/" + planFile.id)).text(),
    "plan attachment",
  );
  assert.equal(
    (
      await rawFetch(root + "/api/plan-files/" + planFile.id, {
        headers: { cookie: financierCookie },
      })
    ).status,
    200,
  );
  const planLogistCookie = await loginAs("logist");
  for (const [path, method] of [
    [`/api/plans/${draft.id}/files`, "GET"],
    [`/api/plans/${draft.id}/files`, "POST"],
    [`/api/plan-files/${planFile.id}`, "GET"],
    [`/api/plan-files/${planFile.id}`, "DELETE"],
  ])
    assert.equal(
      (
        await rawFetch(root + path, {
          method,
          headers: { cookie: planLogistCookie },
        })
      ).status,
      403,
    );
  await call("/api/plan-files/" + planFile.id, {}, "DELETE");
  assert.equal((await call(`/api/plans/${draft.id}/files`)).files.length, 0);

  assert.equal(
    (await report()).totals.revenue.plan,
    initial.totals.revenue.plan,
    "draft excluded",
  );
  await call(
    "/api/plans/" + draft.id,
    { ...plan, lines: [{ ...plan.lines[0], amount_minor: 23456 }] },
    "PUT",
  );
  await call("/api/plans/" + draft.id + "/approve", {});
  assert.equal(
    (await report()).totals.revenue.plan,
    initial.totals.revenue.plan + 23456,
  );
  assert.equal(
    (await report()).totals.revenue.actual,
    initial.totals.revenue.actual,
  );
  await call("/api/plans/" + draft.id, plan, "PUT", 400);
  await call("/api/plans/" + draft.id + "/approve", {}, "POST", 400);
  const alternate = await call(
    "/api/scenarios",
    { name: "Alternative" },
    "POST",
    201,
  );
  const alt = await call(
    "/api/plans",
    { ...plan, scenario_id: alternate.id },
    "POST",
    201,
  );
  await call("/api/plans/" + alt.id + "/approve", {});
  assert.equal(
    (await call("/api/report?project=p1&period=q4&scenario=" + alternate.id))
      .totals.revenue.plan,
    12345,
  );
  const doc = {
    organization_id: "o1",
    project_id: "p1",
    recognition_date: "2026-11-24",
    category_code: "construction",
    counterparty_id: "c1",
    amount_minor: 77777,
    description: "Test accrual",
  };
  await call("/api/documents", doc, "POST", 201);
  assert.equal(
    (await report()).totals.profit.actual,
    initial.totals.profit.actual + 77777,
  );
  assert.equal(
    (await cash()).net,
    initialCash.net,
    "accrual does not change cash",
  );
  await call(
    "/api/documents",
    { ...doc, project_id: "missing-project" },
    "POST",
    400,
  );
  await call("/api/documents", { ...doc, organization_id: "o2" }, "POST", 400);
  await call(
    "/api/documents",
    { ...doc, category_code: "revenue" },
    "POST",
    400,
  );
  await call(
    "/api/documents",
    { ...doc, recognition_date: "2026-02-30" },
    "POST",
    400,
  );
  await call("/api/documents", { ...doc, amount_minor: 1.1 }, "POST", 400);
  const payment = {
    organization_id: "o1",
    project_id: "p1",
    paid_on: "2026-11-24",
    amount_minor: 90000,
    account_id: "o1-main",
    to_account_id: null,
    category_code: "customer",
    counterparty_id: "c1",
    description: "Test payment",
  };
  await call("/api/payments", payment, "POST", 201);
  assert.equal((await cash()).net, initialCash.net + 90000);
  assert.equal(
    (await report()).totals.profit.actual,
    initial.totals.profit.actual + 77777,
    "payment does not change profit",
  );
  const aBefore = await cash("&account=o1-main"),
    bBefore = await cash("&account=o1-reserve");
  await call(
    "/api/payments",
    {
      ...payment,
      project_id: null,
      category_code: null,
      counterparty_id: null,
      to_account_id: "o1-reserve",
      amount_minor: 50000,
    },
    "POST",
    201,
  );
  const after = await cash();
  assert.equal(after.net, initialCash.net + 90000);
  assert.equal(after.closing, initialCash.closing + 90000);
  assert.equal(
    (await cash("&account=o1-main")).closing,
    aBefore.closing - 50000,
  );
  assert.equal(
    (await cash("&account=o1-reserve")).closing,
    bBefore.closing + 50000,
  );
  const projectCash = await cash("&project=p1");
  assert.equal(projectCash.opening, null);
  assert.ok(projectCash.payments.every((p) => !p.to_account_id));
  await call(
    "/api/payments",
    { ...payment, account_id: "missing-account" },
    "POST",
    400,
  );
  await call(
    "/api/payments",
    {
      ...payment,
      project_id: null,
      category_code: null,
      counterparty_id: null,
      to_account_id: "missing-account",
    },
    "POST",
    400,
  );
  await call(
    "/api/payments",
    {
      ...payment,
      project_id: null,
      category_code: null,
      counterparty_id: null,
      to_account_id: "o1-main",
    },
    "POST",
    400,
  );
  const cp = await call(
    "/api/counterparties",
    { name: "Test supplier" },
    "POST",
    201,
  );
  assert.ok(cp.id);
  const newProject = await call(
    "/api/projects",
    {
      organization_id: "o1",
      id_code: "TEST",
      name: "Test project",
      location: "Минск",
      status: "planned",
      starts_on: "2026-01-01",
      ends_on: "2027-01-01",
    },
    "POST",
    201,
  );
  await call(
    "/api/projects/" + newProject.id,
    {
      name: "Updated",
      customer: "Тестовый заказчик",
      responsible: "Ответственный",
      description: "Описание",
      budget_minor: 1234500,
      location: "Минск",
      status: "paused",
      starts_on: "2026-01-01",
      ends_on: "2027-01-01",
    },
    "PATCH",
  );
  const savedProject = (await call("/api/bootstrap")).projects.find(
    (p) => p.id === newProject.id,
  );
  assert.equal(savedProject.status, "paused");
  assert.equal(savedProject.customer, "Тестовый заказчик");
  assert.equal(savedProject.budget_minor, 1234500);
  await call(
    `/api/projects/${newProject.id}/archive`,
    { archived: true },
    "PATCH",
  );
  assert.equal(
    (await call("/api/bootstrap")).projects.find((p) => p.id === newProject.id)
      .archived,
    true,
  );
  await call(
    `/api/projects/${newProject.id}/archive`,
    { archived: false },
    "PATCH",
  );
  const attachment = await call(
    `/api/projects/${newProject.id}/files`,
    {
      name: "Тестовый договор.txt",
      data: Buffer.from("contract test").toString("base64"),
    },
    "POST",
    201,
  );
  assert.equal(
    (await call(`/api/projects/${newProject.id}/files`)).files.length,
    1,
  );
  assert.equal(
    await (await fetch(root + "/api/project-files/" + attachment.id)).text(),
    "contract test",
  );
  assert.equal(
    (
      await fetch(root + "/api/project-files/" + attachment.id, {
        method: "DELETE",
      })
    ).status,
    200,
  );
  assert.equal(
    (await fetch(root + "/api/projects/" + newProject.id, { method: "DELETE" }))
      .status,
    200,
  );
  assert.equal(
    (await fetch(root + "/api/projects/p1", { method: "DELETE" })).status,
    400,
  );
  const dateScope = "from=2026-02-10&to=2026-03-15";
  const scopedDocuments = await call("/api/documents?" + dateScope);
  assert.ok(
    scopedDocuments.entries.every(
      (e) =>
        e.recognition_date >= "2026-02-10" &&
        e.recognition_date <= "2026-03-15",
    ),
  );
  const scopedReport = await call("/api/report?" + dateScope);
  assert.equal(
    scopedReport.totals.profit.actual,
    scopedDocuments.entries.reduce(
      (s, e) =>
        s +
        e.amount_minor *
          (base.categories.find((c) => c.code === e.category_code).direction ===
          "income"
            ? 1
            : -1),
      0,
    ),
  );
  const scopedCash = await call("/api/cashflow?" + dateScope);
  assert.equal(scopedCash.closing, scopedCash.opening + scopedCash.net);
  assert.ok(
    scopedCash.payments.every(
      (p) => p.paid_on >= "2026-02-10" && p.paid_on <= "2026-03-15",
    ),
  );
  await call(
    "/api/report?from=2026-03-15&to=2026-02-10",
    undefined,
    "GET",
    400,
  );
  const cashPlan = await call(
    "/api/plans",
    {
      ...plan,
      report_type: "cashflow",
      lines: [
        {
          category_code: "customer",
          planned_on: "2026-11-10",
          amount_minor: 777,
        },
      ],
    },
    "POST",
    201,
  );
  const cashPlanBefore = (await cash()).rows.find((r) => r.id === "net").total
    .plan;
  await call("/api/plans/" + cashPlan.id + "/approve", {});
  assert.equal(
    (await cash()).rows.find((r) => r.id === "net").total.plan,
    cashPlanBefore + 777,
  );
  assert.equal(
    (await report()).totals.revenue.plan,
    initial.totals.revenue.plan + 23456,
    "cash plan independent from P&L",
  );
  for (const period of ["year", "q1", "q2", "q3", "q4"]) {
    const r = await call("/api/cashflow?period=" + period);
    assert.equal(
      r.closing,
      r.opening + r.net + r.rows.find((r) => r.id === "transfers").total.actual,
    );
    const accounts = await Promise.all(
      base.accounts.map((a) =>
        call("/api/cashflow?period=" + period + "&account=" + a.id),
      ),
    );
    assert.equal(
      accounts.reduce((s, a) => s + a.closing, 0),
      r.closing,
    );
  }
  const beforeVat = (await call("/api/report?project=p1")).rows.find(
    (r) => r.id === "vat_output",
  ).total.actual;
  assert.ok(beforeVat > 0);
  const vatDoc = await call(
    "/api/documents",
    {
      organization_id: "o1",
      project_id: "p1",
      category_code: "construction",
      counterparty_id: "c1",
      recognition_date: "2026-11-15",
      amount_minor: 12000,
      amount_basis: "gross",
      vat_rate_bps: 2000,
      description: "VAT test",
    },
    "POST",
    201,
  );
  const documentsWithVat = await call("/api/documents?project=p1");
  const savedVat = documentsWithVat.entries.find((e) => e.id === vatDoc.id);
  assert.equal(savedVat.amount_minor, 10000);
  assert.equal(savedVat.vat_minor, 2000);
  const withVat = await call("/api/report?project=p1");
  assert.equal(
    withVat.rows.find((r) => r.id === "vat_output").total.actual,
    beforeVat + 2000,
  );
  const registryDoc = await call(
    "/api/documents",
    {
      organization_id: "o1",
      project_id: "p1",
      category_code: "construction",
      counterparty_id: "c1",
      recognition_date: "2026-11-15",
      document_date: "2026-11-12",
      quantity: 2.5,
      nomenclature: "Монтажные работы",
      note: "Примечание реестра",
      amount_minor: 12000,
      amount_basis: "gross",
      vat_rate_bps: 2000,
      description: "Registry lifecycle test",
    },
    "POST",
    201,
  );
  const registryBefore = await call("/api/report?project=p1&period=q4");
  const cashBeforeDelete = await call("/api/cashflow?project=p1&period=q4");
  const registryEntry = (
    await call("/api/documents?project=p1&period=q4")
  ).entries.find((e) => e.id === registryDoc.id);
  assert.equal(registryEntry.document_date, "2026-11-12");
  assert.equal(registryEntry.quantity, 2.5);
  assert.equal(registryEntry.nomenclature, "Монтажные работы");
  assert.equal(registryEntry.note, "Примечание реестра");
  assert.ok(registryEntry.updated_at);
  const testLogistCookie = await loginAs("logist");
  assert.equal(
    (
      await rawFetch(root + "/api/documents?deleted=true", {
        headers: { cookie: testLogistCookie },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await rawFetch(root + "/api/documents/" + registryDoc.id, {
        method: "DELETE",
        headers: { cookie: testLogistCookie },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await rawFetch(root + "/api/documents/" + registryDoc.id, {
        method: "DELETE",
        headers: { cookie: financierCookie },
      })
    ).status,
    200,
  );
  await call("/api/documents/" + registryDoc.id, {}, "DELETE", 404);
  assert.ok(
    !(await call("/api/documents?project=p1&period=q4")).entries.some(
      (e) => e.id === registryDoc.id,
    ),
  );
  assert.ok(
    !(await call("/api/documents?deleted=true&project=p2")).entries.some(
      (e) => e.id === registryDoc.id,
    ),
  );
  const deletedEntry = (
    await call("/api/documents?deleted=true&project=p1&period=q4")
  ).entries.find((e) => e.id === registryDoc.id);
  assert.ok(deletedEntry.deleted_at);
  assert.equal(deletedEntry.deleted_by, "financier");
  assert.equal(deletedEntry.quantity, 2.5);
  const registryAfter = await call("/api/report?project=p1&period=q4");
  assert.equal(
    registryBefore.totals.profit.actual - registryAfter.totals.profit.actual,
    10000,
  );
  assert.equal(
    registryBefore.rows.find((r) => r.id === "vat_output").total.actual -
      registryAfter.rows.find((r) => r.id === "vat_output").total.actual,
    2000,
  );
  assert.ok(
    !(
      await call("/api/entries?project=p1&period=q4&codes=construction")
    ).entries.some((e) => e.id === registryDoc.id),
  );
  assert.deepEqual(
    await call("/api/cashflow?project=p1&period=q4"),
    cashBeforeDelete,
  );
  assert.equal(
    (
      await rawFetch(root + "/api/documents/" + registryDoc.id + "/restore", {
        method: "POST",
        headers: {
          cookie: testLogistCookie,
          "content-type": "application/json",
        },
        body: "{}",
      })
    ).status,
    403,
  );
  await call("/api/documents/" + registryDoc.id + "/restore", {});
  await call("/api/documents/" + registryDoc.id + "/restore", {}, "POST", 404);
  assert.equal(
    (await call("/api/report?project=p1&period=q4")).totals.profit.actual,
    registryBefore.totals.profit.actual,
  );
  assert.ok(
    !(
      await call("/api/documents?deleted=true&project=p1&period=q4")
    ).entries.some((e) => e.id === registryDoc.id),
  );
  assert.equal(
    (
      await rawFetch(
        root +
          "/api/documents/" +
          (await call("/api/plans")).plans.find((p) => p.report_type === "pnl")
            .lines[0].id,
        { method: "DELETE", headers: { cookie: authCookie } },
      )
    ).status,
    404,
  );
  const openingBefore = await call("/api/cashflow");
  assert.equal(openingBefore.planOpening, 50000000);
  assert.ok(Number.isFinite(openingBefore.planClosing));
  await call("/api/cash-opening", {
    scenario: "base",
    openings: [{ account_id: "o1-main", opening_minor: 21000000 }],
  });
  const openingAfter = await call("/api/cashflow");
  assert.equal(openingAfter.planOpening - openingBefore.planOpening, 1000000);
  assert.equal(openingAfter.planClosing - openingBefore.planClosing, 1000000);
  assert.equal(openingAfter.opening, openingBefore.opening);
  const originalCash = await call("/api/cashflow");
  await exec(process.execPath, ["--import", "tsx", "scripts/seed-history.ts"], {
    env,
  });
  await exec(process.execPath, ["--import", "tsx", "scripts/seed-history.ts"], {
    env,
  });
  const afterHistory = await call("/api/cashflow");
  assert.equal(afterHistory.opening, originalCash.opening);
  assert.equal(afterHistory.closing, originalCash.closing);
  const history = await call("/api/history");
  assert.ok(history.count > 100);
  assert.ok(history.months.some((m) => m.net !== 0));
  const beforeMergedTransfer = await call("/api/cashflow");
  await call(
    "/api/payments",
    {
      organization_id: "o1",
      project_id: null,
      paid_on: "2026-11-10",
      amount_minor: 1234,
      account_id: "o1-main",
      to_account_id: "o2-main",
      category_code: null,
      counterparty_id: null,
      description: "Transfer between retained accounts",
    },
    "POST",
    201,
  );
  const afterMergedTransfer = await call("/api/cashflow");
  assert.equal(afterMergedTransfer.net, beforeMergedTransfer.net);
  assert.equal(afterMergedTransfer.closing, beforeMergedTransfer.closing);
  console.log(
    "Finance smoke passed: fresh migrations and seed twice; plans, approval, scenario isolation, document/payment independence, account transfers, all periods, writes and validation.",
  );
} finally {
  if (server && server.exitCode === null && server.signalCode === null) {
    const exited = new Promise((r) => server.once("exit", r));
    server.kill("SIGTERM");
    await exited;
  }
  if (created)
    await admin
      .query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`)
      .catch(() => {});
  await admin.end();
}
