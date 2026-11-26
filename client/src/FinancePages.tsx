import { ProjectFinanceChart } from "./ProjectFinanceChart";
import { FilterPanel } from "./FilterPanel";
import { splitVat } from "../../shared/vat";
import { useAuth } from "./Auth";
import { reportExcel, downloadExcel, readPlan } from "./excel";
import { ReportGrid, ReportSwitch, type ReportMode } from "./ReportGrid";
import { useState, type ReactNode, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Search, Download } from "lucide-react";
import { get, send } from "./api";
import { Modal, State, Select } from "./ui";
import type {
  Bootstrap,
  CashReport,
  Report,
  Entry,
  Payment,
  Period,
  Plan,
  Project,
} from "../../shared/types";

export const pageInfo: Record<
  string,
  { title: string; description: string; section: string }
> = {
  dashboard: {
    title: "Рабочий стол",
    description: "Финансовый результат строительных объектов",
    section: "Обзор",
  },
  pnl: {
    title: "Прибыли и убытки",
    description: "Доходы, расходы и результат по начислениям",
    section: "Финансы",
  },
  cash: {
    title: "Движение денег",
    description: "Поступления, выплаты и остатки по дате оплаты",
    section: "Финансы",
  },
  planning: {
    title: "Планирование",
    description: "Сценарии и планы ОПиУ и ДДС",
    section: "Финансы",
  },
  documents: {
    title: "Документы",
    description: "Начисления доходов и расходов · суммы без НДС",
    section: "Финансы",
  },
  payments: {
    title: "Платежи",
    description: "Оплаты и переводы между счетами · BYN",
    section: "Финансы",
  },
  projects: {
    title: "Проекты",
    description: "Строительные объекты, сроки и статусы",
    section: "Управление",
  },
  dictionaries: {
    title: "Справочники",
    description: "Контрагенты, счета и статьи учёта",
    section: "Управление",
  },
};
export function readPage() {
  const p = location.hash.slice(1);
  return Object.hasOwn(pageInfo, p) ? p : "dashboard";
}
const money = (n: number) =>
  new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n / 100);
const date = (s: string) =>
  new Date(s + "T12:00:00").toLocaleDateString("ru-RU");
const month = (s: string) =>
  new Date(s + "-15T12:00:00").toLocaleDateString("ru-RU", { month: "short" });
const statuses: Record<string, string> = {
  planned: "Планируется",
  paused: "Приостановлен",
  active: "В работе",
  completed: "Завершённый",
  draft: "Черновик",
  approved: "Утверждён",
};
const activities: Record<string, string> = {
  operating: "Текущая",
  investing: "Инвестиционная",
  financing: "Финансовая",
};
const orgName = (base: Bootstrap, id: string) =>
  base.organizations.find((o) => o.id === id)?.name || "—";
const projectName = (base: Bootstrap, id: string | null) =>
  base.projects.find((p) => p.id === id)?.name || "—";
const cpName = (base: Bootstrap, id: string | null) =>
  base.counterparties.find((p) => p.id === id)?.name || "—";
const accountName = (base: Bootstrap, id: string | null) => {
  const a = base.accounts.find((a) => a.id === id);
  return a ? `${a.name} · ${orgName(base, a.organization_id)}` : "—";
};
const leafCategories = (base: Bootstrap) =>
  base.categories.filter(
    (c) =>
      c.report_type === "pnl" &&
      !base.categories.some((child) => child.parent_code === c.code),
  );
