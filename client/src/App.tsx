import { DateRangeControl } from "./DateRangeControl";
import { useAuth } from "./Auth";
import { FinanceDashboard } from "./Dashboard";
import { reportExcel } from "./excel";
import {
  ReportGrid,
  ReportSwitch,
  ReportTemplates,
  type ReportMode,
} from "./ReportGrid";
import { Assistant } from "./Assistant";
import { useState, useEffect, useRef, useMemo } from "react";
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
  LogOut,
} from "lucide-react";
import { get } from "./api";
import { Modal, Button, State, Select } from "./ui";
import { FinancePage, pageInfo, readPage } from "./FinancePages";
import { useQueryClient } from "@tanstack/react-query";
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
export default function App() {
  const { user, logout } = useAuth();
  const isLogist = user.role === "logist";
  const cache = useQueryClient();
  const [scenario, setScenario] = useState("base");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const [page, setPage] = useState(isLogist ? "projects" : readPage());
  const organization = "o1";
  const [project, setProject] = useState("all");
  const [period, setPeriod] = useState<Period>("year");
  const [range, setRange] = useState<{ from: string; to: string }>();
  const [mobileMenu, setMobileMenu] = useState(false);
  const [panel, setPanel] = useState<string | null>(null);
  const [detail, setDetail] = useState<{
    row: ReportRow;
    month?: string;
  } | null>(null);
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string[]>(["revenue", "direct"]);
  const [unit, setUnit] = useState<"full" | "thousands">("thousands");
  const [reportMode, setReportMode] = useState<ReportMode>("both");
  const showPlan = reportMode !== "actual";
  const setShowPlan = (value: boolean) =>
    setReportMode(value ? "both" : "actual");
  const bootstrap = useQuery({
    queryKey: ["bootstrap"],
    queryFn: ({ signal }) => get<Bootstrap>("/api/bootstrap", signal),
  });
  const params = new URLSearchParams({
    ...range,
    organization,
    project,
    period,
    scenario,
  }).toString();
  const query = useQuery({
    queryKey: ["report", organization, project, period, scenario, range],
    queryFn: ({ signal }) => get<Report>(`/api/report?${params}`, signal),
    enabled: !!bootstrap.data && ["dashboard", "pnl"].includes(page),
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
    const fn = () => setPage(isLogist ? "projects" : readPage());
    window.addEventListener("hashchange", fn);
    return () => window.removeEventListener("hashchange", fn);
  }, []);
  const navigate = (p: string) => {
    if (isLogist && p !== "projects") return;
    setPage(p);
    location.hash = p;
    setMobileMenu(false);
  };
  const openPnl = (id?: string) => {
    if (id) setProject(id);
    navigate("pnl");
  };
  const currentProjects =
    base?.projects.filter((p) => p.organization_id === organization) || [];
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
        ...(base?.assistantEnabled === false
          ? []
          : [["ai", "ИИ-помощник", Sparkles]]),
      ],
    },
    {
      title: "Финансы",
      items: [
        ["pnl", "Прибыли и убытки", ChartNoAxesCombined],
        ["cash", "Движение денег", ArrowDownUp],
        ["planning", "Планирование", CalendarDays],
        ["documents", "Документы", BookOpen],
      ],
    },
    {
      title: "Управление",
      items: [
        ["projects", "Проекты", FolderKanban],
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
        <b>CRM ExtBel</b>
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
            <strong>CRM ExtBel</strong>
            {/* Подпись «Управление строительством» временно скрыта. */}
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
                if (isLogist && id !== "projects") return null;
                const enabled = [...Object.keys(pageInfo), "ai"].includes(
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
          {!isLogist && (
            <button
              className="nav-link"
              onClick={() => setPanel("integrations")}
            >
              <Plug size={17} />
              <span>Интеграции</span>
              <small>0 / 4</small>
            </button>
          )}
          <div className="profile">
            <span className="avatar" aria-hidden="true">
              {(user.username?.[0] || "П").toUpperCase()}
            </span>
            <div className="profile-info">
              <b>{user.username}</b>
              <small>
                {user.role === "admin"
                  ? "Администратор"
                  : isLogist
                    ? "Логист"
                    : "Финансист"}
              </small>
            </div>
            <button
              type="button"
              className="profile-logout"
              aria-label="Выйти из аккаунта"
              title="Выйти"
              onClick={() => void logout()}
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
      <main id="main" inert={mobileMenu} tabIndex={-1} className="canvas">
        <header className="page-head">
          <div>
            <div className="breadcrumb">
              Компания <ChevronRight size={13} /> {pageInfo[page]!.section}
            </div>
            <h1>{pageInfo[page]!.title}</h1>
            <p>{pageInfo[page]!.description}</p>
          </div>
          <div className="head-actions">
            {page === "pnl" ? (
              <>
                <Button
                  onClick={() => {
                    if (data)
                      void reportExcel(
                        "pnl.xlsx",
                        data.months,
                        data.rows,
                      ).catch((e) => alert(e.message));
                  }}
                >
                  Excel
                </Button>
                <Button onClick={exportCsv}>
                  <Download size={16} />
                  Экспорт CSV
                </Button>
                <Button onClick={() => setPanel("settings")}>
                  <Settings2 size={16} />
                  Настройки
                </Button>
              </>
            ) : null}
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
        {!["dictionaries", "projects"].includes(page) && (
          <>
            <button
              className="btn mobile-filters-toggle"
              aria-expanded={filtersOpen}
              aria-controls="global-filters"
              onClick={() => setFiltersOpen((v) => !v)}
            >
              <Settings2 size={16} />
              <span>
                Фильтры ·{" "}
                {project === "all"
                  ? "все объекты"
                  : base?.projects.find((p) => p.id === project)?.name}
                {!["planning", "projects"].includes(page)
                  ? ` · ${periodNames[period]}`
                  : ""}
                {["dashboard", "pnl", "cash"].includes(page)
                  ? ` · ${base?.scenarios.find((s) => s.id === scenario)?.name || ""}`
                  : ""}
              </span>
              <ChevronDown size={16} />
            </button>
            <section
              id="global-filters"
              className={`filter-bar ${filtersOpen ? "filters-open" : ""}`}
              aria-label="Фильтры данных"
            >
              <label className="project-filter">
                <span>Объект</span>
                <Select
                  value={project}
                  onChange={(e) => setProject(e.target.value)}
                >
                  <option value="all">Все объекты</option>
                  {currentProjects.map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </label>
              {!["planning", "projects"].includes(page) && (
                <div className="period-filter-group">
                  <label>
                    <span>Период</span>
                    <Select
                      aria-label="Период"
                      value={range ? "custom" : period}
                      onChange={(e) => {
                        if (e.target.value === "custom") return;
                        setPeriod(e.target.value as Period);
                        setRange(undefined);
                      }}
                    >
                      {range && (
                        <option value="custom">Произвольный период</option>
                      )}
                      {Object.entries(periodNames).map(([id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <DateRangeControl
                    value={range}
                    period={period}
                    onChange={setRange}
                  />
                </div>
              )}
              {["dashboard", "pnl", "cash"].includes(page) && (
                <label>
                  <span>Сценарий плана</span>
                  <Select
                    value={scenario}
                    onChange={(e) => setScenario(e.target.value)}
                  >
                    {base?.scenarios.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                </label>
              )}
              <button
                className="icon-button refresh"
                aria-label="Обновить данные"
                onClick={() => cache.invalidateQueries()}
              >
                <RefreshCw size={17} />
              </button>
              {(project !== "all" ||
                period !== "year" ||
                scenario !== "base" ||
                !!range) && (
                <button
                  className="text-button"
                  onClick={() => {
                    setProject("all");
                    setPeriod("year");
                    setRange(undefined);
                    setScenario("base");
                  }}
                >
                  Сбросить
                </button>
              )}
            </section>
          </>
        )}
        {!["dashboard", "pnl"].includes(page) ? (
          bootstrap.isPending ? (
            <State loading />
          ) : bootstrap.error ? (
            <State error={bootstrap.error} retry={() => bootstrap.refetch()} />
          ) : (
            base && (
              <FinancePage
                key={page}
                page={page}
                base={base}
                organization={organization}
                project={project}
                period={period}
                range={range}
                scenario={scenario}
                openPnl={openPnl}
              />
            )
          )
        ) : bootstrap.isPending || (!!bootstrap.data && query.isPending) ? (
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
                <FinanceDashboard
                  range={range}
                  base={base!}
                  organization={organization}
                  project={project}
                  period={period}
                  scenario={scenario}
                  navigate={navigate}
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
                      <div className="report-toolbar-left">
                        <div className="search">
                          <Search size={16} />
                          <input
                            aria-label="Поиск статьи"
                            placeholder="Найти статью"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                          />
                        </div>
                        <ReportSwitch
                          mode={reportMode}
                          onChange={setReportMode}
                        />
                        <ReportTemplates
                          mode={reportMode}
                          setMode={setReportMode}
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
                      План расположен перед фактом. Нажмите на сумму факта,
                      чтобы открыть документы. Таблицу можно прокручивать.
                    </p>
                    <ReportGrid
                      months={data.months}
                      sourceRows={data.rows}
                      mode={reportMode}
                      unit={unit === "thousands" ? "тыс. BYN" : "BYN"}
                      rows={visibleRows.map((row) => ({
                        ...row,
                        isChild: children.has(row.id),
                        name: (
                          <div className="row-title">
                            {row.children?.length ? (
                              <button
                                className="expand-btn"
                                aria-label={`Свернуть или раскрыть ${row.name}`}
                                onClick={() =>
                                  setExpanded(
                                    expanded.includes(row.id)
                                      ? expanded.filter((id) => id !== row.id)
                                      : [...expanded, row.id],
                                  )
                                }
                              >
                                {expanded.includes(row.id) ? "−" : "+"}
                              </button>
                            ) : null}
                            {row.name}
                            {row.formula && (
                              <button
                                className="formula-btn"
                                aria-label={`Формула: ${row.name}`}
                                onClick={() => setPanel(`formula:${row.id}`)}
                              >
                                <Info size={13} />
                              </button>
                            )}
                          </div>
                        ),
                      }))}
                      onFact={(id, month) => {
                        const row = data.rows.find((r) => r.id === id);
                        if (
                          row &&
                          !["accumulated", "vat_input", "vat_output"].includes(
                            id,
                          )
                        )
                          setDetail({ row, month });
                      }}
                    />
                    {!visibleRows.length && (
                      <div className="empty-inline">
                        Статья не найдена. Измените запрос.
                      </div>
                    )}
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
                <span>CRM Builders · демонстрационная версия</span>
                <span>Синтетический набор · внешние системы не подключены</span>
              </footer>
            </>
          )
        )}
      </main>
      {panel === "settings" && (
        <Modal title="Настройки отчёта" close={() => setPanel(null)}>
          <label className="settings-field">
            Единицы отображения
            <Select
              value={unit}
              onChange={(e) => setUnit(e.target.value as "full" | "thousands")}
            >
              <option value="thousands">Тысячи BYN</option>
              <option value="full">BYN, с копейками</option>
            </Select>
          </label>
          <label className="check-field">
            <input
              type="checkbox"
              checked={showPlan}
              onChange={(e) => setShowPlan(e.target.checked)}
            />
            Показывать план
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
            Сейчас экраны работают с PostgreSQL-базой и синтетическими
            операциями.
          </p>
          {["Финансист", "1С", "Битрикс24", "БелТрансСпутник"].map((name) => (
            <div className="integration" key={name}>
              <span>{name}</span>
              <small>Не подключён</small>
            </div>
          ))}
        </Modal>
      )}
      {panel === "ai" && (
        <Modal title="ИИ-помощник" close={() => setPanel(null)} wide>
          <Assistant
            key={[
              organization,
              project,
              period,
              scenario,
              range?.from,
              range?.to,
            ].join(":")}
            organization={organization}
            project={project}
            period={period}
            range={range}
            scenario={scenario}
            navigate={(p) => {
              setPanel(null);
              navigate(p);
            }}
          />
        </Modal>
      )}
      {panel === "method" && (
        <Modal title="Методика демомодели" close={() => setPanel(null)}>
          <p>
            НДС документов хранится отдельно и показан справочно. Прибыль
            рассчитывается по начислениям без НДС. Валовая прибыль учитывает
            прямые расходы и продуктивный персонал. EBITDA дополнительно
            учитывает косвенные расходы, административный персонал и
            операционные налоги.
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
