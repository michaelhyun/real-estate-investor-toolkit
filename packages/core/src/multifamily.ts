/* Multifamily Underwriter engine.

   Answers two questions for an apartment deal: what should the LOI price be,
   and what does the five-year pro forma look like at that price?

   The rent roll sets the units and rents, the T12 (the seller's last twelve
   months) sets the starting income and expenses, and the renovation plan moves
   units from today's rent to a new one. A sale at the end of Year 5 closes the
   model. Everything is a pure function of one MfDeal, so the page, the PDF and
   the MCP tools can never disagree. */

/* ================================================================== model */

/** An amount typed as a percentage of something, or as dollars. */
export interface MfAmount { v: number; u: '%' | '$' }

export type MfMode = 'solo' | 'jv' | 'syndication';
export type MfUnitStatus = 'occupied' | 'notice' | 'vacant';

/** One apartment. There is no field for a tenant's name on purpose. */
export interface MfUnit {
  id: string;
  unit: string;
  sqft: number;
  status: MfUnitStatus;
  leaseEnd: string;
  market: number;
  rent: number;
  balance: number;
}

/** What happens to the units of one type that get renovated. */
export interface MfPlan {
  units: number;
  cost: number;
  /** null follows the market rent on the rent roll */
  newRent: number | null;
  startMonth: number;
  unitsPerMonth: number;
  monthsEmpty: number;
}

/** One row of the rent roll. With `list` filled in, the counts and averages
    come from the units; without it, they are the figures typed on the row. */
export interface MfUnitType {
  id: string;
  name: string;
  units: number;
  occupied: number;
  sqft: number;
  rent: number;
  /** null follows the average market rent of the listed units */
  market: number | null;
  list: MfUnit[];
  /** null leaves the type out of the renovation plan */
  plan: MfPlan | null;
}

export interface MfBuilding { id: string; name: string; types: MfUnitType[] }

export const MF_EXPENSES = [
  ['tax', 'Property taxes'], ['ins', 'Insurance'], ['rm', 'Repairs and maintenance'], ['turn', 'Unit turnover'],
  ['adm', 'Admin'], ['mkt', 'Marketing'], ['dump', 'Dumpster'], ['lands', 'Landscaping'], ['elec', 'Electric'],
  ['gas', 'Gas'], ['water', 'Water'], ['trash', 'Trash'], ['pest', 'Pest control'], ['sup', 'Supplies'],
  ['ctr', 'Contract services'], ['cab', 'Cable, internet, other utilities'], ['pay', 'Payroll'],
] as const;
export type MfExpense = typeof MF_EXPENSES[number][0];
/** Every expense but property tax, which is entered as a rate or an amount. */
export type MfPlainExpense = Exclude<MfExpense, 'tax'>;

export const MF_INCOME = [
  ['gpr', 'Gross scheduled rent at 100%'], ['vac', 'Physical vacancy'], ['conc', 'Concessions'],
  ['ltl', 'Loss to lease'], ['nru', 'Non-revenue units'], ['bd', 'Unpaid rent'],
  ['util', 'Utility reimbursement'], ['fees', 'Fees and other income'],
] as const;
export type MfIncome = typeof MF_INCOME[number][0];
export type MfT12Row = MfIncome | MfExpense | 'mgt';
export const MF_T12_ROWS: readonly MfT12Row[] = [...MF_INCOME.map(r => r[0]), ...MF_EXPENSES.map(r => r[0]), 'mgt'];
/** T12 rows that reduce rent. They are saved as negative numbers. */
export const MF_DEDUCTIONS: readonly MfT12Row[] = ['vac', 'conc', 'nru', 'bd'];

export type MfPeriod = 't12' | 't6' | 't3';
export const MF_PERIODS: readonly MfPeriod[] = ['t12', 't6', 't3'];
/** The seller's actual dollars for the period. Never annualized. */
export type MfT12 = Record<MfPeriod, Partial<Record<MfT12Row, number>>>;

export interface MfCustomExpense { id: string; name: string; value: number | null; t12: number; t6: number; t3: number }

/** The five common items plus the rest, in the order the page lists them. */
export const MF_CAPEX_ITEMS = [
  'Roof', 'Siding and exterior paint', 'Parking and paving', 'Landscaping', 'HVAC units and systems',
  'Plumbing and sewer lines', 'Electrical and panels', 'Foundation and structural', 'Windows and doors',
  'Balconies, stairs and railings', 'Water heaters and boilers', 'Gutters and drainage', 'Fire and life safety',
  'Accessibility (ADA)', 'Exterior lighting', 'Security, gates and cameras', 'Pool and amenities',
  'Clubhouse and leasing office', 'Laundry rooms', 'Signage', 'Pest or mold treatment', 'Other',
] as const;
export interface MfCapex { id: string; item: string; name: string; cost: number; year: number }

/** What the sponsor and the partners agreed. JV and syndication keep their own. */
export interface MfTerms {
  pref: number;
  acquisition: MfAmount;
  organization: MfAmount;
  assetMgmt: number;
  disposition: MfAmount;
}

export interface MfLoan2 { amount: number; rate: number; amort: number; io: number }
/** One number for each of the five years, in percent. */
export type MfFive = [number, number, number, number, number];

