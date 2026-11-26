export async function downloadExcel(
  name: string,
  rows: (string | number | null)[][],
) {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Данные");
  sheet.addRows(rows);
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1, xSplit: 1 }];
  sheet.columns.forEach((c, i) => {
    c.width = i === 0 ? 38 : 20;
  });
  const data = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(
    new Blob([new Uint8Array(data)], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function readPlan(file: File, codes: string[]) {
  if (file.size > 2 * 1024 * 1024) throw Error("Файл должен быть меньше 2 МБ.");
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const sheet = wb.worksheets[0];
  if (!sheet || sheet.rowCount > 101)
    throw Error("Нужно от 1 до 100 строк плана.");
  const header = [1, 2, 3].map((i) => sheet.getRow(1).getCell(i).text.trim());
  if (header.join("|") !== "Дата|Код статьи|Сумма BYN")
    throw Error(
      "Ожидаются колонки: Дата, Код статьи, Сумма BYN. Используйте шаблон.",
    );
  const lines: { planned_on: string; category_code: string; sum: string }[] =
    [];
  for (let i = 2; i <= sheet.rowCount; i++) {
    const row = sheet.getRow(i);
    if (!row.hasValues) continue;
    const raw = row.getCell(1).value;
    const date =
      raw instanceof Date
        ? raw.toISOString().slice(0, 10)
        : row.getCell(1).text.trim();
    const code = row.getCell(2).text.trim();
    const value = row.getCell(3).value;
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      value <= 0 ||
      !Number.isSafeInteger(Math.round(value * 100)) ||
      Math.abs(value * 100 - Math.round(value * 100)) > 1e-6
    )
      throw Error(
        `Строка ${i}: сумма должна быть положительным числом с двумя знаками после запятой.`,
      );
    if (
      !/^2026-\d{2}-\d{2}$/.test(date) ||
      isNaN(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      throw Error(`Строка ${i}: нужна корректная дата 2026 года.`);
    if (!codes.includes(code))
      throw Error(`Строка ${i}: неизвестный код статьи ${code}.`);
    lines.push({
      planned_on: date,
      category_code: code,
      sum: value.toFixed(2),
    });
  }
  if (!lines.length) throw Error("В файле нет строк плана.");
  return lines;
}
export async function reportExcel(
  name: string,
  months: string[],
  rows: {
    name: string;
    type?: string;
    values: { plan: number | null; actual: number | null }[];
    total: { plan: number | null; actual: number | null };
  }[],
) {
  const number = (v: number | null, type?: string) =>
    v === null ? null : type === "percent" ? v : v / 100;
  await downloadExcel(name, [
    [
      "Статья",
      ...months.flatMap((m) => [m + " План", m + " Факт"]),
      "Итого План",
      "Итого Факт",
    ],
    ...rows.map((r) => [
      r.name,
      ...[...r.values, r.total].flatMap((v) => [
        number(v.plan, r.type),
        number(v.actual, r.type),
      ]),
    ]),
  ]);
}
