// ─── Report Builder shared types & helpers ────────────────────────────────────

export type FieldType = 'TEXT' | 'ENUM' | 'USER' | 'NUMBER' | 'CURRENCY' | 'DATE' | 'DATETIME' | 'BOOLEAN';
export type Aggregation = 'COUNT' | 'COUNT_DISTINCT' | 'SUM' | 'AVG' | 'MIN' | 'MAX';
export type Granularity = 'DAY' | 'WEEK' | 'MONTH' | 'QUARTER' | 'YEAR';
export type ChartKind = 'none' | 'bar' | 'column' | 'stacked' | 'line' | 'area' | 'donut' | 'pie';

// ── Metadata (from GET /report-builder/metadata) ──

export interface BuilderFieldInfo {
  key: string;
  label: string;
  group: string;
  type: FieldType;
  custom: boolean;
  groupable: boolean;
  operators: string[];
  aggregations: Aggregation[];
}

export interface BuilderObjectInfo {
  key: string;
  label: string;
  entityKind: string;
  defaultColumns: string[];
  defaultDateField: string;
  fields: BuilderFieldInfo[];
}

export interface BuilderMetadata {
  objects: BuilderObjectInfo[];
  datePresets: string[];
  granularities: Granularity[];
}

// ── Definition (request / saved) ──

export interface FilterCondition {
  field: string;
  op: string;
  value?: string;
  value2?: string;
  values?: string[];
}

export interface FilterGroup {
  conditions: FilterCondition[];
}

export interface GroupBySpec {
  field: string;
  granularity?: Granularity;
}

export interface MetricSpec {
  field: string | null;
  agg: Aggregation;
  label?: string;
}

export interface ReportDefinition {
  object: string;
  title?: string;
  columns: string[];
  filters: FilterGroup[];
  dateField?: string;
  datePreset: string;
  dateFrom?: string;
  dateTo?: string;
  groupBy: GroupBySpec[];
  metrics: MetricSpec[];
  sortKey?: string;
  sortDirection?: 'asc' | 'desc';
  topN?: number | null;
  page?: number;
  size?: number;
}

// ── Result ──

export interface BuilderColumn {
  key: string;
  label: string;
  type: FieldType;
  role: 'FIELD' | 'GROUP' | 'METRIC';
}

export interface BuilderSeries {
  name: string;
  type: FieldType;
  values: number[];
}

export interface BuilderChart {
  labels: string[];
  series: BuilderSeries[];
  truncated: boolean;
}

export interface BuilderResult {
  mode: 'DETAIL' | 'SUMMARY';
  columns: BuilderColumn[];
  rows: Record<string, string | number | boolean | null>[];
  totals: Record<string, string | number | boolean | null>;
  recordCount: number;
  page: number;
  size: number;
  totalRows: number;
  totalPages: number;
  chart: BuilderChart | null;
}

export interface SavedReport {
  id: string;
  name: string;
  description: string | null;
  objectType: string;
  sharing: 'PRIVATE' | 'EVERYONE';
  ownerId: string;
  ownerName: string;
  mine: boolean;
  canEdit: boolean;
  updatedAt: string;
  definition: ReportDefinition;
}

export interface SavedReportRequest {
  name: string;
  description?: string;
  sharing: 'PRIVATE' | 'EVERYONE';
  definition: ReportDefinition;
}

// ── Labels ──

export const OPERATOR_LABELS: Record<string, string> = {
  EQUALS: 'is',
  NOT_EQUALS: 'is not',
  CONTAINS: 'contains',
  NOT_CONTAINS: 'does not contain',
  STARTS_WITH: 'starts with',
  IN: 'is any of',
  NOT_IN: 'is none of',
  GT: 'is greater than',
  GTE: 'is at least',
  LT: 'is less than',
  LTE: 'is at most',
  BETWEEN: 'is between',
  BEFORE: 'is before',
  AFTER: 'is after',
  ON: 'is on',
  IN_LAST_DAYS: 'is within last (days)',
  IS_TRUE: 'is Yes',
  IS_FALSE: 'is No',
  IS_EMPTY: 'is empty',
  IS_NOT_EMPTY: 'is not empty'
};

export const AGGREGATION_LABELS: Record<Aggregation, string> = {
  COUNT: 'Count',
  COUNT_DISTINCT: 'Unique count',
  SUM: 'Total',
  AVG: 'Average',
  MIN: 'Minimum / earliest',
  MAX: 'Maximum / latest'
};

