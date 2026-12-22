'use client';

/* The rent roll, one table per building. A type with a unit list opens it in a
   pop-up; a type without one is typed straight into its row. */

import { useState } from 'react';
import { mfAddStats, mfBuilding, mfTypeStats, mfUnit, mfUnitType, type MfRentStats, type MfUnit, type MfUnitStatus } from '@reit/core';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Btn, Grid, Lnk, Num, Pick, StatCard, Text, Tr, count, editBuilding, editType, share, usd, usd2, type Sheet } from './parts';
import { cn } from '@/lib/utils';

const HEAD = ['Unit type', 'Units', 'Share of units', 'Occupied', 'Sq ft', 'Average rent', 'Market rent', 'Spread per unit', 'Spread, %', 'Rent per sq ft', 'Market per sq ft', 'Billed a month', 'Loss to lease a month'];
const COLS = [23, 4.5, 6, 7.5, 5.5, 7, 7, 6.5, 6, 6.5, 6.5, 6.5, 7.5];

/** Averages of the occupied units, or null with nobody in place. */
const averages = (s: MfRentStats) => s.occupied > 0 ? { rent: s.billed / s.occupied, market: s.market / s.occupied, spread: (s.market - s.billed) / s.occupied } : null;
const signed = (n: number, text = usd(n)) => <span className={cn('font-bold', Math.round(n) > 0 ? 'text-success-deep' : Math.round(n) < 0 && 'text-destructive-deep')}>{text}</span>;
const perFoot = (n: number, sqft: number) => sqft > 0 ? usd2(n / sqft) : '';
const pct = (a: number, b: number) => b > 0 ? share(a / b) : '';

