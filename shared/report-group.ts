export type Grouping = "month" | "quarter" | "year";
type Value = { actual: number | null; plan: number | null };
export function groupReport<
  T extends { id: string; type?: string; values: Value[]; total: Value },
>(months: string[], rows: T[], grouping: Grouping) {
  if (grouping === "month") return { months, rows };
  const labels = months.map((m) =>
    grouping === "year"
      ? m.slice(0, 4)
      : `${m.slice(0, 4)}-Q${Math.ceil(Number(m.slice(5)) / 3)}`,
  );
  const groups = [...new Set(labels)];
  const sum = (values: Value[], key: keyof Value) =>
    values.every((v) => v[key] === null)
      ? null
      : values.reduce((s, v) => s + (v[key] || 0), 0);
  const result = rows.map((r) => ({
    ...r,
    values: groups.map((group) => {
      const values = r.values.filter((_, i) => labels[i] === group);
      if (r.id === "opening") return values[0];
      if (["closing", "accumulated"].includes(r.id)) return values.at(-1)!;
      return { actual: sum(values, "actual"), plan: sum(values, "plan") };
    }),
  }));
  for (const row of result.filter((r) => r.type === "percent")) {
    const numerator = result.find(
      (r) =>
        r.id ===
        (
          {
            gross_margin: "gross",
            ebitda_margin: "ebitda",
            net_margin: "net",
          } as Record<string, string>
        )[row.id],
    );
    const denominator = result.find((r) => r.id === "revenue");
    row.values = groups.map((_, i) => {
      const ratio = (key: keyof Value) => {
        const n = numerator?.values[i][key],
          d = denominator?.values[i][key];
        return n != null && d ? (n / d) * 100 : null;
      };
      return { actual: ratio("actual"), plan: ratio("plan") };
    });
  }
  return { months: groups, rows: result };
}
