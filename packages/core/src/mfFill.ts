/* How Claude fills in a multifamily deal.

   The online connection hands over a partial deal, and this decides what goes
   in. A number the person typed is never replaced unless it is named in
   `replace`. To tell the two apart, a deal keeps a short fingerprint of every
   value Claude wrote (`filled`): a value that still matches its fingerprint is
   Claude's to correct, and so is one still at the new-deal default. Anything
   else belongs to the person. */

import {
  MF_DEDUCTIONS, MF_EXPENSES, MF_PERIODS, defaultMfDeal, mfBuilding, mfId, mfPlan, mfUnit, mfUnitType,
  normalizeMfDeal, type MfAmount, type MfBuilding, type MfCapex, type MfDeal, type MfPeriod, type MfPlan,
  type MfT12Row, type MfTerms, type MfUnit, type MfUnitType,
} from './multifamily';

/** Fields a fill may set as they are: the deal's own names and shapes. */
export const MF_FILL_FIELDS = [
  'name', 'addresses', 'yearBuilt', 'notes', 'rentRollDate', 't12Period', 'mode', 'price', 'unitsOverride', 'sqftOverride',
  'down', 'rate', 'amort', 'io', 'loan2', 'guarantor', 'ownCash', 'lpSplit', 'hurdle', 'lpSplit2', 'jvCash', 'jvProfit',
  'points', 'legal', 'appraisal', 'title', 'dueDiligence', 'transferTax', 'otherClosing', 'capitalReserves', 'insuranceMonths',
  'taxMonths', 'repairs', 'contingency', 'exitCap', 'sellingCosts', 'reservesLeft', 'gsr', 'nonRevenue', 'utility', 'otherIncome',
  'tax', 'mgmtPct', 'reservesPerUnit', 'growth', 'vacancy', 'concessions', 'lossToLease', 'unpaid', 'expenseGrowth',
] as const;
export type MfFillField = typeof MF_FILL_FIELDS[number];

export interface MfFillType {
  name: string;
  /** every unit of this type, or leave it out and give the counts and averages */
  list?: Partial<Omit<MfUnit, 'id'>>[];
  units?: number; occupied?: number; sqft?: number; rent?: number; market?: number | null;
}
export interface MfFillBuilding { name: string; types: MfFillType[] }
export interface MfFillExpenseLine { name: string; value?: number | null; t12?: number; t6?: number; t3?: number }
export interface MfFillPlan extends Partial<MfPlan> { building?: string; type: string }

export type MfFill = Partial<Pick<MfDeal, MfFillField>> & {
  buildings?: MfFillBuilding[];
  t12?: Partial<Record<MfPeriod, Partial<Record<MfT12Row, number>>>>;
  expenses?: MfDeal['expenses'];
  customExpenses?: MfFillExpenseLine[];
  terms?: { syndication?: Partial<MfTerms>; jv?: Partial<MfTerms> };
  renovations?: MfFillPlan[];
  capex?: { item: string; name?: string; cost: number; year?: number }[];
};

export interface MfFillChange { field: string; from: unknown; to: unknown }
export interface MfFillResult {
  deal: MfDeal;
  changed: MfFillChange[];
  /** left alone because the person typed them */
  kept: { field: string; current: unknown; suggested: unknown }[];
  /** parts that could not be placed, in words */
  problems: string[];
}