export interface MfDeal {
  id: string;
  name: string;
  savedAt?: string;
  savedBy?: 'you' | 'claude';
  /** a fingerprint of each value Claude filled in, by field. See mfFill.ts. */
  filled?: Record<string, string>;
  /** a path in private storage, or a data URL when there is no account */
  photo?: string;
  addresses: string[];
  yearBuilt: string;
  notes: string;
  rentRollDate: string;
  t12Period: string;
  mode: MfMode;
  price: number;
  /* property */
  unitsOverride: number | null;
  sqftOverride: number | null;
  buildings: MfBuilding[];
  t12: MfT12;
  /* loan */
  down: MfAmount;
  rate: number;
  amort: number;
  io: number;
  loan2: MfLoan2 | null;
  /* fees and partners */
  terms: { syndication: MfTerms; jv: MfTerms };
  guarantor: MfAmount;
  ownCash: number;
  lpSplit: number;
  hurdle: number;
  lpSplit2: number;
  lpInvestment: number;
  jvCash: number;
  jvProfit: number;
  /* acquisition costs */
  points: number;
  legal: MfAmount;
  appraisal: MfAmount;
  title: MfAmount;
  dueDiligence: MfAmount;
  transferTax: MfAmount;
  otherClosing: MfAmount;
  capitalReserves: number;
  insuranceMonths: number;
  taxMonths: number;
  repairs: number;
  capex: MfCapex[];
  contingency: MfAmount;
  /* sale */
  exitCap: number;
  sellingCosts: MfAmount;
  reservesLeft: MfAmount;
  /* "your value" column. null follows the rent roll or the T12. */
  gsr: number | null;
  nonRevenue: number | null;
  utility: number | null;
  otherIncome: number | null;
  tax: MfAmount | null;
  expenses: Partial<Record<MfPlainExpense, number>>;
  customExpenses: MfCustomExpense[];
  mgmtPct: number | null;
  reservesPerUnit: number;
  /* yearly assumptions */
  growth: MfFive;
  vacancy: MfFive;
  concessions: MfFive;
  lossToLease: MfFive;
  unpaid: MfFive;
  expenseGrowth: MfFive;
}

export interface MfTarget { value: number; required: boolean }
export interface MfTargets { dscr: MfTarget; coc: MfTarget; irr: MfTarget }
export const MF_TARGETS: MfTargets = {
  dscr: { value: 1.25, required: true },
  coc: { value: 5, required: false },
  irr: { value: 15, required: true },
};

/** Fills the gaps in stored targets. */
export const normalizeMfTargets = (x: any): MfTargets => Object.fromEntries((['dscr', 'coc', 'irr'] as const).map(k => [k, {
  value: isFinite(x?.[k]?.value) ? Number(x[k].value) : MF_TARGETS[k].value,
  required: typeof x?.[k]?.required === 'boolean' ? x[k].required : MF_TARGETS[k].required,
}])) as unknown as MfTargets;

/* =============================================================== defaults */

export const mfId = (): string =>
  globalThis.crypto?.randomUUID?.() ??
  'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

const pc = (v: number): MfAmount => ({ v, u: '%' });
const usd = (v: number): MfAmount => ({ v, u: '$' });

export const mfPlan = (p: Partial<MfPlan> = {}): MfPlan =>
  ({ units: 0, cost: 0, newRent: null, startMonth: 1, unitsPerMonth: 1, monthsEmpty: 1, ...p });
export const mfUnitType = (t: Partial<MfUnitType> = {}): MfUnitType =>
  ({ id: mfId(), name: '', units: 0, occupied: 0, sqft: 0, rent: 0, market: 0, list: [], plan: mfPlan(), ...t });
export const mfBuilding = (b: Partial<MfBuilding> = {}): MfBuilding =>
  ({ id: mfId(), name: 'Building 1', types: [mfUnitType()], ...b });
export const mfUnit = (u: Partial<MfUnit> = {}): MfUnit =>
  ({ id: mfId(), unit: '', sqft: 0, status: 'occupied', leaseEnd: '', market: 0, rent: 0, balance: 0, ...u });

export function defaultMfDeal(): MfDeal {
  return {
    id: mfId(), name: '', addresses: [''], yearBuilt: '', notes: '', rentRollDate: '', t12Period: '',
    mode: 'syndication', price: 0,
    unitsOverride: null, sqftOverride: null, buildings: [mfBuilding()], t12: { t12: {}, t6: {}, t3: {} },
    down: pc(20), rate: 6, amort: 30, io: 0, loan2: null,
    terms: {
      syndication: { pref: 8, acquisition: pc(2), organization: pc(0), assetMgmt: 2, disposition: pc(1) },
      jv: { pref: 0, acquisition: pc(0), organization: pc(0), assetMgmt: 0, disposition: pc(0) },
    },
    guarantor: pc(0), ownCash: 0, lpSplit: 80, hurdle: 0, lpSplit2: 60, lpInvestment: 100000, jvCash: 50, jvProfit: 50,
    points: 1, legal: usd(20000), appraisal: usd(0), title: usd(0), dueDiligence: usd(15000),
    transferTax: pc(0), otherClosing: pc(1), capitalReserves: 0, insuranceMonths: 12, taxMonths: 3, repairs: 0,
    capex: [], contingency: pc(10),
    exitCap: 6.75, sellingCosts: pc(3), reservesLeft: pc(0),
    gsr: null, nonRevenue: null, utility: null, otherIncome: null, tax: null, expenses: {}, customExpenses: [],
    mgmtPct: null, reservesPerUnit: 250,
    growth: [2, 2, 2, 2, 2], vacancy: [8, 8, 8, 8, 8], concessions: [0.5, 0.5, 0.5, 0.5, 0.5],
    lossToLease: [1, 1, 1, 1, 1], unpaid: [1, 1, 1, 1, 1], expenseGrowth: [3, 3, 3, 3, 3],
  };
}

const isObj = (x: unknown): x is Record<string, any> => !!x && typeof x === 'object' && !Array.isArray(x);
const n0 = (x: unknown, d = 0): number => (typeof x === 'number' && isFinite(x) ? x : d);
const nn = (x: unknown): number | null => (typeof x === 'number' && isFinite(x) ? x : null);
const str = (x: unknown): string => (typeof x === 'string' ? x : '');
const amt = (x: unknown, d: MfAmount): MfAmount =>
  isObj(x) && typeof x.v === 'number' && isFinite(x.v) ? { v: x.v, u: x.u === '$' ? '$' : '%' } : d;
