import { useState, useEffect, useRef, useMemo, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  useReactTable,
  getCoreRowModel,
  flexRender,
  type ColumnDef,
} from "@tanstack/react-table";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  LayoutDashboard,
  ChartNoAxesCombined,
  ArrowDownUp,
  CalendarDays,
  FolderKanban,
  BookOpen,
  Truck,
  ShoppingCart,
  Settings2,
  ChevronRight,
  ChevronDown,
  Plus,
  X,
  Download,
  Menu,
  Plug,
  MoveUp,
  MoveDown,
  GripVertical,
  Info,
  RefreshCw,
  Search,
  Sparkles,
  Check,
} from "lucide-react";
import { get } from "./api";
import type {
  Bootstrap,
  Report,
  ReportRow,
  Entry,
  Metric,
  Period,
} from "../../shared/types";
const periodNames: Record<Period, string> = {
  year: "Январь — ноябрь 2026",
  q1: "I квартал 2026",
  q2: "II квартал 2026",
  q3: "III квартал 2026",
  q4: "Октябрь — ноябрь 2026",
};
const monthName = (s: string) =>
  new Date(`${s}-15T12:00:00`)
    .toLocaleDateString("ru-RU", { month: "short" })
    .replace(".", "");
const fmt = (v: number | null | undefined, dec = 0) =>
  v == null || !Number.isFinite(v)
    ? "—"
    : new Intl.NumberFormat("ru-RU", {
        maximumFractionDigits: dec,
        minimumFractionDigits: dec,
      }).format(v);
const money = (v: number, compact = false) =>
  fmt(v / 100 / (compact ? 1000 : 1), compact ? 0 : 2);
const pct = (v: number | null | undefined) =>
  v == null || !Number.isFinite(v) ? "—" : `${fmt(v, 1)} %`;
