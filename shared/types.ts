export type Period = "year" | "q1" | "q2" | "q3" | "q4";
export interface Entry {
  document_date?: string;
  quantity?: number | null;
  nomenclature?: string;
  note?: string;
  updated_at?: string | null;
  deleted_at?: string | null;
  deleted_by?: string | null;
  vat_minor?: number;
  vat_rate_bps?: number;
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
  customer?: string;
  responsible?: string;
  description?: string;
  budget_minor?: number | null;
  archived?: boolean;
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
  assistantEnabled?: boolean;
  organizations: { id: string; name: string; currency: string }[];
  projects: Project[];
  categories: Category[];
  scenarios: { id: string; name: string; status: string }[];
  counterparties: { id: string; name: string }[];
  accounts: BankAccount[];
  cashCategories: CashCategory[];
  demo: true;
}
export interface BankAccount {
  id: string;
  organization_id: string;
  name: string;
  currency: string;
  opening_on: string;
  opening_minor: number;
}
export interface CashCategory {
  code: string;
  name: string;
  activity: "operating" | "investing" | "financing";
  direction: "income" | "expense";
}
export interface Payment {
  id: string;
  organization_id: string;
  project_id: string | null;
  paid_on: string;
  amount_minor: number;
  direction: "income" | "expense";
  account_id: string;
  to_account_id: string | null;
  category_code: string | null;
  counterparty_id: string | null;
  description: string;
}
export interface PlanLine {
  account_id?: string | null;
  id?: string;
  category_code: string;
  planned_on: string;
  amount_minor: number;
}
export interface Plan {
  created_at?: string;
  author?: string | null;
  links?: string[];
  documents?: { id: string; name: string; size: number }[];
  vat_rate_bps?: number;
  account_id?: string | null;
  id: string;
  name: string;
  scenario_id: string;
  organization_id: string;
  project_id: string;
  report_type: "pnl" | "cashflow";
  status: "draft" | "approved";
  note: string;
  lines: PlanLine[];
}
export interface CashReport {
  planOpening?: number | null;
  planClosing?: number | null;
  unallocatedPlanCount?: number;
  months: string[];
  rows: {
    id: string;
    name: string;
    values: Metric[];
    total: Metric;
    categoryCodes: string[];
  }[];
  opening: number | null;
  closing: number | null;
  inflow: number;
  outflow: number;
  net: number;
  payments: Payment[];
  balanceMode: "accounts" | "project";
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
