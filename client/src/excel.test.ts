import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { readPlan } from "./excel";
async function file(rows: unknown[][]) {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet("Plan").addRows(rows);
  const buffer = await wb.xlsx.writeBuffer();
  return new File([new Uint8Array(buffer)], "plan.xlsx");
}
test("Excel plan import validates codes, actual dates, numeric minor units and rejects formulas", async () => {
  const header = ["Дата", "Код статьи", "Сумма BYN"];
  assert.deepEqual(
    await readPlan(await file([header, ["2026-02-01", "materials", 123.45]]), [
      "materials",
    ]),
    [{ planned_on: "2026-02-01", category_code: "materials", sum: "123.45" }],
  );

  await assert.rejects(() =>
    file([header, ["2026-02-30", "materials", 123]]).then((f) =>
      readPlan(f, ["materials"]),
    ),
  );
  await assert.rejects(() =>
    file([header, ["2026-02-01", "unknown", 123]]).then((f) =>
      readPlan(f, ["materials"]),
    ),
  );
  await assert.rejects(() =>
    file([header, ["2026-02-01", "materials", 1.001]]).then((f) =>
      readPlan(f, ["materials"]),
    ),
  );
  await assert.rejects(() =>
    file([
      header,
      ["2026-02-01", "materials", { formula: "1+1", result: 2 }],
    ]).then((f) => readPlan(f, ["materials"])),
  );
});
