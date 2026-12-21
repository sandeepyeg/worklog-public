import { z } from "zod";

export const reportFiltersSchema = z.object({
  type: z.enum(["all", "standup", "weekly", "monthly", "review"]).catch("all"),
  period: z.enum(["all", "month", "last-month", "year"]).catch("all"),
  page: z.coerce.number().int().min(1).max(1_000_000).catch(1),
  selected: z.uuid().optional().catch(undefined),
});
export type ReportFilters = z.infer<typeof reportFiltersSchema>;
export const REPORT_PAGE_SIZE = 10;

export function reportsHref(filters: Partial<ReportFilters>) {
  const query = new URLSearchParams();
  if (filters.type && filters.type !== "all") query.set("type", filters.type);
  if (filters.period && filters.period !== "all") query.set("period", filters.period);
  if (filters.page && filters.page > 1) query.set("page", String(filters.page));
  if (filters.selected) query.set("selected", filters.selected);
  return `/reports${query.size ? `?${query}` : ""}`;
}