/* cyrb53, a small non-cryptographic hash: enough to notice an edit */
function print(x: unknown): string {
  const s = JSON.stringify(x) ?? '';
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const key = (s: string) => s.trim().toLowerCase();

/* What a person can see and change on a rent roll row, without the ids. */
const typeFace = (t: MfUnitType) => [t.name, t.units, t.occupied, t.sqft, t.rent, t.market,
  t.list.map(u => [u.unit, u.sqft, u.status, u.leaseEnd, u.market, u.rent, u.balance])];
const buildingFace = (b: MfBuilding) => b.types.map(typeFace);
const brief = (b: MfBuilding) => ({ types: b.types.length, units: b.types.reduce((n, t) => n + (t.list.length || t.units), 0) });
const isBlank = (b: MfBuilding) => b.types.every(t => same(typeFace({ ...t, market: t.market ?? 0 }), typeFace(mfUnitType())));

/** Puts `fill` into a copy of `base`. `replace` names the fields that may
    overwrite what the person typed: 'price', 't12.t12.gpr', or a whole group
    such as 't12' or 'buildings'. */
export function mfApplyFill(base: MfDeal, fill: MfFill, replace: string[] = []): MfFillResult {
  const deal = normalizeMfDeal(structuredClone(base)), blank = defaultMfDeal();
  const filled: Record<string, string> = { ...deal.filled };
  const changed: MfFillChange[] = [], kept: MfFillResult['kept'] = [], problems: string[] = [];
  const allowed = (f: string) => replace.some(r => f === r || f.startsWith(`${r}.`));

  /** `mark` is where the fingerprint is kept, when the visible name can change. */
  const put = (field: string, cur: unknown, fresh: unknown, next: unknown, set: () => void, show = (x: unknown) => x, mark = field) => {
    if (next === undefined || same(cur, next)) return;
    const mine = mark in filled ? filled[mark] === print(cur) : same(cur, fresh);
    if (!mine && !allowed(field)) { kept.push({ field, current: show(cur), suggested: show(next) }); return; }
    set();
    filled[mark] = print(next);
    changed.push({ field, from: show(cur), to: show(next) });
  };
  const amount = (x: unknown) => { const a = x as MfAmount; return a && typeof a === 'object' && 'v' in a ? { v: a.v, u: a.u } : x; };

  for (const f of MF_FILL_FIELDS) {
    if (fill[f] === undefined) continue;
    /* through the same clean-up as a stored deal, so shapes and units match */
    const next = (normalizeMfDeal({ ...blank, [f]: fill[f] }) as any)[f];
    put(f, deal[f], blank[f], next, () => { (deal as any)[f] = next; });
  }
  for (const m of ['syndication', 'jv'] as const) {
    for (const k of ['pref', 'acquisition', 'organization', 'assetMgmt', 'disposition'] as const) {
      put(`terms.${m}.${k}`, deal.terms[m][k], blank.terms[m][k], amount(fill.terms?.[m]?.[k]), () => { (deal.terms[m] as any)[k] = amount(fill.terms![m]![k]); });
    }
  }

  /* ---- T12 ---- */
  for (const p of MF_PERIODS) {
    for (const [k, raw] of Object.entries(fill.t12?.[p] ?? {}) as [MfT12Row, number][]) {
      /* sellers print these with either sign; the page keeps them negative */
      const v = MF_DEDUCTIONS.includes(k) ? -Math.abs(raw) || 0 : raw;
      put(`t12.${p}.${k}`, deal.t12[p][k] ?? null, null, v, () => { deal.t12[p][k] = v; });
    }
  }
  for (const [k] of MF_EXPENSES) {
    if (k === 'tax') continue;
    const v = fill.expenses?.[k];
    if (v !== undefined) put(`expenses.${k}`, deal.expenses[k] ?? null, null, v, () => { deal.expenses[k] = v; });
  }
  for (const line of fill.customExpenses ?? []) {
    let row = deal.customExpenses.find(c => key(c.name) === key(line.name));
    if (!row) deal.customExpenses.push(row = { id: mfId(), name: line.name.trim(), value: null, t12: 0, t6: 0, t3: 0 });
    const r = row;
    for (const k of ['value', 't12', 't6', 't3'] as const) {
      put(`customExpenses.${r.name}.${k}`, r[k], k === 'value' ? null : 0, line[k], () => { (r as any)[k] = line[k]; }, undefined, `customExpenses.${r.id}.${k}`);
    }
  }

  /* ---- rent roll: a building at a time ---- */
  for (const b of fill.buildings ?? []) {
    const at = deal.buildings.find(x => key(x.name) === key(b.name))
      ?? (deal.buildings.length === 1 && isBlank(deal.buildings[0]) ? deal.buildings[0] : undefined);
    const next = mfBuilding({ id: at?.id ?? mfId(), name: b.name.trim(), types: b.types.map((t): MfUnitType => {
      const old = at?.types.find(x => key(x.name) === key(t.name));
      const list = (t.list ?? []).map(u => mfUnit({
        unit: u.unit, sqft: u.sqft, status: u.status, leaseEnd: u.leaseEnd ?? '', market: u.market ?? 0, balance: u.balance ?? 0,
        /* a vacant unit pays nothing, whatever the file shows */
        rent: u.status === 'vacant' ? 0 : u.rent ?? 0,
      }));
      return mfUnitType({ id: old?.id ?? mfId(), name: t.name.trim(), units: list.length || t.units || 0,
        occupied: list.length ? list.filter(u => u.status !== 'vacant').length : t.occupied ?? 0,
        sqft: t.sqft ?? 0, rent: t.rent ?? 0, market: t.market ?? (list.length ? null : 0), list, plan: old ? old.plan : mfPlan() });
    }) });
    const clean = normalizeMfDeal({ ...blank, buildings: [next] }).buildings[0];
    const field = `buildings.${clean.name}`, mark = `buildings.${clean.id}`;
    if (!at) {
      deal.buildings.push(clean);
      filled[mark] = print(buildingFace(clean));
      changed.push({ field, from: null, to: brief(clean) });
      continue;
    }
    const cur = buildingFace(at), face = buildingFace(clean);
    const mine = mark in filled ? filled[mark] === print(cur) : isBlank(at);
    if (same(cur, face) && at.name === clean.name) continue;
    if (!mine && !allowed(field)) { kept.push({ field, current: brief(at), suggested: brief(clean) }); continue; }
    changed.push({ field, from: brief(at), to: brief(clean) });
    deal.buildings[deal.buildings.indexOf(at)] = clean;
    filled[mark] = print(face);
  }

  /* ---- renovations ---- */
  for (const { building, type, ...p } of fill.renovations ?? []) {
    const hits = deal.buildings.filter(b => !building || key(b.name) === key(building)).flatMap(b => b.types.filter(t => key(t.name) === key(type)).map(t => ({ b, t })));
    if (hits.length !== 1) {
      problems.push(hits.length ? `More than one building has a "${type}" unit type. Say which building.` : `No "${type}" unit type${building ? ` in ${building}` : ''} on the rent roll, so its renovation plan was not added.`);
      continue;
    }
    const { b, t } = hits[0], next = { ...(t.plan ?? mfPlan()), ...Object.fromEntries(Object.entries(p).filter(e => e[1] !== undefined)) } as MfPlan;
    const have = t.list.length || t.units;
    if (next.units > have) problems.push(`The plan renovates ${next.units} "${t.name}" units but the rent roll has ${have}. The extra ones are ignored.`);
    put(`renovations.${b.name}.${t.name}`, t.plan, mfPlan(), next, () => { t.plan = next; }, undefined, `renovations.${t.id}`);
  }
  if (fill.capex) {
    const face = (c: MfCapex[]) => c.map(x => ({ item: x.item, name: x.name, cost: x.cost, year: x.year }));
    const next = normalizeMfDeal({ ...blank, capex: fill.capex }).capex;
    put('capex', face(deal.capex), [], face(next), () => { deal.capex = next; });
  }

  deal.filled = filled;
  return { deal, changed, kept, problems };
}

/** Marks a deal as saved by Claude, always later than the version it replaces. */
export function mfStampClaude(deal: MfDeal, base?: string): MfDeal {
  const after = base ? Date.parse(base) + 1 : 0;
  return { ...deal, savedAt: new Date(Math.max(Date.now(), after || 0)).toISOString(), savedBy: 'claude' };
}