export function RentRollTab(x: Sheet) {
  const { d, up, set } = x;
  const [open, setOpen] = useState<string | null>(null);
  const all = mfAddStats(d.buildings.flatMap(b => b.types.map(mfTypeStats))), a = averages(all);
  const listed = d.buildings.flatMap(b => b.types).find(t => t.id === open);
  return (
    <div className="grid min-w-0 gap-3">
      <label className="flex flex-wrap items-center gap-2 text-[0.8125rem] text-muted-foreground">Rent roll dated
        <Text label="Rent roll date" placeholder="Such as April 2026" value={d.rentRollDate} onChange={v => set('rentRollDate', v)} className="w-44" />
        <span>Tenant names are never kept here.</span>
      </label>
      <section aria-label={d.buildings.length > 1 ? 'All buildings' : 'Summary'}>
        <h2 className="mb-1 text-[0.9375rem] font-bold text-ink-strong">{d.buildings.length > 1 ? 'All buildings' : 'Summary'} <span className="text-[0.8125rem] font-medium text-muted-foreground">{count(all.units)} units</span></h2>
        <div className="flex flex-wrap gap-x-3 gap-y-2">
          <StatCard strong label="Occupied" value={pct(all.occupied, all.units) || '–'} note={`${count(all.occupied)} of ${count(all.units)}`} />
          <StatCard strong label="Average rent" value={a ? usd(a.rent) : '–'} note={a ? `${perFoot(all.billed, all.occupiedSqft)} per sq ft` : 'No occupied units'} />
          <StatCard strong label="Average market rent" value={a ? usd(a.market) : '–'} note={a ? `${perFoot(all.market, all.occupiedSqft)} per sq ft` : 'No occupied units'} />
          <StatCard strong label="Average spread" value={a ? usd(a.spread) : '–'} note={a ? `${pct(a.spread, a.rent)} of rent` : 'Market less rent'} />
          <StatCard strong label="Rent billed" value={usd(all.billed)} note="a month" />
          <StatCard strong label="Loss to lease" value={usd(all.lossToLease)} note="a month" />
        </div>
      </section>

      {d.buildings.map((b, i) => {
        const stats = b.types.map(mfTypeStats), tot = mfAddStats(stats), av = averages(tot), name = b.name || `Building ${i + 1}`;
        return (
          <section key={b.id} aria-label={name} className="min-w-0 overflow-hidden rounded-lg bg-card shadow-tight">
            <div className="flex min-h-[38px] flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line/70 px-3 py-1">
              <Text label="Building name" placeholder={`Building ${i + 1}`} value={b.name} onChange={v => up(editBuilding(b.id, q => ({ ...q, name: v })))}
                className="h-7 w-56 border-transparent text-base font-bold hover:border-input" />
              <span className="flex items-center gap-4 text-[0.8125rem] text-muted-foreground">
                {stats.some(s => s.occupied > s.units) && <b className="text-destructive-deep">More occupied than units</b>}
                <Lnk onClick={() => up(editBuilding(b.id, q => ({ ...q, types: [...q.types, mfUnitType()] })))}>Add unit type</Lnk>
                {d.buildings.length > 1 && <Lnk label={`Remove ${name}`} onClick={() => up(p => ({ ...p, buildings: p.buildings.filter(q => q.id !== b.id) }))}>Remove building</Lnk>}
                <span>{count(tot.units)} units</span>
              </span>
            </div>
            <Grid label={`Unit mix, ${name}`} minW={1100} cols={COLS} head={HEAD}>
              {stats.map(s => {
                const t = s.type, edit = (p: Partial<typeof t>) => up(editType(t.id, q => ({ ...q, ...p }))), who = t.name || 'new unit type';
                const has = s.occupied > 0, spread = s.marketRent - s.avgRent, list = t.list.length > 0;
                const cell = (k: 'units' | 'occupied' | 'sqft' | 'rent', what: string, w: string) =>
                  <Num label={`${what}, ${who}`} className={w} money={k === 'rent'} value={t[k]} onChange={n => edit({ [k]: Math.max(0, n ?? 0) })} />;
                return (
                  <Tr key={t.id} label={list
                    ? <Lnk pop onClick={() => setOpen(t.id)}>{t.name || 'Unnamed type'}</Lnk>
                    : <span className="flex items-center gap-1.5"><Text label="Unit type name" placeholder="Such as 2 bed, 1 bath" value={t.name} onChange={name => edit({ name })} className="w-full" />
                      <Lnk label={`Remove ${who}`} onClick={() => up(editBuilding(b.id, q => ({ ...q, types: q.types.filter(z => z.id !== t.id) })))}>Remove</Lnk></span>}
                    cells={[
                      list ? count(s.units) : cell('units', 'Units', 'w-11'), pct(s.units, tot.units), list ? `${s.occupied} (${share(s.occupied / s.units, 0)})` : cell('occupied', 'Occupied units', 'w-11'),
                      list ? count(s.avgSqft) : cell('sqft', 'Square feet', 'w-[52px]'), list ? (has ? usd(s.avgRent) : 'Vacant') : cell('rent', 'Average rent', 'w-16'),
                      <Num key="m" label={`Market rent, ${who}`} className="w-16" money value={s.marketRent} onChange={n => edit({ market: n })} />,
                      has ? signed(spread) : '', has ? signed(spread, pct(spread, s.avgRent)) : '', has ? perFoot(s.avgRent, s.occupiedSqft / s.occupied) : '', perFoot(s.marketRent, s.avgSqft),
                      usd(s.billed), signed(s.lossToLease),
                    ]} />
                );
              })}
              <Tr kind="total" label="Total" cells={[count(tot.units), tot.units ? '100%' : '', tot.units ? `${count(tot.occupied)} (${share(tot.occupied / tot.units, 0)})` : '', count(tot.sqft),
                av ? usd(av.rent) : '', av ? usd(av.market) : '', av ? signed(av.spread) : '', av ? signed(av.spread, pct(av.spread, av.rent)) : '',
                perFoot(tot.billed, tot.occupiedSqft), perFoot(tot.market, tot.occupiedSqft), usd(tot.billed), signed(tot.lossToLease)]} />
            </Grid>
          </section>
        );
      })}

      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
        <Btn onClick={() => up(p => ({ ...p, buildings: [...p.buildings, mfBuilding({ name: `Building ${p.buildings.length + 1}`, types: [mfUnitType()] })] }))}>Add building</Btn>
        <span className="text-[0.8125rem] text-muted-foreground">Paste its rent roll to Claude, or type one row per unit type.</span>
      </div>
      <p className="max-w-[110ch] text-[0.8125rem] leading-snug text-muted-foreground">Spread is market rent minus the average rent of occupied units. A positive spread is room to raise rents. Loss to lease compares each occupied unit with its own market rent, so it can differ a little from the spread times occupied units. A negative number means tenants already pay more than market rent.</p>

      <Dialog open={!!listed} onOpenChange={o => { if (!o) setOpen(null); }}>
        <DialogContent className="max-w-3xl">
          {listed && <Units name={listed.name} list={listed.list} onChange={list => up(editType(listed.id, t => ({ ...t, list })))} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Units({ name, list, onChange }: { name: string; list: MfUnit[]; onChange: (l: MfUnit[]) => void }) {
  const edit = (id: string, p: Partial<MfUnit>) => onChange(list.map(u => u.id === id ? { ...u, ...p } : u));
  return (
    <>
      <DialogHeader>
        <DialogTitle>{name}</DialogTitle>
        <DialogDescription>Correct any unit here and the rent roll adds up again. Tenant names are left out.</DialogDescription>
      </DialogHeader>
      <div className="max-h-[60vh] overflow-y-auto rounded-md border border-line">
        <Grid label={`Units, ${name}`} minW={660} cols={[13, 11, 17, 17, 13, 13, 16]} head={['Unit', 'Sq ft', 'Status', 'Lease ends', 'Market rent', 'Current rent', 'Spread']}>
          {list.map((u, i) => {
            const who = `unit ${u.unit || i + 1}`;
            return <Tr key={u.id} label={<Text label={`Name of ${who}`} value={u.unit} onChange={unit => edit(u.id, { unit })} className="w-full" />} cells={[
              <Num key="s" label={`Square feet, ${who}`} value={u.sqft} onChange={n => edit(u.id, { sqft: n ?? 0 })} />,
              <Pick key="t" label={`Status, ${who}`} className="w-full" value={u.status} onChange={v => edit(u.id, { status: v as MfUnitStatus })}><option value="occupied">Occupied</option><option value="notice">On notice</option><option value="vacant">Vacant</option></Pick>,
              <Text key="l" label={`Lease end, ${who}`} value={u.leaseEnd} onChange={leaseEnd => edit(u.id, { leaseEnd })} className="w-full text-right" />,
              <Num key="m" label={`Market rent, ${who}`} money value={u.market} onChange={n => edit(u.id, { market: n ?? 0 })} />,
              u.status === 'vacant' ? '' : <Num key="r" label={`Current rent, ${who}`} money value={u.rent} onChange={n => edit(u.id, { rent: n ?? 0 })} />,
              <span key="x" className="flex items-center justify-end gap-2">{u.status !== 'vacant' && signed(u.market - u.rent)}{list.length > 1 && <Lnk label={`Remove ${who}`} onClick={() => onChange(list.filter(q => q.id !== u.id))}>Remove</Lnk>}</span>,
            ]} />;
          })}
        </Grid>
      </div>
      <div><Btn onClick={() => { const like = list[list.length - 1]; onChange([...list, mfUnit({ sqft: like?.sqft, market: like?.market, status: 'vacant' })]); }}>Add unit</Btn></div>
    </>
  );
}
