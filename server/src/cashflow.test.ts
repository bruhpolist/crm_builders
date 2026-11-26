import test from "node:test";
import assert from "node:assert/strict";
import { buildCashReport } from "./cashflow";
import { planSchema } from "./finance";
import type {
  BankAccount,
  CashCategory,
  Payment,
  PlanLine,
} from "../../shared/types";
const accounts: BankAccount[] = [
  {
    id: "a",
    organization_id: "o",
    name: "A",
    currency: "BYN",
    opening_on: "2026-01-01",
    opening_minor: 10000,
  },
  {
    id: "b",
    organization_id: "o",
    name: "B",
    currency: "BYN",
    opening_on: "2026-01-01",
    opening_minor: 2000,
  },
];
const categories: CashCategory[] = [
  { code: "in", name: "In", direction: "income", activity: "operating" },
  { code: "out", name: "Out", direction: "expense", activity: "operating" },
];
const payment = (
  id: string,
  date: string,
  amount: number,
  category = "in",
): Payment => ({
  id,
  organization_id: "o",
  project_id: "p",
  paid_on: date,
  amount_minor: amount,
  direction: category === "in" ? "income" : "expense",
  account_id: "a",
  to_account_id: null,
  category_code: category,
  counterparty_id: null,
  description: "Test",
});
const transfer: Payment = {
  ...payment("t", "2026-04-10", 3000),
  direction: "expense",
  project_id: null,
  category_code: null,
  to_account_id: "b",
};
const payments = [
  payment("opening", "2026-02-01", 5000),
  payment("in", "2026-04-01", 4000),
  payment("out", "2026-04-02", 1000, "out"),
  transfer,
];
const lines: PlanLine[] = [
  { category_code: "in", planned_on: "2026-04-01", amount_minor: 8000 },
];
test("quarter balance includes earlier payments; monthly and total balances reconcile", () => {
  const r = buildCashReport(payments, accounts, categories, lines, "q2");
  assert.equal(r.opening, 17000);
  assert.equal(r.net, 3000);
  assert.equal(r.closing, 20000);
  assert.equal(r.rows.find((r) => r.id === "closing")!.total.actual, 20000);
  assert.equal(r.rows.find((r) => r.id === "opening")!.values[1].actual, 20000);
  assert.equal(r.rows.find((r) => r.id === "net")!.total.plan, 8000);
  assert.equal(r.rows.find((r) => r.id === "operating")!.total.actual, 3000);
});
test("internal transfers cancel for all accounts and affect each account once", () => {
  const all = buildCashReport(payments, accounts, categories, lines, "q2");
  const a = buildCashReport(
    payments,
    accounts,
    categories,
    lines,
    "q2",
    "all",
    "a",
  );
  const b = buildCashReport(
    payments,
    accounts,
    categories,
    lines,
    "q2",
    "all",
    "b",
  );
  assert.equal(all.rows.find((r) => r.id === "transfers")!.total.actual, 0);
  assert.equal(a.closing, 15000);
  assert.equal(b.closing, 5000);
  assert.equal(a.closing! + b.closing!, all.closing);
  assert.equal(a.rows.find((r) => r.id === "transfers")!.total.actual, -3000);
  assert.equal(b.rows.find((r) => r.id === "transfers")!.total.actual, 3000);
  assert.equal(b.inflow, 0);
  assert.equal(b.outflow, 0);
  assert.equal(a.rows.find((r) => r.id === "net")!.total.plan, 0);
});
test("project view excludes transfers and never invents a project bank balance", () => {
  const r = buildCashReport(payments, accounts, categories, lines, "q2", "p");
  assert.equal(r.opening, null);
  assert.equal(r.closing, null);
  assert.equal(r.net, 3000);
  assert.equal(r.payments.length, 2);
  assert.ok(!r.rows.some((r) => r.id === "closing"));
});
test("empty scope returns zeros; expense direction stays negative", () => {
  const empty = buildCashReport([], [], categories, [], "q4");
  assert.equal(empty.closing, 0);
  assert.equal(empty.net, 0);
  assert.equal(
    buildCashReport(payments, accounts, categories, lines, "q2").rows.find(
      (r) => r.id === "out",
    )!.total.actual,
    -1000,
  );
});
test("plan validation rejects impossible dates, fractional minor units and empty lines", () => {
  const p = {
    name: "Test",
    scenario_id: "base",
    organization_id: "o1",
    project_id: "p",
    report_type: "pnl",
    lines: [
      { category_code: "in", planned_on: "2026-02-28", amount_minor: 100 },
    ],
  };
  assert.ok(planSchema.safeParse(p).success);
  assert.equal(
    planSchema.safeParse({ ...p, organization_id: "o2" }).success,
    false,
  );
  assert.equal(
    planSchema.parse({ ...p, organization_id: undefined }).organization_id,
    "o1",
  );
  assert.equal(
    planSchema.safeParse({
      ...p,
      lines: [{ ...p.lines[0], planned_on: "2026-02-30" }],
    }).success,
    false,
  );
  assert.equal(
    planSchema.safeParse({
      ...p,
      lines: [{ ...p.lines[0], amount_minor: 1.5 }],
    }).success,
    false,
  );
  assert.equal(planSchema.safeParse({ ...p, lines: [] }).success, false);
});

test("planned balances use scenario opening assumptions and account-specific approved budgets", () => {
  const lines: PlanLine[] = [
    {
      id: "l1",
      category_code: "in",
      planned_on: "2026-01-10",
      amount_minor: 5000,
      account_id: "a",
    },
    {
      id: "l2",
      category_code: "out",
      planned_on: "2026-02-10",
      amount_minor: 2000,
      account_id: "a",
    },
  ];
  const r = buildCashReport(
    [],
    accounts,
    categories,
    lines,
    "q1",
    "all",
    "a",
    undefined,
    [{ account_id: "a", opening_minor: 10000 }],
  );
  assert.equal(r.planOpening, 10000);
  assert.equal(r.planClosing, 13000);
  assert.equal(r.rows.find((r) => r.id === "closing")!.values[1].plan, 13000);
  const feb = buildCashReport(
    [],
    accounts,
    categories,
    lines,
    "q1",
    "all",
    "a",
    { from: "2026-02-01", to: "2026-02-28" },
    [{ account_id: "a", opening_minor: 10000 }],
  );
  assert.equal(feb.planOpening, 15000);
  assert.equal(feb.planClosing, 13000);
  const missing = buildCashReport([], accounts, categories, lines, "q1");
  assert.equal(missing.planOpening, null);
  assert.equal(missing.planClosing, null);
  const unallocated = buildCashReport(
    [],
    accounts,
    categories,
    [...lines, { ...lines[0], id: "l3", account_id: null }],
    "q1",
    "all",
    "a",
    undefined,
    [{ account_id: "a", opening_minor: 10000 }],
  );
  assert.equal(unallocated.planClosing, null);
  assert.equal(unallocated.unallocatedPlanCount, 1);
});
