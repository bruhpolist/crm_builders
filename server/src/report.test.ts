import test from "node:test";
import assert from "node:assert/strict";
import { buildReport } from "./report";
import type { Entry, Category, Project } from "../../shared/types";
const codes = [
  "revenue",
  "construction",
  "services",
  "direct",
  "materials",
  "subcontract",
  "rental",
  "fuel",
  "delivery",
  "labor",
  "indirect",
  "admin",
  "taxes",
  "depreciation",
  "interest",
  "other_income",
  "other_expense",
  "income_tax",
];
const categories: Category[] = codes.map((code, i) => ({
  code,
  name: code,
  parent_code: ["construction", "services"].includes(code)
    ? "revenue"
    : ["materials", "subcontract", "rental", "fuel", "delivery"].includes(code)
      ? "direct"
      : null,
  report_type: "pnl",
  direction: ["revenue", "construction", "services", "other_income"].includes(
    code,
  )
    ? "income"
    : "expense",
  sort_order: i,
}));
const project: Project = {
  id: "p",
  organization_id: "o",
  id_code: "P",
  name: "Project",
  location: "Test",
  status: "active",
  starts_on: "2026-01-01",
  ends_on: "2026-12-31",
};
function entry(
  code: string,
  amount: number,
  month = "01",
  kind: "actual" | "plan" = "actual",
): Entry {
  return {
    id: code + month + kind,
    organization_id: "o",
    project_id: "p",
    category_code: code,
    scenario_id: kind === "plan" ? "base" : null,
    counterparty_id: null,
    recognition_date: `2026-${month}-15`,
    amount_minor: amount,
    kind,
    description: "Test",
    currency: "BYN",
    source: "synthetic",
  };
}
test("net profit reconciles signed documents and project summary", () => {
  const r = buildReport(
    [
      entry("construction", 100000),
      entry("materials", 30000),
      entry("labor", 20000),
      entry("other_income", 5000),
      entry("income_tax", 1000),
    ],
    categories,
    [project],
    "year",
  );
  assert.equal(r.totals.profit.actual, 54000);
  assert.equal(r.projectSummary[0].profit.actual, r.totals.profit.actual);
  assert.equal(r.rows.find((x) => x.id === "gross")!.total.actual, 50000);
});
test("ratio total is weighted, never the sum or mean of month percentages", () => {
  const r = buildReport(
    [
      entry("construction", 10000),
      entry("materials", 9000),
      entry("construction", 90000, "02"),
      entry("materials", 45000, "02"),
    ],
    categories,
    [project],
    "q1",
  );
  assert.equal(r.rows.find((x) => x.id === "gross_margin")!.total.actual, 46);
});
test("quarter cumulative profit includes opening months", () => {
  const r = buildReport(
    [
      entry("construction", 10000),
      entry("construction", 5000, "10"),
      entry("materials", 1000, "11"),
    ],
    categories,
    [project],
    "q4",
  );
  assert.equal(r.totals.profit.actual, 4000);
  assert.equal(r.rows.find((x) => x.id === "accumulated")!.total.actual, 14000);
});
test("no revenue produces no numeric margin; plan and actual remain independent", () => {
  const r = buildReport(
    [entry("construction", 20000, "01", "plan")],
    categories,
    [project],
    "q1",
  );
  assert.ok(
    Number.isNaN(r.rows.find((x) => x.id === "net_margin")!.total.actual),
  );
  assert.equal(r.totals.revenue.actual, 0);
  assert.equal(r.totals.revenue.plan, 20000);
});

test("soft-deleted actual documents do not affect report totals or percentages", () => {
  const active = entry("construction", 10000, "01"),
    deleted = {
      ...entry("construction", 50000, "01"),
      deleted_at: "2026-01-20T00:00:00Z",
    };
  assert.deepEqual(
    buildReport([active, deleted], categories, [project], "q1"),
    buildReport([active], categories, [project], "q1"),
  );
});
