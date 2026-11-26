import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, X } from "lucide-react";
import { DatePicker } from "./ui";
import type { Period } from "../../shared/types";
export type DateRange = { from: string; to: string };
const presets: Record<Period, DateRange> = {
  year: { from: "2026-01-01", to: "2026-11-30" },
  q1: { from: "2026-01-01", to: "2026-03-31" },
  q2: { from: "2026-04-01", to: "2026-06-30" },
  q3: { from: "2026-07-01", to: "2026-09-30" },
  q4: { from: "2026-10-01", to: "2026-11-30" },
};
const format = (value: string) => value.split("-").reverse().join(".");
export function DateRangeControl({
  value,
  period,
  onChange,
}: {
  value?: DateRange;
  period: Period;
  onChange: (range: DateRange | undefined) => void;
}) {
  const [open, setOpen] = useState(false),
    [draft, setDraft] = useState<DateRange>(value || presets[period]);
  const root = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    id = useId();
  const valid =
    !!draft.from &&
    !!draft.to &&
    draft.from <= draft.to &&
    draft.from >= "2026-01-01" &&
    draft.to <= "2026-11-30";
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (root.current?.contains(target) || target.closest(".custom-calendar"))
        return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  return (
    <div
      className="period-range"
      ref={root}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !document.querySelector(".custom-calendar")) {
          e.preventDefault();
          close();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        className={"btn period-range-trigger" + (value ? " is-applied" : "")}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          if (!open) setDraft(value || presets[period]);
          setOpen(!open);
        }}
      >
        <CalendarDays size={15} />
        <span>
          {value
            ? `${format(value.from)} — ${format(value.to)}`
            : "Выбрать даты"}
        </span>
      </button>
      {open && (
        <section
          id={id}
          className="period-range-panel"
          aria-label="Произвольный период"
        >
          <header>
            <div>
              <strong>Произвольный период</strong>
              <p>Выберите начало и конец периода</p>
            </div>
            <button
              type="button"
              className="icon-button"
              aria-label="Закрыть выбор периода"
              onClick={close}
            >
              <X size={17} />
            </button>
          </header>
          <div className="period-range-fields">
            <label>
              <span>Начало</span>
              <DatePicker
                aria-label="Дата начала"
                min="2026-01-01"
                max="2026-11-30"
                value={draft.from}
                onChange={(from) => setDraft({ ...draft, from })}
              />
            </label>
            <label>
              <span>Окончание</span>
              <DatePicker
                aria-label="Дата окончания"
                min={draft.from || "2026-01-01"}
                max="2026-11-30"
                value={draft.to}
                onChange={(to) => setDraft({ ...draft, to })}
              />
            </label>
          </div>
          <p className="period-range-help">
            Доступен факт за январь–ноябрь 2026.
          </p>
          <footer>
            <button
              className="text-button"
              disabled={!value}
              onClick={() => {
                onChange(undefined);
                close();
              }}
            >
              Сбросить диапазон
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={!valid}
              onClick={() => {
                onChange({ ...draft });
                close();
              }}
            >
              Применить
            </button>
          </footer>
        </section>
      )}
    </div>
  );
}