function toMinor(s: string) {
  const value = s.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(value))
    throw new Error("Введите положительную сумму с точностью до копеек.");
  const [a, b = ""] = value.split(".");
  const n = Number(a) * 100 + Number(b.padEnd(2, "0"));
  if (!Number.isSafeInteger(n) || n <= 0 || n > 1e12)
    throw new Error(
      "Сумма должна быть больше нуля и не превышать 10 млрд BYN.",
    );
  return n;
}
function exportCsv(
  name: string,
  headers: string[],
  rows: (string | number)[][],
) {
  const cell = (v: string | number) =>
    '"' +
    (typeof v === "string" && /^[=+\-@]/.test(v)
      ? "'" + v
      : String(v)
    ).replaceAll('"', '""') +
    '"';
  const blob = new Blob(
    [
      "\uFEFF" +
        [headers, ...rows].map((r) => r.map(cell).join(";")).join("\r\n"),
    ],
    { type: "text/csv;charset=utf-8" },
  );
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
function useSave(close: () => void) {
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return {
    busy,
    error,
    run: async (work: () => Promise<unknown>) => {
      if (busy) return;
      setBusy(true);
      setError("");
      try {
        await work();
        await cache.invalidateQueries();
        close();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Не удалось сохранить.");
      } finally {
        setBusy(false);
      }
    },
  };
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="finance-field">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Form({
  children,
  save,
  onSubmit,
  label = "Сохранить",
}: {
  children: ReactNode;
  save: ReturnType<typeof useSave>;
  onSubmit: () => Promise<unknown>;
  label?: string;
}) {
  return (
    <form
      className="finance-form"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void save.run(onSubmit);
      }}
    >
      <fieldset disabled={save.busy}>{children}</fieldset>
      {save.error && (
        <p className="form-error" role="alert">
          {save.error}
        </p>
      )}
      <div className="modal-actions">
        <button className="btn primary" disabled={save.busy} type="submit">
          {save.busy ? "Сохраняем…" : label}
        </button>
      </div>
    </form>
  );
}
function OrgProject({
  base,
  org,
  project,
  onOrg,
  onProject,
}: {
  base: Bootstrap;
  org: string;
  project: string;
  onOrg: (s: string) => void;
  onProject: (s: string) => void;
}) {
  return (
    <>
      <Field label="Объект">
        <Select
          required
          value={project}
          onChange={(e) => onProject(e.target.value)}
        >
          <option value="">Выберите объект</option>
          {base.projects
            .filter((p) => p.organization_id === org)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
        </Select>
      </Field>
    </>
  );
}
function Toolbar({ children }: { children: ReactNode }) {
  return <div className="finance-toolbar">{children}</div>;
}
function Table({
  headers,
  rows,
  empty = "В выбранных фильтрах нет записей.",
}: {
  headers: string[];
  rows: { id: string; cells: ReactNode[]; search: string }[];
  empty?: string;
}) {
  const [search, setSearch] = useState(""),
    [page, setPage] = useState(0);
  const filtered = rows.filter((r) =>
    r.search.toLowerCase().includes(search.toLowerCase()),
  );
  const maxPage = Math.max(0, Math.ceil(filtered.length / 50) - 1),
    p = Math.min(page, maxPage);
  return (
    <section className="report-panel finance-register">
      <Toolbar>
        <label className="search">
          <Search size={16} />
          <input
            aria-label="Поиск в реестре"
            placeholder="Поиск в реестре"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
        </label>
        <span className="muted">Найдено: {filtered.length}</span>
      </Toolbar>
      <div
        className="register-scroll"
        tabIndex={0}
        aria-label="Реестр с прокруткой"
      >
        <table className="register-table">
          <thead>
            <tr>
              {headers.map((h, i) => (
                <th
                  key={i}
                  scope="col"
                  className={
                    h.includes("BYN") || h.startsWith("Дата") || h === "Сроки"
                      ? "numeric"
                      : ""
                  }
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.slice(p * 50, p * 50 + 50).map((r) => (
              <tr key={r.id}>
                {r.cells.map((c, i) => (
                  <td
                    key={i}
                    className={
                      headers[i]?.startsWith("Дата") || headers[i] === "Сроки"
                        ? "numeric"
                        : undefined
                    }
                  >
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length && <p className="empty-inline">{empty}</p>}
      </div>
      {filtered.length > 50 && (
        <div className="table-foot">
          <span>
            {p * 50 + 1}–{Math.min(p * 50 + 50, filtered.length)} из{" "}
            {filtered.length}
          </span>
          <div className="button-row">
            <button
              className="btn"
              disabled={p === 0}
              onClick={() => setPage(p - 1)}
            >
              Назад
            </button>
            <button
              className="btn"
              disabled={p === maxPage}
              onClick={() => setPage(p + 1)}
            >
              Далее
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
function Summary({ items }: { items: [string, number | null][] }) {
  return (
    <div className="report-summary">
      {items.map(([name, value]) => (
        <div key={name}>
          <span>{name}</span>
          <b>
            {value === null ? "—" : money(value)}{" "}
            <small>{value === null ? "" : "BYN"}</small>
          </b>
        </div>
      ))}
    </div>
  );
}
export function FinancePage(props: {
  page: string;
  base: Bootstrap;
  organization: string;
  project: string;
  period: Period;
  range?: { from: string; to: string };
  scenario: string;
  openPnl: (id?: string) => void;
}) {
  const { page, ...rest } = props;
  return (
    <>
      {page === "cash" || page === "payments" ? (
        <CashPage {...rest} paymentsOnly={page === "payments"} />
      ) : page === "documents" ? (
        <DocumentsPage {...rest} />
      ) : page === "planning" ? (
        <PlanningPage {...rest} />
      ) : page === "projects" ? (
        <ProjectsPage {...rest} />
      ) : (
        <Dictionaries base={props.base} />
      )}
      <footer className="page-footer">
        <span>CRM Builders · демонстрационная версия</span>
        <span>Синтетические данные · внешние системы не подключены</span>
      </footer>
    </>
  );
}
type Context = {
  base: Bootstrap;
  organization: string;
  project: string;
  period: Period;
  range?: { from: string; to: string };
  scenario: string;
  openPnl: (id?: string) => void;
};
function CashPage({
  base,
  organization,
  project,
  period,
  range,
  scenario,
  paymentsOnly,
}: Context & { paymentsOnly: boolean }) {
  const [openingEditor, setOpeningEditor] = useState(false);
  const [mode, setMode] = useState<ReportMode>("both");
  const [account, setAccount] = useState("all"),
    [adding, setAdding] = useState(false);
  const [detail, setDetail] = useState<{
    codes: string[];
    month?: string;
    transfers?: boolean;
    title: string;
  } | null>(null);
  // Reset a stale account selection when the global organization changes.
  const selected = base.accounts.some(
    (a) =>
      a.id === account &&
      (organization === "all" || a.organization_id === organization),
  )
    ? account
    : "all";
  const params = new URLSearchParams({
    ...range,
    organization,
    project,
    period,
    scenario,
    account: selected,
  });
  const q = useQuery({
    queryKey: ["cashflow", params.toString()],
    queryFn: ({ signal }) => get<CashReport>("/api/cashflow?" + params, signal),
  });
  const data = q.data;
  const filtered = detail
    ? data?.payments.filter(
        (p) =>
          (detail.transfers
            ? !!p.to_account_id
            : !p.to_account_id && detail.codes.includes(p.category_code!)) &&
          (!detail.month || p.paid_on.startsWith(detail.month)),
      )
    : [];
  return (
    <>
      <Toolbar>
        <Field label="Банковский счёт">
          <Select value={selected} onChange={(e) => setAccount(e.target.value)}>
            <option value="all">Все счета</option>
            {base.accounts
              .filter(
                (a) =>
                  organization === "all" || a.organization_id === organization,
              )
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {accountName(base, a.id)}
                </option>
              ))}
          </Select>
        </Field>
        <div className="button-row">
          <button className="btn" onClick={() => setOpeningEditor(true)}>
            Плановые остатки
          </button>
          {data && (
            <button
              className="btn"
              onClick={() =>
                void reportExcel(
                  "cashflow.xlsx",
                  data.months,
                  data.rows.map((r) => ({
                    ...r,
                    values: r.values.map((v) => ({
                      ...v,
                      plan: ["transfers"].includes(r.id) ? null : v.plan,
                    })),
                    total: {
                      ...r.total,
                      plan: ["transfers"].includes(r.id) ? null : r.total.plan,
                    },
                  })),
                ).catch((e) => alert(e.message))
              }
            >
              Excel
            </button>
          )}
          <button
            className="btn"
            disabled={!data}
            onClick={() =>
              data &&
              exportCsv(
                "crm-cashflow.csv",
                [
                  "Статья",
                  ...data.months.flatMap((m) => [
                    m + " факт BYN",
                    m + " план BYN",
                  ]),
                  "Итого факт BYN",
                  "Итого план BYN",
                ],
                data.rows.map((r) => [
                  r.name,
                  ...r.values.flatMap((v) => [
                    v.actual / 100,
                    ...(!["transfers"].includes(r.id) && Number.isFinite(v.plan)
                      ? [v.plan / 100]
                      : [""]),
                  ]),
                  r.total.actual / 100,
                  !["transfers"].includes(r.id) && Number.isFinite(r.total.plan)
                    ? r.total.plan / 100
                    : "",
                ]),
              )
            }
          >
            <Download size={16} />
            Экспорт ДДС
          </button>
          <button className="btn primary" onClick={() => setAdding(true)}>
            <Plus size={16} />
            Добавить платёж
          </button>
        </div>
      </Toolbar>
      {q.isPending ? (
        <State loading />
      ) : q.error ? (
        <State error={q.error} retry={() => q.refetch()} />
      ) : (
        data && (
          <>
            <Summary
              items={
                data.balanceMode === "accounts"
                  ? [
                      ["Остаток на начало", data.opening],
                      ["Поступления", data.inflow],
                      ["Выплаты", data.outflow],
                      ["Остаток на конец", data.closing],
                    ]
                  : [
                      ["Поступления объекта", data.inflow],
                      ["Выплаты объекта", data.outflow],
                      ["Денежный поток объекта", data.net],
                    ]
              }
            />
            {!!data.unallocatedPlanCount && (
              <p className="finance-note">
                В сценарии есть строки без банковского счёта:{" "}
                {data.unallocatedPlanCount}. По отдельному счёту показаны только
                назначенные строки; остаток плана не определён.
              </p>
            )}
            <details className="finance-method">
              <summary>Как рассчитывается ДДС</summary>
              <p className="finance-note">
                {data.balanceMode === "project"
                  ? "Остатки принадлежат банковским счетам. Для объекта показан денежный поток без распределения начальных остатков."
                  : "Остаток на конец = остаток на начало + денежный поток + перемещения. Между всеми счетами одной организации перемещения дают ноль."}{" "}
                Плановые остатки = заданный остаток на 01.01.2026 + утверждённые
                планы ДДС выбранного сценария. Это бюджетный план, без
                подмешивания факта. Прочерк означает, что начальный план не
                задан или счёт плана не определён.
              </p>
            </details>
            {paymentsOnly ? (
              <PaymentTable base={base} payments={data.payments} />
            ) : (
              <section className="report-panel">
                <div className="report-toolbar">
                  <ReportSwitch mode={mode} onChange={setMode} />
                  <p className="table-hint">
                    План / факт · BYN. Нажмите на факт, чтобы открыть платежи.
                    Выплаты показаны со знаком минус.
                  </p>
                </div>
                <ReportGrid
                  months={data.months}
                  mode={mode}
                  rows={data.rows.map((r) => ({
                    ...r,
                    values: r.values.map((v) => ({
                      ...v,
                      plan: ["transfers"].includes(r.id) ? null : v.plan,
                    })),
                    total: {
                      ...r.total,
                      plan: ["transfers"].includes(r.id) ? null : r.total.plan,
                    },
                    type: [
                      "net",
                      "opening",
                      "closing",
                      "operating",
                      "investing",
                      "financing",
                    ].includes(r.id)
                      ? "total"
                      : "money",
                  }))}
                  onFact={(id, month) => {
                    const r = data.rows.find((r) => r.id === id);
                    if (r && !["opening", "closing"].includes(id))
                      setDetail({
                        codes: r.categoryCodes,
                        month,
                        transfers: id === "transfers",
                        title: r.name,
                      });
                  }}
                />
              </section>
            )}
          </>
        )
      )}
      {openingEditor && (
        <OpeningEditor
          base={base}
          organization={organization}
          scenario={scenario}
          close={() => setOpeningEditor(false)}
        />
      )}
      {adding && (
        <PaymentForm
          base={base}
          organization={organization}
          project={project}
          close={() => setAdding(false)}
        />
      )}
      {detail && (
        <Modal wide title={detail.title} close={() => setDetail(null)}>
          <p className="muted">
            {detail.month ? month(detail.month) + " 2026" : "Выбранный период"}{" "}
            · {filtered?.length || 0} платежей
          </p>
          <PaymentTable base={base} payments={filtered || []} />
        </Modal>
      )}
    </>
  );
}
function PaymentTable({
  base,
  payments,
}: {
  base: Bootstrap;
  payments: Payment[];
}) {
  const [direction, setDirection] = useState("all"),
    [category, setCategory] = useState("all"),
    [counterparty, setCounterparty] = useState("all"),
    [minimum, setMinimum] = useState(""),
    [maximum, setMaximum] = useState("");
  const visible = payments.filter(
    (p) =>
      (direction === "all" ||
        (direction === "transfer"
          ? !!p.to_account_id
          : !p.to_account_id && p.direction === direction)) &&
      (category === "all" || p.category_code === category) &&
      (counterparty === "all" || p.counterparty_id === counterparty) &&
      (!minimum || p.amount_minor >= Math.round(Number(minimum) * 100)) &&
      (!maximum || p.amount_minor <= Math.round(Number(maximum) * 100)),
  );
  const active =
    direction !== "all" ||
    category !== "all" ||
    counterparty !== "all" ||
    !!minimum ||
    !!maximum;
  return (
    <>
      <FilterPanel
        label="Фильтры платежей"
        count={visible.length}
        active={active}
        onReset={() => {
          setDirection("all");
          setCategory("all");
          setCounterparty("all");
          setMinimum("");
          setMaximum("");
        }}
      >
        <Field label="Тип движения">
          <Select
            value={direction}
            onChange={(e) => setDirection(e.target.value)}
          >
            <option value="all">Все движения</option>
            <option value="income">Поступления</option>
            <option value="expense">Выплаты</option>
            <option value="transfer">Между своими счетами</option>
          </Select>
        </Field>
        <Field label="Статья ДДС">
          <Select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="all">Все статьи</option>
            {base.cashCategories.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Контрагент">
          <Select
            value={counterparty}
            onChange={(e) => setCounterparty(e.target.value)}
          >
            <option value="all">Все контрагенты</option>
            {base.counterparties.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="amount-filter-group">
          <Field label="Сумма от, BYN">
            <input
              type="number"
              min="0"
              step="0.01"
              value={minimum}
              onChange={(e) => setMinimum(e.target.value)}
            />
          </Field>
          <Field label="Сумма до, BYN">
            <input
              type="number"
              min="0"
              step="0.01"
              value={maximum}
              onChange={(e) => setMaximum(e.target.value)}
            />
          </Field>
        </div>
      </FilterPanel>
      <p className="muted">
        Фильтры реестра уточняют список платежей. Остатки и сводка ДДС выше
        рассчитаны по общему срезу.
      </p>
      {minimum && maximum && Number(minimum) > Number(maximum) && (
        <p className="form-error" role="alert">
          Минимальная сумма больше максимальной.
        </p>
      )}
      <Table
        headers={[
          "Дата",
          "Назначение / объект",
          "Счёт / получатель перевода",
          "Статья / контрагент",
          "Сумма, BYN",
        ]}
        rows={visible.map((p) => ({
          id: p.id,
          search: [
            p.description,
            projectName(base, p.project_id),
            accountName(base, p.account_id),
            cpName(base, p.counterparty_id),
            p.paid_on,
          ].join(" "),
          cells: [
            date(p.paid_on),
            <>
              {p.description}
              <small>
                {p.to_account_id
                  ? "Перевод между счетами"
                  : projectName(base, p.project_id)}
              </small>
            </>,
            <>
              {accountName(base, p.account_id)}
              {p.to_account_id && (
                <small>→ {accountName(base, p.to_account_id)}</small>
              )}
            </>,
            <>
              {p.to_account_id
                ? "Перемещение"
                : base.cashCategories.find((c) => c.code === p.category_code)
                    ?.name}
              <small>{cpName(base, p.counterparty_id)}</small>
            </>,
            <span className="numeric">
              {p.to_account_id ? "" : p.direction === "income" ? "+" : "−"}
              {money(p.amount_minor)}
            </span>,
          ],
        }))}
      />
    </>
  );
}
function PaymentForm({
  base,
  organization,
  project,
  close,
}: {
  base: Bootstrap;
  organization: string;
  project: string;
  close: () => void;
}) {
  const [org, setOrg] = useState(base.organizations[0]?.id || "o1"),
    [pr, setPr] = useState(project === "all" ? "" : project),
    [transfer, setTransfer] = useState(false);
  const [account, setAccount] = useState(""),
    [target, setTarget] = useState(""),
    [category, setCategory] = useState(""),
    [cp, setCp] = useState(""),
    [sum, setSum] = useState(""),
    [paid, setPaid] = useState("2026-11-24"),
    [description, setDescription] = useState("");
  const save = useSave(close);
  const accounts = base.accounts.filter((a) => a.organization_id === org);
  return (
    <Modal title="Новый платёж" close={close}>
      <Form
        save={save}
        onSubmit={() =>
          send("/api/payments", {
            organization_id: org,
            project_id: transfer ? null : pr,
            paid_on: paid,
            amount_minor: toMinor(sum),
            account_id: account,
            to_account_id: transfer ? target : null,
            category_code: transfer ? null : category,
            counterparty_id: transfer ? null : cp || null,
            description,
          })
        }
      >
        <p className="muted">
          Платёж меняет ДДС. Доход или расход в ОПиУ создаётся отдельным
          документом факта. Сохраняется в демонстрационную базу.
        </p>
        <Field label="Вид операции">
          <Select
            value={transfer ? "transfer" : "payment"}
            onChange={(e) => setTransfer(e.target.value === "transfer")}
          >
            <option value="payment">Внешний платёж</option>
            <option value="transfer">Между своими счетами</option>
          </Select>
        </Field>
        {!transfer && (
          <OrgProject
            base={base}
            org={org}
            project={pr}
            onOrg={(v) => {
              setOrg(v);
              setAccount("");
              setTarget("");
            }}
            onProject={setPr}
          />
        )}
        <Field label={transfer ? "Со счёта" : "Банковский счёт"}>
          <Select
            required
            value={account}
            onChange={(e) => setAccount(e.target.value)}
          >
            <option value="">Выберите счёт</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </Field>
        {transfer ? (
          <Field label="На счёт">
            <Select
              required
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            >
              <option value="">Выберите другой счёт</option>
              {accounts
                .filter((a) => a.id !== account)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </Select>
          </Field>
        ) : (
          <>
            <Field label="Статья ДДС">
              <Select
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="">Выберите статью</option>
                {base.cashCategories.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.direction === "income" ? "Поступление" : "Выплата"} ·{" "}
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Counterparty base={base} value={cp} onChange={setCp} />
          </>
        )}
        <div className="form-columns">
          <Field label="Дата оплаты">
            <input
              required
              type="date"
              min="2026-01-01"
              max="2026-11-30"
              value={paid}
              onChange={(e) => setPaid(e.target.value)}
            />
          </Field>
          <Field label="Сумма, BYN">
            <input
              required
              inputMode="decimal"
              value={sum}
              onChange={(e) => setSum(e.target.value)}
            />
          </Field>
        </div>
        <Field label="Назначение">
          <input
            required
            maxLength={240}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
      </Form>
    </Modal>
  );
}
function Counterparty({
  base,
  value,
  onChange,
}: {
  base: Bootstrap;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <Field label="Контрагент">
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Не указан</option>
        {base.counterparties.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}
function DocumentsPage({
  base,
  organization,
  project,
  period,
  range,
}: Context) {
  const cache = useQueryClient();
  const [adding, setAdding] = useState(false),
    [deleted, setDeleted] = useState(false),
    [busy, setBusy] = useState<string | null>(null),
    [error, setError] = useState("");
  const params = new URLSearchParams({
    ...range,
    organization,
    project,
    period,
    deleted: String(deleted),
  });
  const q = useQuery({
    queryKey: ["documents", params.toString()],
    queryFn: ({ signal }) =>
      get<{ entries: Entry[] }>("/api/documents?" + params, signal),
  });
  const [direction, setDirection] = useState("all"),
    [sectionCode, setSectionCode] = useState("all"),
    [article, setArticle] = useState("all"),
    [counterparty, setCounterparty] = useState("all"),
    [minimum, setMinimum] = useState(""),
    [maximum, setMaximum] = useState("");
  const originalEntries = q.data?.entries || [];
  const rootCode = (code: string) => {
    let current = base.categories.find((c) => c.code === code);
    const seen = new Set<string>();
    while (current?.parent_code && !seen.has(current.code)) {
      seen.add(current.code);
      current = base.categories.find((c) => c.code === current!.parent_code);
    }
    return current?.code;
  };
  const entries = originalEntries.filter(
    (e) =>
      (direction === "all" ||
        base.categories.find((c) => c.code === e.category_code)?.direction ===
          direction) &&
      (sectionCode === "all" || rootCode(e.category_code) === sectionCode) &&
      (article === "all" || e.category_code === article) &&
      (counterparty === "all" || e.counterparty_id === counterparty) &&
      (!minimum || e.amount_minor >= Math.round(Number(minimum) * 100)) &&
      (!maximum || e.amount_minor <= Math.round(Number(maximum) * 100)),
  );
  const filtersActive =
    direction !== "all" ||
    sectionCode !== "all" ||
    article !== "all" ||
    counterparty !== "all" ||
    !!minimum ||
    !!maximum;
  const resetFilters = () => {
    setDirection("all");
    setSectionCode("all");
    setArticle("all");
    setCounterparty("all");
    setMinimum("");
    setMaximum("");
  };

  const total = (direction: string) =>
    entries
      .filter(
        (e) =>
          base.categories.find((c) => c.code === e.category_code)?.direction ===
          direction,
      )
      .reduce((sum, e) => sum + e.amount_minor, 0);
  const section = (e: Entry) => {
    let c = base.categories.find((c) => c.code === e.category_code);
    const seen = new Set<string>();
    while (c?.parent_code && !seen.has(c.code)) {
      seen.add(c.code);
      c = base.categories.find((p) => p.code === c!.parent_code);
    }
    return c?.name || "—";
  };
  const changed = (value?: string | null) =>
    value ? new Date(value).toLocaleString("ru-RU") : "—";
  async function change(e: Entry) {
    if (busy) return;
    if (
      !deleted &&
      !confirm(
        `Переместить документ «${e.description}» в удалённые? Начисление будет исключено из ОПиУ. Его можно восстановить.`,
      )
    )
      return;
    setBusy(e.id);
    setError("");
    try {
      await send(
        deleted ? `/api/documents/${e.id}/restore` : `/api/documents/${e.id}`,
        {},
        deleted ? "POST" : "DELETE",
      );
      await cache.invalidateQueries();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Не удалось изменить документ.",
      );
    } finally {
      setBusy(null);
    }
  }
  return (
    <>
      <div
        className="documents-tabs"
        role="tablist"
        aria-label="Реестры документов"
      >
        <button
          className="btn"
          role="tab"
          aria-selected={!deleted}
          onClick={() => {
            setDeleted(false);
            setError("");
          }}
        >
          Документы
        </button>
        <button
          className="btn"
          role="tab"
          aria-selected={deleted}
          onClick={() => {
            setDeleted(true);
            setError("");
          }}
        >
          Удалённые документы
        </button>
      </div>
      <Toolbar>
        <p className="muted">
          {deleted
            ? "Удалённые документы не входят в ОПиУ. Восстановление возвращает начисление в отчёт."
            : "Период фильтруется по дате признания дохода или расхода. Дата документа показана отдельно. Валюта учёта — BYN."}
        </p>
        {!deleted && (
          <button className="btn primary" onClick={() => setAdding(true)}>
            <Plus size={16} />
            Добавить документ
          </button>
        )}
      </Toolbar>
      <FilterPanel
        count={entries.length}
        active={filtersActive}
        onReset={resetFilters}
        label="Фильтры документов"
      >
        <Field label="Тип начисления">
          <Select
            value={direction}
            onChange={(e) => setDirection(e.target.value)}
          >
            <option value="all">Доходы и расходы</option>
            <option value="income">Доходы</option>
            <option value="expense">Расходы</option>
          </Select>
        </Field>
        <Field label="Раздел">
          <Select
            value={sectionCode}
            onChange={(e) => {
              setSectionCode(e.target.value);
              setArticle("all");
            }}
          >
            <option value="all">Все разделы</option>
            {base.categories
              .filter((c) => !c.parent_code)
              .map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Статья">
          <Select value={article} onChange={(e) => setArticle(e.target.value)}>
            <option value="all">Все статьи</option>
            {leafCategories(base)
              .filter(
                (c) =>
                  sectionCode === "all" || rootCode(c.code) === sectionCode,
              )
              .map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Контрагент">
          <Select
            value={counterparty}
            onChange={(e) => setCounterparty(e.target.value)}
          >
            <option value="all">Все контрагенты</option>
            {base.counterparties.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="amount-filter-group">
          <Field label="Сумма от, BYN">
            <input
              type="number"
              min="0"
              step="0.01"
              value={minimum}
              onChange={(e) => setMinimum(e.target.value)}
            />
          </Field>
          <Field label="Сумма до, BYN">
            <input
              type="number"
              min="0"
              step="0.01"
              value={maximum}
              onChange={(e) => setMaximum(e.target.value)}
            />
          </Field>
        </div>
      </FilterPanel>
      {minimum && maximum && Number(minimum) > Number(maximum) && (
        <p className="form-error" role="alert">
          Минимальная сумма больше максимальной. Измените границы суммы.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {q.isPending ? (
        <State loading />
      ) : q.error ? (
        <State error={q.error} retry={() => q.refetch()} />
      ) : (
        <>
          <Summary
            items={[
              ["Доходы", total("income")],
              ["Расходы", total("expense")],
              [
                deleted ? "Итого удалённых" : "Итого",
                total("income") - total("expense"),
              ],
            ]}
          />
          <div className={`documents-register${deleted ? " is-deleted" : ""}`}>
            <Table
              key={deleted ? "deleted" : "active"}
              headers={[
                "Дата документа",
                "Раздел",
                "Статья",
                "Сумма без НДС в валюте учёта, BYN",
                "Количество",
                "Контрагент",
                "Номенклатура",
                "Назначение документа",
                "Примечание",
                "Дата изменения",
                "Организация",
                "Объект",
                ...(deleted ? ["Дата удаления"] : []),
                "Действия",
              ]}
              empty={
                deleted
                  ? "Удалённых документов в выбранном периоде нет."
                  : "Документы не найдены. Измените фильтры или добавьте документ."
              }
              rows={entries.map((e) => ({
                id: e.id,
                search: [
                  e.document_date,
                  e.recognition_date,
                  section(e),
                  e.description,
                  e.note,
                  e.nomenclature,
                  e.quantity,
                  orgName(base, e.organization_id),
                  projectName(base, e.project_id),
                  cpName(base, e.counterparty_id),
                  base.categories.find((c) => c.code === e.category_code)?.name,
                ].join(" "),
                cells: [
                  date(e.document_date || e.recognition_date),
                  section(e),
                  base.categories.find((c) => c.code === e.category_code)
                    ?.name || "—",
                  <span className="numeric">{money(e.amount_minor)}</span>,
                  <span className="numeric">
                    {e.quantity == null
                      ? "—"
                      : new Intl.NumberFormat("ru-RU", {
                          maximumFractionDigits: 6,
                        }).format(e.quantity)}
                  </span>,
                  cpName(base, e.counterparty_id),
                  e.nomenclature || "—",
                  e.description,
                  e.note || "—",
                  changed(e.updated_at),
                  orgName(base, e.organization_id),
                  projectName(base, e.project_id),
                  ...(deleted ? [changed(e.deleted_at)] : []),
                  <button
                    className="text-button"
                    disabled={!!busy}
                    onClick={() => void change(e)}
                  >
                    {busy === e.id
                      ? "Сохранение…"
                      : deleted
                        ? "Восстановить"
                        : "Удалить"}
                  </button>,
                ],
              }))}
            />
          </div>
          <p className="muted">
            Раздел — верхняя статья нашей иерархии ОПиУ. Для старых записей без
            известной даты изменения показан прочерк.
          </p>
        </>
      )}
      {adding && (
        <DocumentForm
          base={base}
          organization={organization}
          project={project}
          close={() => setAdding(false)}
        />
      )}
    </>
  );
}

function DocumentForm({
  base,
  organization,
  project,
  close,
}: {
  base: Bootstrap;
  organization: string;
  project: string;
  close: () => void;
}) {
  const [org, setOrg] = useState(base.organizations[0]?.id || "o1"),
    [pr, setPr] = useState(project === "all" ? "" : project),
    [category, setCategory] = useState(""),
    [cp, setCp] = useState(""),
    [sum, setSum] = useState(""),
    [recognized, setRecognized] = useState("2026-11-24"),
    [description, setDescription] = useState("");
  const [vatRate, setVatRate] = useState("0"),
    [basis, setBasis] = useState<"net" | "gross">("gross");
  const preview = (() => {
    try {
      return splitVat(toMinor(sum), Math.round(Number(vatRate) * 100), basis);
    } catch {
      return null;
    }
  })();
  const [documentDate, setDocumentDate] = useState("2026-11-24"),
    [quantity, setQuantity] = useState(""),
    [nomenclature, setNomenclature] = useState(""),
    [note, setNote] = useState("");
  const save = useSave(close);
  return (
    <Modal title="Новый документ факта" close={close}>
      <Form
        save={save}
        onSubmit={() =>
          send("/api/documents", {
            organization_id: org,
            document_date: documentDate,
            quantity: quantity === "" ? null : Number(quantity),
            nomenclature,
            note,
            project_id: pr,
            category_code: category,
            counterparty_id: cp || null,
            amount_minor: toMinor(sum),
            vat_rate_bps: Math.round(Number(vatRate) * 100),
            amount_basis: basis,
            recognition_date: recognized,
            description,
          })
        }
      >
        <p className="muted">
          В ОПиУ попадёт сумма без НДС. Налог хранится отдельно; платёж
          автоматически не создаётся.
        </p>
        <OrgProject
          base={base}
          org={org}
          project={pr}
          onOrg={setOrg}
          onProject={setPr}
        />
        <Field label="Статья ОПиУ">
          <Select
            required
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">Выберите статью</option>
            {leafCategories(base).map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Counterparty base={base} value={cp} onChange={setCp} />
        <div className="form-columns">
          <Field label="Дата признания">
            <input
              required
              type="date"
              min="2026-01-01"
              max="2026-11-30"
              value={recognized}
              onChange={(e) => setRecognized(e.target.value)}
            />
          </Field>
          <Field
            label={
              basis === "gross" ? "Сумма с НДС, BYN" : "Сумма без НДС, BYN"
            }
          >
            <input
              required
              inputMode="decimal"
              value={sum}
              onChange={(e) => setSum(e.target.value)}
            />
          </Field>
        </div>
        <div className="form-columns">
          <Field label="Ставка НДС, %">
            <input
              type="number"
              required
              min="0"
              max="100"
              step="0.01"
              value={vatRate}
              onChange={(e) => setVatRate(e.target.value)}
            />
            <small>0 — без НДС. Ставку выбирает пользователь.</small>
          </Field>
          <Field label="Введённая сумма">
            <Select
              value={basis}
              onChange={(e) => setBasis(e.target.value as "net" | "gross")}
            >
              <option value="gross">С НДС</option>
              <option value="net">Без НДС</option>
            </Select>
          </Field>
        </div>
        {preview && (
          <p>
            Без НДС: {money(preview.net)} BYN · НДС: {money(preview.vat)} BYN ·
            С НДС: {money(preview.gross)} BYN
          </p>
        )}
        <Field label="Дата документа">
          <input
            required
            type="date"
            min="2026-01-01"
            max="2026-11-30"
            value={documentDate}
            onChange={(e) => setDocumentDate(e.target.value)}
          />
        </Field>
        <div className="form-columns">
          <Field label="Количество">
            <input
              type="number"
              min="0"
              max="1000000000000"
              step="0.000001"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </Field>
          <Field label="Номенклатура">
            <input
              maxLength={240}
              value={nomenclature}
              onChange={(e) => setNomenclature(e.target.value)}
            />
          </Field>
        </div>
        <Field label="Примечание">
          <textarea
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        <Field label="Назначение документа">
          <input
            required
            maxLength={240}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
      </Form>
    </Modal>
  );
}
function ProjectsPage({
  base,
  organization,
  project,
  period,
  scenario,
  range,
}: Context) {
  const { user } = useAuth();
  const cache = useQueryClient();
  const [editing, setEditing] = useState<Project | "new" | null>(null),
    [view, setView] = useState<Project | null>(null),
    [status, setStatus] = useState("all"),
    [search, setSearch] = useState(""),
    [customer, setCustomer] = useState("all"),
    [responsible, setResponsible] = useState("all"),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [archived, setArchived] = useState(false),
    [error, setError] = useState("");
  const customers = [
    ...new Set(base.projects.map((p) => p.customer).filter(Boolean)),
  ] as string[];
  const responsibles = [
    ...new Set(base.projects.map((p) => p.responsible).filter(Boolean)),
  ] as string[];
  const projects = base.projects.filter(
    (p) =>
      (organization === "all" || p.organization_id === organization) &&
      (project === "all" || p.id === project) &&
      (status === "all" || p.status === status) &&
      !!p.archived === archived &&
      (customer === "all" || p.customer === customer) &&
      (responsible === "all" || p.responsible === responsible) &&
      (!from || p.ends_on >= from) &&
      (!to || p.starts_on <= to) &&
      [p.name, p.id_code, p.location, p.customer, p.responsible]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const projectCountLabel = (n: number) => {
    const mod100 = n % 100;
    const mod10 = n % 10;
    if (mod100 >= 11 && mod100 <= 14) return `${n} проектов`;
    if (mod10 === 1) return `${n} проект`;
    if (mod10 >= 2 && mod10 <= 4) return `${n} проекта`;
    return `${n} проектов`;
  };
  async function action(p: Project, remove = false) {
    setError("");
    if (
      remove &&
      !confirm(
        `Удалить проект «${p.name}»? Проекты с финансовыми записями удалить нельзя.`,
      )
    )
      return;
    try {
      await send(
        remove ? "/api/projects/" + p.id : "/api/projects/" + p.id + "/archive",
        remove ? undefined : { archived: !p.archived },
        remove ? "DELETE" : "PATCH",
      );
      await cache.invalidateQueries({ queryKey: ["bootstrap"] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось изменить проект.");
    }
  }
  return (
    <>
      <section className="projects-filters-bar" aria-label="Фильтры проектов">
        <div className="projects-filters-grid">
          <Field label="Поиск проекта">
            <div className="search projects-search">
              <Search size={16} />
              <input
                placeholder="Название, код, адрес…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </Field>
          <Field label="Статус">
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">Все статусы</option>
              {["planned", "active", "paused", "completed"].map((s) => (
                <option value={s} key={s}>
                  {statuses[s]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Заказчик">
            <Select
              value={customer}
              onChange={(e) => setCustomer(e.target.value)}
            >
              <option value="all">Все заказчики</option>
              {customers.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Ответственный">
            <Select
              value={responsible}
              onChange={(e) => setResponsible(e.target.value)}
            >
              <option value="all">Все ответственные</option>
              {responsibles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Работы с">
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </Field>
          <Field label="Работы по">
            <input
              type="date"
              value={to}
              min={from}
              onChange={(e) => setTo(e.target.value)}
            />
          </Field>
        </div>
        <div className="projects-bar-actions">
          <div className="button-row">
            <button
              className={"btn " + (!archived ? "primary" : "")}
              onClick={() => setArchived(false)}
            >
              Активные
            </button>
            <button
              className={"btn " + (archived ? "primary" : "")}
              onClick={() => setArchived(true)}
            >
              Архивные
            </button>
            <span className="muted">{projectCountLabel(projects.length)}</span>
            {(search ||
              status !== "all" ||
              customer !== "all" ||
              responsible !== "all" ||
              from ||
              to) && (
              <button
                className="text-button"
                onClick={() => {
                  setSearch("");
                  setStatus("all");
                  setCustomer("all");
                  setResponsible("all");
                  setFrom("");
                  setTo("");
                }}
              >
                Сбросить фильтры
              </button>
            )}
          </div>
          <button className="btn primary" onClick={() => setEditing("new")}>
            <Plus size={16} />
            Добавить проект
          </button>
        </div>
      </section>
      <div className="projects-main">
        <section>
          {error && <p role="alert">{error}</p>}
          <div className="project-cards">
            {projects.map((p) => (
              <article
                className="project-card is-openable"
                key={p.id}
                onClick={(e) => {
                  if (!(e.target as HTMLElement).closest("button,a,input"))
                    setView(p);
                }}
              >
                <div className="section-head">
                  <button
                    className="object-name"
                    aria-label={`Открыть проект ${p.name}`}
                    onClick={() => setView(p)}
                  >
                    {p.name}
                  </button>
                  <span className={"project-status " + p.status}>
                    {statuses[p.status]}
                  </span>
                </div>
                <p className="muted">
                  {p.id_code} · {p.location}
                </p>
                <dl>
                  <dt>Заказчик</dt>
                  <dd>{p.customer || "Не указан"}</dd>
                  <dt>Ответственный</dt>
                  <dd>{p.responsible || "Не назначен"}</dd>
                  <dt>Сроки</dt>
                  <dd>
                    {date(p.starts_on)} — {date(p.ends_on)}
                  </dd>
                  {user.role !== "logist" && (
                    <>
                      <dt>Бюджет</dt>
                      <dd>
                        {p.budget_minor == null
                          ? "Не указан"
                          : money(p.budget_minor) + " BYN"}
                      </dd>
                    </>
                  )}
                </dl>
                <div className="button-row">
                  <button className="btn" onClick={() => setEditing(p)}>
                    Редактировать
                  </button>
                  <button className="btn" onClick={() => void action(p)}>
                    {p.archived ? "Восстановить" : "В архив"}
                  </button>
                  <button
                    className="text-button"
                    disabled={user.role !== "admin"}
                    onClick={() => void action(p, true)}
                  >
                    Удалить
                  </button>
                </div>
              </article>
            ))}
          </div>
          {!projects.length && (
            <p className="empty-inline">
              Проекты не найдены. Измените фильтры или добавьте проект.
            </p>
          )}
        </section>
      </div>
      {editing && (
        <ProjectForm
          base={base}
          initial={editing === "new" ? undefined : editing}
          organization={organization}
          close={() => setEditing(null)}
        />
      )}{" "}
      {view && (
        <ProjectDetail
          project={base.projects.find((p) => p.id === view.id) || view}
          close={() => setView(null)}
          base={base}
          period={period}
          scenario={scenario}
          range={range}
        />
      )}
    </>
  );
}
function ProjectDetail({
  project: p,
  close,
  base,
  period,
  scenario,
  range,
}: {
  project: Project;
  close: () => void;
  base: Bootstrap;
  period: Period;
  scenario: string;
  range?: { from: string; to: string };
}) {
  const { user } = useAuth();
  const [tab, setTab] = useState("info"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [financeTab, setFinanceTab] = useState("pnl");
  const params = new URLSearchParams({
    organization: p.organization_id,
    project: p.id,
    period,
    scenario,
    ...range,
  });
  const canFinance = user.role !== "logist";
  const pnl = useQuery({
    queryKey: ["project-detail-pnl", params.toString()],
    enabled: canFinance && tab === "finance",
    queryFn: ({ signal }) => get<Report>("/api/report?" + params, signal),
  });
  const cash = useQuery({
    queryKey: ["project-detail-cash", params.toString()],
    enabled: canFinance && tab === "finance",
    queryFn: ({ signal }) => get<CashReport>("/api/cashflow?" + params, signal),
  });
  const docs = useQuery({
    queryKey: ["project-detail-docs", params.toString()],
    enabled: canFinance && tab === "finance" && financeTab === "documents",
    queryFn: ({ signal }) =>
      get<{ entries: Entry[] }>(
        "/api/documents?" +
          new URLSearchParams({
            organization: p.organization_id,
            project: p.id,
            period,
            ...range,
          }),
        signal,
      ),
  });
  const cache = useQueryClient();
  const q = useQuery({
    queryKey: ["project-files", p.id],
    queryFn: () =>
      get<{ files: { id: string; name: string; size: number }[] }>(
        `/api/projects/${p.id}/files`,
      ),
  });
  async function upload(file: File) {
    if (file.size > 5242880) {
      setError("Максимальный размер файла — 5 МБ.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let data = "";
      for (let i = 0; i < bytes.length; i += 8192)
        data += String.fromCharCode(...bytes.subarray(i, i + 8192));
      await send(`/api/projects/${p.id}/files`, {
        name: file.name,
        data: btoa(data),
      });
      await cache.invalidateQueries({ queryKey: ["project-files", p.id] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось загрузить файл");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal wide title={p.name} close={close}>
      <div className="project-detail">
        <div className="project-detail-summary">
          <span className={"project-status " + p.status}>
            {statuses[p.status]}
          </span>
          <span>{p.id_code}</span>
          <span>{orgName(base, p.organization_id)}</span>
          {p.archived && <span>В архиве</span>}
        </div>
        <nav className="project-detail-tabs" aria-label="Разделы проекта">
          {[
            ["info", "Обзор"],
            ["files", `Документы${q.data ? ` · ${q.data.files.length}` : ""}`],
            ...(canFinance ? [["finance", "Финансы"]] : []),
          ].map(([id, label]) => (
            <button
              type="button"
              key={id}
              className={tab === id ? "is-active" : ""}
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </nav>
        {tab === "info" && (
          <div className="project-overview">
            <section className="project-overview-main">
              <div className="project-overview-block">
                <h3>Описание проекта</h3>
                <p className="project-description">
                  {p.description || "Описание пока не добавлено."}
                </p>
              </div>
              <div className="project-overview-block">
                <h3>Основная информация</h3>
                <dl className="project-detail-fields">
                  <div>
                    <dt>Местоположение / работы</dt>
                    <dd>{p.location || "Не указано"}</dd>
                  </div>
                  <div>
                    <dt>Заказчик</dt>
                    <dd>{p.customer || "Не указан"}</dd>
                  </div>
                  <div>
                    <dt>Ответственный</dt>
                    <dd>{p.responsible || "Не назначен"}</dd>
                  </div>
                  <div>
                    <dt>Организация</dt>
                    <dd>{orgName(base, p.organization_id)}</dd>
                  </div>
                </dl>
              </div>
            </section>
            <aside>
              <h3>Сроки и бюджет</h3>
              <dl className="project-detail-fields">
                <div>
                  <dt>Начало работ</dt>
                  <dd>{date(p.starts_on)}</dd>
                </div>
                <div>
                  <dt>Окончание работ</dt>
                  <dd>{date(p.ends_on)}</dd>
                </div>
                {canFinance && (
                  <div>
                    <dt>Бюджет проекта</dt>
                    <dd>
                      {p.budget_minor == null
                        ? "Не указан"
                        : money(p.budget_minor) + " BYN"}
                    </dd>
                  </div>
                )}
              </dl>
            </aside>
          </div>
        )}
        {tab === "files" && (
          <section className="project-files-section">
            <div className="project-section-heading">
              <div>
                <h3>Документы проекта</h3>
                <p className="muted">
                  Договоры, сметы, чертежи и другие файлы. До 5 МБ на файл.
                </p>
              </div>
              <label
                className={
                  "btn primary file-upload-button" +
                  (busy ? " is-disabled" : "")
                }
              >
                <Plus size={16} />
                {busy ? "Загрузка…" : "Прикрепить документ"}
                <input
                  aria-label="Прикрепить документ проекта"
                  type="file"
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void upload(f);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
            {q.isPending ? (
              <State loading />
            ) : q.error ? (
              <State error={q.error} retry={() => q.refetch()} />
            ) : q.data?.files.length ? (
              <ul className="project-file-list">
                {q.data.files.map((f) => (
                  <li key={f.id}>
                    <div>
                      <a href={`/api/project-files/${f.id}`}>{f.name}</a>
                      <small>{Math.ceil(f.size / 1024)} КБ</small>
                    </div>
                    <button
                      type="button"
                      className="text-button"
                      onClick={async () => {
                        if (!confirm("Удалить файл?")) return;
                        try {
                          await send(
                            "/api/project-files/" + f.id,
                            undefined,
                            "DELETE",
                          );
                          await cache.invalidateQueries({
                            queryKey: ["project-files", p.id],
                          });
                        } catch (e) {
                          setError(
                            e instanceof Error ? e.message : "Ошибка удаления",
                          );
                        }
                      }}
                    >
                      Удалить
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="project-detail-empty">
                <h3>Документов пока нет</h3>
                <p>
                  Прикрепите договор, смету или чертёж — они будут доступны
                  здесь.
                </p>
              </div>
            )}
          </section>
        )}
        {tab === "finance" && canFinance && (
          <section>
            <div className="project-section-heading">
              <div>
                <h3>Финансы проекта</h3>
                <p className="muted">
                  {range
                    ? `${date(range.from)} — ${date(range.to)}`
                    : {
                        year: "Январь — ноябрь 2026",
                        q1: "I квартал 2026",
                        q2: "II квартал 2026",
                        q3: "III квартал 2026",
                        q4: "Октябрь — ноябрь 2026",
                      }[period]}{" "}
                  · {base.scenarios.find((s) => s.id === scenario)?.name} · BYN
                </p>
              </div>
            </div>
            {pnl.isPending || cash.isPending ? (
              <State loading />
            ) : pnl.error || cash.error ? (
              <State
                error={pnl.error || cash.error}
                retry={() => {
                  void pnl.refetch();
                  void cash.refetch();
                }}
              />
            ) : (
              pnl.data &&
              cash.data && (
                <>
                  <Summary
                    items={[
                      ["Выручка", pnl.data.totals.revenue.actual],
                      ["Прибыль", pnl.data.totals.profit.actual],
                      ["Поступления", cash.data.inflow],
                      ["Выбытия", cash.data.outflow],
                    ]}
                  />
                  <div className="project-finance-tabs">
                    {[
                      ["pnl", "Прибыли и убытки"],
                      ["cash", "Движение денег"],
                      ["documents", "Начисления"],
                    ].map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        className={
                          "btn " + (financeTab === id ? "primary" : "")
                        }
                        onClick={() => setFinanceTab(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {financeTab === "pnl" && (
                    <ProjectFinanceChart
                      title="Чистая прибыль по месяцам"
                      labels={["План", "Факт"]}
                      data={pnl.data.months.map((month, i) => ({
                        month,
                        first:
                          (pnl.data!.rows.find((r) => r.id === "net")?.values[i]
                            ?.plan ?? 0) / 100,
                        second:
                          (pnl.data!.rows.find((r) => r.id === "net")?.values[i]
                            ?.actual ?? 0) / 100,
                      }))}
                    />
                  )}
                  {financeTab === "cash" && (
                    <>
                      <ProjectFinanceChart
                        title="Денежный поток по месяцам"
                        labels={["План", "Факт"]}
                        data={cash.data.months.map((month, i) => ({
                          month,
                          first:
                            (cash.data!.rows.find((r) => r.id === "net")
                              ?.values[i]?.plan ?? 0) / 100,
                          second:
                            (cash.data!.rows.find((r) => r.id === "net")
                              ?.values[i]?.actual ?? 0) / 100,
                        }))}
                      />
                      <p className="project-chart-note">
                        Поступления минус выплаты. Банковские остатки по
                        проектам не распределены.
                      </p>
                    </>
                  )}
                  {financeTab === "documents" &&
                    (docs.isPending ? (
                      <State loading />
                    ) : docs.error ? (
                      <State error={docs.error} retry={() => docs.refetch()} />
                    ) : !docs.data?.entries.length ? (
                      <div className="project-detail-empty">
                        <h3>Начислений за период нет</h3>
                        <p>
                          Выберите другой период, чтобы посмотреть динамику.
                        </p>
                      </div>
                    ) : (
                      <>
                        <ProjectFinanceChart
                          bars
                          title="Доходы и расходы по начислениям"
                          labels={["Доходы", "Расходы"]}
                          data={pnl.data.months.map((month) => {
                            const entries = docs.data!.entries.filter((e) =>
                              e.recognition_date.startsWith(month),
                            );
                            const sum = (direction: string) =>
                              entries
                                .filter(
                                  (e) =>
                                    base.categories.find(
                                      (c) => c.code === e.category_code,
                                    )?.direction === direction,
                                )
                                .reduce(
                                  (total, e) => total + e.amount_minor,
                                  0,
                                ) / 100;
                            return {
                              month,
                              first: sum("income"),
                              second: sum("expense"),
                            };
                          })}
                        />
                        <p className="project-chart-note">
                          {docs.data.entries.length} документов · суммы без НДС,
                          по дате признания.
                        </p>
                      </>
                    ))}
                </>
              )
            )}
          </section>
        )}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

function ProjectForm({
  base,
  initial,
  organization,
  close,
}: {
  base: Bootstrap;
  initial?: Project;
  organization: string;
  close: () => void;
}) {
  const { user } = useAuth();
  const [org, setOrg] = useState(
      initial?.organization_id || base.organizations[0]?.id || "o1",
    ),
    [name, setName] = useState(initial?.name || ""),
    [code, setCode] = useState(initial?.id_code || ""),
    [location, setLocation] = useState(initial?.location || ""),
    [status, setStatus] = useState(initial?.status || "planned"),
    [start, setStart] = useState(initial?.starts_on || "2026-01-01"),
    [end, setEnd] = useState(initial?.ends_on || "2026-12-31");
  const [customer, setCustomer] = useState(initial?.customer || ""),
    [responsible, setResponsible] = useState(initial?.responsible || ""),
    [description, setDescription] = useState(initial?.description || ""),
    [budget, setBudget] = useState(
      initial?.budget_minor == null
        ? ""
        : (initial.budget_minor / 100).toFixed(2),
    );
  const save = useSave(close);
  return (
    <Modal title={initial ? "Проект" : "Новый проект"} close={close}>
      <Form
        save={save}
        onSubmit={() => {
          const values = {
            name,
            customer,
            responsible,
            description,
            budget_minor: budget ? toMinor(budget) : null,
            location,
            status,
            starts_on: start,
            ends_on: end,
          };
          return initial
            ? send("/api/projects/" + initial.id, values, "PATCH")
            : send("/api/projects", {
                ...values,
                organization_id: org,
                id_code: code,
              });
        }}
      >
        <Field label="Код объекта">
          <input
            required
            maxLength={240}
            disabled={!!initial}
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </Field>
        <Field label="Название">
          <input
            required
            maxLength={240}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label="Место и вид работ">
          <input
            required
            maxLength={240}
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
        </Field>
        <Field label="Заказчик">
          <input
            maxLength={240}
            value={customer}
            onChange={(e) => setCustomer(e.target.value)}
          />
        </Field>
        <Field label="Ответственный">
          <input
            maxLength={240}
            value={responsible}
            onChange={(e) => setResponsible(e.target.value)}
          />
        </Field>
        <Field label="Описание">
          <textarea
            maxLength={5000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
        {user.role !== "logist" && (
          <Field label="Бюджет, BYN">
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
            />
          </Field>
        )}
        <Field label="Статус">
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            {["planned", "active", "paused", "completed"].map((s) => (
              <option key={s} value={s}>
                {statuses[s]}
              </option>
            ))}
          </Select>
        </Field>
        <div className="form-columns">
          <Field label="Начало">
            <input
              required
              type="date"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </Field>
          <Field label="Окончание">
            <input
              required
              type="date"
              min={start}
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </Field>
        </div>
        {initial && (
          <p className="muted">
            Код сохраняется, чтобы не нарушить связи финансовых записей.
          </p>
        )}
      </Form>
    </Modal>
  );
}
function PlanningPage({ base, organization, project }: Context) {
  const [scenario, setScenario] = useState("all"),
    [type, setType] = useState("all"),
    [editing, setEditing] = useState<Plan | "new" | null>(null),
    [newScenario, setNewScenario] = useState(false),
    [approval, setApproval] = useState<Plan | null>(null),
    [view, setView] = useState<Plan | null>(null);
  const [planStatus, setPlanStatus] = useState("all");
  const params = new URLSearchParams({ organization, project });
  const q = useQuery({
    queryKey: ["plans", params.toString()],
    queryFn: ({ signal }) =>
      get<{ plans: Plan[] }>("/api/plans?" + params, signal),
  });
  const plans = (q.data?.plans || []).filter(
    (p) =>
      (planStatus === "all" || p.status === planStatus) &&
      (scenario === "all" || p.scenario_id === scenario) &&
      (type === "all" || p.report_type === type),
  );
  return (
    <>
      <Toolbar>
        <div className="button-row">
          <Field label="Статус плана">
            <Select
              value={planStatus}
              onChange={(e) => setPlanStatus(e.target.value)}
            >
              <option value="all">Все статусы</option>
              <option value="draft">Черновики</option>
              <option value="approved">Утверждённые</option>
            </Select>
          </Field>
          <Field label="Сценарий">
            <Select
              value={scenario}
              onChange={(e) => setScenario(e.target.value)}
            >
              <option value="all">Все сценарии</option>
              {base.scenarios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Отчёт">
            <Select value={type} onChange={(e) => setType(e.target.value)}>
              <option value="all">Все отчёты</option>
              <option value="pnl">ОПиУ</option>
              <option value="cashflow">ДДС</option>
            </Select>
          </Field>
        </div>
        <div className="button-row">
          <button className="btn" onClick={() => setNewScenario(true)}>
            Новый сценарий
          </button>
          <button className="btn primary" onClick={() => setEditing("new")}>
            <Plus size={16} />
            Добавить план
          </button>
        </div>
      </Toolbar>
      <p className="finance-note">
        В отчёты входят только утверждённые планы выбранного сценария. Несколько
        планов суммируются, включая строки на одну статью и месяц. Черновики
        можно редактировать; утверждённые планы зафиксированы. Планирование
        доступно на весь 2026 год; отчёты сейчас открыты по ноябрь.
      </p>
      {q.isPending ? (
        <State loading />
      ) : q.error ? (
        <State error={q.error} retry={() => q.refetch()} />
      ) : (
        <div className="planning-register">
          <Table
            headers={[
              "Планы",
              "Отчёт",
              "Статус",
              "Проект",
              "Дата создания",
              "Автор",
              "Документы",
              "Ссылки",
              "Примечание",
              "Действия",
            ]}
            rows={plans.map((p) => ({
              id: p.id,
              search: [
                p.name,
                projectName(base, p.project_id),
                base.scenarios.find((s) => s.id === p.scenario_id)?.name,
              ].join(" "),
              cells: [
                <>
                  <button className="object-name" onClick={() => setView(p)}>
                    {p.name}
                  </button>
                  <small>
                    {base.scenarios.find((s) => s.id === p.scenario_id)?.name}
                  </small>
                </>,
                <>
                  {p.report_type === "pnl" ? "ОПиУ" : "ДДС"}
                  <small>{p.lines.length} строк</small>
                </>,
                statuses[p.status],
                <>
                  {projectName(base, p.project_id)}
                  <small>{orgName(base, p.organization_id)}</small>
                </>,
                p.created_at
                  ? new Date(p.created_at).toLocaleString("ru-RU")
                  : "—",
                p.author || "—",
                <div className="plan-documents-cell">
                  {p.documents?.map((f) => (
                    <a key={f.id} href={`/api/plan-files/${f.id}`}>
                      {f.name}
                    </a>
                  ))}
                  <button className="text-button" onClick={() => setView(p)}>
                    {p.documents?.length ? "Прикрепить ещё" : "Прикрепить"}
                  </button>
                </div>,
                <div className="plan-links-cell">
                  {p.links?.length
                    ? p.links.map((link) => (
                        <a
                          key={link}
                          href={link}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {link}
                        </a>
                      ))
                    : "—"}
                </div>,
                p.note || "—",
                p.status === "draft" ? (
                  <div className="button-row">
                    <button
                      className="text-button"
                      onClick={() => setEditing(p)}
                    >
                      Изменить
                    </button>
                    <button
                      className="text-button"
                      onClick={() => setApproval(p)}
                    >
                      Утвердить
                    </button>
                  </div>
                ) : (
                  <button className="text-button" onClick={() => setView(p)}>
                    Открыть
                  </button>
                ),
              ],
            }))}
          />
        </div>
      )}
      {editing && (
        <PlanForm
          base={base}
          organization={organization}
          project={project}
          initial={editing === "new" ? undefined : editing}
          close={() => setEditing(null)}
        />
      )}{" "}
      {newScenario && (
        <NameForm
          title="Новый сценарий"
          field="Название сценария"
          path="/api/scenarios"
          close={() => setNewScenario(false)}
        />
      )}{" "}
      {approval && <Approval plan={approval} close={() => setApproval(null)} />}{" "}
      {view && (
        <Modal wide title={view.name} close={() => setView(null)}>
          <p className="muted">
            {statuses[view.status]} · {projectName(base, view.project_id)} ·{" "}
            {view.report_type === "pnl" ? "ОПиУ, без НДС" : "ДДС"} · BYN
          </p>
          {view.note && <p>{view.note}</p>}
          <section className="plan-supporting">
            <h3>Документы и ссылки</h3>
            <PlanAttachments plan={view} />
            {view.links?.length ? (
              <ul>
                {view.links.map((link) => (
                  <li key={link}>
                    <a href={link} target="_blank" rel="noopener noreferrer">
                      {link}
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">
                Ссылки не добавлены. Их можно указать при редактировании
                черновика.
              </p>
            )}
          </section>
          <PlanComparison plan={view} base={base} />
        </Modal>
      )}
    </>
  );
}
function PlanAttachments({ plan }: { plan: Plan }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const cache = useQueryClient();
  const q = useQuery({
    queryKey: ["plan-files", plan.id],
    queryFn: () =>
      get<{ files: { id: string; name: string; size: number }[] }>(
        `/api/plans/${plan.id}/files`,
      ),
  });
  const refresh = async () => {
    await cache.invalidateQueries({ queryKey: ["plan-files", plan.id] });
    await cache.invalidateQueries({ queryKey: ["plans"] });
  };
  return (
    <div>
      <label className="btn file-upload-button">
        <Plus size={16} />
        {busy ? "Загрузка…" : "Прикрепить документ"}
        <input
          type="file"
          disabled={busy}
          aria-label="Прикрепить документ плана"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            if (!file.size || file.size > 5242880) {
              setError("Файл должен быть от 1 байта до 5 МБ.");
              return;
            }
            setBusy(true);
            setError("");
            try {
              const bytes = new Uint8Array(await file.arrayBuffer());
              let data = "";
              for (let i = 0; i < bytes.length; i += 8192)
                data += String.fromCharCode(...bytes.subarray(i, i + 8192));
              await send(`/api/plans/${plan.id}/files`, {
                name: file.name,
                data: btoa(data),
              });
              await refresh();
            } catch (e) {
              setError(e instanceof Error ? e.message : "Ошибка загрузки");
            } finally {
              setBusy(false);
            }
          }}
        />
      </label>
      <p className="muted">
        До 5 МБ на файл. Прикрепление не меняет суммы и статус плана.
      </p>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {q.isPending ? (
        <State loading />
      ) : q.error ? (
        <State error={q.error} retry={() => q.refetch()} />
      ) : q.data?.files.length ? (
        <ul className="project-file-list">
          {q.data.files.map((f) => (
            <li key={f.id}>
              <div>
                <a href={`/api/plan-files/${f.id}`}>{f.name}</a>
                <small>{Math.ceil(f.size / 1024)} КБ</small>
              </div>
              <button
                type="button"
                className="text-button"
                onClick={async () => {
                  if (!confirm("Удалить файл плана?")) return;
                  try {
                    await send(`/api/plan-files/${f.id}`, undefined, "DELETE");
                    await refresh();
                  } catch (e) {
                    setError(
                      e instanceof Error ? e.message : "Ошибка удаления",
                    );
                  }
                }}
              >
                Удалить
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Документы пока не прикреплены.</p>
      )}
    </div>
  );
}
function Approval({ plan, close }: { plan: Plan; close: () => void }) {
  const save = useSave(close);
  return (
    <Modal title="Утвердить план" close={close}>
      <Form
        save={save}
        label="Утвердить план"
        onSubmit={() => send("/api/plans/" + plan.id + "/approve", {})}
      >
        <p>
          План «{plan.name}» и его {plan.lines.length} строк войдут в отчёты
          выбранного сценария. После утверждения план нельзя редактировать.
        </p>
      </Form>
    </Modal>
  );
}
function PlanForm({
  base,
  organization,
  project,
  initial,
  close,
}: {
  base: Bootstrap;
  organization: string;
  project: string;
  initial?: Plan;
  close: () => void;
}) {
  const [org, setOrg] = useState(
      initial?.organization_id || base.organizations[0]?.id || "o1",
    ),
    [pr, setPr] = useState(
      initial?.project_id || (project === "all" ? "" : project),
    ),
    [name, setName] = useState(initial?.name || ""),
    [scenario, setScenario] = useState(initial?.scenario_id || "base"),
    [type, setType] = useState<"pnl" | "cashflow">(
      initial?.report_type || "pnl",
    ),
    [note, setNote] = useState(initial?.note || "");
  const [planVat, setPlanVat] = useState(
    String((initial?.vat_rate_bps || 0) / 100),
  );
  const [planAccount, setPlanAccount] = useState(initial?.account_id || "");
  const [lines, setLines] = useState(
    initial?.lines.map((l) => ({
      category_code: l.category_code,
      planned_on: l.planned_on,
      sum: (l.amount_minor / 100).toFixed(2),
    })) || [{ category_code: "", planned_on: "2026-11-01", sum: "" }],
  );
  const [links, setLinks] = useState((initial?.links || []).join("\n"));
  const [importError, setImportError] = useState("");
  const [importing, setImporting] = useState(false);
  const save = useSave(close);
  const categories =
    type === "pnl" ? leafCategories(base) : base.cashCategories;
  const change = (i: number, key: string, value: string) =>
    setLines((ls) => ls.map((l, j) => (i === j ? { ...l, [key]: value } : l)));
  return (
    <Modal
      wide
      title={initial ? "Изменить черновик" : "Новый план"}
      close={close}
    >
      <Form
        save={save}
        onSubmit={() =>
          send(
            initial ? "/api/plans/" + initial.id : "/api/plans",
            {
              name,
              scenario_id: scenario,
              organization_id: org,
              project_id: pr,
              report_type: type,
              vat_rate_bps:
                type === "pnl" ? Math.round(Number(planVat) * 100) : 0,
              account_id:
                type === "cashflow" && planAccount ? planAccount : null,
              note,
              links: links
                .split(/\n/)
                .map((s) => s.trim())
                .filter(Boolean),
              lines: lines.map((l) => ({
                category_code: l.category_code,
                planned_on: l.planned_on,
                amount_minor: toMinor(l.sum),
              })),
            },
            initial ? "PUT" : "POST",
          )
        }
      >
        <div className="form-columns">
          <Field label="Название плана">
            <input
              required
              maxLength={240}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="Сценарий">
            <Select
              required
              value={scenario}
              onChange={(e) => setScenario(e.target.value)}
            >
              {base.scenarios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <OrgProject
            base={base}
            org={org}
            project={pr}
            onOrg={setOrg}
            onProject={setPr}
          />
        </div>
        <Field label="Отчёт">
          <Select
            value={type}
            onChange={(e) => {
              setType(e.target.value as "pnl" | "cashflow");
              setLines((ls) => ls.map((l) => ({ ...l, category_code: "" })));
            }}
          >
            <option value="pnl">ОПиУ · начисления без НДС</option>
            <option value="cashflow">ДДС · ожидаемые оплаты</option>
          </Select>
        </Field>
        <Field label="Ссылки на материалы">
          <textarea
            rows={3}
            maxLength={40000}
            value={links}
            onChange={(e) => setLinks(e.target.value)}
            placeholder="https://… — одна ссылка в строке"
          />
        </Field>
        <p className="muted">
          План сохраняется черновиком. В отчётах появится после отдельного
          утверждения. Документы можно прикрепить после сохранения — откройте
          план или нажмите «Прикрепить» в реестре.
        </p>
        {type === "cashflow" && (
          <Field label="Банковский счёт плана">
            <Select
              value={planAccount}
              onChange={(e) => setPlanAccount(e.target.value)}
            >
              <option value="">Не распределён по счетам</option>
              {base.accounts
                .filter((a) => a.organization_id === org)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </Select>
          </Field>
        )}
        {type === "pnl" && (
          <Field label="НДС по строкам бюджета, %">
            <input
              type="number"
              min="0"
              max="100"
              step="0.01"
              required
              value={planVat}
              onChange={(e) => setPlanVat(e.target.value)}
            />
            <small>
              Все суммы строк — без НДС. НДС будет рассчитан сверху и показан
              справочно; прибыль не изменится.
            </small>
          </Field>
        )}
        <div className="plan-import">
          <button
            type="button"
            className="btn"
            onClick={() =>
              void downloadExcel("plan-template.xlsx", [
                ["Дата", "Код статьи", "Сумма BYN"],
                ["2026-11-01", categories[0]?.code || "", 100],
              ]).catch((e) => setImportError(e.message))
            }
          >
            Скачать шаблон Excel
          </button>
          <label className="btn">
            {importing ? "Загружаю…" : "Импортировать план (.xlsx)"}
            <input
              type="file"
              accept=".xlsx"
              disabled={importing}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setImporting(true);
                setImportError("");
                try {
                  const result = await readPlan(
                    file,
                    categories.map((c) => c.code),
                  );
                  setLines(result);
                } catch (err) {
                  setImportError(
                    err instanceof Error
                      ? err.message
                      : "Не удалось прочитать Excel.",
                  );
                } finally {
                  setImporting(false);
                  e.target.value = "";
                }
              }}
            />
          </label>
          <p className="muted">
            Импорт заменяет строки формы. Проверьте данные и сохраните черновик.
            Статьи выбираются по коду, суммы — числовые значения BYN. До 100
            строк.
          </p>
          {importError && <p role="alert">{importError}</p>}
        </div>
        <div className="plan-lines">
          {lines.map((l, i) => (
            <div className="plan-line" key={i}>
              <Field label={`Статья · строка ${i + 1}`}>
                <Select
                  required
                  value={l.category_code}
                  onChange={(e) => change(i, "category_code", e.target.value)}
                >
                  <option value="">Выберите статью</option>
                  {categories.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={type === "pnl" ? "Дата начисления" : "Дата оплаты"}>
                <input
                  required
                  type="date"
                  min="2026-01-01"
                  max="2026-12-31"
                  value={l.planned_on}
                  onChange={(e) => change(i, "planned_on", e.target.value)}
                />
              </Field>
              <Field label="Сумма, BYN">
                <input
                  required
                  inputMode="decimal"
                  value={l.sum}
                  onChange={(e) => change(i, "sum", e.target.value)}
                />
              </Field>
              <button
                type="button"
                className="btn"
                aria-label={`Удалить строку ${i + 1}`}
                disabled={lines.length === 1}
                onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}
              >
                Удалить
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          className="btn"
          disabled={lines.length >= 100}
          onClick={() =>
            setLines((ls) => [
              ...ls,
              { category_code: "", planned_on: "2026-11-01", sum: "" },
            ])
          }
        >
          <Plus size={16} />
          Добавить строку
        </button>
        <Field label="Примечание">
          <textarea
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      </Form>
    </Modal>
  );
}
function NameForm({
  title,
  field,
  path,
  close,
}: {
  title: string;
  field: string;
  path: string;
  close: () => void;
}) {
  const [name, setName] = useState("");
  const save = useSave(close);
  return (
    <Modal title={title} close={close}>
      <Form save={save} onSubmit={() => send(path, { name })}>
        <Field label={field}>
          <input
            required
            maxLength={240}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
      </Form>
    </Modal>
  );
}
function Dictionaries({ base }: { base: Bootstrap }) {
  const [tab, setTab] = useState("counterparties"),
    [adding, setAdding] = useState(false);
  const tabs: Record<string, string> = {
    counterparties: "Контрагенты",
    accounts: "Банковские счета",
    pnl: "Статьи ОПиУ",
    cashflow: "Статьи ДДС",
  };
  const rows =
    tab === "counterparties"
      ? base.counterparties.map((c) => ({
          id: c.id,
          search: c.name,
          cells: [c.name],
        }))
      : tab === "organizations"
        ? base.organizations.map((o) => ({
            id: o.id,
            search: o.name,
            cells: [o.name, o.currency],
          }))
        : tab === "accounts"
          ? base.accounts.map((a) => ({
              id: a.id,
              search: [a.name, orgName(base, a.organization_id)].join(" "),
              cells: [
                a.name,
                orgName(base, a.organization_id),
                a.currency,
                <span className="numeric">{money(a.opening_minor)}</span>,
                date(a.opening_on),
              ],
            }))
          : tab === "pnl"
            ? base.categories
                .filter((c) => c.report_type === "pnl")
                .map((c) => ({
                  id: c.code,
                  search: c.name,
                  cells: [
                    c.name,
                    base.categories.find((p) => p.code === c.parent_code)
                      ?.name || "—",
                    c.direction === "income" ? "Доход" : "Расход",
                  ],
                }))
            : base.cashCategories.map((c) => ({
                id: c.code,
                search: c.name,
                cells: [
                  c.name,
                  activities[c.activity],
                  c.direction === "income" ? "Поступление" : "Выплата",
                ],
              }));
  const headers =
    tab === "counterparties"
      ? ["Контрагент"]
      : tab === "organizations"
        ? ["Организация", "Валюта"]
        : tab === "accounts"
          ? [
              "Счёт",
              "Организация",
              "Валюта",
              "Начальный остаток, BYN",
              "На дату",
            ]
          : tab === "pnl"
            ? ["Статья", "Родительская статья", "Направление"]
            : ["Статья", "Деятельность", "Направление"];
  return (
    <>
      <div
        className="finance-tabs"
        role="group"
        aria-label="Раздел справочников"
      >
        {Object.entries(tabs).map(([id, name]) => (
          <button
            className={tab === id ? "selected" : ""}
            aria-pressed={tab === id}
            key={id}
            onClick={() => setTab(id)}
          >
            {name}
          </button>
        ))}
      </div>
      <Toolbar>
        <p className="muted">
          {tab === "accounts"
            ? "Начальные остатки заданы на 1 января 2026; дальнейшие изменения рассчитываются по платежам."
            : tab === "pnl" || tab === "cashflow"
              ? "Статьи ОПиУ и ДДС независимы. Структура демомодели зафиксирована до согласования правил учёта."
              : tab === "organizations"
                ? "Валюта демомодели — BYN. Курсы, НДС и валютная переоценка пока не реализованы."
                : "Контрагенты используются в документах и платежах."}
        </p>
        {tab === "counterparties" && (
          <button className="btn primary" onClick={() => setAdding(true)}>
            <Plus size={16} />
            Добавить контрагента
          </button>
        )}
      </Toolbar>
      <Table key={tab} headers={headers} rows={rows} />
      {adding && (
        <NameForm
          title="Новый контрагент"
          field="Наименование"
          path="/api/counterparties"
          close={() => setAdding(false)}
        />
      )}
      <p className="finance-note">
        Группы аналитик, менеджеры, номенклатура и валютные курсы требуют
        согласования модели и форм. В обследовании Финансиста подтверждены
        пункты меню, но не их внутренние правила.
      </p>
    </>
  );
}

function PlanComparison({ plan, base }: { plan: Plan; base: Bootstrap }) {
  const [mode, setMode] = useState<ReportMode>("both");
  const params = new URLSearchParams({
    organization: plan.organization_id,
    project: plan.project_id,
    period: "year",
    ...(plan.report_type === "cashflow"
      ? {
          scenario: plan.scenario_id,
          ...(plan.account_id ? { account: plan.account_id } : {}),
        }
      : {}),
  });
  const q = useQuery({
    queryKey: ["plan-comparison", plan.id, params.toString()],
    queryFn: () =>
      get<any>(
        (plan.report_type === "pnl" ? "/api/documents?" : "/api/cashflow?") +
          params,
      ),
  });
  const months = Array.from(
    { length: 12 },
    (_, i) => `2026-${String(i + 1).padStart(2, "0")}`,
  );
  const actual =
    plan.report_type === "pnl" ? q.data?.entries : q.data?.payments;
  const cats =
    plan.report_type === "pnl" ? leafCategories(base) : base.cashCategories;
  const rows = cats
    .map((c) => {
      const values = months.map((m) => ({
        plan: plan.lines
          .filter(
            (l) => l.category_code === c.code && l.planned_on.startsWith(m),
          )
          .reduce((s, l) => s + l.amount_minor, 0),
        actual:
          m === "2026-12"
            ? null
            : (actual || [])
                .filter(
                  (r: any) =>
                    r.category_code === c.code &&
                    (r.recognition_date || r.paid_on).startsWith(m),
                )
                .reduce((s: number, r: any) => s + r.amount_minor, 0),
      }));
      return {
        id: c.code,
        name: c.name,
        values,
        total: {
          plan: values.reduce((s, v) => s + v.plan, 0),
          actual: values.reduce((s, v) => s + (v.actual || 0), 0),
        },
      };
    })
    .filter((r) => r.total.plan || r.total.actual);
  return (
    <>
      <p className="muted">
        План — строки этого бюджета; факт — записи объекта (и счёта бюджета,
        если задан), независимо от бюджета. Декабрьский факт недоступен. ДДС
        показан положительными суммами по статьям.
      </p>
      <ReportSwitch mode={mode} onChange={setMode} />
      {q.isPending ? (
        <p>Загрузка факта…</p>
      ) : q.error ? (
        <p role="alert">Не удалось загрузить факт.</p>
      ) : (
        <ReportGrid months={months} rows={rows} mode={mode} />
      )}
    </>
  );
}

function OpeningEditor({
  base,
  organization,
  scenario,
  close,
}: {
  base: Bootstrap;
  organization: string;
  scenario: string;
  close: () => void;
}) {
  const q = useQuery({
    queryKey: ["cash-opening", scenario],
    queryFn: () =>
      get<{ openings: { account_id: string; opening_minor: number }[] }>(
        "/api/cash-opening?scenario=" + encodeURIComponent(scenario),
      ),
  });
  return (
    <Modal title="Плановые остатки на 01.01.2026" close={close}>
      {q.isPending ? (
        <p>Загрузка…</p>
      ) : q.error ? (
        <p>Не удалось загрузить остатки.</p>
      ) : (
        q.data && (
          <OpeningForm
            accounts={base.accounts.filter(
              (a) =>
                organization === "all" || a.organization_id === organization,
            )}
            openings={q.data.openings}
            scenario={scenario}
            close={close}
          />
        )
      )}
    </Modal>
  );
}
function OpeningForm({
  accounts,
  openings,
  scenario,
  close,
}: {
  accounts: Bootstrap["accounts"];
  openings: { account_id: string; opening_minor: number }[];
  scenario: string;
  close: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      accounts.map((a) => {
        const v = openings.find((o) => o.account_id === a.id);
        return [a.id, v ? (v.opening_minor / 100).toFixed(2) : ""];
      }),
    ),
  );
  const save = useSave(close);
  return (
    <Form
      save={save}
      onSubmit={() =>
        send("/api/cash-opening", {
          scenario,
          openings: accounts.map((a) => ({
            account_id: a.id,
            opening_minor:
              values[a.id] === ""
                ? null
                : Math.round(Number(values[a.id]) * 100),
          })),
        })
      }
    >
      <p className="muted">
        Для выбранного сценария. Пустое поле — остаток не задан; 0 — известный
        нулевой остаток. Фактические остатки не изменяются.
      </p>
      {accounts.map((a) => (
        <Field key={a.id} label={a.name + " · " + a.organization_id + " · BYN"}>
          <input
            type="number"
            step="0.01"
            min="-10000000000"
            max="10000000000"
            value={values[a.id]}
            onChange={(e) => setValues({ ...values, [a.id]: e.target.value })}
          />
        </Field>
      ))}
    </Form>
  );
}
