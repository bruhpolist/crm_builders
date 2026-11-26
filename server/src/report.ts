import type { DateRange } from "./date-range";
import type {
  Entry,
  Category,
  Project,
  Report,
  ReportRow,
  Metric,
  Period,
} from "../../shared/types";
export function periodBounds(period: Period): [number, number] {
  return (
    { year: [1, 11], q1: [1, 3], q2: [4, 6], q3: [7, 9], q4: [10, 11] } as const
  )[period] as [number, number];
}
export function buildReport(
  entries: Entry[],
  categories: Category[],
  projects: Project[],
  period: Period,
  range?: DateRange,
): Report {
  entries = entries.filter((e) => !e.deleted_at);
  const [start, end] = range
    ? [Number(range.from.slice(5, 7)), Number(range.to.slice(5, 7))]
    : periodBounds(period);
  const months = Array.from(
    { length: end - start + 1 },
    (_, i) => `2026-${String(start + i).padStart(2, "0")}`,
  );
  const descendants = (code: string): string[] => [
    code,
    ...categories
      .filter((c) => c.parent_code === code)
      .flatMap((c) => descendants(c.code)),
  ];
  const aggregate = (
    codes: string[],
    month: string,
    kind: "actual" | "plan",
    dataset = entries,
  ) =>
    dataset
      .filter(
        (e) =>
          codes.includes(e.category_code) &&
          e.kind === kind &&
          e.recognition_date.startsWith(month) &&
          (!range ||
            (e.recognition_date >= range.from &&
              e.recognition_date <= range.to)),
      )
      .reduce((sum, e) => sum + e.amount_minor, 0);
  const rows: ReportRow[] = [];
  const addCategory = (code: string) => {
    const c = categories.find((c) => c.code === code)!;
    const children = categories
      .filter((c) => c.parent_code === code)
      .map((c) => c.code);
    const codes = descendants(code);
    rows.push({
      id: code,
      name: c.name,
      type: children.length ? "group" : "money",
      children,
      categoryCodes: codes,
      expense: c.direction === "expense",
      values: months.map((month) => ({
        actual: aggregate(codes, month, "actual"),
        plan: aggregate(codes, month, "plan"),
      })),
      total: { actual: 0, plan: 0 },
    });
    children.forEach(addCategory);
  };
  const get = (id: string, i: number, k: keyof Metric) =>
    rows.find((r) => r.id === id)!.values[i][k];
  const addCalc = (
    id: string,
    name: string,
    formula: string,
    fn: (i: number, k: keyof Metric) => number,
    codes: string[],
    percent = false,
  ) =>
    rows.push({
      id,
      name,
      formula,
      type: percent ? "percent" : "total",
      categoryCodes: codes,
      values: months.map((_, i) => ({
        actual: fn(i, "actual"),
        plan: fn(i, "plan"),
      })),
      total: { actual: 0, plan: 0 },
    });
  addCategory("revenue");
  addCategory("direct");
  addCategory("labor");
  const grossCodes = [
    ...descendants("revenue"),
    ...descendants("direct"),
    "labor",
  ];
  addCalc(
    "gross",
    "Валовая прибыль",
    "Выручка − прямые расходы − продуктивный персонал",
    (i, k) => get("revenue", i, k) - get("direct", i, k) - get("labor", i, k),
    grossCodes,
  );
  addCalc(
    "gross_margin",
    "Рентабельность по валовой прибыли, %",
    "Валовая прибыль / выручка × 100",
    (i, k) =>
      get("revenue", i, k)
        ? (get("gross", i, k) / get("revenue", i, k)) * 100
        : NaN,
    grossCodes,
    true,
  );
  addCategory("indirect");
  addCategory("admin");
  addCategory("taxes");
  const ebitdaCodes = [...grossCodes, "indirect", "admin", "taxes"];
  addCalc(
    "ebitda",
    "EBITDA",
    "Валовая прибыль − косвенные расходы − административный персонал − налоги",
    (i, k) =>
      get("gross", i, k) -
      get("indirect", i, k) -
      get("admin", i, k) -
      get("taxes", i, k),
    ebitdaCodes,
  );
  addCalc(
    "ebitda_margin",
    "Рентабельность по EBITDA, %",
    "EBITDA / выручка × 100",
    (i, k) =>
      get("revenue", i, k)
        ? (get("ebitda", i, k) / get("revenue", i, k)) * 100
        : NaN,
    ebitdaCodes,
    true,
  );
  ["depreciation", "interest", "other_income", "other_expense"].forEach(
    addCategory,
  );
  const pretaxCodes = [
    ...ebitdaCodes,
    "depreciation",
    "interest",
    "other_income",
    "other_expense",
  ];
  addCalc(
    "pretax",
    "Прибыль до налогообложения",
    "EBITDA − амортизация − проценты + прочие доходы − прочие расходы",
    (i, k) =>
      get("ebitda", i, k) -
      get("depreciation", i, k) -
      get("interest", i, k) +
      get("other_income", i, k) -
      get("other_expense", i, k),
    pretaxCodes,
  );
  addCategory("income_tax");
  const netCodes = [...pretaxCodes, "income_tax"];
  addCalc(
    "net",
    "Чистая прибыль",
    "Прибыль до налогообложения − налог на прибыль",
    (i, k) => get("pretax", i, k) - get("income_tax", i, k),
    netCodes,
  );
  const signedTotal = (dataset: Entry[], kind: keyof Metric) =>
    dataset
      .filter((e) => e.kind === kind)
      .reduce(
        (sum, e) =>
          sum +
          e.amount_minor *
            (categories.find((c) => c.code === e.category_code)!.direction ===
            "income"
              ? 1
              : -1),
        0,
      );
  const opening = {
    actual: signedTotal(
      entries.filter((e) => e.recognition_date < (range?.from || months[0])),
      "actual",
    ),
    plan: signedTotal(
      entries.filter((e) => e.recognition_date < (range?.from || months[0])),
      "plan",
    ),
  };
  addCalc(
    "accumulated",
    "Накопленная чистая прибыль",
    "Чистая прибыль с начала 2026 года",
    (i, k) =>
      opening[k] +
      rows
        .find((r) => r.id === "net")!
        .values.slice(0, i + 1)
        .reduce((s, v) => s + v[k], 0),
    netCodes,
  );
  addCalc(
    "net_margin",
    "Рентабельность продаж, %",
    "Чистая прибыль / выручка × 100",
    (i, k) =>
      get("revenue", i, k)
        ? (get("net", i, k) / get("revenue", i, k)) * 100
        : NaN,
    netCodes,
    true,
  );
  for (const row of rows)
    for (const k of ["actual", "plan"] as const) {
      row.total[k] =
        row.id === "accumulated"
          ? row.values.at(-1)![k]
          : row.type === "percent"
            ? 0
            : row.values.reduce((s, v) => s + v[k], 0);
    }
  for (const [id, base] of [
    ["gross_margin", "gross"],
    ["ebitda_margin", "ebitda"],
    ["net_margin", "net"],
  ])
    for (const k of ["actual", "plan"] as const) {
      const revenue = rows.find((r) => r.id === "revenue")!.total[k];
      rows.find((r) => r.id === id)!.total[k] = revenue
        ? (rows.find((r) => r.id === base)!.total[k] / revenue) * 100
        : NaN;
    }
  const inPeriod = entries.filter(
    (e) =>
      months.includes(e.recognition_date.slice(0, 7)) &&
      (!range ||
        (e.recognition_date >= range.from && e.recognition_date <= range.to)),
  );
  const metric = (dataset: Entry[], codes: string[]): Metric => ({
    actual: dataset
      .filter((e) => e.kind === "actual" && codes.includes(e.category_code))
      .reduce((s, e) => s + e.amount_minor, 0),
    plan: dataset
      .filter((e) => e.kind === "plan" && codes.includes(e.category_code))
      .reduce((s, e) => s + e.amount_minor, 0),
  });
  const expenses = categories
    .filter((c) => c.direction === "expense")
    .map((c) => c.code);
  const projectSummary = projects.map((project) => {
    const data = inPeriod.filter((e) => e.project_id === project.id);
    const revenue = metric(data, descendants("revenue"));
    const cost = metric(data, expenses);
    const profit = {
      actual:
        revenue.actual + metric(data, ["other_income"]).actual - cost.actual,
      plan: revenue.plan + metric(data, ["other_income"]).plan - cost.plan,
    };
    return {
      project,
      revenue,
      cost,
      profit,
      margin: revenue.actual ? (profit.actual / revenue.actual) * 100 : null,
    };
  });
  for (const direction of ["income", "expense"] as const) {
    const id = direction === "income" ? "vat_output" : "vat_input";
    const tax = (month: string | undefined, kind: "actual" | "plan") =>
      inPeriod
        .filter(
          (e) =>
            e.kind === kind &&
            (!month || e.recognition_date.startsWith(month)) &&
            categories.find((c) => c.code === e.category_code)?.direction ===
              direction,
        )
        .reduce((sum, e) => sum + (e.vat_minor || 0), 0);
    rows.push({
      id,
      name: direction === "income" ? "НДС исходящий" : "НДС входящий",
      type: "money",
      categoryCodes: categories
        .filter((c) => c.direction === direction)
        .map((c) => c.code),
      values: months.map((m) => ({
        actual: tax(m, "actual"),
        plan: tax(m, "plan"),
      })),
      total: { actual: tax(undefined, "actual"), plan: tax(undefined, "plan") },
      formula:
        "Сумма НДС документов. Не включается повторно в расходы или прибыль. Не является расчётом налоговой декларации.",
    });
  }
  return {
    months,
    rows,
    projectSummary,
    totals: {
      revenue: rows.find((r) => r.id === "revenue")!.total,
      cost: metric(inPeriod, expenses),
      profit: rows.find((r) => r.id === "net")!.total,
      ebitda: rows.find((r) => r.id === "ebitda")!.total,
    },
    entriesCount: inPeriod.filter((e) => e.kind === "actual").length,
    currency: "BYN",
    demo: true,
  };
}
