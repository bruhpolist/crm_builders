import { useState } from "react";
import { WidgetSettings } from "./WidgetSettings";
import { useQuery } from "@tanstack/react-query";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Legend,
} from "recharts";
import {
  Trash2,
  GripVertical,
  Plus,
  TrendingUp,
  TrendingDown,
} from "lucide-react";
import { get } from "./api";
import { Select } from "./ui";
import type { Bootstrap, CashReport, Report, Period } from "../../shared/types";
const names: Record<string, string> = {
  kpi: "Ключевые показатели",
  balance: "Динамика остатков",
  expense: "Структура расходов",
  inflow: "Поступления по месяцам",
  outflow: "Выбытия по месяцам",
  yoy: "Денежный поток YoY",
  profit: "Прибыль по месяцам",
};
type Widget = {
  series?: string;
  id: string;
  kind: string;
  size: "small" | "medium" | "full";
  height?: "compact" | "normal" | "tall";
  period: string;
  organization: string;
  project: string;
};
type Tab = { id: string; name: string; widgets: Widget[] };
const widget = (kind: string, size: Widget["size"] = "small"): Widget => ({
  id: crypto.randomUUID(),
  kind,
  size,
  period: "global",
  organization: "global",
  project: "global",
});
const defaults = (): Tab[] => [
  {
    id: "treasury",
    name: "Казначейство",
    widgets: [
      widget("kpi", "full"),
      widget("balance", "medium"),
      widget("expense"),
      widget("inflow"),
      widget("outflow"),
      widget("yoy"),
    ],
  },
  {
    id: "analytics",
    name: "Аналитика",
    widgets: [
      widget("profit", "medium"),
      widget("expense"),
      widget("kpi", "full"),
    ],
  },
];
const money = (n: number | null | undefined) =>
  n == null
    ? "—"
    : new Intl.NumberFormat("ru-RU", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(n / 100);
const axisMoney = (v: number) => {
  const magnitude = Math.abs(v);
  const divisor =
    magnitude >= 1_000_000 ? 1_000_000 : magnitude >= 1000 ? 1000 : 1;
  return (
    new Intl.NumberFormat("ru-RU", {
      maximumFractionDigits: divisor === 1 ? 0 : 1,
    }).format(v / divisor) +
    (divisor === 1_000_000 ? " млн" : divisor === 1000 ? " тыс." : "")
  );
};
export function FinanceDashboard({
  base,
  organization,
  project,
  period,
  scenario,
  range,
  navigate,
}: {
  base: Bootstrap;
  organization: string;
  project: string;
  period: Period;
  scenario: string;
  range?: { from: string; to: string };
  navigate: (page: string) => void;
}) {
  const [tabs, setTabs] = useState<Tab[]>(() => {
    try {
      const v = JSON.parse(
        localStorage.getItem("crm-dashboard-tabs") || "null",
      );
      return Array.isArray(v) &&
        v.every((t) => typeof t.name === "string" && Array.isArray(t.widgets))
        ? v
        : defaults();
    } catch {
      return defaults();
    }
  });
  const [grouping, setGrouping] = useState("month");
  const [active, setActive] = useState(tabs[0]?.id || ""),
    [newName, setNewName] = useState<string | null>(null),
    [drag, setDrag] = useState<string | null>(null),
    [dragOver, setDragOver] = useState<string | null>(null),
    [adding, setAdding] = useState(false),
    [kind, setKind] = useState("balance");
  const [undo, setUndo] = useState<{
    tabs: Tab[];
    active: string;
    message: string;
  } | null>(null);
  const selected = tabs.find((t) => t.id === active) ||
    tabs[0] || { id: "", name: "", widgets: [] };
  const save = (next: Tab[]) => {
    setUndo(null);
    setTabs(next);
    localStorage.setItem("crm-dashboard-tabs", JSON.stringify(next));
  };
  const update = (widgets: Widget[]) => {
    if (selected.id)
      save(tabs.map((t) => (t.id === selected.id ? { ...t, widgets } : t)));
  };
  return (
    <section className="finance-dashboard">
      <div className="dashboard-toolbar">
        <div
          className="dashboard-tabs"
          role="tablist"
          aria-label="Рабочие столы"
        >
          {tabs.map((t) => (
            <button
              role="tab"
              aria-selected={t.id === selected.id}
              className="btn"
              key={t.id}
              onClick={() => setActive(t.id)}
            >
              {t.name}
            </button>
          ))}
          <button
            className="btn"
            aria-label="Добавить раздел"
            onClick={() => setNewName("")}
          >
            <Plus size={16} />
          </button>
          <button
            type="button"
            className="icon-button dashboard-remove-section"
            disabled={!selected.id}
            aria-label={"Удалить раздел " + selected.name}
            title={
              selected.id
                ? `Удалить раздел «${selected.name}»`
                : "Нет раздела для удаления"
            }
            onClick={() => {
              const next = tabs.filter((t) => t.id !== selected.id);
              const previous = {
                tabs,
                active: selected.id,
                message: `Раздел «${selected.name}» удалён`,
              };
              save(next);
              setActive(next[0]?.id || "");
              setAdding(false);
              setNewName(null);
              setUndo(previous);
            }}
          >
            <Trash2 size={15} />
          </button>
        </div>
        <div className="dashboard-view-controls">
          <label className="dashboard-grouping">
            Группировка{" "}
            <Select
              value={grouping}
              onChange={(e) => setGrouping(e.target.value)}
            >
              <option value="month">Месяцам</option>
              <option value="quarter">Кварталам</option>
              <option value="year">Годам</option>
            </Select>
          </label>
          <button
            className="btn add-chart"
            disabled={!selected.id}
            onClick={() => setAdding(!adding)}
            aria-expanded={adding}
          >
            Добавить график
          </button>
        </div>
      </div>
      {undo && (
        <div className="dashboard-undo" role="status">
          <span>{undo.message}</span>
          <button
            type="button"
            className="text-button"
            onClick={() => {
              const previous = undo;
              save(previous.tabs);
              setActive(previous.active);
            }}
          >
            Отменить удаление
          </button>
        </div>
      )}
      {!tabs.length && newName === null && (
        <div className="dashboard-empty">
          <h2>Разделов пока нет</h2>
          <p>Создайте раздел и добавьте нужные графики.</p>
          <button type="button" className="btn" onClick={() => setNewName("")}>
            Создать раздел
          </button>
        </div>
      )}
      {newName !== null && (
        <form
          className="dashboard-inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newName.trim()) return;
            const t = {
              id: crypto.randomUUID(),
              name: newName.trim(),
              widgets: [],
            };
            save([...tabs, t]);
            setActive(t.id);
            setNewName(null);
          }}
        >
          <input
            aria-label="Название раздела"
            placeholder="Название нового раздела"
            maxLength={60}
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <div className="dashboard-inline-actions">
            <button className="btn primary" disabled={!newName.trim()}>
              Создать раздел
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setNewName(null)}
            >
              Отмена
            </button>
          </div>
        </form>
      )}
      {adding && (
        <div className="dashboard-inline-form">
          <Select
            aria-label="Тип графика"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            {Object.entries(names).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </Select>
          <div className="dashboard-inline-actions">
            <button
              className="btn primary"
              onClick={() => {
                update([
                  ...selected.widgets,
                  widget(kind, kind === "kpi" ? "full" : "small"),
                ]);
                setAdding(false);
              }}
            >
              Добавить
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setAdding(false)}
            >
              Отмена
            </button>
          </div>
        </div>
      )}
      <div className="dashboard-widget-grid">
        {selected.widgets.map((w) => (
          <div
            key={w.id}
            draggable
            onDragStart={(e) => {
              const target = e.target as HTMLElement | null;
              if (target?.closest("button, input, a, .custom-select")) {
                e.preventDefault();
                return;
              }
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", w.id);
              setDrag(w.id);
            }}
            onDragEnd={() => {
              setDrag(null);
              setDragOver(null);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (drag && drag !== w.id && dragOver !== w.id) setDragOver(w.id);
            }}
            onDragLeave={() => {
              if (dragOver === w.id) setDragOver(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              const draggedId = drag || e.dataTransfer.getData("text/plain");
              setDragOver(null);
              setDrag(null);
              if (!draggedId || draggedId === w.id) return;
              const next = [...selected.widgets],
                from = next.findIndex((v) => v.id === draggedId),
                to = next.findIndex((v) => v.id === w.id);
              if (from < 0 || to < 0) return;
              next.splice(to, 0, next.splice(from, 1)[0]);
              update(next);
            }}
            className={
              "dashboard-widget size-" +
              w.size +
              " height-" +
              (w.height || "normal") +
              (drag === w.id ? " is-dragging" : "") +
              (dragOver === w.id ? " is-drag-over" : "")
            }
          >
            <DashboardWidget
              widget={w}
              base={base}
              scope={{
                organization,
                project,
                period,
                scenario,
                range,
                grouping,
              }}
              navigate={navigate}
              onChange={(changed) =>
                update(
                  selected.widgets.map((v) => (v.id === w.id ? changed : v)),
                )
              }
              onHide={() => {
                const previous = {
                  tabs,
                  active: selected.id,
                  message: `График «${names[w.kind]}» удалён`,
                };
                update(selected.widgets.filter((v) => v.id !== w.id));
                setUndo(previous);
              }}
              onDrag={() => setDrag(w.id)}
              onMove={(direction) => {
                const next = [...selected.widgets],
                  i = next.findIndex((v) => v.id === w.id),
                  j = i + direction;
                if (j < 0 || j >= next.length) return;
                [next[i], next[j]] = [next[j], next[i]];
                update(next);
              }}
            />
          </div>
        ))}
      </div>
      {!!selected.id && !selected.widgets.length && (
        <p className="empty-inline">
          На этой вкладке нет графиков. Добавьте первый график.
        </p>
      )}
    </section>
  );
}
function DashboardWidget({
  widget: w,
  base,
  scope,
  navigate,
  onChange,
  onHide,
  onDrag,
  onMove,
}: {
  widget: Widget;
  base: Bootstrap;
  scope: {
    organization: string;
    project: string;
    period: Period;
    scenario: string;
    grouping: string;
    range?: { from: string; to: string };
  };
  navigate: (page: string) => void;
  onChange: (w: Widget) => void;
  onHide: () => void;
  onDrag: () => void;
  onMove: (d: number) => void;
}) {
  const series = w.series || "both";
  const setSeries = (series: string) => onChange({ ...w, series });
  const organization = scope.organization;
  const project = w.project === "global" ? scope.project : w.project;
  const period = w.period === "global" ? scope.period : w.period;
  const params = new URLSearchParams({
    ...(w.period === "global" ? scope.range : {}),
    organization,
    project,
    period,
    scenario: scope.scenario,
  });
  const cash = useQuery({
    queryKey: ["cashflow", params.toString()],
    queryFn: () => get<CashReport>("/api/cashflow?" + params),
    enabled: w.kind !== "profit",
  });
  const pnl = useQuery({
    queryKey: ["widget-pnl", params.toString()],
    queryFn: () => get<Report>("/api/report?" + params),
    enabled: ["profit", "expense"].includes(w.kind),
  });
  const history = useQuery({
    queryKey: ["history", params.toString()],
    queryFn: () =>
      get<{ count: number; months: { month: string; net: number }[] }>(
        "/api/history?" + params,
      ),
    enabled: w.kind === "yoy",
  });
  const c = cash.data,
    r = pnl.data;
  const chart =
    c?.months.map((m, i) => ({
      name: new Date(m + "-15").toLocaleDateString("ru-RU", { month: "short" }),
      planInflow:
        c.rows
          .filter((row) =>
            base.cashCategories.some(
              (cat) => cat.code === row.id && cat.direction === "income",
            ),
          )
          .reduce((s, row) => s + row.values[i].plan, 0) / 100,
      planOutflow:
        -c.rows
          .filter((row) =>
            base.cashCategories.some(
              (cat) => cat.code === row.id && cat.direction === "expense",
            ),
          )
          .reduce((s, row) => s + row.values[i].plan, 0) / 100,
      closing:
        (c.rows.find((r) => r.id === "closing")?.values[i].actual ?? 0) / 100,
      planClosing:
        (c.rows.find((r) => r.id === "closing")?.values[i].plan ?? NaN) / 100,
      profit: r?.rows.find((r) => r.id === "net")?.values[i].actual! / 100,
      plan: r?.rows.find((r) => r.id === "net")?.values[i].plan! / 100,
      inflow:
        c.payments
          .filter(
            (p) =>
              p.paid_on.startsWith(m) &&
              !p.to_account_id &&
              p.direction === "income",
          )
          .reduce((s, p) => s + p.amount_minor, 0) / 100,
      outflow:
        c.payments
          .filter(
            (p) =>
              p.paid_on.startsWith(m) &&
              !p.to_account_id &&
              p.direction === "expense",
          )
          .reduce((s, p) => s + p.amount_minor, 0) / 100,
    })) || [];
  const profitChart =
    r?.months.map((m, i) => ({
      name: new Date(m + "-15").toLocaleDateString("ru-RU", { month: "short" }),
      profit: r.rows.find((row) => row.id === "net")!.values[i].actual / 100,
      plan: r.rows.find((row) => row.id === "net")!.values[i].plan / 100,
    })) || [];
  function groupedChart<T extends { name: string }>(
    data: T[],
    months: string[],
  ) {
    if (scope.grouping === "month") return data;
    const labels = months.map((m) =>
      scope.grouping === "year"
        ? m.slice(0, 4)
        : `${m.slice(0, 4)} Q${Math.ceil(Number(m.slice(5)) / 3)}`,
    );
    return [...new Set(labels)].map((label) => {
      const values = data.filter((_, i) => labels[i] === label);
      return Object.fromEntries(
        Object.keys(values[0] || {}).map((key) => [
          key,
          key === "name"
            ? label
            : key === "closing"
              ? values.at(-1)![key as keyof T]
              : values.reduce(
                  (sum, v) => sum + Number(v[key as keyof T] || 0),
                  0,
                ),
        ]),
      ) as T;
    });
  }
  const cashChart = groupedChart(chart, c?.months || []),
    pnlChart = groupedChart(profitChart, r?.months || []);
  const expenseKind = series === "plan" ? "plan" : "actual";
  const rawExpenses =
    r?.rows
      .filter(
        (r) =>
          [
            "direct",
            "labor",
            "indirect",
            "admin",
            "taxes",
            "depreciation",
            "interest",
            "other_expense",
            "income_tax",
          ].includes(r.id) && r.total[expenseKind] > 0,
      )
      .map((r) => ({ name: r.name, value: r.total[expenseKind] / 100 })) || [];
  const sortedExpenses = [...rawExpenses].sort((a, b) => b.value - a.value);
  const expenses =
    sortedExpenses.length > 4
      ? [
          ...sortedExpenses.slice(0, 3),
          {
            name: "Прочие расходы",
            value: sortedExpenses.slice(3).reduce((s, v) => s + v.value, 0),
          },
        ]
      : sortedExpenses;
  const loading =
    w.kind === "profit"
      ? pnl.isPending
      : w.kind === "expense"
        ? pnl.isPending
        : cash.isPending;
  const error =
    w.kind === "profit" || w.kind === "expense" ? pnl.error : cash.error;
  return (
    <>
      <header className="widget-head">
        <span
          draggable
          onDragStart={onDrag}
          className="widget-drag"
          title="Перетащить виджет"
        >
          <GripVertical size={15} />
        </span>
        <h2>{names[w.kind]}</h2>
        <WidgetSettings title={names[w.kind]}>
          <div className="widget-settings-fields">
            {["profit", "inflow", "outflow", "expense"].includes(w.kind) && (
              <label className="widget-series-setting">
                Данные
                <Select
                  value={series}
                  onChange={(e) => setSeries(e.target.value)}
                >
                  <option value="both">
                    {w.kind === "expense" ? "Факт" : "План и факт"}
                  </option>
                  <option value="plan">План</option>
                  <option value="actual">Факт</option>
                </Select>
              </label>
            )}
            <label>
              Ширина
              <Select
                value={w.size}
                onChange={(e) =>
                  onChange({ ...w, size: e.target.value as Widget["size"] })
                }
              >
                <option value="small">⅓ ширины</option>
                <option value="medium">⅔ ширины</option>
                <option value="full">Вся ширина</option>
              </Select>
            </label>
            <label>
              Высота
              <Select
                value={w.height || "normal"}
                onChange={(e) =>
                  onChange({ ...w, height: e.target.value as Widget["height"] })
                }
              >
                <option value="compact">Компактная</option>
                <option value="normal">Обычная</option>
                <option value="tall">Высокая</option>
              </Select>
            </label>
            <label className="widget-period-setting">
              Период
              <Select
                value={w.period}
                onChange={(e) => onChange({ ...w, period: e.target.value })}
              >
                {["global", "year", "q1", "q2", "q3", "q4"].map((v) => (
                  <option key={v} value={v}>
                    {v === "global"
                      ? "Как на дашборде"
                      : v === "year"
                        ? "Январь–ноябрь"
                        : v.toUpperCase()}
                  </option>
                ))}
              </Select>
            </label>
            <label className="widget-project-setting">
              Проект
              <Select
                value={w.project}
                onChange={(e) => onChange({ ...w, project: e.target.value })}
              >
                <option value="global">Как на дашборде</option>
                <option value="all">Все</option>
                {base.projects
                  .filter(
                    (p) =>
                      organization === "all" ||
                      p.organization_id === organization,
                  )
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </Select>
            </label>
            <div className="button-row">
              <button className="btn" onClick={() => onMove(-1)}>
                Поднять
              </button>
              <button className="btn" onClick={() => onMove(1)}>
                Опустить
              </button>
              <button
                type="button"
                className="text-button widget-delete"
                onClick={onHide}
              >
                <Trash2 size={15} />
                Удалить график
              </button>
            </div>
          </div>
        </WidgetSettings>
      </header>
      {(w.period !== "global" || w.project !== "global") && (
        <small className="widget-scope">
          {w.period === "global" ? "Общий период" : w.period.toUpperCase()} ·{" "}
          {organization === "all"
            ? "Все организации"
            : base.organizations.find((o) => o.id === organization)?.name}{" "}
          ·{" "}
          {project === "all"
            ? "Все проекты"
            : base.projects.find((p) => p.id === project)?.name}
        </small>
      )}
      {loading ? (
        <p className="empty-inline">Загрузка…</p>
      ) : error ? (
        <p role="alert">Не удалось загрузить данные.</p>
      ) : w.kind === "yoy" ? (
        history.isPending ? (
          <p>Загрузка сравнения…</p>
        ) : history.error ? (
          <p role="alert">Не удалось загрузить 2025 год.</p>
        ) : !history.data?.count ? (
          <p className="empty-inline">Нет данных прошлого года.</p>
        ) : (
          <>
            <div className="dashboard-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chart.map((v, i) => ({
                    name: v.name,
                    current: v.inflow - v.outflow,
                    previous: (history.data?.months[i]?.net || 0) / 100,
                  }))}
                >
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis
                    width={76}
                    tick={{ fontSize: 11 }}
                    tickFormatter={axisMoney}
                  />
                  <Tooltip
                    formatter={(v) =>
                      Number(v).toLocaleString("ru-RU") + " BYN"
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="previous" name="2025 · мок" fill="#bac4bd" />
                  <Bar dataKey="current" name="2026 · мок" fill="#587768" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <small className="muted">
              Синтетические данные; сопоставимые даты.
            </small>
          </>
        )
      ) : w.kind === "kpi" && c ? (
        <div className="treasury-kpis">
          {[
            ["Остаток на конец", c.closing, "closing"],
            ["Поступления", c.inflow, "inflow"],
            ["Выбытия", c.outflow, "outflow"],
            ["Чистый поток", c.net, "net"],
          ].map(([label, value, key]) => {
            const values = chart.map((v) =>
              key === "net"
                ? v.inflow - v.outflow
                : v[key as "closing" | "inflow" | "outflow"],
            );
            const previous = values.at(-2),
              last = values.at(-1);
            const change = previous
              ? ((last! - previous) / Math.abs(previous)) * 100
              : null;
            return (
              <div key={label}>
                <span>{label}</span>
                <strong>
                  {money(value as number | null)} <small>BYN</small>
                </strong>
                {value !== null && (
                  <div className="kpi-spark">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={values.map((value) => ({ value }))}>
                        <Line
                          dataKey="value"
                          stroke="#587768"
                          dot={false}
                          isAnimationActive={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
                <small
                  className={
                    "kpi-trend " +
                    (change === null || change === 0
                      ? ""
                      : change > 0
                        ? "positive"
                        : "negative")
                  }
                >
                  {change !== null &&
                    change !== 0 &&
                    (change > 0 ? (
                      <TrendingUp size={14} aria-hidden="true" />
                    ) : (
                      <TrendingDown size={14} aria-hidden="true" />
                    ))}
                  <span>
                    {change === null
                      ? "Нет базы сравнения"
                      : `${change > 0 ? "+" : ""}${change.toFixed(1)}% к предыдущему месяцу`}
                  </span>
                </small>
              </div>
            );
          })}
        </div>
      ) : w.kind === "expense" ? (
        expenses.length ? (
          <div className="dashboard-chart expense-chart">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={expenses}
                  dataKey="value"
                  nameKey="name"
                  innerRadius="55%"
                  outerRadius="85%"
                >
                  {expenses.map((_, i) => (
                    <Cell
                      key={i}
                      fill={["#486b5a", "#87988d", "#bac4bd", "#dfe3df"][i % 4]}
                    />
                  ))}
                </Pie>
                <Tooltip
                  itemStyle={{ color: "var(--text)" }}
                  labelStyle={{ color: "var(--text)" }}
                  formatter={(v) => Number(v).toLocaleString("ru-RU") + " BYN"}
                />
                <Legend
                  formatter={(value) => (
                    <span style={{ color: "var(--text)" }}>{value}</span>
                  )}
                  layout="horizontal"
                  align="center"
                  verticalAlign="bottom"
                  wrapperStyle={{
                    fontSize: 12,
                    width: "100%",
                    lineHeight: "20px",
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="empty-inline">Нет данных для отображения</p>
        )
      ) : w.kind === "balance" && c?.closing === null ? (
        <p className="empty-inline">
          Остатки по объектам не распределяются. Выберите все проекты.
        </p>
      ) : (
        <>
          <div className="dashboard-chart">
            <ResponsiveContainer width="100%" height="100%">
              {w.kind === "balance" || w.kind === "profit" ? (
                <LineChart
                  margin={{ top: 12, right: 16, bottom: 4, left: 0 }}
                  data={w.kind === "profit" ? pnlChart : cashChart}
                >
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11 }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    width={76}
                    tickFormatter={axisMoney}
                  />
                  <Tooltip
                    formatter={(v) =>
                      Number(v).toLocaleString("ru-RU") + " BYN"
                    }
                  />
                  {["profit", "balance"].includes(w.kind) &&
                    series !== "actual" && (
                      <Line
                        dataKey={w.kind === "balance" ? "planClosing" : "plan"}
                        name="План"
                        stroke="#999"
                        strokeDasharray="4 4"
                        dot={false}
                      />
                    )}
                  {(w.kind === "balance" || series !== "plan") && (
                    <Line
                      dataKey={w.kind === "balance" ? "closing" : "profit"}
                      name="Факт"
                      stroke="#486b5a"
                      dot={false}
                    />
                  )}
                </LineChart>
              ) : (
                <BarChart
                  margin={{ top: 12, right: 8, bottom: 4, left: 0 }}
                  data={cashChart}
                >
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    width={76}
                    tickFormatter={axisMoney}
                  />
                  <Tooltip
                    formatter={(v) =>
                      Number(v).toLocaleString("ru-RU") + " BYN"
                    }
                  />
                  {series !== "actual" && (
                    <Bar
                      dataKey={
                        w.kind === "inflow" ? "planInflow" : "planOutflow"
                      }
                      name="План"
                      fill="#bac4bd"
                    />
                  )}
                  {series !== "plan" && (
                    <Bar dataKey={w.kind} name="Факт" fill="#587768" />
                  )}
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
          {w.kind === "balance" && (
            <small className="muted">
              План — начальные остатки и утверждённые бюджеты сценария.
            </small>
          )}
        </>
      )}
      <button
        className="text-button widget-report-link"
        onClick={() =>
          navigate(["expense", "profit"].includes(w.kind) ? "pnl" : "cash")
        }
      >
        Открыть отчёт
      </button>
    </>
  );
}
