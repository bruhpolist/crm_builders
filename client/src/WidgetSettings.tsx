import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Settings2, X } from "lucide-react";
export function WidgetSettings({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const id = useId(),
    trigger = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false),
    [position, setPosition] = useState({ left: 0, top: 0 });
  const positionPanel = () => {
    if (!trigger.current) return;
    const rect = trigger.current.getBoundingClientRect();
    setPosition({
      left: Math.max(12, Math.min(rect.right - 320, window.innerWidth - 332)),
      top: Math.max(
        12,
        Math.min(
          rect.bottom + 8,
          window.innerHeight -
            (panel.current?.getBoundingClientRect().height || 440) -
            12,
        ),
      ),
    });
  };
  useLayoutEffect(() => {
    if (open) positionPanel();
  }, [open, children]);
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
    const escape = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !event.isComposing
      ) {
        event.preventDefault();
        panel.current?.hidePopover();
        trigger.current?.focus();
      }
    };
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    document.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", dismiss, true);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="icon-button"
        aria-label={"Настройки: " + title}
        aria-expanded={open}
        aria-controls={id}
        popoverTarget={id}
        onClick={positionPanel}
      >
        <Settings2 size={16} />
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        className="widget-settings-popover"
        role="dialog"
        aria-label={"Настройки графика: " + title}
        style={position}
        onToggle={(event) => setOpen(event.newState === "open")}
      >
        <header>
          <div>
            <strong>Настройки графика</strong>
            <p>{title}</p>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Закрыть настройки графика"
            onClick={() => {
              panel.current?.hidePopover();
              trigger.current?.focus();
            }}
          >
            <X size={16} />
          </button>
        </header>
        {children}
      </div>
    </>
  );
}
