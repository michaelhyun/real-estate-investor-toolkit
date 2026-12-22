/* Portfolio ROE Dashboard engine — direct port of the original portfolio.html
   metrics() and the v1→v2 row migration. Storage schema (portfolio.v1) unchanged. */

import { compute, defaultDealState, EXPENSES, type DealState } from './rental';
import { monthlyPI } from './mortgage';

export interface UnitValue { v: number; unit: 'mo' | 'yr'; }

export interface PropertyState {
  name: string;
  dateAcq: string;
  ownPct: number;
  price: number;
  down: number;
  other: number;
  value: number;
  loan: number;
  rate: number;
  pay: number;
  income: UnitValue;
  opex: UnitValue;
  taxes: UnitValue;
  ins: UnitValue;
  cfOverride: number | null;
  /** The full underwriting behind the summary figures above, as a Residential Underwriter
      rental sheet. When present, those figures were worked out from it. */
  uw?: DealState;
  /** When it was last saved; account sync keeps the newer of two copies. */
  savedAt?: string;
}

export interface PropertyMetrics {
  cfAuto: number; cfM: number; cfY: number; coc: number;
  equityFull: number; equityShare: number; cfShare: number;
  paydownY: number; roe: number; appr: number; holdYrs: number; own: number;
}

/* v1 row → v2 */
export function migrate(p: any): PropertyState {
  if (p.income) return p as PropertyState;      /* already v2 */
  return {
    name: p.name || '', dateAcq: '', ownPct: 100,
    price: 0, down: p.invested || 0, other: 0,
    value: p.value || 0, loan: p.loan || 0, rate: p.rate || 0, pay: p.pay || 0,
    income: { v: p.rent || 0, unit: 'mo' }, opex: { v: p.opex || 0, unit: 'mo' },
    taxes: { v: 0, unit: 'mo' }, ins: { v: 0, unit: 'mo' }, cfOverride: null,
  };
}

export const perMo = (u: UnitValue): number => u.unit === 'yr' ? (u.v || 0) / 12 : (u.v || 0);

/* now: injectable so callers pass Date.now(); keeps this module clock-free. */
export function metrics(p: PropertyState, now: number): PropertyMetrics {
  const own = (p.ownPct > 0 ? p.ownPct : 100) / 100;
  const incomeM = perMo(p.income), expM = perMo(p.opex) + perMo(p.taxes) + perMo(p.ins);
  const cfAuto = incomeM - expM - (p.pay || 0);
  const cfM = (p.cfOverride ?? cfAuto);
  const cfY = cfM * 12;
  const invested = (p.down || 0) + (p.other || 0);
  const coc = invested > 0 ? cfY / invested * 100 : NaN;
  const equityFull = (p.value || 0) - (p.loan || 0);
  const paydownY = p.loan > 0 ? Math.max(0, (p.pay || 0) * 12 - p.loan * (p.rate || 0) / 100) : 0;
  const roe = equityFull > 0 ? (cfY + paydownY) / equityFull * 100 : NaN;
  const appr = p.price > 0 ? ((p.value || 0) - p.price) / p.price * 100 : NaN;
  let holdYrs = NaN;
  if (p.dateAcq) { holdYrs = (now - new Date(p.dateAcq).getTime()) / 31557600000; }
  return {
    cfAuto, cfM, cfY, coc, equityFull, equityShare: equityFull * own,
    cfShare: cfM * own, paydownY, roe, appr, holdYrs, own,
  };
}

/* ---------- a property and its underwriting ----------
   The portfolio keeps a short summary per property (the fields above). The
   popup that edits one is the Residential Underwriter's rental sheet, so the summary is
   worked out from that sheet, and a property entered before the sheet existed
   is turned into one the first time it is opened. */

/** The summary figures a rental sheet works out to. Cash flow comes out the
    same as the sheet's: income is after vacancy, and every operating expense
    other than tax and insurance is rolled into `opex`. */
export function summaryFromDeal(d: DealState): Pick<PropertyState,
  'name' | 'price' | 'down' | 'other' | 'rate' | 'pay' | 'income' | 'opex' | 'taxes' | 'ins' | 'cfOverride' | 'uw'> {
  const r = compute(d);
  const line = (id: string) => r.expLines.find(x => x.id === id)?.monthly || 0;
  const tax = line('tax'), ins = line('ins');
  /* the rate of the largest loan in the stack */
  const loans: [number, number][] = [[r.newLoan, d.rate], [r.sellerAmt, d.sellerRate], [r.subtoBal, d.subtoRate]];
  const rate = loans.reduce((a, b) => b[0] > a[0] ? b : a, [0, 0] as [number, number])[1] || 0;
  return {
    name: d.prop?.address?.trim() || d.name || '',
    price: d.price, down: r.downAmt, other: (d.rehab || 0) + r.closingAmt,
    rate, pay: r.pi,
    income: { v: r.effIncome, unit: 'mo' },
    opex: { v: r.opEx - tax - ins, unit: 'mo' },
    taxes: { v: tax, unit: 'mo' }, ins: { v: ins, unit: 'mo' },
    cfOverride: null, uw: d,
  };
}

/** A rental sheet for a property that has none yet, built so its cash flow
    matches the summary: no vacancy or percentage reserves are assumed, and the
    lump of operating expenses lands on the Miscellaneous line. When the down
    payment was never entered, it is backed out of the loan payment. */
export function dealFromProperty(p: PropertyState): DealState {
  if (p.uw) return p.uw;
  const d = defaultDealState();
  const price = p.price || p.value || 0;
  const rate = p.rate || d.rate;
  const per1 = monthlyPI(1, rate, 30);
  const loan0 = p.pay > 0 && per1 > 0 ? p.pay / per1 : (p.loan || 0);
  const downPct = price <= 0 ? d.downPct
    : p.down > 0 ? p.down / price * 100
    : Math.max(0, Math.min(100, (1 - loan0 / price) * 100));
  const yr = (u: UnitValue) => Math.round(perMo(u) * 12);
  return {
    ...d,
    name: p.name, prop: { ...d.prop, address: p.name },
    price, downPct: +downPct.toFixed(2), rehab: p.other || 0, closing: 0, closingUnit: '$',
    rate, term: 30,
    rent: Math.round(perMo(p.income)), vacancy: 0,
    expenses: { ...Object.fromEntries(EXPENSES.map(e => [e.id, 0])), tax: yr(p.taxes), ins: yr(p.ins), misc: Math.round(perMo(p.opex)) },
    units: { ...Object.fromEntries(EXPENSES.map(e => [e.id, e.mode === 'price' ? 'yr' : e.mode === 'time' ? 'mo' : '$'])) } as DealState['units'],
  };
}
