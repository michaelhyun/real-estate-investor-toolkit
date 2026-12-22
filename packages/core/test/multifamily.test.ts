import { describe, it, expect } from 'vitest';
import {
  MF_TARGETS, computeMf, defaultMfDeal, mfAmortize, mfBuilding, mfIrr, mfLimits, mfMeets, mfPlan, mfReady, mfRenovations, mfSpread, mfT12Totals,
  mfTypeStats, mfUnit, mfUnitType, monthlyPI, normalizeMfDeal, type MfAmount, type MfDeal,
} from '../src/index';

const usd = (v: number): MfAmount => ({ v, u: '$' });
const pct = (v: number): MfAmount => ({ v, u: '%' });
const flat = (v: number): MfDeal['growth'] => [v, v, v, v, v];

/* An invented 100-unit property with numbers that can be checked by hand:
   $1,000 market rent, 10% vacant, no growth, nothing renovated. */
const plain = (over: Partial<MfDeal> = {}): MfDeal => ({
  ...defaultMfDeal(), mode: 'solo', price: 6000000, down: pct(25), rate: 6, amort: 30, io: 0,
  buildings: [mfBuilding({ types: [mfUnitType({ name: '2 bed', units: 100, occupied: 90, sqft: 800, rent: 950, market: 1000 })] })],
  t12: { t12: { gpr: 1140000, vac: -150000, util: 60000, tax: 60000, ins: 50000, pay: 200000, mgt: 42000 }, t6: {}, t3: {} },
  mgmtPct: 4, tax: usd(60000), reservesPerUnit: 250,
  growth: flat(0), vacancy: flat(10), concessions: flat(0), lossToLease: flat(0), unpaid: flat(0), expenseGrowth: flat(0),
  points: 1, legal: usd(20000), dueDiligence: usd(10000), otherClosing: pct(0), capitalReserves: 100000, insuranceMonths: 12, taxMonths: 3,
  exitCap: 7, sellingCosts: pct(3), contingency: pct(0), ...over,
});
const withPlan = (plan: Parameters<typeof mfPlan>[0], over: Partial<MfDeal> = {}): MfDeal => plain({
  buildings: [mfBuilding({ types: [mfUnitType({ name: '2 bed', units: 100, occupied: 90, sqft: 800, rent: 950, market: 1000, plan: mfPlan(plan) })] })], ...over,
});

describe('multifamily pro forma', () => {
  const r = computeMf(plain());

  it('builds income, expenses and NOI from the rent roll and the T12', () => {
    const y = r.years[0];
    expect(y.scheduled).toBe(1200000);
    expect(y.vacancy).toBe(120000);
    expect(y.egi).toBe(1140000);                 /* 1,080,000 rent + 60,000 utilities */
    expect(y.management).toBeCloseTo(45600, 6);
    expect(y.totalExpenses).toBeCloseTo(355600, 6);
    expect(y.noi).toBeCloseTo(784400, 6);
  });

  it('keeps replacement reserves and asset management out of NOI', () => {
    const syn = computeMf(plain({ mode: 'syndication', reservesPerUnit: 500 }));
    expect(syn.years[0].noi).toBeCloseTo(784400, 6);
    expect(syn.years[0].reserves).toBe(50000);
    expect(syn.years[0].assetMgmt).toBeCloseTo(22800, 6);
    expect(syn.years[0].cashFlow).toBeCloseTo(784400 - 50000 - 22800 - syn.loanPayment, 4);
  });

  it('adds up the cash needed', () => {
    expect(r.loan).toBe(4500000);
    expect(r.totalClosing).toBe(45000 + 20000 + 10000);
    expect(r.totalReserves).toBe(100000 + 50000 + 15000);
    expect(r.totalCost).toBe(6000000 + 75000 + 165000);
    expect(r.cashNeeded).toBe(1740000);
  });

  it('measures debt coverage after reserves, against the payment with principal', () => {
    const pay = monthlyPI(4500000, 6, 30) * 12;
    expect(r.loanPayment).toBeCloseTo(pay, 4);
    expect(r.dscr).toBeCloseTo((784400 - 25000) / pay, 8);
    expect(r.t12Dscr).toBeCloseTo((1050000 - 352000 - 25000) / pay, 8);
    const io = computeMf(plain({ io: 2 }));
    expect(io.years[0].debt).toBeCloseTo(270000, 4);
    expect(io.dscr).toBeCloseTo(r.dscr, 8);
    expect(io.years[0].dscrActual).toBeCloseTo((784400 - 25000) / 270000, 8);
  });

  it('sells at the end of Year 5 on that year’s NOI', () => {
    expect(r.salePrice).toBeCloseTo(784400 / 0.07, 4);
    expect(r.netSale).toBeCloseTo(r.salePrice * 0.97 - r.loanBalance, 4);
    expect(r.loanBalance).toBeCloseTo(mfAmortize(4500000, 6, 30, 0).years[4].balance, 2);
  });

  it('follows the T12 until a value is typed', () => {
    expect(r.values.expenses.pay).toBe(200000);
    expect(computeMf(plain({ mgmtPct: null })).values.mgmtPct).toBe(4);       /* 42,000 of 1,050,000 */
    expect(computeMf(plain({ expenses: { pay: 150000 } })).values.expenses.pay).toBe(150000);
    expect(mfT12Totals(plain())).toEqual({ rent: 990000, egi: 1050000, expenses: 352000, noi: 698000 });
  });

  it('counts a second loan and a manual unit count', () => {
    const two = computeMf(plain({ loan2: { amount: 500000, rate: 0, amort: 10, io: 0 }, unitsOverride: 102 }));
    expect(two.loan2Payment).toBeCloseTo(50000, 6);
    expect(two.loan2Balance).toBeCloseTo(250000, 6);
    expect(two.cashNeeded).toBe(1240000);
    expect(two.years[0].reserves).toBe(25500);
  });
});