export const DATE_PRESET_LABELS: Record<string, string> = {
  ALL: 'All time',
  TODAY: 'Today',
  LAST_7_DAYS: 'Last 7 days',
  LAST_30_DAYS: 'Last 30 days',
  LAST_90_DAYS: 'Last 90 days',
  THIS_MONTH: 'This month',
  LAST_MONTH: 'Last month',
  THIS_QUARTER: 'This quarter',
  THIS_YEAR: 'This year',
  CUSTOM: 'Custom range…'
};

export const GRANULARITY_LABELS: Record<Granularity, string> = {
  DAY: 'Day',
  WEEK: 'Week',
  MONTH: 'Month',
  QUARTER: 'Quarter',
  YEAR: 'Year'
};

export const CHART_KIND_LABELS: Record<ChartKind, string> = {
  none: 'Table only',
  column: 'Columns',
  bar: 'Bars',
  stacked: 'Stacked',
  line: 'Line',
  area: 'Area',
  donut: 'Donut',
  pie: 'Pie'
};

/** Operators that take no value input. */
export const VALUELESS_OPERATORS = new Set(['IS_TRUE', 'IS_FALSE', 'IS_EMPTY', 'IS_NOT_EMPTY']);

export function emptyDefinition(object: string, defaultColumns: string[], defaultDateField: string): ReportDefinition {
  return {
    object,
    title: '',
    columns: [...defaultColumns],
    filters: [],
    dateField: defaultDateField,
    datePreset: 'ALL',
    groupBy: [],
    metrics: [],
    sortKey: undefined,
    sortDirection: 'desc',
    topN: null,
    page: 0,
    size: 25
  };
}

export function cloneDefinition(def: ReportDefinition): ReportDefinition {
  return JSON.parse(JSON.stringify(def)) as ReportDefinition;
}

/** Ready-made starting points shown on the empty state. */
export interface ReportTemplate {
  name: string;
  description: string;
  build: () => Partial<ReportDefinition> & { object: string };
}

export const REPORT_TEMPLATES: ReportTemplate[] = [
  {
    name: 'Pipeline value by stage',
    description: 'Deals, total and average amount per stage',
    build: () => ({
      object: 'DEALS',
      groupBy: [{ field: 'dealStage' }],
      metrics: [
        { field: null, agg: 'COUNT' },
        { field: 'amount', agg: 'SUM' },
        { field: 'amount', agg: 'AVG' }
      ]
    })
  },
  {
    name: 'Won deals by owner',
    description: 'Closed Won revenue for each deal owner',
    build: () => ({
      object: 'DEALS',
      filters: [{ conditions: [{ field: 'dealStatus', op: 'EQUALS', value: 'Won' }] }],
      groupBy: [{ field: 'dealOwner' }],
      metrics: [
        { field: null, agg: 'COUNT' },
        { field: 'amount', agg: 'SUM' }
      ]
    })
  },
  {
    name: 'New contacts per month',
    description: 'Contacts created over time',
    build: () => ({
      object: 'CONTACTS',
      groupBy: [{ field: 'createdAt', granularity: 'MONTH' }],
      metrics: [{ field: null, agg: 'COUNT' }],
      datePreset: 'THIS_YEAR'
    })
  },
  {
    name: 'Companies by industry',
    description: 'Company count split by lifecycle stage',
    build: () => ({
      object: 'COMPANIES',
      groupBy: [{ field: 'industry' }, { field: 'lifecycleStage' }],
      metrics: [{ field: null, agg: 'COUNT' }]
    })
  },
  {
    name: 'Activities by type and user',
    description: 'Who is logging which kind of activity',
    build: () => ({
      object: 'ACTIVITIES',
      groupBy: [{ field: 'createdBy' }, { field: 'activityType' }],
      metrics: [{ field: null, agg: 'COUNT' }],
      datePreset: 'LAST_30_DAYS'
    })
  },
  {
    name: 'Campaign results',
    description: 'Sent, opened, clicked and replied for each campaign, as a chart',
    build: () => ({
      object: 'CAMPAIGNS',
      groupBy: [{ field: 'name' }],
      metrics: [
        { field: 'sent', agg: 'SUM' },
        { field: 'opened', agg: 'SUM' },
        { field: 'clicked', agg: 'SUM' },
        { field: 'replied', agg: 'SUM' }
      ]
    })
  },
  {
    name: 'Open deal list',
    description: 'Every open deal with amount and owner',
    build: () => ({
      object: 'DEALS',
      filters: [{ conditions: [{ field: 'dealStatus', op: 'EQUALS', value: 'Open' }] }],
      columns: ['dealName', 'company', 'dealStage', 'amount', 'dealOwner', 'closeDate'],
      sortKey: 'amount',
      sortDirection: 'desc'
    })
  }
];