const five = (x: unknown, d: MfFive): MfFive => [0, 1, 2, 3, 4].map(i => n0(Array.isArray(x) ? x[i] : undefined, d[i])) as MfFive;

/** Fills every gap in a stored deal, so an older or partial copy still opens.
    Fields the model does not know are dropped. For a unit that is the rule that
    keeps a tenant's name out of a saved deal, whoever wrote it. */
export function normalizeMfDeal(x: unknown): MfDeal {
  const b = defaultMfDeal();
  if (!isObj(x)) return b;
  const num = Object.fromEntries((['price', 'rate', 'amort', 'io', 'ownCash', 'lpSplit', 'hurdle', 'lpSplit2', 'lpInvestment',
    'jvCash', 'jvProfit', 'points', 'capitalReserves', 'insuranceMonths', 'taxMonths', 'repairs', 'exitCap', 'reservesPerUnit'] as const)
    .map(k => [k, n0(x[k], b[k])])) as Pick<MfDeal, 'price'>;
  const amts = Object.fromEntries((['down', 'guarantor', 'legal', 'appraisal', 'title', 'dueDiligence', 'transferTax',
    'otherClosing', 'contingency', 'sellingCosts', 'reservesLeft'] as const).map(k => [k, amt(x[k], b[k])])) as Pick<MfDeal, 'down'>;
  const years = Object.fromEntries((['growth', 'vacancy', 'concessions', 'lossToLease', 'unpaid', 'expenseGrowth'] as const)
    .map(k => [k, five(x[k], b[k])])) as Pick<MfDeal, 'growth'>;
  const own = Object.fromEntries((['unitsOverride', 'sqftOverride', 'gsr', 'nonRevenue', 'utility', 'otherIncome', 'mgmtPct'] as const)
    .map(k => [k, nn(x[k])])) as Pick<MfDeal, 'gsr'>;
  const terms = (t: unknown, d: MfTerms): MfTerms => isObj(t) ? {
    pref: n0(t.pref, d.pref), assetMgmt: n0(t.assetMgmt, d.assetMgmt), acquisition: amt(t.acquisition, d.acquisition),
    organization: amt(t.organization, d.organization), disposition: amt(t.disposition, d.disposition),
  } : d;
  const period = (p: unknown) => Object.fromEntries(MF_T12_ROWS.filter(k => isObj(p) && nn(p[k]) != null).map(k => [k, (p as any)[k]]));
  const buildings = (Array.isArray(x.buildings) ? x.buildings : []).filter(isObj).map((q, i): MfBuilding => ({
    id: str(q.id) || mfId(), name: str(q.name) || `Building ${i + 1}`,
    types: (Array.isArray(q.types) ? q.types : []).filter(isObj).map((t): MfUnitType => ({
      id: str(t.id) || mfId(), name: str(t.name), units: Math.max(0, Math.round(n0(t.units))), occupied: Math.max(0, Math.round(n0(t.occupied))),
      sqft: n0(t.sqft), rent: n0(t.rent), market: nn(t.market),
      list: (Array.isArray(t.list) ? t.list : []).filter(isObj).map((u): MfUnit => ({
        id: str(u.id) || mfId(), unit: str(u.unit), sqft: n0(u.sqft), leaseEnd: str(u.leaseEnd), market: n0(u.market),
        status: u.status === 'vacant' || u.status === 'notice' ? u.status : 'occupied', rent: n0(u.rent), balance: n0(u.balance),
      })),
      plan: isObj(t.plan) ? {
        units: Math.max(0, Math.round(n0(t.plan.units))), cost: n0(t.plan.cost), newRent: nn(t.plan.newRent),
        startMonth: n0(t.plan.startMonth, 1), unitsPerMonth: n0(t.plan.unitsPerMonth, 1), monthsEmpty: n0(t.plan.monthsEmpty, 1),
      } : null,
    })),
  }));
  return {
    ...b, ...num, ...amts, ...years, ...own,
    id: str(x.id) || b.id, name: str(x.name), yearBuilt: str(x.yearBuilt), notes: str(x.notes),
    rentRollDate: str(x.rentRollDate), t12Period: str(x.t12Period),
    ...(str(x.savedAt) ? { savedAt: x.savedAt } : {}), ...(x.savedBy === 'claude' || x.savedBy === 'you' ? { savedBy: x.savedBy } : {}),
    ...(isObj(x.filled) ? { filled: Object.fromEntries(Object.entries(x.filled).filter(e => typeof e[1] === 'string')) } : {}),
    ...(str(x.photo) ? { photo: x.photo } : {}),
    addresses: Array.isArray(x.addresses) && x.addresses.length ? x.addresses.map(str) : b.addresses,
    mode: x.mode === 'solo' || x.mode === 'jv' ? x.mode : 'syndication',
    buildings: buildings.length ? buildings : b.buildings,
    t12: { t12: period(x.t12?.t12), t6: period(x.t12?.t6), t3: period(x.t12?.t3) },
    loan2: isObj(x.loan2) ? { amount: n0(x.loan2.amount), rate: n0(x.loan2.rate, 6), amort: n0(x.loan2.amort, 30), io: n0(x.loan2.io) } : null,
    terms: { syndication: terms(x.terms?.syndication, b.terms.syndication), jv: terms(x.terms?.jv, b.terms.jv) },
    capex: (Array.isArray(x.capex) ? x.capex : []).filter(isObj).map((c): MfCapex => ({
      id: str(c.id) || mfId(), item: str(c.item), name: str(c.name), cost: n0(c.cost), year: capexYear(n0(c.year, 1)) })),
    tax: isObj(x.tax) ? amt(x.tax, pc(0)) : null,
    expenses: Object.fromEntries(MF_EXPENSES.map(e => e[0]).filter(k => k !== 'tax' && nn(x.expenses?.[k]) != null).map(k => [k, x.expenses[k]])),
    customExpenses: (Array.isArray(x.customExpenses) ? x.customExpenses : []).filter(isObj).map((c): MfCustomExpense => ({
      id: str(c.id) || mfId(), name: str(c.name), value: nn(c.value), t12: n0(c.t12), t6: n0(c.t6), t3: n0(c.t3) })),
  };
}

