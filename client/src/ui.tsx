import {
  Children,
  isValidElement,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  RefreshCw,
  X,
} from "lucide-react";

interface ParsedOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export function Select({
  value,
  onChange,
  children,
  options: explicitOptions,
  disabled = false,
  required = false,
  className = "",
  "aria-label": ariaLabel,
}: {
  value: string;
  onChange: (e: { target: { value: string } }) => void;
  children?: ReactNode;
  options?: ParsedOption[];
  disabled?: boolean;
  required?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    if (value || disabled) setInvalid(false);
  }, [value, disabled]);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    openUp: boolean;
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  const options = useMemo<ParsedOption[]>(() => {
    if (explicitOptions) return explicitOptions;
    const out: ParsedOption[] = [];
    const collect = (nodes: ReactNode) => {
      Children.forEach(nodes, (child) => {
        if (!isValidElement(child)) return;
        if (child.type === "option") {
          const el = child as ReactElement<{
            value?: string;
            disabled?: boolean;
            children?: ReactNode;
          }>;
          const label = Children.toArray(el.props.children)
            .map((c) =>
              typeof c === "string" || typeof c === "number" ? String(c) : "",
            )
            .join("")
            .trim();
          out.push({
            value: el.props.value ?? label,
            label,
            disabled: el.props.disabled,
          });
        } else if (
          child.props &&
          typeof child.props === "object" &&
          "children" in child.props
        ) {
          collect((child.props as { children?: ReactNode }).children);
        }
      });
    };
    collect(children);
    return out;
  }, [explicitOptions, children]);

  const selectedOption = options.find((o) => o.value === value) || options[0];

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const openUp = spaceBelow < 180 && spaceAbove > spaceBelow;
    const maxHeight = Math.min(
      260,
      Math.max(120, openUp ? spaceAbove : spaceBelow),
    );
    setCoords({
      top: openUp ? rect.top - 4 : rect.bottom + 4,
      left: Math.max(
        8,
        Math.min(rect.left, window.innerWidth - Math.max(rect.width, 180) - 8),
      ),
      width: Math.max(rect.width, 140),
      maxHeight,
      openUp,
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const idx = options.findIndex((o) => o.value === value && !o.disabled);
    setActiveIndex(idx >= 0 ? idx : options.findIndex((o) => !o.disabled));
  }, [open, options, value]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onScrollOrResize = () => updatePosition();
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [open]);

  const commit = (val: string) => {
    onChange({ target: { value: val } });
    setOpen(false);
    triggerRef.current?.focus();
  };

  const move = (dir: 1 | -1) => {
    if (!options.length) return;
    let next = activeIndex;
    for (let i = 0; i < options.length; i++) {
      next = (next + dir + options.length) % options.length;
      if (!options[next].disabled) {
        setActiveIndex(next);
        return;
      }
    }
  };

  useEffect(() => {
    if (open && activeIndex >= 0)
      menuRef.current
        ?.querySelector(`[id="${listboxId}-${activeIndex}"]`)
        ?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex, listboxId]);
  const portalTarget =
    (typeof document !== "undefined" &&
      (triggerRef.current?.closest("dialog, [popover]") || document.body)) ||
    null;

  return (
    <div className={`custom-select ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        className={`custom-select-trigger${open ? " open" : ""}`}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        aria-activedescendant={
          open && activeIndex >= 0 ? `${listboxId}-${activeIndex}` : undefined
        }
        title={selectedOption?.label}
        onClick={() => !disabled && setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) setOpen(true);
            else move(e.key === "ArrowDown" ? 1 : -1);
          } else if (e.key === "Escape" && open) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
          } else if (e.key === "Tab") {
            setOpen(false);
          } else if ((e.key === "Home" || e.key === "End") && open) {
            e.preventDefault();
            const enabled = options
              .map((o, i) => (!o.disabled ? i : -1))
              .filter((i) => i >= 0);
            setActiveIndex(
              e.key === "Home" ? (enabled[0] ?? -1) : (enabled.at(-1) ?? -1),
            );
          } else if (
            (e.key === "Enter" || e.key === " ") &&
            open &&
            activeIndex >= 0
          ) {
            e.preventDefault();
            const opt = options[activeIndex];
            if (opt && !opt.disabled) commit(opt.value);
          }
        }}
      >
        <span className="custom-select-value">
          {selectedOption?.label ?? "Выберите"}
        </span>
        <ChevronDown size={14} className="custom-select-chevron" />
      </button>
      {required && (
        <input
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          disabled={disabled}
          required
          value={value}
          onChange={() => {}}
          onInvalid={(e) => {
            e.preventDefault();
            setInvalid(true);
            triggerRef.current?.focus();
          }}
        />
      )}
      {invalid && (
        <small className="select-error" role="alert">
          Выберите значение.
        </small>
      )}
      {open &&
        coords &&
        portalTarget &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            className="custom-select-menu"
            style={{
              position: "fixed",
              left: coords.left,
              width: coords.width,
              maxHeight: coords.maxHeight,
              ...(coords.openUp
                ? { bottom: window.innerHeight - coords.top }
                : { top: coords.top }),
            }}
          >
            {options.map((opt, i) => {
              const selected = opt.value === value;
              const active = i === activeIndex;
              return (
                <button
                  key={`${opt.value}-${i}`}
                  type="button"
                  role="option"
                  id={`${listboxId}-${i}`}
                  tabIndex={-1}
                  aria-selected={selected}
                  disabled={opt.disabled}
                  className={`custom-select-option${selected ? " selected" : ""}${active ? " active" : ""}`}
                  onMouseEnter={() => setActiveIndex(i)}
                  onClick={() => !opt.disabled && commit(opt.value)}
                >
                  <span>{opt.label}</span>
                  {selected && (
                    <Check size={14} className="custom-select-check" />
                  )}
                </button>
              );
            })}
          </div>,
          portalTarget,
        )}
    </div>
  );
}
export function Modal({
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
export function Button({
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
export function State({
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
      <h2>{loading ? "Загружаем данные" : "Не удалось загрузить данные"}</h2>
      <p>{loading ? "Получаем записи из локальной базы." : error?.message}</p>
      {retry && <Button onClick={retry}>Повторить загрузку</Button>}
    </div>
  );
}
const MONTHS_RU = [
  "Январь",
  "Февраль",
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь",
];
const WEEKDAYS_RU = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

function formatDateRu(iso: string) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "дд.мм.гггг";
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

export function DatePicker({
  value,
  onChange,
  min,
  max,
  "aria-label": ariaLabel,
}: {
  value: string;
  onChange: (iso: string) => void;
  min?: string;
  max?: string;
  "aria-label"?: string;
}) {
  const initialMonth = (value && /^\d{4}-\d{2}/.test(value) ? value : min || "2026-01-01").slice(0, 7);
  const [open, setOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState(initialMonth);
  const [coords, setCoords] = useState<{ top: number; left: number; openUp: boolean } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (value && /^\d{4}-\d{2}/.test(value)) setViewMonth(value.slice(0, 7));
  }, [value]);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const openUp = spaceBelow < 290 && spaceAbove > spaceBelow;
    setCoords({
      top: openUp ? rect.top - 4 : rect.bottom + 4,
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 276)),
      openUp,
    });
  };

  useLayoutEffect(() => {
    if (open) updatePosition();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onScrollOrResize = () => updatePosition();
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [open]);

  const [yr, mo] = viewMonth.split("-").map(Number);
  const firstDay = new Date(yr, mo - 1, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(yr, mo, 0).getDate();
  const cells: (number | null)[] = [
    ...Array(startOffset).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const shiftMonth = (delta: number) => {
    const d = new Date(yr, mo - 1 + delta, 1);
    setViewMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  };

  const portalTarget =
    (typeof document !== "undefined" &&
      (triggerRef.current?.closest("dialog") || document.body)) ||
    null;

  return (
    <div className="custom-date-picker">
      <button
        ref={triggerRef}
        type="button"
        className={`custom-date-trigger${open ? " open" : ""}`}
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((v) => !v)}
      >
        <span>{formatDateRu(value)}</span>
        <CalendarDays size={14} className="custom-date-icon" />
      </button>
      {open &&
        coords &&
        portalTarget &&
        createPortal(
          <div
            ref={menuRef}
            className="custom-calendar"
            role="dialog"
            aria-label="Выбор даты"
            style={{
              position: "fixed",
              left: coords.left,
              ...(coords.openUp
                ? { bottom: window.innerHeight - coords.top }
                : { top: coords.top }),
            }}
          >
            <div className="custom-calendar-head">
              <button
                type="button"
                className="icon-button"
                aria-label="Предыдущий месяц"
                onClick={() => shiftMonth(-1)}
              >
                <ChevronLeft size={15} />
              </button>
              <strong>
                {MONTHS_RU[mo - 1]} {yr}
              </strong>
              <button
                type="button"
                className="icon-button"
                aria-label="Следующий месяц"
                onClick={() => shiftMonth(1)}
              >
                <ChevronRight size={15} />
              </button>
            </div>
            <div className="custom-calendar-weekdays">
              {WEEKDAYS_RU.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>
            <div className="custom-calendar-grid">
              {cells.map((day, i) => {
                if (!day) return <span key={`e-${i}`} />;
                const iso = `${yr}-${String(mo).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                const disabled = (!!min && iso < min) || (!!max && iso > max);
                const selected = iso === value;
                return (
                  <button
                    key={iso}
                    type="button"
                    disabled={disabled}
                    className={`custom-calendar-day${selected ? " selected" : ""}`}
                    onClick={() => {
                      onChange(iso);
                      setOpen(false);
                      triggerRef.current?.focus();
                    }}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>,
          portalTarget,
        )}
    </div>
  );
}
