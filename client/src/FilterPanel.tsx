import type { ReactNode } from "react";
export function FilterPanel({
  children,
  count,
  active,
  onReset,
  label = "Фильтры реестра",
}: {
  children: ReactNode;
  count: number;
  active: boolean;
  onReset: () => void;
  label?: string;
}) {
  return (
    <section className="record-filter-panel" aria-label={label}>
      <div className="record-filter-fields">{children}</div>
      <div className="record-filter-footer">
        <span aria-live="polite">Найдено: {count}</span>
        {active && (
          <button type="button" className="text-button" onClick={onReset}>
            Сбросить фильтры реестра
          </button>
        )}
      </div>
    </section>
  );
}
