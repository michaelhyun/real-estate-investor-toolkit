'use client';

/* The seller's own numbers, exactly as reported. Nothing here is annualized. */

import { MF_DEDUCTIONS, MF_EXPENSES, MF_INCOME, mfId, mfT12Totals, type MfPeriod, type MfT12Row } from '@reit/core';
import { InfoTip } from '@/components/calc';
import { Btn, Card, Foot, Grid, Num, Text, Tr, usd, type Sheet } from './parts';
import { CustomName } from './UnderwritingTab';

const ORDER: { p: MfPeriod; name: string }[] = [{ p: 't3', name: 'T3' }, { p: 't6', name: 'T6' }, { p: 't12', name: 'T12' }];

export function T12Tab({ d, r, set, up }: Sheet) {
  const per = (n: number) => r.units > 0 && n ? usd(n / r.units) : '';
  const totals = Object.fromEntries(ORDER.map(o => [o.p, mfT12Totals(d, o.p)])) as Record<MfPeriod, ReturnType<typeof mfT12Totals>>;
  /* vacancy and the other deductions are kept negative however they are typed */
  const put = (p: MfPeriod, k: MfT12Row, n: number | null) => {
    const v = n == null ? undefined : MF_DEDUCTIONS.includes(k) ? -Math.abs(n) : n;
    up(q => ({ ...q, t12: { ...q.t12, [p]: { ...q.t12[p], [k]: v } } }));
  };
  const row = (k: MfT12Row, name: string, tip?: string) => (
    <Tr key={k} label={<>{name}{tip && <InfoTip label={`About ${name}`}>{tip}</InfoTip>}</>} cells={[
      ...ORDER.map(o => <Num key={o.p} label={`${name}, ${o.name}`} money placeholder="$0" className="w-24" value={d.t12[o.p][k] ?? 0} onChange={n => put(o.p, k, n)} />), per(d.t12.t12[k] ?? 0)]} />
  );
  const total = (k: 'rent' | 'egi' | 'expenses' | 'noi', name: string) =>
    <Tr key={k} kind="total" label={name} cells={[...ORDER.map(o => usd(totals[o.p][k])), per(totals.t12[k])]} />;
  const custom = (id: string, patch: object) => set('customExpenses', d.customExpenses.map(c => c.id === id ? { ...c, ...patch } : c));
  return (
    <Card title="Seller’s trailing 12 months" right={
      <label className="flex items-center gap-2">Period <Text label="Period the T12 covers" placeholder="Such as May 2025 to April 2026" value={d.t12Period} onChange={v => set('t12Period', v)} className="w-52" /></label>}>
      <Grid label="T3, T6 and T12 by row" minW={600} cols={[36, 16, 16, 16, 16]} head={['', 'T3', 'T6', 'T12', 'T12 per unit']}>
        {MF_INCOME.filter(([k]) => k !== 'util' && k !== 'fees').map(([k, name]) => row(k, name, k === 'ltl' ? 'Use a minus sign when it lowers income, the way most statements show it. A positive number adds to income.' : undefined))}
        {total('rent', 'Total rental income')}
        {MF_INCOME.filter(([k]) => k === 'util' || k === 'fees').map(([k, name]) => row(k, name))}
        {total('egi', 'Effective gross income')}
        {MF_EXPENSES.map(([k, name]) => row(k, name))}
        {d.customExpenses.map(c => (
          <Tr key={c.id} label={<CustomName c={c} onName={name => custom(c.id, { name })} onRemove={() => set('customExpenses', d.customExpenses.filter(q => q.id !== c.id))} />}
            cells={[...ORDER.map(o => <Num key={o.p} label={`${c.name || 'New expense'}, ${o.name}`} money placeholder="$0" className="w-24" value={c[o.p]} onChange={n => custom(c.id, { [o.p]: n ?? 0 })} />), per(c.t12)]} />
        ))}
        {row('mgt', 'Management')}
        {total('expenses', 'Total expenses')}
        {total('noi', 'Net operating income')}
      </Grid>
      <div className="px-3 pt-2"><Btn onClick={() => set('customExpenses', [...d.customExpenses, { id: mfId(), name: '', value: null, t12: 0, t6: 0, t3: 0 }])}>Add expense line</Btn></div>
      <Foot>T3 and T6 are the last three and six months, in actual dollars. Vacancy, concessions, non-revenue units and unpaid rent are subtracted. A new deal’s pro forma starts from the T12 column.</Foot>
    </Card>
  );
}