/* ============================================================== rent roll */

const sum = (a: number[]): number => a.reduce((x, y) => x + y, 0);
const capexYear = (y: number): number => Math.max(1, Math.min(5, Math.round(y) || 1));

export interface MfRentStats {
  units: number;
  occupied: number;
  /** all units */
  sqft: number;
  /** occupied units only: what the averages are weighted by */
  occupiedSqft: number;
  /** rent billed a month */
  billed: number;
  /** market rent of the occupied units a month, at the row's market rent */
  market: number;
  /** each occupied unit's own market rent minus its rent, a month */
  lossToLease: number;
}
export interface MfTypeStats extends MfRentStats { type: MfUnitType; avgRent: number; avgSqft: number; marketRent: number }

/** A vacant unit bills nothing; everyone else, including on notice, does. */
export function mfTypeStats(t: MfUnitType): MfTypeStats {
  if (!t.list.length) {
    const market = t.market ?? 0, billed = t.occupied * t.rent;
    return { type: t, units: t.units, occupied: t.occupied, sqft: t.units * t.sqft, occupiedSqft: t.occupied * t.sqft, billed,
      market: t.occupied * market, lossToLease: t.occupied * market - billed, avgRent: t.rent, avgSqft: t.sqft, marketRent: market };
  }
  const occ = t.list.filter(u => u.status !== 'vacant'), n = t.list.length;
  const listed = sum(t.list.map(u => u.market)) / n, marketRent = t.market ?? listed;
  const sqft = sum(t.list.map(u => u.sqft)), billed = sum(occ.map(u => u.rent));
  /* typing over the row's market rent moves every unit by the same amount */
  const own = sum(occ.map(u => u.market)) + occ.length * (marketRent - listed);
  return { type: t, units: n, occupied: occ.length, sqft, occupiedSqft: sum(occ.map(u => u.sqft)), billed, market: occ.length * marketRent,
    lossToLease: own - billed, avgRent: occ.length ? billed / occ.length : 0, avgSqft: sqft / n, marketRent };
}

export function mfAddStats(list: MfRentStats[]): MfRentStats {
  const s = (k: keyof MfRentStats) => sum(list.map(x => x[k]));
  return { units: s('units'), occupied: s('occupied'), sqft: s('sqft'), occupiedSqft: s('occupiedSqft'), billed: s('billed'), market: s('market'), lossToLease: s('lossToLease') };
}

/* ==================================================================== T12 */

export interface MfT12Totals { rent: number; egi: number; expenses: number; noi: number }
export function mfT12Totals(d: MfDeal, p: MfPeriod = 't12'): MfT12Totals {
  const v = (k: MfT12Row) => d.t12[p][k] ?? 0;
  const rent = v('gpr') + v('vac') + v('conc') + v('ltl') + v('nru') + v('bd');
  const egi = rent + v('util') + v('fees');
  const expenses = sum(MF_EXPENSES.map(e => v(e[0]))) + v('mgt') + sum(d.customExpenses.map(c => c[p]));
  return { rent, egi, expenses, noi: egi - expenses };
}

/** What the "your value" column holds: what was typed, or what it follows. */
export interface MfValues {
  gsr: number; nonRevenue: number; utility: number; otherIncome: number; mgmtPct: number;
  expenses: Record<MfPlainExpense, number>;
  custom: number[];
}
function values(d: MfDeal, rentRollRent: number): MfValues {
  const t = d.t12.t12, tot = mfT12Totals(d);
  return {
    gsr: d.gsr ?? rentRollRent,
    nonRevenue: d.nonRevenue ?? Math.max(0, -(t.nru ?? 0)),
    utility: d.utility ?? t.util ?? 0,
    otherIncome: d.otherIncome ?? t.fees ?? 0,
    mgmtPct: d.mgmtPct ?? (t.mgt && tot.egi > 0 ? Math.round(t.mgt / tot.egi * 1000) / 10 : 4),
    expenses: Object.fromEntries(MF_EXPENSES.filter(e => e[0] !== 'tax').map(([k]) => [k, d.expenses[k as MfPlainExpense] ?? t[k] ?? 0])) as Record<MfPlainExpense, number>,
    custom: d.customExpenses.map(c => c.value ?? c.t12),
  };
}

/* ============================================================ renovations */

export const MF_MONTHS = 60;

export interface MfRenoRow {
  building: MfBuilding;
  type: MfUnitType;
  plan: MfPlan;
  /** how many more units the plan has than the rent roll. Extra units are ignored. */
  over: number;
  units: number;
  currentRent: number;
  marketRent: number;
  newRent: number;
  cost: number;
  /** a year, against market rent */
  addedRent: number;
  paybackYears: number;
  /** units started in each of the 20 quarters */
  quarters: number[];
  /** gap to the new rent before each unit's turn */
  lostWaiting: number;
  lostEmpty: number;
  monthsEmpty: number;
  /** the month the last unit is rented again; null when nothing is planned, Infinity when it runs past Year 5 */
  lastBack: number | null;
}
/** Sixty monthly totals for the whole plan. */
export interface MfRenoMonths { started: number[]; empty: number[]; done: number[]; lostWaiting: number[]; lostEmpty: number[]; gained: number[]; spend: number[]; oldRentLost: number[] }
export interface MfReno {
  rows: MfRenoRow[];
  months: MfRenoMonths;
  units: number;
  inside: number;
  outside: number;
  contingency: number;
  total: number;
  /** building-wide work set to Years 2 to 5, paid from that year's cash flow */
  later: number[];
  laterTotal: number;
  /** paid with the cash raised at purchase */
  upfront: number;
  addedRent: number;
  lastBack: number | null;
  growth: number[];
  /** a year, at market rent, with planned units at their new rent */
  scheduledRent: number;
}

