import assert from "node:assert/strict";
const root = "http://127.0.0.1:3001";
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
async function get(path) {
  const r = await fetch(root + path);
  assert.equal(r.status, 200, path);
  return r.json();
}
const login = await fetch(root + "/api/auth/login", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ username: "admin", password: "admin" }),
});
assert.equal(login.status, 200);
authCookie = login.headers.get("set-cookie").split(";")[0];
const bootstrap = await get("/api/bootstrap");
assert.ok(bootstrap.projects.length >= 4);
for (const period of ["year", "q1", "q2", "q3", "q4"]) {
  const r = await get(`/api/report?period=${period}`);
  assert.equal(
    r.projectSummary.reduce((s, p) => s + p.profit.actual, 0),
    r.totals.profit.actual,
  );
  assert.equal(
    r.projectSummary.reduce((s, p) => s + p.revenue.actual, 0),
    r.totals.revenue.actual,
  );
  const net = r.rows.find((x) => x.id === "net");
  const docs = await get(
    `/api/entries?period=${period}&codes=${net.categoryCodes.join(",")}`,
  );
  const signed = docs.entries.reduce(
    (s, e) =>
      s +
      e.amount_minor *
        (bootstrap.categories.find((c) => c.code === e.category_code)
          .direction === "income"
          ? 1
          : -1),
    0,
  );
  assert.equal(signed, r.totals.profit.actual);
}
assert.equal(bootstrap.organizations.length, 1);
assert.ok(bootstrap.projects.every((p) => p.organization_id === "o1"));
assert.ok(bootstrap.accounts.every((a) => a.organization_id === "o1"));
const org = await get("/api/report?organization=o1");
assert.ok(org.projectSummary.every((p) => p.project.organization_id === "o1"));
assert.equal(
  org.projectSummary.length,
  bootstrap.projects.filter((p) => p.organization_id === "o1").length,
);
const project = await get("/api/report?project=p2");
assert.equal(project.projectSummary.length, 1);
assert.equal(project.projectSummary[0].project.id, "p2");
const empty = await get(
  "/api/report?organization=missing-organization&project=p3",
);
assert.equal(empty.entriesCount, 0);
assert.equal(empty.rows.find((r) => r.id === "net_margin").total.actual, null);
const bad = await fetch(root + "/api/report?period=invalid");
assert.equal(bad.status, 400);
console.log(
  "API smoke passed: all periods, project reconciliation, document totals, organization/project filters, empty scope, input validation.",
);
