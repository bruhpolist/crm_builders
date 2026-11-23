import assert from "node:assert/strict";
const root = "http://127.0.0.1:3001";
async function get(path) {
  const r = await fetch(root + path);
  assert.equal(r.status, 200, path);
  return r.json();
}
const bootstrap = await get("/api/bootstrap");
assert.equal(bootstrap.projects.length, 4);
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
const org = await get("/api/report?organization=o2");
assert.ok(org.projectSummary.every((p) => p.project.organization_id === "o2"));
assert.equal(org.projectSummary.length, 2);
const project = await get("/api/report?project=p2");
assert.equal(project.projectSummary.length, 1);
assert.equal(project.projectSummary[0].project.id, "p2");
const empty = await get("/api/report?organization=o1&project=p3");
assert.equal(empty.entriesCount, 0);
assert.equal(empty.rows.find((r) => r.id === "net_margin").total.actual, null);
const bad = await fetch(root + "/api/report?period=invalid");
assert.equal(bad.status, 400);
console.log(
  "API smoke passed: all periods, project reconciliation, document totals, organization/project filters, empty scope, input validation.",
);
