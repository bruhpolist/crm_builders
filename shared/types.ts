export type Period = "year" | "q1" | "q2" | "q3" | "q4";
export interface Entry {
  id: string;
  organization_id: string;
  project_id: string;
  category_code: string;
  scenario_id: string | null;
  counterparty_id: string | null;
  recognition_date: string;
  amount_minor: number;
  kind: "actual" | "plan";
  description: string;
  currency: string;
  source: string;
}
export interface Project {
  id: string;
  organization_id: string;
  id_code: string;
  name: string;
  location: string;
  status: string;
  starts_on: string;
  ends_on: string;
}
export interface Category {
  code: string;
  name: string;
  parent_code: string | null;
  report_type: string;
  direction: "income" | "expense";
  sort_order: number;
}
export interface Bootstrap {
  organizations: { id: string; name: string; currency: string }[];
  projects: Project[];
  categories: Category[];
  scenarios: { id: string; name: string; status: string }[];
  demo: true;
}
export interface Metric {
  actual: number;
  plan: number;
}
export interface ReportRow {
  id: string;
  name: string;
  type: "group" | "money" | "percent" | "total";
  children?: string[];
  categoryCodes: string[];
  values: Metric[];
  total: Metric;
  expense?: boolean;
  formula?: string;
}
export interface Report {
  months: string[];
  rows: ReportRow[];
  projectSummary: {
    project: Project;
    revenue: Metric;
    cost: Metric;
    profit: Metric;
    margin: number | null;
  }[];
  totals: { revenue: Metric; cost: Metric; profit: Metric; ebitda: Metric };
  entriesCount: number;
  currency: string;
  demo: true;
}