export const mfByYear = (m: number[]): number[] => [0, 1, 2, 3, 4].map(y => sum(m.slice(y * 12, y * 12 + 12)));
export const mfByQuarter = (m: number[]): number[] => Array.from({ length: 20 }, (_, q) => sum(m.slice(q * 3, q * 3 + 3)));

export function mfRenovations(d: MfDeal): MfReno {
  const growth: number[] = [];
  d.growth.reduce((g, r) => { const n = g * (1 + r / 100); growth.push(n); return n; }, 1);
  const zero = () => Array<number>(MF_MONTHS).fill(0);
  const M: MfRenoMonths = { started: zero(), empty: zero(), done: zero(), lostWaiting: zero(), lostEmpty: zero(), gained: zero(), spend: zero(), oldRentLost: zero() };
  let monthlyRent = 0;
  const rows: MfRenoRow[] = [];

  for (const building of d.buildings) for (const type of building.types) {
    const s = mfTypeStats(type);
    if (!type.plan) { monthlyRent += s.units * s.marketRent; continue; }
    const plan = type.plan;
    const units = Math.min(s.units, Math.max(0, Math.round(plan.units)));
    const marketRent = s.marketRent, newRent = plan.newRent ?? marketRent, currentRent = s.avgRent || marketRent;
    const start = Math.max(1, Math.round(plan.startMonth)), pace = Math.max(0.05, plan.unitsPerMonth), empty = Math.max(0, plan.monthsEmpty);
    monthlyRent += (s.units - units) * marketRent + units * newRent;
    const quarters = Array<number>(20).fill(0);
    let lostWaiting = 0, lostEmpty = 0, monthsEmpty = 0, last = 0;
    for (let j = 0; j < units; j++) {
      const from = start + Math.floor(j / pace + 1e-6), back = from + empty;
      last = Math.max(last, Math.ceil(back));
      if (from > MF_MONTHS) last = Infinity;
      for (let m = 1; m <= MF_MONTHS; m++) {
        const g = growth[Math.floor((m - 1) / 12)], x = m - 1;
        if (m < from) {
          M.lostWaiting[x] += (newRent - currentRent) * g; lostWaiting += (newRent - currentRent) * g;
          continue;
        }
        if (m === from) { M.started[x]++; M.spend[x] += plan.cost; quarters[Math.floor(x / 3)]++; }
        /* the share of this month the unit sits empty */
        const e = Math.max(0, Math.min(1, back - m));
        M.empty[x] += e; monthsEmpty += e;
        M.lostEmpty[x] += e * newRent * g; lostEmpty += e * newRent * g;
        M.oldRentLost[x] += e * currentRent * g;
        M.done[x] += 1 - e;
        M.gained[x] += (1 - e) * (newRent - currentRent) * g;
      }
    }
    const addedRent = (newRent - marketRent) * 12 * units, cost = units * plan.cost;
    rows.push({ building, type, plan, over: Math.max(0, Math.round(plan.units) - s.units), units, currentRent, marketRent, newRent, cost, addedRent,
      paybackYears: addedRent > 0 ? cost / addedRent : Infinity, quarters, lostWaiting, lostEmpty, monthsEmpty, lastBack: units ? last : null });
  }

  const inside = sum(rows.map(r => r.cost)), outside = sum(d.capex.map(c => c.cost));
  const share = d.contingency.u === '%' ? d.contingency.v / 100 : 0;
  const contingency = d.contingency.u === '$' ? d.contingency.v : (inside + outside) * share;
  const later = [0, 0, 0, 0, 0];
  for (const c of d.capex) {
    const y = capexYear(c.year);
    M.spend[(y - 1) * 12] += c.cost;
    if (y > 1) later[y - 1] += c.cost * (1 + share);
  }
  const laterTotal = sum(later), total = inside + outside + contingency, backs = rows.flatMap(r => r.lastBack ?? []);
  return { rows, months: M, units: sum(rows.map(r => r.units)), inside, outside, contingency, total, later, laterTotal, upfront: total - laterTotal,
    addedRent: sum(rows.map(r => r.addedRent)), lastBack: backs.length ? Math.max(...backs) : null, growth, scheduledRent: monthlyRent * 12 };
}

/** Sets every row with planned units to start in month 1 and finish starting within `years`. */
export function mfSpread(d: MfDeal, years: number): MfDeal {
  return { ...d, buildings: d.buildings.map(b => ({ ...b, types: b.types.map(t => t.plan?.units ? {
    ...t, plan: { ...t.plan, startMonth: 1, unitsPerMonth: Math.max(0.05, Math.round(t.plan.units / (12 * years) * 100) / 100) } } : t) })) };
}

/* =========================================================== loans and IRR */

interface Note { amount: number; yearly: number; balance: number; paid: (y: number) => number }
/** `yearly` is the payment with principal; `paid` is what year y really costs. */
function note(amount: number, rate: number, years: number, io: number): Note {
  if (!(amount > 0)) return { amount: 0, yearly: 0, balance: 0, paid: () => 0 };
  const r = rate / 1200, n = Math.max(1, Math.round(years * 12)), ioM = Math.max(0, Math.round(io * 12));
  const pay = r ? amount * r / (1 - Math.pow(1 + r, -n)) : amount / n;
  const at = (m: number) => {
    const k = Math.min(n, Math.max(0, m - ioM));
    return Math.max(0, r ? amount * Math.pow(1 + r, k) - pay * (Math.pow(1 + r, k) - 1) / r : amount - pay * k);
  };
  return { amount, yearly: pay * 12, balance: at(MF_MONTHS), paid: y => {
    let t = 0;
    for (let m = y * 12 + 1; m <= y * 12 + 12; m++) t += m <= ioM ? amount * r : m - ioM <= n ? pay : 0;
    return t;
  } };
}

