import type { DateRange } from "./date-range";
import { periodBounds } from "./report";
import type {
  BankAccount,
  CashCategory,
  CashReport,
  Payment,
  Period,
  PlanLine,
} from "../../shared/types";

export function buildCashReport(
  payments: Payment[],
  accounts: BankAccount[],
  categories: CashCategory[],
  lines: PlanLine[],
  period: Period,
  project = "all",
  account = "all",
  range?: DateRange,
  openingPlans: { account_id: string; opening_minor: number }[] = [],
): CashReport {
  const [start, end] = range
    ? [Number(range.from.slice(5, 7)), Number(range.to.slice(5, 7))]
    : periodBounds(period);
  const months = Array.from(
    { length: end - start + 1 },
    (_, i) => `2026-${String(start + i).padStart(2, "0")}`,
  );
  const first = range?.from || months[0] + "-01",
    last = range?.to || months.at(-1)! + "-31";
  const selected = new Set(
    accounts
      .filter((a) => account === "all" || a.id === account)
      .map((a) => a.id),
  );
  const relevant = payments.filter(
    (p) =>
      (project === "all" || p.project_id === project) &&
      (selected.has(p.account_id) ||
        (!!p.to_account_id && selected.has(p.to_account_id))),
  );
  const scoped = relevant.filter(
    (p) => p.paid_on >= first && p.paid_on <= last,
  );
  const external = scoped.filter((p) => !p.to_account_id);
  const signed = (p: Payment) =>
    p.amount_minor * (p.direction === "income" ? 1 : -1);
  const accountDelta = (p: Payment) =>
    p.to_account_id
      ? p.amount_minor *
        (Number(selected.has(p.to_account_id)) -
          Number(selected.has(p.account_id)))
      : selected.has(p.account_id)
        ? signed(p)
        : 0;
  const metric = (codes: string[], month?: string) => ({
    actual: external
      .filter(
        (p) =>
          codes.includes(p.category_code!) &&
          (!month || p.paid_on.startsWith(month)),
      )
      .reduce((s, p) => s + signed(p), 0),
    plan: lines
      .filter(
        (l) =>
          (account === "all" || l.account_id === account) &&
          codes.includes(l.category_code) &&
          l.planned_on >= first &&
          l.planned_on <= last &&
          (!month || l.planned_on.startsWith(month)),
      )
      .reduce(
        (s, l) =>
          s +
          l.amount_minor *
            (categories.find((c) => c.code === l.category_code)!.direction ===
            "income"
              ? 1
              : -1),
        0,
      ),
  });
  const rows: CashReport["rows"] = [];
  for (const [activity, name] of [
    ["operating", "Текущая деятельность"],
    ["investing", "Инвестиционная деятельность"],
    ["financing", "Финансовая деятельность"],
  ]) {
    const cs = categories.filter((c) => c.activity === activity);
    const codes = cs.map((c) => c.code);
    rows.push({
      id: activity!,
      name: name!,
      categoryCodes: codes,
      values: months.map((m) => metric(codes, m)),
      total: metric(codes),
    });
    for (const c of cs)
      rows.push({
        id: c.code,
        name: c.name,
        categoryCodes: [c.code],
        values: months.map((m) => metric([c.code], m)),
        total: metric([c.code]),
      });
  }
  const codes = categories.map((c) => c.code);
  rows.push({
    id: "net",
    name: "Денежный поток",
    categoryCodes: codes,
    values: months.map((m) => metric(codes, m)),
    total: metric(codes),
  });
  const transfer = (month?: string) =>
    scoped
      .filter((p) => p.to_account_id && (!month || p.paid_on.startsWith(month)))
      .reduce((s, p) => s + accountDelta(p), 0);
  rows.push({
    id: "transfers",
    name: "Перемещения между счетами",
    categoryCodes: [],
    values: months.map((m) => ({ actual: transfer(m), plan: 0 })),
    total: { actual: transfer(), plan: 0 },
  });
  const opening =
    project === "all"
      ? accounts
          .filter((a) => selected.has(a.id))
          .reduce((s, a) => s + a.opening_minor, 0) +
        relevant
          .filter((p) => p.paid_on >= "2026-01-01" && p.paid_on < first)
          .reduce((s, p) => s + accountDelta(p), 0)
      : null;
  const closing =
    opening === null
      ? null
      : opening + scoped.reduce((s, p) => s + accountDelta(p), 0);
  const unallocatedPlanCount = lines.filter(
    (l) => !l.account_id && l.planned_on <= last,
  ).length;
  const selectedPlans = lines.filter(
    (l) => account === "all" || l.account_id === account,
  );
  const delta = (l: PlanLine) =>
    l.amount_minor *
    (categories.find((c) => c.code === l.category_code)!.direction === "income"
      ? 1
      : -1);
  const selectedAccounts = accounts.filter((a) => selected.has(a.id));
  const planKnown =
    project === "all" &&
    selectedAccounts.length > 0 &&
    selectedAccounts.every((a) =>
      openingPlans.some((p) => p.account_id === a.id),
    ) &&
    (account === "all" || !unallocatedPlanCount);
  const planOpening = planKnown
    ? selectedAccounts.reduce(
        (s, a) =>
          s + openingPlans.find((p) => p.account_id === a.id)!.opening_minor,
        0,
      ) +
      selectedPlans
        .filter((l) => l.planned_on >= "2026-01-01" && l.planned_on < first)
        .reduce((s, l) => s + delta(l), 0)
    : null;
  const planClosing =
    planOpening === null ? null : planOpening + metric(codes).plan;
  if (opening !== null) {
    let running = opening;
    let planRunning = planOpening === null ? NaN : planOpening;
    const openings: { actual: number; plan: number }[] = [],
      closings: typeof openings = [];
    for (const month of months) {
      openings.push({ actual: running, plan: planRunning });
      running += scoped
        .filter((p) => p.paid_on.startsWith(month))
        .reduce((s, p) => s + accountDelta(p), 0);
      planRunning += metric(codes, month).plan;
      closings.push({ actual: running, plan: planRunning });
    }
    rows.unshift({
      id: "opening",
      name: "Остаток на начало",
      categoryCodes: [],
      values: openings,
      total: {
        actual: opening,
        plan: planOpening === null ? NaN : planOpening,
      },
    });
    rows.push({
      id: "closing",
      name: "Остаток на конец",
      categoryCodes: [],
      values: closings,
      total: {
        actual: closing!,
        plan: planClosing === null ? NaN : planClosing,
      },
    });
  }
  return {
    planOpening,
    planClosing,
    unallocatedPlanCount,
    months,
    rows,
    opening,
    closing,
    inflow: external
      .filter((p) => p.direction === "income")
      .reduce((s, p) => s + p.amount_minor, 0),
    outflow: external
      .filter((p) => p.direction === "expense")
      .reduce((s, p) => s + p.amount_minor, 0),
    net: metric(codes).actual,
    payments: scoped,
    balanceMode: project === "all" ? "accounts" : "project",
  };
}
