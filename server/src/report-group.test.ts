import test from "node:test";
import assert from "node:assert/strict";
import { groupReport } from "../../shared/report-group";
test("grouped reports weight percentages and retain opening/closing balances", () => {
  const row = (id: string, values: number[], type = "money") => ({
    id,
    type,
    values: values.map((actual) => ({ actual, plan: actual })),
    total: { actual: 0, plan: 0 },
  });
  const data = groupReport(
    ["2026-01", "2026-02", "2026-03", "2026-04"],
    [
      row("revenue", [100, 900, 0, 100]),
      row("net", [50, 90, 0, 10]),
      row("net_margin", [50, 10, 0, 10], "percent"),
      row("opening", [1000, 1050, 1140, 1140]),
      row("closing", [1050, 1140, 1140, 1150]),
      row("accumulated", [50, 140, 140, 150]),
    ],
    "quarter",
  );
  assert.deepEqual(data.months, ["2026-Q1", "2026-Q2"]);
  assert.ok(
    Math.abs(
      data.rows.find((r) => r.id === "net_margin")!.values[0].actual! - 14,
    ) < 1e-10,
  );
  assert.equal(
    data.rows.find((r) => r.id === "opening")!.values[0].actual,
    1000,
  );
  assert.equal(
    data.rows.find((r) => r.id === "closing")!.values[0].actual,
    1140,
  );
  assert.equal(
    data.rows.find((r) => r.id === "accumulated")!.values[0].actual,
    140,
  );
});