describe('renovations', () => {
  it('moves rent, cost and downtime month by month', () => {
    const v = mfRenovations(withPlan({ units: 4, cost: 10000, newRent: 1200, startMonth: 1, unitsPerMonth: 2, monthsEmpty: 1 }));
    expect(v.scheduledRent).toBe((96 * 1000 + 4 * 1200) * 12);
    expect(v.months.started.slice(0, 3)).toEqual([2, 2, 0]);
    expect(v.rows[0].lostWaiting).toBe(2 * 250);       /* two units wait a month, $950 to $1,200 */
    expect(v.rows[0].lostEmpty).toBe(4 * 1200);
    expect(v.rows[0].monthsEmpty).toBe(4);
    expect(v.rows[0].lastBack).toBe(3);
    expect(v.addedRent).toBe(4 * 200 * 12);
    expect(v.rows[0].paybackYears).toBeCloseTo(40000 / 9600, 8);
  });

  it('never renovates more units than the rent roll has, and says how many extra', () => {
    const v = mfRenovations(withPlan({ units: 103, cost: 1000 }));
    expect(v.units).toBe(100);
    expect(v.rows[0].over).toBe(3);
  });

  it('spreads the work over the years asked for', () => {
    const v = mfRenovations(mfSpread(withPlan({ units: 60, cost: 1000, startMonth: 5 }), 3));
    expect(v.months.started.slice(0, 36).reduce((a, b) => a + b)).toBe(60);
    expect(Math.abs(v.months.started.slice(0, 12).reduce((a, b) => a + b) - 20)).toBeLessThanOrEqual(1);
  });

  it('pays for later building work out of that year’s cash flow', () => {
    const capex = [{ id: 'a', item: 'Roof', name: '', cost: 100000, year: 3 }];
    const now = computeMf(plain({ capex: [{ ...capex[0], year: 1 }], contingency: pct(10) }));
    const later = computeMf(plain({ capex, contingency: pct(10) }));
    expect(now.cashNeeded - later.cashNeeded).toBeCloseTo(110000, 4);
    expect(later.years[2].capex).toBeCloseTo(110000, 6);
    expect(now.years[2].cashFlow - later.years[2].cashFlow).toBeCloseTo(110000, 4);
    expect(now.yieldOnCost).toBeCloseTo(later.yieldOnCost, 10);
  });
});

describe('rent roll', () => {
  const list = [
    mfUnit({ unit: '101', sqft: 700, market: 1000, rent: 900 }), mfUnit({ unit: '102', sqft: 700, market: 1040, rent: 1060, status: 'notice' }),
    mfUnit({ unit: '103', sqft: 760, market: 1020, status: 'vacant' }),
  ];
  it('adds up the listed units instead of the typed row', () => {
    const s = mfTypeStats(mfUnitType({ units: 9, rent: 5, market: null, list }));
    expect(s).toMatchObject({ units: 3, occupied: 2, sqft: 2160, billed: 1960, avgRent: 980, avgSqft: 720, marketRent: 1020, lossToLease: 80 });
  });
  it('moves loss to lease when the market rent is typed over', () => {
    expect(mfTypeStats(mfUnitType({ market: 1100, list })).lossToLease).toBe(80 + 2 * 80);
  });
});