export interface MfAmortYear { year: number; interest: number; principal: number; balance: number }
/** The whole life of one loan, year by year, for the amortization pop-up. */
export function mfAmortize(amount: number, rate: number, years: number, io: number): { years: MfAmortYear[]; startBalance: number; totalInterest: number; balloon: number } {
  const out: MfAmortYear[] = [];
  let balance = Math.max(0, amount), totalInterest = 0;
  const r = rate / 1200, n = Math.max(1, Math.round(years * 12)), ioM = Math.max(0, Math.round(io * 12));
  const pay = r ? balance * r / (1 - Math.pow(1 + r, -n)) : balance / n;
  for (let m = 0; m < n + ioM && balance > 0.005; m += 12) {
    let interest = 0, principal = 0;
    for (let k = m; k < Math.min(m + 12, n + ioM); k++) {
      const i = balance * r, p = k < ioM ? 0 : Math.min(balance, pay - i);
      interest += i; principal += p; balance -= p;
    }
    if (balance < 0.005) balance = 0;
    totalInterest += interest;
    out.push({ year: out.length + 1, interest, principal, balance });
  }
  return { years: out, startBalance: Math.max(0, amount), totalInterest, balloon: 0 };
}

/** Yearly return on `invested`, with each year's cash arriving monthly and
    `sale` at the end. NaN when nothing was invested or it can't be solved. */
export function mfIrr(invested: number, yearly: number[], sale: number): number {
  if (!(invested > 0)) return NaN;
  const npv = (r: number) => {
    const v = Math.pow(1 + r, -1 / 12), q = Math.pow(v, 12), m = 1 / v - 1, an = Math.abs(m) < 1e-9 ? 12 : (1 - q) / m;
    let t = -invested, disc = 1;
    for (const x of yearly) { t += x / 12 * an * disc; disc *= q; }
    return t + sale * disc;
  };
  let lo = -0.95, hi = 5;
  if (!(npv(lo) > 0)) return NaN;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (npv(mid) > 0) lo = mid; else hi = mid; }
  return lo;
}

/* ============================================================== pro forma */

export interface MfYear {
  scheduled: number; waiting: number; empty: number; vacancy: number; concessions: number; lossToLease: number; nonRevenue: number; unpaid: number;
  rent: number; utility: number; otherIncome: number; egi: number;
  expenses: Record<MfExpense, number>; custom: number[]; management: number; totalExpenses: number; noi: number;
  reserves: number; loan1: number; loan2: number; debt: number; assetMgmt: number; capex: number; cashFlow: number;
  cashOnCash: number;
  /** after reserves, against the payment that includes principal */
  dscr: number;
  /** after reserves, against what is really paid that year */
  dscrActual: number;
}

export type MfClosingCost = 'acquisition' | 'guarantor' | 'organization' | 'points' | 'legal' | 'appraisal' | 'title' | 'dueDiligence' | 'transferTax' | 'otherClosing';

/** What one side of the deal puts in and gets back. */
export interface MfParty {
  invested: number;
  yearly: number[];
  sale: number;
  /** fees by date: at closing, Years 1 to 5, at the sale */
  fees: number[];
  total: number;
  irr: number;
  multiple: number;
}

export interface MfResult {
  price: number;
  units: number;
  sqft: number;
  rentRoll: MfRentStats;
  reno: MfReno;
  values: MfValues;
  t12: MfT12Totals;
  years: MfYear[];
  downPayment: number;
  loan: number;
  /** a year, with principal */
  loanPayment: number;
  loanBalance: number;
  loan2: number;
  loan2Payment: number;
  loan2Balance: number;
  closing: Record<MfClosingCost, number>;
  sponsorFeesAtClosing: number;
  totalClosing: number;
  insuranceReserve: number;
  taxReserve: number;
  totalReserves: number;
  totalCost: number;
  cashNeeded: number;
  yearlyTax: number;
  salePrice: number;
  sellingCosts: number;
  dispositionFee: number;
  netSale: number;
  reservesLeft: number;
  sponsorFeesTotal: number;
  /** everyone together */
  deal: MfParty;
  /** LPs and GP, in a syndication only */
  lp: MfParty | null;
  gp: (MfParty & { feeTotal: number; promote: number; promoteYearly: number[]; promoteSale: number }) | null;
  /** you and your partner, in a JV only */
  you: MfParty | null;
  partner: MfParty | null;
  /** the return the targets test: LPs, the lower JV side, or you */
  irr: number;
  multiple: number;
  /** the lowest year */
  dscr: number;
  cashOnCash: number;
  t12Dscr: number;
  goingInCap: number;
  capBeforeSale: number;
  yieldOnCost: number;
  breakEven: number;
}

const party = (invested: number, yearly: number[], sale: number, fees = [0, 0, 0, 0, 0, 0, 0]): MfParty => {
  const total = sum(yearly) + sale + sum(fees), has = invested > 1;
  return { invested, yearly, sale, fees, total,
    /* a fee paid at closing comes back on day one, so it offsets the cash put in */
    irr: has ? mfIrr(invested - fees[0], yearly.map((x, i) => x + fees[i + 1]), sale + fees[6]) : NaN,
    multiple: has ? total / invested : NaN };
};

/* Everything that does not depend on the price, worked out once so that the
   search for the most you can pay stays instant. */
function prepare(d: MfDeal) {
  const reno = mfRenovations(d);
  const rentRoll = mfAddStats(d.buildings.flatMap(b => b.types.map(mfTypeStats)));
  return { reno, rentRoll, vals: values(d, reno.scheduledRent), t12: mfT12Totals(d), units: d.unitsOverride ?? rentRoll.units, sqft: d.sqftOverride ?? rentRoll.sqft,
    waiting: mfByYear(reno.months.lostWaiting), empty: mfByYear(reno.months.lostEmpty) };
}

