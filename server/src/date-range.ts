import { z } from "zod";
export const dateRangeFields = {
  from: z.iso
    .date()
    .refine(
      (v) => v >= "2026-01-01" && v <= "2026-11-30",
      "Доступен факт за январь–ноябрь 2026",
    )
    .optional(),
  to: z.iso
    .date()
    .refine(
      (v) => v >= "2026-01-01" && v <= "2026-11-30",
      "Доступен факт за январь–ноябрь 2026",
    )
    .optional(),
};
export type DateRange = { from: string; to: string };
export function readRange(q: {
  from?: string;
  to?: string;
}): DateRange | undefined {
  if (!q.from && !q.to) return undefined;
  z.object({ from: z.string(), to: z.string() })
    .refine((v) => v.from <= v.to, "Дата окончания раньше начала")
    .parse(q);
  return { from: q.from!, to: q.to! };
}