const widgetNames: Record<string, string> = {
  metrics: "Ключевые показатели",
  trend: "Прибыль по месяцам",
  costs: "Структура расходов",
  projects: "Экономика объектов",
};
function readWidgets(): string[] {
  try {
    const value = JSON.parse(
      localStorage.getItem("crm-builders-widgets") || "null",
    );
    return Array.isArray(value) && value.every((x) => x in widgetNames)
      ? [...new Set(value)]
      : Object.keys(widgetNames);
  } catch {
    return Object.keys(widgetNames);
  }
}
function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={wide ? "modal wide" : "modal"}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="modal-head">
        <h2>{title}</h2>
        <button className="icon-button" aria-label="Закрыть" onClick={close}>
          <X size={20} />
        </button>
      </div>
      <div className="modal-body">{children}</div>
    </dialog>
  );
}
function Button({
  children,
  onClick,
  primary = false,
  title,
}: {
  children: ReactNode;
  onClick: () => void;
  primary?: boolean;
  title?: string;
}) {
  return (
    <button
      className={primary ? "btn primary" : "btn"}
      onClick={onClick}
      title={title}
    >
      {children}
    </button>
  );
}
function State({
  loading,
  error,
  retry,
}: {
  loading?: boolean;
  error?: Error | null;
  retry?: () => void;
}) {
  return (
    <div className="data-state" role={error ? "alert" : "status"}>
      <RefreshCw size={24} />
      <h2>
        {loading
          ? "Загружаем финансовую модель"
          : "Не удалось загрузить данные"}
      </h2>
      <p>{loading ? "Получаем отчёт из локальной базы." : error?.message}</p>
      {retry && <Button onClick={retry}>Повторить загрузку</Button>}
    </div>
  );
}
export default function App() {
  const sidebarRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const [page, setPage] = useState(
    location.hash === "#pnl" ? "pnl" : "dashboard",
  );
  const [organization, setOrganization] = useState("all");
  const [project, setProject] = useState("all");
  const [period, setPeriod] = useState<Period>("year");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [panel, setPanel] = useState<string | null>(null);
  const [widgets, setWidgets] = useState(readWidgets);
  const [detail, setDetail] = useState<{
    row: ReportRow;
    month?: string;
  } | null>(null);
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string[]>(["revenue", "direct"]);
  const [unit, setUnit] = useState<"full" | "thousands">("thousands");
  const [showPlan, setShowPlan] = useState(true);
  const bootstrap = useQuery({
    queryKey: ["bootstrap"],
    queryFn: ({ signal }) => get<Bootstrap>("/api/bootstrap", signal),
  });
  const params = new URLSearchParams({
    organization,
    project,
    period,
  }).toString();
  const query = useQuery({
    queryKey: ["report", organization, project, period],
    queryFn: ({ signal }) => get<Report>(`/api/report?${params}`, signal),
    enabled: !!bootstrap.data,
  });
  const data = query.data;
  const base = bootstrap.data;
  useEffect(() => {
    if (!mobileMenu) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sidebarRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => {
      document.body.style.overflow = previous;
      menuRef.current?.focus();
    };
  }, [mobileMenu]);
  useEffect(() => {
    localStorage.setItem("crm-builders-widgets", JSON.stringify(widgets));
  }, [widgets]);
  useEffect(() => {
    const fn = () => setPage(location.hash === "#pnl" ? "pnl" : "dashboard");
    window.addEventListener("hashchange", fn);
    return () => window.removeEventListener("hashchange", fn);
  }, []);
  const navigate = (p: string) => {
    setPage(p);
    location.hash = p === "pnl" ? "pnl" : "dashboard";
    setMobileMenu(false);
  };
  const openPnl = (id?: string) => {
    if (id) setProject(id);
    navigate("pnl");
  };
  const currentProjects =
    base?.projects.filter(
      (p) => organization === "all" || p.organization_id === organization,
    ) || [];
  const children = new Set(
    base?.categories.filter((c) => c.parent_code).map((c) => c.code),
  );
  const visibleRows =
    data?.rows.filter((row) => {
      if (search) return row.name.toLowerCase().includes(search.toLowerCase());
      if (!children.has(row.id)) return true;
      const parent = base?.categories.find(
        (c) => c.code === row.id,
      )?.parent_code;
      return !!parent && expanded.includes(parent);
    }) || [];
  const totals = data?.totals;
  function exportCsv() {
    if (!data) return;
    const rows = [
      [
        "Статья",
        ...data.months.flatMap((m) => [`${m} факт BYN`, `${m} план BYN`]),
        "Итого факт",
        "Итого план",
      ],
      ...data.rows.map((r) => [
        r.name,
        ...r.values.flatMap((v) => [
          Number.isFinite(v.actual)
            ? String(r.type === "percent" ? v.actual : v.actual / 100)
            : "",
          Number.isFinite(v.plan)
            ? String(r.type === "percent" ? v.plan : v.plan / 100)
            : "",
        ]),
        Number.isFinite(r.total.actual)
          ? String(r.type === "percent" ? r.total.actual : r.total.actual / 100)
          : "",
        Number.isFinite(r.total.plan)
          ? String(r.type === "percent" ? r.total.plan : r.total.plan / 100)
          : "",
      ]),
    ];
    const csv =
      "\uFEFF" +
      rows
        .map((row) =>
          row.map((v) => '"' + v.replaceAll('"', '""') + '"').join(";"),
        )
        .join("\r\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "crm-builders-pnl-demo.csv";
    a.click();
    URL.revokeObjectURL(url);
  }
  const nav = [
    {
      title: "Обзор",
      items: [
        ["dashboard", "Рабочий стол", LayoutDashboard],
        ["ai", "ИИ-помощник", Sparkles],
      ],
    },
    {
      title: "Финансы",
      items: [
        ["pnl", "Прибыли и убытки", ChartNoAxesCombined],
        ["cash", "Движение денег", ArrowDownUp],
        ["planning", "Планирование", CalendarDays],
      ],
    },
    {
      title: "Управление",
      items: [
        ["projects", "Проекты и тендеры", FolderKanban],
        ["procurement", "Закупки", ShoppingCart],
        ["logistics", "Логистика", Truck],
        ["dictionaries", "Справочники", BookOpen],
      ],
    },
  ];
  // Intent: director identifies an object losing margin. Hierarchy: profit and object cost-to-budget evidence.
  // Palette: concrete blue-grey ground, ink text, blue only on actual chart data. Depth: flat planes, rules, floating dialogs.
  // Surfaces: canvas #f2f4f7 and white. Type: Geist Variable 14/16/24/30 with tabular figures. Spacing: 4px base.
  return (
    <div className="app-shell">
      <a
        className="skip"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        К содержимому
      </a>
      <div className="mobile-head" inert={mobileMenu}>
        <button
          ref={menuRef}
          aria-label="Открыть меню"
          className="icon-button"
          onClick={() => setMobileMenu(true)}
        >
          <Menu size={22} />
        </button>
        <b>CRM Builders</b>
        <span>Демо</span>
      </div>
      <aside
        ref={sidebarRef}
        role={mobileMenu ? "dialog" : undefined}
        aria-modal={mobileMenu || undefined}
        onKeyDown={(e) => {
          if (!mobileMenu) return;
          if (e.key === "Escape") {
            setMobileMenu(false);
            return;
          }
          if (e.key === "Tab") {
            const items =
              sidebarRef.current?.querySelectorAll<HTMLButtonElement>(
                "button:not(:disabled)",
              );
            if (!items?.length) return;
            const first = items[0],
              last = items[items.length - 1];
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault();
              last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first.focus();
            }
          }
        }}
        className={mobileMenu ? "sidebar mobile-open" : "sidebar"}
        aria-label="Основная навигация"
      >
        <div className="brand">
          <svg
            width="30"
            height="30"
            viewBox="0 0 30 30"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M4 24V7h10v17M16 24V13h10v11M2 25h26M8 11h2m-2 5h2m-2 5h2m12-4h1m-1 4h1"
              stroke="currentColor"
              strokeWidth="1.8"
            />
          </svg>
          <div>
            <strong>CRM Builders</strong>
            <span>Управление строительством</span>
          </div>
          <button
            className="icon-button mobile-close"
            aria-label="Закрыть меню"
            onClick={() => setMobileMenu(false)}
          >
            <X size={20} />
          </button>
        </div>
        <div className="workspace">
          <span className="workspace-mark">СГ</span>
          <div>
            <b>СтройГрупп</b>
            <small>Демонстрационная компания</small>
          </div>
        </div>
        <nav>
          {nav.map((group) => (
            <div className="nav-group" key={group.title}>
              <p>{group.title}</p>
              {group.items.map(([id, label, Icon]) => {
                const I = Icon as typeof LayoutDashboard;
                const active = page === id;
                const enabled = ["dashboard", "pnl", "ai"].includes(
                  id as string,
                );
                return (
                  <button
                    key={id as string}
                    className={`nav-link ${active ? "selected" : ""}`}
                    aria-current={active ? "page" : undefined}
                    disabled={!enabled}
                    title={!enabled ? "Следующий этап разработки" : undefined}
                    onClick={() =>
                      id === "ai" ? setPanel("ai") : navigate(id as string)
                    }
                  >
                    <I size={17} strokeWidth={1.6} />
                    <span>{label as string}</span>
                    {!enabled && <small>позже</small>}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="nav-link" onClick={() => setPanel("integrations")}>
            <Plug size={17} />
            <span>Интеграции</span>
            <small>0 / 4</small>
          </button>
          <div className="profile">
            <span className="avatar">Р</span>
            <div>
              <b>Руководитель</b>
              <small>Локальный деморежим</small>
            </div>
          </div>
        </div>
      </aside>
      <main id="main" inert={mobileMenu} tabIndex={-1} className="canvas">
        <header className="page-head">
          <div>
            <div className="breadcrumb">
              Компания <ChevronRight size={13} />{" "}
              {page === "pnl" ? "Финансы" : "Обзор"}
            </div>
            <h1>{page === "pnl" ? "Прибыли и убытки" : "Рабочий стол"}</h1>
            <p>
              {page === "pnl"
                ? "Доходы, расходы и результат по начислениям"
                : "Финансовый результат строительных объектов"}
            </p>
          </div>
          <div className="head-actions">
            {page === "pnl" ? (
              <>
                <Button onClick={exportCsv}>
                  <Download size={16} />
                  Экспорт CSV
                </Button>
                <Button onClick={() => setPanel("settings")}>
                  <Settings2 size={16} />
                  Настройки
                </Button>
              </>
            ) : (
              <Button onClick={() => setPanel("widgets")}>
                <Plus size={17} />
                Добавить виджет
              </Button>
            )}
          </div>
        </header>
        <div className="demo-note">
          <Info size={15} />
          <span>
            Демонстрационные данные · BYN · факт по ноябрь 2026 включительно
          </span>
          <button onClick={() => setPanel("integrations")}>
            Источники данных
          </button>
        </div>
        <section className="filter-bar" aria-label="Фильтры отчёта">
          <label>
            <span>Организация</span>
            <select
              value={organization}
              onChange={(e) => {
                setOrganization(e.target.value);
                setProject("all");
              }}
            >
              <option value="all">Все организации</option>
              {base?.organizations.map((o) => (
                <option value={o.id} key={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
          <label className="project-filter">
            <span>Объект</span>
            <select
              value={project}
              onChange={(e) => setProject(e.target.value)}
            >
              <option value="all">Все объекты</option>
              {currentProjects.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Период</span>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as Period)}
            >
              {Object.entries(periodNames).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <button
            className="icon-button refresh"
            aria-label="Обновить данные"
            disabled={query.isFetching}
            onClick={() => query.refetch()}
          >
            <RefreshCw size={17} />
          </button>
          {(organization !== "all" ||
            project !== "all" ||
            period !== "year") && (
            <button
              className="text-button"
              onClick={() => {
                setOrganization("all");
                setProject("all");
                setPeriod("year");
              }}
            >
              Сбросить
            </button>
          )}
        </section>
        {bootstrap.isPending || (!!bootstrap.data && query.isPending) ? (
          <State loading />
        ) : bootstrap.error || query.error ? (
          <State
            error={bootstrap.error || query.error}
            retry={() => {
              bootstrap.refetch();
              query.refetch();
            }}
          />
        ) : (
          data &&
          base && (
            <>
              {page === "dashboard" ? (
                <Dashboard
                  report={data}
                  widgets={widgets}
                  openPnl={openPnl}
                  openWidgets={() => setPanel("widgets")}
                />
              ) : (
                <>
                  <div className="report-summary">
                    <div>
                      <span>Выручка</span>
                      <b>
                        {money(totals!.revenue.actual, true)}{" "}
                        <small>тыс. BYN</small>
                      </b>
                    </div>
                    <div>
                      <span>EBITDA</span>
                      <b>
                        {money(totals!.ebitda.actual, true)}{" "}
                        <small>тыс. BYN</small>
                      </b>
                    </div>
                    <div>
                      <span>Чистая прибыль</span>
                      <b>
                        {money(totals!.profit.actual, true)}{" "}
                        <small>тыс. BYN</small>
                      </b>
                    </div>
                    <div>
                      <span>Рентабельность продаж</span>
                      <b>
                        {totals!.revenue.actual
                          ? pct(
                              (totals!.profit.actual / totals!.revenue.actual) *
                                100,
                            )
                          : "—"}
                      </b>
                    </div>
                  </div>
                  <section className="report-panel">
                    <div className="report-toolbar">
                      <div className="search">
                        <Search size={16} />
                        <input
                          aria-label="Поиск статьи"
                          placeholder="Найти статью"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                        />
                      </div>
                      <div className="report-tools">
                        <button
                          className="text-button"
                          onClick={() =>
                            setExpanded(
                              expanded.length
                                ? []
                                : data.rows
                                    .filter((r) => r.children?.length)
                                    .map((r) => r.id),
                            )
                          }
                        >
                          {expanded.length
                            ? "Свернуть статьи"
                            : "Раскрыть статьи"}
                        </button>
                        <span className="unit">
                          {unit === "thousands" ? "тыс. BYN" : "BYN"} · без НДС
                        </span>
                      </div>
                    </div>
                    <p className="table-hint">
                      В ячейке: факт{showPlan ? " / план" : ""}. Нажмите на
                      сумму факта, чтобы открыть документы. Таблицу можно
                      прокручивать.
                    </p>
                    <div
                      className="table-scroll"
                      tabIndex={0}
                      aria-label="Таблица ОПиУ с горизонтальной прокруткой"
                    >
                      <table className="pnl-table">
                        <thead>
                          <tr>
                            <th scope="col">Статья отчёта</th>
                            {data.months.map((m) => (
                              <th scope="col" key={m}>
                                {monthName(m)}
                                <small>2026</small>
                              </th>
                            ))}
                            <th scope="col" className="total-col">
                              Итого
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {visibleRows.map((row) => (
                            <tr
                              key={row.id}
                              className={`${row.type === "total" ? "subtotal" : ""} ${row.id === "net" ? "net-row" : ""} ${row.type === "percent" ? "percent-row" : ""} ${children.has(row.id) ? "child-row" : ""}`}
                            >
                              <th scope="row">
                                <div className="row-title">
                                  {row.children?.length ? (
                                    <button
                                      className="expand-btn"
                                      aria-label={`${expanded.includes(row.id) ? "Свернуть" : "Раскрыть"} ${row.name}`}
                                      aria-expanded={expanded.includes(row.id)}
                                      onClick={() =>
                                        setExpanded(
                                          expanded.includes(row.id)
                                            ? expanded.filter(
                                                (x) => x !== row.id,
                                              )
                                            : [...expanded, row.id],
                                        )
                                      }
                                    >
                                      {expanded.includes(row.id) ? (
                                        <ChevronDown size={15} />
                                      ) : (
                                        <ChevronRight size={15} />
                                      )}
                                    </button>
                                  ) : (
                                    <span className="expand-spacer" />
                                  )}
                                  <span>{row.name}</span>
                                  {row.formula && (
                                    <button
                                      className="formula-btn"
                                      aria-label={`Формула: ${row.name}`}
                                      onClick={() =>
                                        setPanel(`formula:${row.id}`)
                                      }
                                    >
                                      <Info size={13} />
                                    </button>
                                  )}
                                </div>
                              </th>
                              {[...row.values, row.total].map((value, i) => (
                                <td
                                  key={i}
                                  className={
                                    i === row.values.length ? "total-col" : ""
                                  }
                                >
                                  <ValueCell
                                    row={row}
                                    value={value}
                                    unit={unit}
                                    showPlan={showPlan}
                                    onClick={() =>
                                      setDetail({ row, month: data.months[i] })
                                    }
                                  />
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {!visibleRows.length && (
                        <div className="empty-inline">
                          Статья не найдена. Измените запрос.
                        </div>
                      )}
                    </div>
                    <div className="table-foot">
                      <span>
                        {data.entriesCount} документов факта ·{" "}
                        {data.months.length} мес.
                      </span>
                      <span>
                        Формулы демомодели ·{" "}
                        <button
                          className="text-button"
                          onClick={() => setPanel("method")}
                        >
                          Методика расчёта
                        </button>
                      </span>
                    </div>
                  </section>
                </>
              )}
              <footer className="page-footer">
                <span>CRM Builders · локальная версия 0.1</span>
                <span>Синтетический набор · внешние системы не подключены</span>
              </footer>
            </>
          )
        )}
      </main>
      {panel === "widgets" && (
        <Modal title="Виджеты рабочего стола" close={() => setPanel(null)}>
          <p className="muted">Состав и порядок сохраняются в этом браузере.</p>
          <div className="widget-options">
            {[
              ...widgets,
              ...Object.keys(widgetNames).filter((w) => !widgets.includes(w)),
            ].map((id, i) => (
              <div className="widget-option" key={id}>
                <GripVertical size={16} />
                <label>
                  <input
                    type="checkbox"
                    checked={widgets.includes(id)}
                    onChange={() =>
                      setWidgets(
                        widgets.includes(id)
                          ? widgets.filter((x) => x !== id)
                          : [...widgets, id],
                      )
                    }
                  />
                  {widgetNames[id]}
                </label>
                <button
                  className="icon-button"
                  aria-label={`Поднять ${widgetNames[id]}`}
                  disabled={!widgets.includes(id) || i === 0}
                  onClick={() => {
                    const next = [...widgets];
                    [next[i - 1], next[i]] = [next[i], next[i - 1]];
                    setWidgets(next);
                  }}
                >
                  <MoveUp size={15} />
                </button>
                <button
                  className="icon-button"
                  aria-label={`Опустить ${widgetNames[id]}`}
                  disabled={!widgets.includes(id) || i === widgets.length - 1}
                  onClick={() => {
                    const next = [...widgets];
                    [next[i + 1], next[i]] = [next[i], next[i + 1]];
                    setWidgets(next);
                  }}
                >
                  <MoveDown size={15} />
                </button>
              </div>
            ))}
          </div>
          <div className="modal-actions">
            <Button onClick={() => setWidgets(Object.keys(widgetNames))}>
              Сбросить состав
            </Button>
            <Button primary onClick={() => setPanel(null)}>
              <Check size={16} />
              Готово
            </Button>
          </div>
        </Modal>
      )}
      {panel === "settings" && (
        <Modal title="Настройки отчёта" close={() => setPanel(null)}>
          <label className="settings-field">
            Единицы отображения
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value as "full" | "thousands")}
            >
              <option value="thousands">Тысячи BYN</option>
              <option value="full">BYN, с копейками</option>
            </select>
          </label>
          <label className="check-field">
            <input
              type="checkbox"
              checked={showPlan}
              onChange={(e) => setShowPlan(e.target.checked)}
            />
            Показывать план под фактом
          </label>
          <p className="muted">
            Сценарий: «Основной бюджет». Расходы показаны положительными суммами
            и вычитаются в формулах прибыли.
          </p>
          <Button primary onClick={() => setPanel(null)}>
            Применить
          </Button>
        </Modal>
      )}
      {panel === "integrations" && (
        <Modal title="Источники данных" close={() => setPanel(null)}>
          <p>
            Сейчас экраны работают с локальной PostgreSQL-базой и синтетическими
            операциями.
          </p>
          {["Финансист", "1С", "Битрикс24", "БелТрансСпутник"].map((name) => (
            <div className="integration" key={name}>
              <span>{name}</span>
              <small>Не подключён</small>
            </div>
          ))}
          <p className="muted">
            Вход в Финансист в исследовательском браузере не является
            API-интеграцией CRM.
          </p>
        </Modal>
      )}
      {panel === "ai" && (
        <Modal title="ИИ-помощник" close={() => setPanel(null)}>
          <p>Этот модуль запланирован на следующий этап.</p>
          <p className="muted">
            Помощник сможет объяснять отчёты и искать ответы в документах с
            учётом прав пользователя. Провайдер ИИ и доступ к файлам пока не
            подключены.
          </p>
          <Button
            onClick={() => {
              setPanel(null);
              navigate("pnl");
            }}
          >
            Открыть финансовый отчёт
          </Button>
        </Modal>
      )}
      {panel === "method" && (
        <Modal title="Методика демомодели" close={() => setPanel(null)}>
          <p>
            Прибыль рассчитывается по начислениям без НДС. Валовая прибыль
            учитывает прямые расходы и продуктивный персонал. EBITDA
            дополнительно учитывает косвенные расходы, административный персонал
            и операционные налоги.
          </p>
          <p>
            Проценты, амортизация и налог на прибыль вычитаются далее. Прочие
            доходы прибавляются. Накопленная прибыль считается с начала года,
            включая месяцы до выбранного квартала. Итоговая рентабельность
            рассчитывается из итогов дохода и прибыли.
          </p>
          <p className="muted">
            Это согласованная арифметика синтетического набора, а не
            подтверждённые формулы аккаунта Финансиста. Метод распределения
            накладных затрат и налоговую политику предстоит согласовать.
          </p>
        </Modal>
      )}
      {panel?.startsWith("formula:") && (
        <Modal
          title={
            data?.rows.find((r) => r.id === panel.slice(8))?.name || "Формула"
          }
          close={() => setPanel(null)}
        >
          <p>{data?.rows.find((r) => r.id === panel.slice(8))?.formula}</p>
          <p className="muted">
            Формула демомодели; требуется сверка с правилами вашей компании.
          </p>
        </Modal>
      )}
      {detail && base && (
        <Documents
          detail={detail}
          close={() => setDetail(null)}
          params={params}
          base={base}
        />
      )}
    </div>
  );
}
function ValueCell({
  row,
  value,
  unit,
  showPlan,
  onClick,
}: {
  row: ReportRow;
  value: Metric;
  unit: string;
  showPlan: boolean;
  onClick: () => void;
}) {
  const percent = row.type === "percent";
  const text = (v: number) =>
    percent ? pct(v) : unit === "thousands" ? fmt(v / 100000, 0) : money(v);
  const delta = value.actual - value.plan;
  const favorable = row.expense ? delta < 0 : delta > 0;
  return (
    <div className="value-cell">
      {percent || row.id === "accumulated" ? (
        <span>{text(value.actual)}</span>
      ) : (
        <button
          className="fact-value"
          onClick={onClick}
          aria-label={`${row.name}, факт ${text(value.actual)}, открыть документы`}
        >
          {text(value.actual)}
        </button>
      )}
      {showPlan && <small title="План">{text(value.plan)}</small>}
      {row.id === "net" && value.plan !== 0 && delta !== 0 && (
        <span
          className={`variance ${favorable ? "positive" : "negative"}`}
          title="Отклонение от плана"
        >
          {delta > 0 ? "+" : ""}
          {pct((delta / Math.abs(value.plan)) * 100)}
        </span>
      )}
    </div>
  );
}
function Dashboard({
  report: r,
  widgets,
  openPnl,
  openWidgets,
}: {
  report: Report;
  widgets: string[];
  openPnl: (id?: string) => void;
  openWidgets: () => void;
}) {
  const byId = (id: string) => r.rows.find((row) => row.id === id)!;
  const net = byId("net");
  const rev = byId("revenue");
  const costs = r.rows.filter((row) =>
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
    ].includes(row.id),
  );
  const chart = r.months.map((m, i) => ({
    name: monthName(m),
    actual: net.values[i].actual / 100000,
    plan: net.values[i].plan / 100000,
  }));
  const risk = r.projectSummary
    .filter((p) => p.profit.actual < p.profit.plan)
    .sort(
      (a, b) =>
        a.profit.actual - a.profit.plan - (b.profit.actual - b.profit.plan),
    );
  return (
    <>
      <div className="finding">
        <div>
          <h2>
            {risk.length
              ? `${risk.length} ${risk.length === 1 ? "объект" : "объекта"} с прибылью ниже плана`
              : "Прибыль объектов соответствует плану"}
          </h2>
          <p>
            {risk[0]
              ? `${risk[0].project.name}: отклонение ${money(risk[0].profit.actual - risk[0].profit.plan, true)} тыс. BYN за выбранный период.`
              : "Сравните фактический результат с утверждённым бюджетом."}
          </p>
        </div>
        <Button primary onClick={() => openPnl(risk[0]?.project.id)}>
          Разобрать отклонение
        </Button>
      </div>
      <div className="dashboard-grid">
        {widgets.map((id) =>
          id === "metrics" ? (
            <section
              key={id}
              className="kpi-strip widget-full"
              aria-label="Ключевые показатели"
            >
              {[
                { label: "Выручка", value: r.totals.revenue },
                { label: "Все расходы", value: r.totals.cost },
                { label: "Чистая прибыль", value: r.totals.profit },
                { label: "Рентабельность продаж", value: null },
              ].map((m, i) => (
                <div className="kpi" key={m.label}>
                  <span>{m.label}</span>
                  <b>
                    {m.value
                      ? money(m.value.actual, true)
                      : r.totals.revenue.actual
                        ? pct(
                            (r.totals.profit.actual / r.totals.revenue.actual) *
                              100,
                          )
                        : "—"}
                  </b>
                  <small>
                    {m.value
                      ? `План ${money(m.value.plan, true)} тыс. BYN`
                      : `План ${r.totals.revenue.plan ? pct((r.totals.profit.plan / r.totals.revenue.plan) * 100) : "—"}`}
                  </small>
                  {i === 0 && <em>тыс. BYN · без НДС</em>}
                  {i === 2 && (
                    <em>
                      Включая прочие доходы +
                      {money(byId("other_income").total.actual, true)} тыс.
                    </em>
                  )}
                </div>
              ))}
            </section>
          ) : id === "trend" ? (
            <section
              className={`panel trend-panel ${!widgets.includes("costs") || Math.abs(widgets.indexOf("costs") - widgets.indexOf("trend")) > 1 ? "widget-full" : ""}`}
              key={id}
            >
              <div className="section-head">
                <div>
                  <h2>Прибыль по месяцам</h2>
                  <p>Чистая прибыль · тыс. BYN</p>
                </div>
                <div className="chart-legend">
                  <span>
                    <i className="swatch actual" />
                    Факт
                  </span>
                  <span>
                    <i className="swatch plan" />
                    План
                  </span>
                </div>
              </div>
              <div
                className="chart"
                role="img"
                aria-label="Линейный график чистой прибыли: факт и план по месяцам. Точные значения в таблице ОПиУ."
              >
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={chart}
                    margin={{ top: 12, right: 12, bottom: 0, left: -12 }}
                  >
                    <CartesianGrid vertical={false} stroke="var(--rule)" />
                    <XAxis
                      dataKey="name"
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 12, fill: "var(--muted)" }}
                    />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 12, fill: "var(--muted)" }}
                      width={56}
                    />
                    <Tooltip
                      formatter={(v) => `${fmt(Number(v), 1)} тыс. BYN`}
                      contentStyle={{
                        border: "1px solid var(--border)",
                        borderRadius: 6,
                      }}
                    />
                    <Line
                      dataKey="plan"
                      name="План"
                      stroke="var(--comparison)"
                      strokeDasharray="5 5"
                      strokeWidth={1.5}
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      dataKey="actual"
                      name="Факт"
                      stroke="var(--data)"
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <button
                className="text-button chart-link"
                onClick={() => openPnl()}
              >
                Смотреть отчёт о прибыли
              </button>
            </section>
          ) : id === "costs" ? (
            <section
              className={`panel cost-panel ${!widgets.includes("trend") || Math.abs(widgets.indexOf("costs") - widgets.indexOf("trend")) > 1 ? "widget-full" : ""}`}
              key={id}
            >
              <div className="section-head">
                <div>
                  <h2>Структура расходов</h2>
                  <p>{money(r.totals.cost.actual, true)} тыс. BYN за период</p>
                </div>
              </div>
              <div className="cost-list">
                {costs
                  .sort((a, b) => b.total.actual - a.total.actual)
                  .slice(0, 5)
                  .map((c) => (
                    <div className="cost-item" key={c.id}>
                      <div>
                        <span>{c.name}</span>
                        <b>{money(c.total.actual, true)}</b>
                      </div>
                      <div className="cost-track">
                        <span
                          style={{
                            width: `${r.totals.cost.actual ? (c.total.actual / r.totals.cost.actual) * 100 : 0}%`,
                          }}
                        />
                      </div>
                      <small>
                        {r.totals.cost.actual
                          ? pct((c.total.actual / r.totals.cost.actual) * 100)
                          : "—"}{" "}
                        от всех расходов
                      </small>
                    </div>
                  ))}
              </div>
            </section>
          ) : (
            <section key={id} className="panel widget-full projects-panel">
              <div className="section-head">
                <div>
                  <h2>Экономика объектов</h2>
                  <p>{r.projectSummary.length} объекта · начисления без НДС</p>
                </div>
                <button className="text-button" onClick={() => openPnl()}>
                  Все статьи отчёта
                </button>
              </div>
              <div className="project-table-wrap">
                <table className="project-table">
                  <thead>
                    <tr>
                      <th>Строительный объект</th>
                      <th>Выручка, тыс. BYN</th>
                      <th>Расходы к бюджету</th>
                      <th>Прибыль, тыс. BYN</th>
                      <th>Маржа</th>
                      <th>
                        <span className="sr-only">Действие</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.projectSummary.map(
                      ({ project, revenue, cost, profit, margin }) => {
                        const costPercent = cost.plan
                          ? (cost.actual / cost.plan) * 100
                          : null;
                        const over = costPercent !== null && costPercent > 100;
                        return (
                          <tr key={project.id}>
                            <td>
                              <button
                                className="object-name"
                                onClick={() => openPnl(project.id)}
                              >
                                {project.name}
                              </button>
                              <small>
                                {project.id_code} · {project.location}
                              </small>
                            </td>
                            <td>{money(revenue.actual, true)}</td>
                            <td>
                              <div className="budget-value">
                                <span className={over ? "negative" : ""}>
                                  {pct(costPercent)}
                                </span>
                                <small>
                                  {over ? "Перерасход" : "В пределах плана"}
                                </small>
                              </div>
                              <div className="budget-track">
                                <span
                                  className={over ? "over" : ""}
                                  style={{
                                    width: `${Math.min(costPercent ?? 0, 100)}%`,
                                  }}
                                />
                              </div>
                            </td>
                            <td>
                              <b>{money(profit.actual, true)}</b>
                              <small
                                className={
                                  profit.actual < profit.plan ? "negative" : ""
                                }
                              >
                                {profit.actual - profit.plan > 0 ? "+" : ""}
                                {money(profit.actual - profit.plan, true)} к
                                плану
                              </small>
                            </td>
                            <td>{pct(margin)}</td>
                            <td>
                              <button
                                className="icon-button"
                                aria-label={`Отчёт ${project.name}`}
                                onClick={() => openPnl(project.id)}
                              >
                                <ChevronRight size={17} />
                              </button>
                            </td>
                          </tr>
                        );
                      },
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          ),
        )}
      </div>
      {!widgets.length && (
        <div className="data-state">
          <h2>Выберите показатели для рабочего стола</h2>
          <Button onClick={openWidgets}>Добавить виджет</Button>
        </div>
      )}
    </>
  );
}
function Documents({
  detail,
  close,
  params,
  base,
}: {
  detail: { row: ReportRow; month?: string };
  close: () => void;
  params: string;
  base: Bootstrap;
}) {
  const query = useQuery({
    queryKey: ["entries", params, detail.row.id, detail.month],
    queryFn: ({ signal }) =>
      get<{ entries: Entry[] }>(
        `/api/entries?${params}&codes=${encodeURIComponent(detail.row.categoryCodes.join(","))}${detail.month ? "&month=" + detail.month : ""}`,
        signal,
      ),
  });
  const entries = query.data?.entries || [];
  const totals = entries.reduce(
    (sum, e) =>
      sum +
      e.amount_minor *
        (base.categories.find((c) => c.code === e.category_code)?.direction ===
        "expense"
          ? -1
          : 1),
    0,
  );
  const columns = useMemo<ColumnDef<Entry>[]>(
    () => [
      {
        header: "Дата",
        accessorKey: "recognition_date",
        cell: ({ getValue }) =>
          new Date(`${getValue<string>()}T12:00:00`).toLocaleDateString(
            "ru-RU",
          ),
      },
      {
        header: "Документ / объект",
        accessorKey: "description",
        cell: ({ row }) => (
          <div>
            <span>{row.original.description}</span>
            <small>
              {
                base.projects.find((p) => p.id === row.original.project_id)
                  ?.name
              }
            </small>
          </div>
        ),
      },
      {
        header: "Статья",
        accessorKey: "category_code",
        cell: ({ getValue }) =>
          base.categories.find((c) => c.code === getValue())?.name,
      },
      {
        header: "Сумма, BYN",
        accessorKey: "amount_minor",
        cell: ({ row }) => (
          <span className="numeric">
            {base.categories.find((c) => c.code === row.original.category_code)
              ?.direction === "expense"
              ? "−"
              : "+"}
            {money(row.original.amount_minor)}
          </span>
        ),
      },
    ],
    [base],
  );
  const table = useReactTable({
    data: entries,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });
  return (
    <Modal wide title={detail.row.name} close={close}>
      <div className="detail-meta">
        <span>
          {detail.month
            ? `${monthName(detail.month)} 2026`
            : "Выбранный период"}{" "}
          · документы факта
        </span>
        <b>{money(detail.row.expense ? -totals : totals)} BYN</b>
      </div>
      {detail.row.formula && <p className="muted">{detail.row.formula}</p>}
      {query.isPending ? (
        <State loading />
      ) : query.error ? (
        <State error={query.error} retry={() => query.refetch()} />
      ) : entries.length ? (
        <div className="detail-table-scroll">
          <table className="documents-table">
            <thead>
              {table.getHeaderGroups().map((g) => (
                <tr key={g.id}>
                  {g.headers.map((h) => (
                    <th key={h.id}>
                      {flexRender(h.column.columnDef.header, h.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody>
              {table.getRowModel().rows.map((r) => (
                <tr key={r.id}>
                  {r.getVisibleCells().map((c) => (
                    <td key={c.id}>
                      {flexRender(c.column.columnDef.cell, c.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty-inline">
          В выбранном периоде нет документов по этой статье.
        </p>
      )}
      <p className="muted detail-foot">
        {entries.length} документов · синтетические данные · суммы без НДС
      </p>
    </Modal>
  );
}