function runAt(d: MfDeal, pre: ReturnType<typeof prepare>, price: number): MfResult {
  const { reno, rentRoll, vals, t12, units, sqft } = pre;
  const partners = d.mode !== 'solo', terms = d.mode === 'jv' ? d.terms.jv : d.terms.syndication;
  const of = (a: MfAmount, base: number) => a.u === '$' ? a.v : base * a.v / 100;

  const downPayment = Math.min(price, Math.max(0, of(d.down, price)));
  const n1 = note(price - downPayment, d.rate, d.amort, d.io);
  const n2 = d.loan2 ? note(d.loan2.amount, d.loan2.rate, d.loan2.amort, d.loan2.io) : note(0, 0, 1, 0);
  const payment = n1.yearly + n2.yearly;
  const yearlyTax = d.tax ? of(d.tax, price) : d.t12.t12.tax ?? 0;

  let g = 1;
  const years = [0, 1, 2, 3, 4].map((y): MfYear => {
    g *= 1 + d.expenseGrowth[y] / 100;
    const scheduled = vals.gsr * reno.growth[y], waiting = pre.waiting[y], empty = pre.empty[y];
    const base = scheduled - waiting - empty, share = (a: MfFive) => base * a[y] / 100;
    const vacancy = share(d.vacancy), concessions = share(d.concessions), lossToLease = share(d.lossToLease), unpaid = share(d.unpaid);
    const nonRevenue = vals.nonRevenue * reno.growth[y];
    const rent = base - vacancy - concessions - lossToLease - unpaid - nonRevenue;
    const utility = vals.utility * g, otherIncome = vals.otherIncome * g, egi = rent + utility + otherIncome;
    const expenses = Object.fromEntries(MF_EXPENSES.map(([k]) => [k, (k === 'tax' ? yearlyTax : vals.expenses[k]) * g])) as Record<MfExpense, number>;
    const custom = vals.custom.map(v => v * g), management = egi * vals.mgmtPct / 100;
    const totalExpenses = sum(Object.values(expenses)) + sum(custom) + management, noi = egi - totalExpenses;
    const reserves = d.reservesPerUnit * units * g, loan1 = n1.paid(y), loan2 = n2.paid(y), debt = loan1 + loan2;
    const assetMgmt = partners ? egi * terms.assetMgmt / 100 : 0, capex = reno.later[y];
    return { scheduled, waiting, empty, vacancy, concessions, lossToLease, nonRevenue, unpaid, rent, utility, otherIncome, egi, expenses, custom, management,
      totalExpenses, noi, reserves, loan1, loan2, debt, assetMgmt, capex, cashFlow: noi - reserves - debt - assetMgmt - capex, cashOnCash: 0,
      dscr: (noi - reserves) / payment, dscrActual: (noi - reserves) / debt };
  });

  /* ---- what it takes to buy it ---- */
  const loan = n1.amount;
  const closing: Record<MfClosingCost, number> = {
    acquisition: partners ? of(terms.acquisition, price) : 0, guarantor: partners ? of(d.guarantor, loan) : 0, organization: partners ? of(terms.organization, price) : 0,
    points: loan * d.points / 100, legal: of(d.legal, price), appraisal: of(d.appraisal, price), title: of(d.title, price),
    dueDiligence: of(d.dueDiligence, price), transferTax: of(d.transferTax, price), otherClosing: of(d.otherClosing, price),
  };
  const sponsorFeesAtClosing = closing.acquisition + closing.guarantor + closing.organization, totalClosing = sum(Object.values(closing));
  const insuranceReserve = vals.expenses.ins * d.insuranceMonths / 12, taxReserve = yearlyTax * d.taxMonths / 12;
  const totalReserves = d.capitalReserves + insuranceReserve + taxReserve;
  const totalCost = price + totalClosing + totalReserves + reno.upfront + d.repairs;
  const equity = totalCost - loan - n2.amount;
  years.forEach(y => { y.cashOnCash = equity > 0 ? y.cashFlow / equity : NaN; });

  /* ---- the sale at the end of Year 5 ---- */
  const salePrice = years[4].noi / (d.exitCap / 100);
  const sellingCosts = of(d.sellingCosts, salePrice), dispositionFee = partners ? of(terms.disposition, salePrice) : 0;
  const netSale = salePrice - sellingCosts - dispositionFee - n1.balance - n2.balance;
  const reservesLeft = Math.max(0, Math.min(d.capitalReserves, of(d.reservesLeft, d.capitalReserves)));
  const end = netSale + reservesLeft;
  const flows = years.map(y => y.cashFlow);
  const fees = [sponsorFeesAtClosing, ...years.map(y => y.assetMgmt), dispositionFee];

  /* ---- who gets what ----
     Each year pays the preferred return first, then splits the rest. A year
     that loses money is paid in by the owners, and that cash comes back first
     at the sale, with the original investment. Unpaid preferred return carries
     forward without interest. */
  let owed = 0, putIn = 0;
  const split = flows.map(cf => {
    owed += equity * terms.pref / 100;
    if (cf < 0) { putIn -= cf; return { pref: 0, rest: 0, short: cf }; }
    const pref = Math.min(cf, owed);
    owed -= pref;
    return { pref, rest: cf - pref, short: 0 };
  });
  const back = Math.max(0, end), salePref = Math.min(back, owed), capital = Math.min(back - salePref, equity + putIn);
  const saleRest = back - salePref - capital, loss = Math.min(0, end);

  let lp: MfResult['lp'] = null, gp: MfResult['gp'] = null, you: MfParty | null = null, partner: MfParty | null = null;
  if (d.mode === 'syndication') {
    const k = d.lpSplit / 100, own = Math.min(1, Math.max(0, d.ownCash / 100));
    const yearly = split.map(x => x.pref + x.short + x.rest * k), promoteYearly = split.map(x => x.rest * (1 - k));
    let sale = salePref + capital + saleRest * k + loss;
    if (d.hurdle > 0 && k > 0) {
      /* above the hurdle, investors keep the second split instead of the first */
      const h = Math.pow(1 + d.hurdle / 100, 1 / 12);
      let need = equity * Math.pow(h, MF_MONTHS);
      yearly.forEach((x, y) => { for (let m = 1; m <= 12; m++) need -= x / 12 * Math.pow(h, MF_MONTHS - 12 * y - m); });
      const floor = Math.max(need, salePref + capital);
      if (sale > floor) sale = floor + (sale - floor) * d.lpSplit2 / d.lpSplit;
    }
    const promoteSale = end - sale;
    lp = party(equity, yearly, sale);
    /* the sponsor's side: fees, the profit split, and the return on any cash of their own */
    const mine = equity * own, extra = [fees[0], ...promoteYearly.map((x, i) => x + fees[i + 1]), promoteSale + fees[6]];
    gp = { ...party(mine, yearly.map(x => x * own), sale * own, extra), fees, feeTotal: sum(fees), promote: sum(promoteYearly) + promoteSale, promoteYearly, promoteSale };
  } else if (d.mode === 'jv') {
    const w = Math.min(1, Math.max(0, d.jvCash / 100)), k = Math.min(1, Math.max(0, d.jvProfit / 100));
    const side = (cash: number, profit: number, f?: number[]) =>
      party(equity * cash, split.map(x => (x.pref + x.short) * cash + x.rest * profit), (salePref + capital + loss) * cash + saleRest * profit, f);
    you = side(w, k, fees);
    partner = side(1 - w, 1 - k);
  }
  const deal = party(equity, flows, end);
  const lower = (a: number, b: number) => isFinite(a) && isFinite(b) ? Math.min(a, b) : isFinite(a) ? a : b;

  return {
    price, units, sqft, rentRoll, reno, values: vals, t12, years, downPayment, loan, loanPayment: n1.yearly, loanBalance: n1.balance,
    loan2: n2.amount, loan2Payment: n2.yearly, loan2Balance: n2.balance, closing, sponsorFeesAtClosing, totalClosing, insuranceReserve, taxReserve,
    totalReserves, totalCost, cashNeeded: equity, yearlyTax, salePrice, sellingCosts, dispositionFee, netSale, reservesLeft, sponsorFeesTotal: sum(fees),
    deal, lp, gp, you, partner,
    irr: you && partner ? lower(you.irr, partner.irr) : (lp ?? deal).irr,
    multiple: you && partner ? lower(you.multiple, partner.multiple) : (lp ?? deal).multiple,
    dscr: Math.min(...years.map(y => y.dscr)), cashOnCash: years[0].cashOnCash,
    t12Dscr: (t12.noi - d.reservesPerUnit * units) / payment, goingInCap: t12.noi / price, capBeforeSale: years[4].noi / price,
    yieldOnCost: years[2].noi / (totalCost + reno.laterTotal),
    breakEven: (years[0].totalExpenses + years[0].reserves + payment) / (years[0].scheduled + years[0].utility + years[0].otherIncome),
  };
}