describe('who gets what', () => {
  const total = (d: MfDeal) => { const r = computeMf(d); return { r, all: r.deal.total }; };

  it('splits every dollar in a syndication, with and without a second split', () => {
    for (const over of [{}, { hurdle: 12 }, { ownCash: 10 }, { price: 9000000 }]) {
      const { r, all } = total(plain({ mode: 'syndication', ...over }));
      expect(r.lp!.total + r.gp!.promote).toBeCloseTo(all, 3);
    }
  });

  it('pays the preferred return before the split', () => {
    const { r } = total(plain({ mode: 'syndication' }));
    const y = r.years[0].cashFlow, pref = r.cashNeeded * 0.08;
    expect(r.lp!.yearly[0]).toBeCloseTo(Math.min(y, pref) + Math.max(0, y - pref) * 0.8, 4);
  });

  it('gives both sides of an even JV the same return, and the fees to you', () => {
    const even = computeMf(plain({ mode: 'jv' }));
    expect(even.you!.irr).toBeCloseTo(even.deal.irr, 8);
    expect(even.partner!.multiple).toBeCloseTo(even.deal.multiple, 8);
    const d = plain({ mode: 'jv' });
    const fee = computeMf({ ...d, terms: { ...d.terms, jv: { ...d.terms.jv, assetMgmt: 2 } } });
    expect(fee.you!.irr).toBeGreaterThan(fee.partner!.irr);
    expect(fee.irr).toBe(fee.partner!.irr);
    expect(fee.you!.total + fee.partner!.total - fee.sponsorFeesTotal).toBeCloseTo(fee.deal.total, 3);
  });

  it('charges a losing year to the investors instead of hiding it', () => {
    const bad = computeMf(plain({ mode: 'syndication', vacancy: flat(48) }));
    expect(bad.years[0].cashFlow).toBeLessThan(0);
    expect(bad.lp!.yearly[0]).toBeCloseTo(bad.years[0].cashFlow, 6);
    expect(bad.lp!.irr).toBeCloseTo(bad.deal.irr, 6);
  });

  it('charges no sponsor fees when you go solo', () => {
    expect(computeMf(plain()).sponsorFeesTotal).toBe(0);
    /* a guarantor fee typed before switching to solo stays saved but is not charged */
    const d = { ...plain(), guarantor: { v: 1, u: '%' as const } }, solo = computeMf(d);
    expect(solo.closing.guarantor).toBe(0);
    expect(solo.cashNeeded).toBeCloseTo(computeMf(plain()).cashNeeded, 6);
    expect(computeMf({ ...d, mode: 'syndication' }).closing.guarantor).toBeGreaterThan(0);
  });
});

describe('IRR', () => {
  it('finds the rate that a level monthly return pays', () => {
    /* 1% a month, compounded, is 12.68% a year */
    expect(mfIrr(100000, [12000, 12000, 12000, 12000, 12000], 100000)).toBeCloseTo(Math.pow(1.01, 12) - 1, 6);
  });
  it('has no answer without an investment or when everything is lost', () => {
    expect(mfIrr(0, [1, 1, 1, 1, 1], 1)).toBeNaN();
    expect(mfIrr(100, [-10, -10, -10, -10, -10], 0)).toBeNaN();
  });
});

describe('the most you can pay', () => {
  it('meets every required target, and $2,000 more does not', () => {
    for (const mode of ['solo', 'jv', 'syndication'] as const) {
      const d = plain({ mode }), l = mfLimits(d, MF_TARGETS);
      expect(l.most).toBeGreaterThan(0);
      const at = computeMf(d, l.most!), over = computeMf(d, l.most! + 2000);
      expect(mfMeets(at, MF_TARGETS, 'dscr') && mfMeets(at, MF_TARGETS, 'irr')).toBe(true);
      expect(mfMeets(over, MF_TARGETS, l.limitedBy!)).toBe(false);
    }
  });
  it('ignores a guide, and has no answer when nothing is required', () => {
    const t = { ...MF_TARGETS, coc: { value: 40, required: false } };
    expect(mfLimits(plain(), t).most).toBe(mfLimits(plain(), MF_TARGETS).most);
    expect(mfLimits(plain(), { dscr: { value: 1.25, required: false }, coc: { value: 5, required: false }, irr: { value: 15, required: false } }).most).toBeNull();
  });
});

describe('saved deals', () => {
  it('opens a new deal without results, and an old or broken one without crashing', () => {
    expect(mfReady(computeMf(defaultMfDeal()))).toBe(false);
    expect(mfReady(computeMf(plain()))).toBe(true);
    for (const x of [null, 5, {}, { buildings: [{}], capex: [null], t12: 3, down: 'x', growth: [1] }]) expect(() => computeMf(normalizeMfDeal(x))).not.toThrow();
  });
  it('comes back the same after saving', () => {
    const d = plain({ capex: [{ id: 'a', item: 'Roof', name: '', cost: 5, year: 2 }], notes: 'n', loan2: { amount: 5, rate: 6, amort: 30, io: 0 } });
    expect(normalizeMfDeal(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });
  it('drops a tenant’s name', () => {
    const d = plain();
    (d.buildings[0].types[0].list as unknown[]) = [{ ...mfUnit({ unit: '1' }), tenant: 'Jane Doe', name: 'Jane Doe' }];
    expect(JSON.stringify(normalizeMfDeal(d))).not.toContain('Jane');
  });
});
