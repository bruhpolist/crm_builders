import { pool } from "../src/db";
import { splitVat } from "../../shared/vat";
const client = await pool.connect();
const categories = [
  ["revenue", "Выручка", null, "income"],
  ["construction", "Строительно-монтажные работы", "revenue", "income"],
  ["services", "Услуги техники", "revenue", "income"],
  ["direct", "Прямые расходы", null, "expense"],
  ["materials", "Материалы", "direct", "expense"],
  ["subcontract", "Субподряд", "direct", "expense"],
  ["rental", "Аренда техники", "direct", "expense"],
  ["fuel", "Топливо", "direct", "expense"],
  ["delivery", "Доставка материалов", "direct", "expense"],
  ["labor", "Продуктивный персонал", null, "expense"],
  ["indirect", "Косвенные расходы", null, "expense"],
  ["admin", "Административный персонал", null, "expense"],
  ["taxes", "Налоги", null, "expense"],
  ["depreciation", "Амортизация", null, "expense"],
  ["interest", "Проценты по кредитам и займам", null, "expense"],
  ["other_income", "Прочие неоперационные доходы", null, "income"],
  ["other_expense", "Прочие неоперационные расходы", null, "expense"],
  ["income_tax", "Налог на прибыль", null, "expense"],
] as const;
const projects = [
  [
    "p1",
    "o1",
    "М-01",
    "ЖК «Северный квартал»",
    "Минск · монолитные работы",
    320000,
  ],
  [
    "p2",
    "o1",
    "М-02",
    "Логистический комплекс",
    "Фаниполь · общестроительные работы",
    245000,
  ],
  [
    "p3",
    "o1",
    "Б-01",
    "Реконструкция школы № 12",
    "Брест · отделочные работы",
    168000,
  ],
  [
    "p4",
    "o1",
    "Г-01",
    "Производственный корпус",
    "Гродно · инженерные сети",
    198000,
  ],
] as const;
const counterparties = [
  ["c1", "Заказчик «Городские проекты»"],
  ["c2", "Поставщик «Стройматериалы Демо»"],
  ["c3", "Подрядчик «Монтаж Демо»"],
] as const;
try {
  await client.query("BEGIN");
  for (const [id, name] of [["o1", "СтройГрупп"]])
    await client.query(
      "INSERT INTO organizations(id,name) VALUES($1,$2) ON CONFLICT DO NOTHING",
      [id, name],
    );
  for (const [id, name] of counterparties)
    await client.query(
      "INSERT INTO counterparties VALUES($1,$2) ON CONFLICT DO NOTHING",
      [id, name],
    );
  for (const [i, [code, name, parent, direction]] of categories.entries())
    await client.query(
      "INSERT INTO categories VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING",
      [code, name, parent, "pnl", direction, i],
    );
  await client.query(
    "INSERT INTO scenarios VALUES ('base','Основной бюджет','approved') ON CONFLICT DO NOTHING",
  );
  for (const [
    pi,
    [id, org, code, name, location, base],
  ] of projects.entries()) {
    await client.query(
      "INSERT INTO projects VALUES($1,$2,$3,$4,$5,'active','2026-01-01','2027-06-30') ON CONFLICT DO NOTHING",
      [id, org, code, name, location],
    );
    await client.query(
      "INSERT INTO plans(id,name,scenario_id,organization_id,project_id,report_type,status) VALUES($1,$2,'base',$3,$4,'pnl','approved') ON CONFLICT DO NOTHING",
      [`seed-plan-${id}`, `Бюджет 2026 · ${name}`, org, id],
    );
    for (let month = 1; month <= 12; month++) {
      const planRevenue = Math.round(
        base * (0.7 + month * 0.043 + Math.sin(month + pi) * 0.08),
      );
      const costRatio = pi === 1 ? 0.79 : 0.58;
      const amounts: Record<string, number> = {
        construction: planRevenue,
        services: Math.round(planRevenue * 0.08),
        materials: Math.round(planRevenue * costRatio * 0.45),
        subcontract: Math.round(planRevenue * costRatio * 0.23),
        rental: Math.round(planRevenue * costRatio * 0.16),
        fuel: Math.round(planRevenue * costRatio * 0.08),
        delivery: Math.round(planRevenue * costRatio * 0.08),
        labor: Math.round(planRevenue * 0.12),
        indirect: Math.round(planRevenue * 0.035),
        admin: Math.round(planRevenue * 0.028),
        taxes: Math.round(planRevenue * 0.012),
        depreciation: Math.round(planRevenue * 0.018),
        interest: Math.round(planRevenue * 0.008),
        other_income: Math.round(planRevenue * 0.003),
        other_expense: Math.round(planRevenue * 0.004),
        income_tax: Math.round(planRevenue * 0.012),
      };
      for (const [code, plan] of Object.entries(amounts))
        for (const kind of ["plan", "actual"] as const) {
          if (kind === "actual" && month > 11) continue;
          const expense =
            categories.find((c) => c[0] === code)![3] === "expense";
          const factor =
            kind === "plan"
              ? 1
              : expense
                ? pi === 1
                  ? 1.09
                  : 1.015
                : 0.99 + Math.sin(month * 0.8 + pi) * 0.07;
          const amount = Math.round(plan * factor * 100);
          const vatRateBps = [
            "construction",
            "services",
            "materials",
            "subcontract",
            "rental",
            "fuel",
            "delivery",
            "indirect",
            "other_income",
            "other_expense",
          ].includes(code)
            ? 2000
            : 0;
          const vatMinor = splitVat(amount, vatRateBps, "net").vat;
          const key = `demo-${id}-${month}-${code}-${kind}`;
          await client.query(
            `INSERT INTO entries(id,organization_id,project_id,category_code,scenario_id,counterparty_id,recognition_date,amount_minor,vat_rate_bps,vat_minor,kind,description,external_id,plan_id)
             VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$1,$13)
             ON CONFLICT (id) DO UPDATE SET
               vat_rate_bps = EXCLUDED.vat_rate_bps,
               vat_minor = EXCLUDED.vat_minor
             WHERE entries.vat_minor = 0 AND entries.vat_rate_bps = 0`,
            [
              key,
              org,
              id,
              code,
              kind === "plan" ? "base" : null,
              expense ? (code === "materials" ? "c2" : "c3") : "c1",
              `2026-${String(month).padStart(2, "0")}-15`,
              amount,
              vatRateBps,
              vatMinor,
              kind,
              `${kind === "plan" ? "План" : "Акт"} · ${categories.find((c) => c[0] === code)![1]} · ${name}`,
              kind === "plan" ? `seed-plan-${id}` : null,
            ],
          );
        }
    }
  }
  for (const org of ["o1", "o2"]) {
    for (const [suffix, name, opening] of [
      ["main", "Расчётный счёт", 20000000],
      ["reserve", "Резервный счёт", 5000000],
    ] as const)
      await client.query(
        "INSERT INTO bank_accounts(id,organization_id,name,opening_minor) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
        [
          `${org}-${suffix}`,
          "o1",
          `${name} · ${org === "o1" ? "Основной" : "Дополнительный"}`,
          opening,
        ],
      );
  }
  for (const [code, name, activity, direction] of [
    ["customer", "Оплата от заказчиков", "operating", "income"],
    ["supplier", "Оплата поставщикам и подрядчикам", "operating", "expense"],
    ["salary", "Выплаты персоналу", "operating", "expense"],
    ["equipment", "Покупка техники", "investing", "expense"],
    ["loan", "Получение кредита", "financing", "income"],
    ["repayment", "Погашение основного долга", "financing", "expense"],
  ])
    await client.query(
      "INSERT INTO cash_categories VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
      [code, name, activity, direction],
    );
  await client.query(
    "INSERT INTO cash_opening_plans(scenario_id,account_id,opening_minor) SELECT 'base',id,opening_minor FROM bank_accounts WHERE id IN ('o1-main','o1-reserve','o2-main','o2-reserve') ON CONFLICT DO NOTHING",
  );
  // Independent synthetic payment schedule, not a conversion of accrual documents.
  for (const [id, org, , name, , base] of projects) {
    const planId = `seed-cash-${id}`;
    await client.query(
      "INSERT INTO plans(id,name,scenario_id,organization_id,project_id,report_type,status) VALUES($1,$2,'base',$3,$4,'cashflow','approved') ON CONFLICT DO NOTHING",
      [planId, `Платёжный бюджет 2026 · ${name}`, org, id],
    );
    await client.query(
      "UPDATE plans SET account_id=$2 WHERE id=$1 AND account_id IS NULL",
      [planId, `${id === "p3" || id === "p4" ? "o2" : "o1"}-main`],
    );
    for (let month = 1; month <= 12; month++) {
      const mm = String(month).padStart(2, "0");
      for (const [category, ratio, day, direction, cp] of [
        ["customer", 0.95, 20, "income", "c1"],
        ["supplier", 0.6, 22, "expense", "c2"],
        ["salary", 0.15, 25, "expense", "c3"],
      ] as const) {
        const amount = Math.round(base * ratio * (0.8 + month * 0.04) * 100);
        const key = `cash-${id}-${mm}-${category}`;
        await client.query(
          "INSERT INTO cash_plan_lines VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
          [`${key}-plan`, planId, category, `2026-${mm}-${day}`, amount],
        );
        if (month <= 11)
          await client.query(
            "INSERT INTO payments(id,organization_id,project_id,paid_on,amount_minor,direction,account_id,category_code,counterparty_id,description) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING",
            [
              key,
              org,
              id,
              `2026-${mm}-${day}`,
              Math.round(amount * (direction === "income" ? 0.97 : 1.03)),
              direction,
              `${id === "p3" || id === "p4" ? "o2" : "o1"}-main`,
              category,
              cp,
              `Демо-платёж · ${name}`,
            ],
          );
      }
    }
  }
  await client.query(
    "INSERT INTO payments(id,organization_id,paid_on,amount_minor,direction,account_id,to_account_id,description) VALUES('demo-transfer','o1','2026-02-10',1500000,'expense','o1-main','o1-reserve','Перевод в резерв · демо') ON CONFLICT DO NOTHING",
  );
  await client.query("COMMIT");
  console.log("Synthetic demo dataset seeded; existing records preserved.");
} catch (e) {
  await client.query("ROLLBACK");
  throw e;
} finally {
  client.release();
  await pool.end();
}
