import { describe, expect, it } from 'vitest';
import { computeMf, defaultMfDeal, mfApplyFill, mfStampClaude, normalizeMfDeal, type MfFill } from '../src';

const roll: MfFill = {
  name: 'Elm Court', price: 1_000_000, down: { v: 25, u: '%' },
  buildings: [{ name: 'North', types: [{ name: '1 bed', list: [
    { unit: '1', sqft: 600, status: 'occupied', market: 1000, rent: 900 },
    { unit: '2', sqft: 600, status: 'vacant', market: 1000, rent: 950 },
  ] }] }],
  t12: { t12: { gpr: 24000, vac: 1200, ins: 2000 } },
};
const start = () => mfApplyFill(defaultMfDeal(), roll).deal;
/* what the page does: change the deal, store it, read it back */
const edit = (d: ReturnType<typeof start>, f: (d: ReturnType<typeof start>) => void) => { const c = structuredClone(d); f(c); return normalizeMfDeal(JSON.parse(JSON.stringify(c))); };

describe('mfApplyFill', () => {
  it('fills a new deal and leaves the original alone', () => {
    const base = defaultMfDeal(), r = mfApplyFill(base, roll);
    expect(r.kept).toEqual([]);
    expect(base.price).toBe(0);
    expect(r.deal.id).toBe(base.id);
    expect(r.deal.buildings).toHaveLength(1);
    expect(r.deal.buildings[0].name).toBe('North');
    expect(computeMf(r.deal).units).toBe(2);
  });
  it('keeps deductions negative whichever sign the seller used, and a vacant unit at no rent', () => {
    const d = start();
    expect(d.t12.t12.vac).toBe(-1200);
    expect(mfApplyFill(d, { t12: { t12: { vac: -1300 } } }).deal.t12.t12.vac).toBe(-1300);
    expect(d.buildings[0].types[0].list[1].rent).toBe(0);
    expect(d.buildings[0].types[0].occupied).toBe(1);
  });
  it('lets Claude correct its own numbers', () => {
    const r = mfApplyFill(start(), { price: 1_100_000, t12: { t12: { ins: 2500 } } });
    expect(r.kept).toEqual([]);
    expect(r.deal.price).toBe(1_100_000);
    expect(r.deal.t12.t12.ins).toBe(2500);
  });
  it('never replaces a number the person typed unless it is named', () => {
    const mine = edit(start(), d => { d.price = 900_000; d.t12.t12.ins = 1800; d.exitCap = 7; });
    const r = mfApplyFill(mine, { price: 1_100_000, exitCap: 6, t12: { t12: { ins: 2500, gpr: 25000 } } });
    expect(r.kept.map(k => k.field).sort()).toEqual(['exitCap', 'price', 't12.t12.ins']);
    expect(r.deal).toMatchObject({ price: 900_000, exitCap: 7 });
    expect(r.deal.t12.t12).toMatchObject({ ins: 1800, gpr: 25000 });
    const named = mfApplyFill(mine, { price: 1_100_000, exitCap: 6, t12: { t12: { ins: 2500 } } }, ['price', 't12']);
    expect(named.kept.map(k => k.field)).toEqual(['exitCap']);
    expect(named.deal.t12.t12.ins).toBe(2500);
  });
  it('treats a value put back to the default, or cleared, as the person’s choice', () => {
    const d = edit(start(), x => { x.down = { v: 20, u: '%' }; delete x.t12.t12.ins; });
    expect(mfApplyFill(d, { down: { v: 25, u: '%' }, t12: { t12: { ins: 5 } } }).kept.map(k => k.field)).toEqual(['down', 't12.t12.ins']);
  });
  it('does not match a field that only starts with the same letters', () => {
    const d = edit(start(), x => { x.lpSplit2 = 55; });
    expect(mfApplyFill(d, { lpSplit2: 50 }, ['lpSplit']).kept).toHaveLength(1);
  });
  it('protects an edited building, and keeps its plan when it is replaced', () => {
    const next: MfFill = { buildings: [{ name: 'north', types: [{ name: '1 Bed', list: [{ unit: '1', sqft: 600, status: 'occupied', market: 1000, rent: 910 }] }] }] };
    expect(mfApplyFill(start(), next).deal.buildings[0].types[0].list).toHaveLength(1);
    const mine = edit(start(), d => { d.buildings[0].types[0].list[0].rent = 905; d.buildings[0].types[0].plan!.units = 1; });
    expect(mfApplyFill(mine, next).kept.map(k => k.field)).toEqual(['buildings.north']);
    const r = mfApplyFill(mine, next, ['buildings']);
    expect(r.deal.buildings[0].types[0].plan!.units).toBe(1);
    expect(r.deal.buildings[0].types[0].id).toBe(mine.buildings[0].types[0].id);
  });
  it('adds a second building beside the first', () => {
    const r = mfApplyFill(start(), { buildings: [{ name: 'South', types: [{ name: 'Studio', units: 4, occupied: 3, sqft: 400, rent: 700, market: 750 }] }] });
    expect(r.deal.buildings.map(b => b.name)).toEqual(['North', 'South']);
    expect(computeMf(r.deal).units).toBe(6);
  });
  it('plans renovations by unit type and says when one cannot be placed', () => {
    const r = mfApplyFill(start(), { renovations: [{ type: '1 bed', units: 9, cost: 8000 }, { type: '3 bed', units: 1 }] });
    expect(r.deal.buildings[0].types[0].plan).toMatchObject({ units: 9, cost: 8000, unitsPerMonth: 1 });
    expect(r.problems).toHaveLength(2);
  });
  it('adds expense lines once, matched by name', () => {
    const a = mfApplyFill(start(), { customExpenses: [{ name: 'Elevator', t12: 900 }] }).deal;
    const b = mfApplyFill(a, { customExpenses: [{ name: 'elevator', t12: 950 }] }).deal;
    expect(b.customExpenses).toHaveLength(1);
    expect(b.customExpenses[0].t12).toBe(950);
  });
  it('drops a tenant name if one gets this far', () => {
    const r = mfApplyFill(defaultMfDeal(), { buildings: [{ name: 'A', types: [{ name: 'x', list: [{ unit: '1', tenant: 'Pat Doe' } as any] }] }] });
    expect(JSON.stringify(r)).not.toContain('Pat Doe');
  });
  it('changes nothing when the values are already there', () => {
    const d = start();
    expect(mfApplyFill(d, roll).changed).toEqual([]);
  });
  it('stamps later than the version it replaces, even against a fast clock', () => {
    const ahead = new Date(Date.now() + 60_000).toISOString();
    const s = mfStampClaude(start(), ahead);
    expect(s.savedAt! > ahead).toBe(true);
    expect(s.savedBy).toBe('claude');
  });
});
