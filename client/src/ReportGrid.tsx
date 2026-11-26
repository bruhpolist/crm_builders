import { groupReport, type Grouping } from "../../shared/report-group";
import type { ReactNode } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { Bookmark, Check, Trash2, X } from "lucide-react";
import { Select } from "./ui";
export type ReportMode = "both" | "plan" | "actual";
export function ReportSwitch({
  mode,
  onChange,
}: {
  mode: ReportMode;
  onChange: (m: ReportMode) => void;
}) {
  return (
    <div className="report-switch" aria-label="Данные отчёта">
      {(["plan", "actual"] as const).map((k) => (
        <label key={k}>
          <input
            type="checkbox"
            checked={mode === "both" || mode === k}
            onChange={() =>
              onChange(
                mode === "both"
                  ? k === "plan"
                    ? "actual"
                    : "plan"
                  : mode === k
                    ? mode
                    : "both",
              )
            }
          />
          {k === "plan" ? "План" : "Факт"}
        </label>
      ))}
    </div>
  );
}
export function ReportGrid({
  months,
  rows,
  sourceRows,
  mode = "both",
  unit = "BYN",
  onFact,
}: {
  months: string[];
  rows: {
    id: string;
    name: ReactNode;
    type?: string;
    isChild?: boolean;
    values: { plan: number | null; actual: number | null }[];
    total: { plan: number | null; actual: number | null };
  }[];
  sourceRows?: {
    id: string;
    type?: string;
    values: { actual: number | null; plan: number | null }[];
    total: { actual: number | null; plan: number | null };
  }[];
  mode?: ReportMode;
  unit?: string;
  onFact?: (id: string, month?: string) => void;
}) {
  const [grouping, setGrouping] = useState<Grouping>("month");
  const grouped = groupReport(months, sourceRows || rows, grouping);
  months = grouped.months;
  rows = rows.map((row) => ({
    ...row,
    values: grouped.rows.find((r) => r.id === row.id)?.values || row.values,
  }));
  const kinds =
    mode === "both" ? (["plan", "actual"] as const) : ([mode] as const);
  const format = (v: number | null, percent: boolean) =>
    v === null || !Number.isFinite(v)
      ? "—"
      : new Intl.NumberFormat("ru-RU", {
          maximumFractionDigits: percent ? 1 : unit === "тыс. BYN" ? 0 : 2,
        }).format(percent ? v : v / (unit === "тыс. BYN" ? 100000 : 100)) +
        (percent ? " %" : "");
  const columnCount = 1 + (months.length + 1) * kinds.length;
  return (
    <>
      <div className="report-grid-bar">
        <label className="report-grouping">
          <span>Значения по</span>
          <Select
            value={grouping}
            onChange={(e) => setGrouping(e.target.value as Grouping)}
          >
            <option value="month">Месяцам</option>
            <option value="quarter">Кварталам</option>
            <option value="year">Годам</option>
          </Select>
        </label>
      </div>
      <div
        className="table-scroll"
        tabIndex={0}
        aria-label="Финансовая таблица"
      >
        <table className="pnl-table split-report">
          <colgroup>
            {Array.from({ length: columnCount }, (_, i) => (
              <col key={i} className="split-report-col" />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th rowSpan={2} scope="col">
                Статья · {unit}
              </th>
              {[...months, "Итого"].map((m) => (
                <th
                  colSpan={kinds.length}
                  scope="colgroup"
                  key={m}
                  className={
                    m === "Итого" ? "total-group-head" : "period-group-head"
                  }
                >
                  {m === "Итого" || m.length === 4 || m.includes("Q")
                    ? m
                    : new Date(m + "-15").toLocaleDateString("ru-RU", {
                        month: "short",
                        year: "numeric",
                      })}
                </th>
              ))}
            </tr>
            <tr>
              {[...months, "Итого"].flatMap((m) =>
                kinds.map((k) => (
                  <th
                    className={
                      (k === "actual" ? "actual-col" : "plan-col") +
                      (m === "Итого" ? " total-col" : "")
                    }
                    key={m + k}
                    scope="col"
                  >
                    {k === "plan" ? "План" : "Факт"}
                  </th>
                )),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.id}
                className={
                  (r.id === "net"
                    ? "net-row"
                    : r.type === "total"
                      ? "subtotal"
                      : r.type === "percent"
                        ? "percent-row"
                        : "") + (r.isChild ? " child-row" : "")
                }
              >
                <th scope="row">{r.name}</th>
                {[...r.values, r.total].flatMap((v, i) =>
                  kinds.map((k) => (
                    <td
                      key={i + k}
                      className={
                        (k === "actual" ? "actual-col " : "plan-col ") +
                        (i === months.length ? "total-col" : "")
                      }
                    >
                      {grouping === "month" &&
                      k === "actual" &&
                      onFact &&
                      v.actual !== null &&
                      r.type !== "percent" &&
                      ![
                        "opening",
                        "closing",
                        "accumulated",
                        "vat_input",
                        "vat_output",
                      ].includes(r.id) ? (
                        <button
                          className="fact-value"
                          onClick={() => onFact(r.id, months[i])}
                        >
                          {format(v[k], false)}
                        </button>
                      ) : (
                        format(v[k], r.type === "percent")
                      )}
                    </td>
                  )),
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <p className="empty-inline">Нет данных для отображения</p>
        )}
      </div>
    </>
  );
}
export function ReportTemplates({
  mode,
  setMode,
}: {
  mode: ReportMode;
  setMode: (m: ReportMode) => void;
}) {
  const id = useId(),
    panel = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false),
    [name, setName] = useState(""),
    [notice, setNotice] = useState(""),
    [error, setError] = useState("");
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const [templates, setTemplates] = useState<
    { name: string; mode: ReportMode }[]
  >(() => {
    try {
      const stored = JSON.parse(
        localStorage.getItem("crm-report-templates") || "[]",
      );
      return Array.isArray(stored)
        ? stored
            .filter(
              (t) =>
                t &&
                typeof t.name === "string" &&
                ["both", "plan", "actual"].includes(t.mode),
            )
            .slice(-20)
        : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: Event) => {
      if (
        event.type === "scroll" &&
        panel.current?.contains(event.target as Node)
      )
        return;
      panel.current?.hidePopover();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.isComposing) {
        event.preventDefault();
        panel.current?.hidePopover();
        trigger.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", dismiss, true);
    };
  }, [open]);
  const labels = {
    both: "План и факт",
    plan: "Только план",
    actual: "Только факт",
  };
  const close = () => {
    panel.current?.hidePopover();
    trigger.current?.focus();
  };
  const persist = (next: typeof templates) => {
    try {
      localStorage.setItem("crm-report-templates", JSON.stringify(next));
      setTemplates(next);
      setError("");
      return true;
    } catch {
      setError("Не удалось сохранить. Проверьте доступ к хранилищу браузера.");
      return false;
    }
  };
  return (
    <div className="report-templates">
      <button
        ref={trigger}
        type="button"
        className="btn"
        popoverTarget={id}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          const rect = trigger.current!.getBoundingClientRect();
          setPosition({
            left: Math.max(12, Math.min(rect.left, window.innerWidth - 372)),
            top: Math.max(
              12,
              Math.min(rect.bottom + 8, window.innerHeight - 440),
            ),
          });
          setNotice("");
          setError("");
        }}
      >
        <Bookmark size={15} />
        Шаблоны отчёта
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="dialog"
        aria-label="Шаблоны отчёта"
        className="report-template-panel"
        style={{ left: position.left, top: position.top }}
        onToggle={(e) => setOpen(e.newState === "open")}
      >
        <header>
          <div>
            <strong>Шаблоны отчёта</strong>
            <p>Сохранённые варианты отображения</p>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Закрыть шаблоны"
            onClick={close}
          >
            <X size={17} />
          </button>
        </header>
        <div className="report-template-list">
          {templates.length ? (
            templates.map((t) => (
              <div className="report-template-row" key={t.name}>
                <button
                  type="button"
                  className="report-template-apply"
                  onClick={() => {
                    setMode(t.mode);
                    close();
                  }}
                >
                  <span>{t.name}</span>
                  <small>{labels[t.mode]}</small>
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Удалить шаблон ${t.name}`}
                  onClick={() => {
                    if (persist(templates.filter((v) => v.name !== t.name)))
                      setNotice("Шаблон удалён.");
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))
          ) : (
            <p className="report-template-empty">
              Шаблонов пока нет. Сохраните текущий режим, чтобы быстро вернуться
              к нему.
            </p>
          )}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            if (
              persist(
                [
                  ...templates.filter((t) => t.name !== name.trim()),
                  { name: name.trim(), mode },
                ].slice(-20),
              )
            ) {
              setName("");
              setNotice("Шаблон сохранён.");
            }
          }}
        >
          <label htmlFor={id + "-name"}>Название нового шаблона</label>
          <div className="report-template-save">
            <input
              id={id + "-name"}
              value={name}
              maxLength={80}
              placeholder="Например, Только факт"
              onChange={(e) => {
                setName(e.target.value);
                setNotice("");
              }}
            />
            <button
              type="submit"
              className="btn primary"
              disabled={!name.trim()}
            >
              Сохранить
            </button>
          </div>
          <p className="report-template-scope">
            Сохраняется: {labels[mode].toLowerCase()}. Только в этом браузере.
          </p>
          {templates.some((t) => t.name === name.trim()) && (
            <p className="report-template-scope">
              Шаблон с этим названием будет обновлён.
            </p>
          )}
          {notice && (
            <p className="report-template-notice" role="status">
              <Check size={14} />
              {notice}
            </p>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