export const computeMf = (d: MfDeal, price = d.price): MfResult => runAt(d, prepare(d), price);

/* ================================================================ targets */

export type MfTargetKey = keyof MfTargets;
export const MF_TARGET_KEYS: readonly MfTargetKey[] = ['dscr', 'coc', 'irr'];
/** With no loan there is no payment to cover, so debt coverage is met. */
export function mfMeets(r: MfResult, t: MfTargets, k: MfTargetKey): boolean {
  if (k === 'dscr') return r.loanPayment + r.loan2Payment === 0 || r.dscr >= t.dscr.value;
  if (k === 'coc') return r.cashOnCash >= t.coc.value / 100;
  return r.irr >= t.irr.value / 100;
}

export interface MfLimits {
  /** the highest price that meets each target on its own; 0 when none does */
  by: Record<MfTargetKey, number>;
  /** the lowest of the required ones; null when no target is required */
  most: number | null;
  limitedBy: MfTargetKey | null;
}
/** Highest price, in whole thousands, at which each target is met with every
    other input unchanged. */
export function mfLimits(d: MfDeal, t: MfTargets): MfLimits {
  const pre = prepare(d);
  const highest = (k: MfTargetKey) => {
    const ok = (p: number) => mfMeets(runAt(d, pre, p), t, k);
    let lo = 1000, hi = 2e9;
    if (!ok(lo)) {
      /* a tiny price can fail only because fixed costs swamp it, so look higher first */
      const found = [1e5, 3e5, 1e6, 3e6, 1e7, 3e7, 1e8].find(ok);
      if (found == null) return 0;
      lo = found;
    }
    for (let i = 0; i < 50 && hi - lo > 1; i++) { const mid = (lo + hi) / 2; if (ok(mid)) lo = mid; else hi = mid; }
    return Math.floor(lo / 1000) * 1000;
  };
  const by = { dscr: highest('dscr'), coc: highest('coc'), irr: highest('irr') };
  const req = MF_TARGET_KEYS.filter(k => t[k].required);
  if (!req.length) return { by, most: null, limitedBy: null };
  const limitedBy = req.reduce((a, k) => by[k] < by[a] ? k : a);
  return { by, most: by[limitedBy], limitedBy };
}

/** Rents and at least one real expense are in, so a price can be worked out. */
export const mfHasData = (r: MfResult): boolean =>
  r.values.gsr > 0 && [...Object.values(r.values.expenses), ...r.values.custom].some(v => v > 0);
/** ...and there is a price to test. */
export const mfReady = (r: MfResult): boolean => r.price > 0 && mfHasData(r);
