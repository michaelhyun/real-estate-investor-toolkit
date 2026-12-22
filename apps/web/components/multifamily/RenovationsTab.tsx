'use client';

/* The renovation plan: what is done to which units and when, what else the
   property needs, and what the work costs in rent along the way. */

import { useState } from 'react';
import { MF_CAPEX_ITEMS, mfByQuarter, mfByYear, mfId, mfPlan, mfSpread, type MfDeal, type MfPlan, type MfRenoRow } from '@reit/core';
import { AmtRow, Btn, Card, Foot, Grid, Lnk, Num, Pick, Pills, Rows, StatCard, SumRow, Text, Tr, TrGroup, count, editType, share, sum, usd, type Sheet } from './parts';
import { YEARS } from './UnderwritingTab';

const QUARTERS = Array.from({ length: 20 }, (_, q) => `Y${Math.floor(q / 4) + 1} Q${q % 4 + 1}`);
const yearsText = (y: number) => isFinite(y) ? `${y.toFixed(1)} years` : 'Never';
const monthText = (m: number | null) => m == null ? '–' : isFinite(m) ? `Month ${m}` : 'After Year 5';

/** Rows grouped under their building. */
function byBuilding(rows: MfRenoRow[], d: MfDeal, span: number, row: (r: MfRenoRow) => React.ReactNode) {
  return d.buildings.map((b, i) => {
    const mine = rows.filter(r => r.building.id === b.id);
    return mine.length ? [<TrGroup key={b.id} label={b.name || `Building ${i + 1}`} span={span} />, ...mine.map(row)] : null;
  });
}

export function RenovationsTab(x: Sheet) {
  const { d, r, up } = x, reno = r.reno, m = reno.months;
  const [by, setBy] = useState<'year' | 'quarter'>('year');
  /* the timing each row had before "2 years" and the like were tried */
  const [own, setOwn] = useState<Record<string, Timing> | null>(null);
  const [spread, setSpread] = useState<'own' | '2' | '3' | '4'>('own');
  const lost = sum(m.lostWaiting) + sum(m.lostEmpty);
  const plan = (id: string, p: Partial<MfPlan>) => { if ('startMonth' in p || 'unitsPerMonth' in p) { setSpread('own'); setOwn(null); } up(editType(id, t => t.plan ? { ...t, plan: { ...t.plan, ...p } } : t)); };
  const pace = (v: 'own' | '2' | '3' | '4') => {
    const before = own ?? Object.fromEntries(reno.rows.map(q => [q.type.id, { startMonth: q.plan.startMonth, unitsPerMonth: q.plan.unitsPerMonth }]));
    setOwn(before); setSpread(v);
    up(q => v === 'own'
      ? { ...q, buildings: q.buildings.map(b => ({ ...b, types: b.types.map(t => t.plan && before[t.id] ? { ...t, plan: { ...t.plan, ...before[t.id] } } : t) })) }
      : mfSpread(q, Number(v)));
  };
  const free = d.buildings.flatMap((b, i) => b.types.filter(t => !t.plan).map(t => ({ id: t.id, label: `${b.name || `Building ${i + 1}`}: ${t.name || 'Unnamed type'}` })));
  const valueAdded = d.exitCap > 0 ? reno.addedRent / (d.exitCap / 100) : 0;
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap gap-x-3 gap-y-2">
        <StatCard label="Renovation budget" value={usd(reno.total)} note={r.units ? `${usd(reno.total / r.units)} a unit` : 'with contingency'} />
        <StatCard label="Added rent" value={usd(reno.addedRent)} note={`a year, ${usd(valueAdded)} at sale`} />
        <StatCard label="Pays back in" value={reno.total ? yearsText(reno.addedRent > 0 ? reno.total / reno.addedRent : Infinity) : '–'} note="whole budget" />
        <StatCard label="Rent lost" value={usd(lost)} note={`${count(sum(m.empty))} unit-months empty`} />
        <StatCard label="Last unit back" value={monthText(reno.lastBack)} note={`${count(reno.units)} units`} />
      </div>

      <Card title="Renovation plan" right={<><span>Spread the work over</span>
        <Pills label="Spread the work over" value={spread} onChange={pace} options={[{ v: 'own', label: 'Own pace' }, { v: '2', label: '2 years' }, { v: '3', label: '3 years' }, { v: '4', label: '4 years' }]} /></>}>
        <Grid label="Renovation plan by unit type" minW={1080} cols={[25, 5, 8, 7, 7, 7, 8, 6, 7, 7, 7, 7]}
          head={['Unit type (units on the rent roll)', 'Units', 'Cost per unit', 'Average rent', 'New rent', 'Added a year', 'Pays back in', 'Start month', 'Units a month', 'Months empty', 'Rent lost', 'Last one back']}>
          {byBuilding(reno.rows, d, 12, q => {
            const id = q.type.id, who = q.type.name || 'unnamed type';
            return <Tr key={id} label={<>{q.type.name || 'Unnamed type'} <span className="text-muted-foreground">({q.type.list.length || q.type.units})</span>
              {q.over > 0 && <b className="text-destructive-deep"> Only {q.units} counted</b>} <Lnk label={`Remove ${who} from the plan`} onClick={() => up(editType(id, t => ({ ...t, plan: null })))}>Remove</Lnk></>} cells={[
              <Num key="u" label={`Units to renovate, ${who}`} className="w-11" value={q.plan.units} onChange={n => plan(id, { units: Math.max(0, Math.round(n ?? 0)) })} />,
              <Num key="c" label={`Cost per unit, ${who}`} className="w-[70px]" money value={q.plan.cost} onChange={n => plan(id, { cost: n ?? 0 })} />,
              usd(q.currentRent),
              <Num key="n" label={`New rent, ${who}`} className="w-16" money value={q.newRent} onChange={n => plan(id, { newRent: n })} />,
              usd(q.addedRent), q.units ? yearsText(q.paybackYears) : '–',
              <Num key="s" label={`Start month, ${who}`} className="w-11" value={q.plan.startMonth} onChange={n => plan(id, { startMonth: Math.max(1, Math.round(n ?? 1)) })} />,
              <Num key="p" label={`Units started a month, ${who}`} className="w-[52px]" value={q.plan.unitsPerMonth} onChange={n => plan(id, { unitsPerMonth: n || 1 })} />,
              <Num key="d" label={`Months each unit is empty, ${who}`} className="w-11" value={q.plan.monthsEmpty} onChange={n => plan(id, { monthsEmpty: Math.max(0, n ?? 0) })} />,
              usd(q.lostWaiting + q.lostEmpty), monthText(q.lastBack),
            ]} />;
          })}
          <Tr kind="total" label="Total" cells={[count(reno.units), usd(reno.inside), '', '', usd(reno.addedRent), reno.inside ? yearsText(reno.addedRent > 0 ? reno.inside / reno.addedRent : Infinity) : '', '', '', '', usd(lost), monthText(reno.lastBack)]} />
        </Grid>
        {free.length > 0 ? (
          <div className="px-3 pt-2">
            <Pick label="Add a unit type from the rent roll" value="" className="h-8 w-72" onChange={id => { if (id) up(editType(id, t => ({ ...t, plan: mfPlan() }))); }}>
              <option value="">Add a unit type from the rent roll</option>{free.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
            </Pick>
          </div>
        ) : !reno.rows.length && <Foot>Add unit types on the Rent roll tab and they appear here.</Foot>}
        <Foot>Added a year compares the new rent with market rent on the Rent roll tab. Rent lost is the gap to the new rent before a unit is turned, plus rent missed while it is empty.</Foot>
      </Card>

      <Card title="Units started each quarter">
        <Grid label="Units started each quarter" minW={1080} cols={[24, ...Array(20).fill(3.8)]} head={['Unit type', ...QUARTERS.map((q, i) => i % 4 ? q.slice(3) : q)]}>
          {byBuilding(reno.rows, d, 21, q => <Tr key={q.type.id} label={q.type.name || 'Unnamed type'} cells={q.quarters.map((n, i) => n ? <span key={i} className="block rounded-[3px] bg-primary/85 text-center font-bold text-white">{n}</span> : '')} />)}
          <Tr kind="total" label="All units started" cells={mfByQuarter(m.started).map(n => n || '')} />
        </Grid>
      </Card>

      <div className="grid items-start gap-3 min-[1100px]:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <Capex {...x} />
        <div className="grid min-w-0 gap-3">
          <Card title="Spending by year">
            <Grid label="Spending by year" minW={460} cols={[35, 13, 13, 13, 13, 13]} head={['', ...YEARS]}>
              <Tr label="Units started" cells={mfByYear(m.started).map(count)} />
              <Tr label="Spending, before contingency" cells={mfByYear(m.spend).map(usd)} />
            </Grid>
            <Foot>Unit turns and Year 1 items are paid with cash raised at purchase. Building-wide items set to Years 2 to 5 come out of that year’s cash flow.</Foot>
          </Card>
          <Card title="Rent lost each quarter" right={<><Key className="bg-primary">Loss to lease</Key><Key className="bg-[#b8651a]">Empty</Key></>}>
            <LostChart waiting={mfByQuarter(m.lostWaiting)} empty={mfByQuarter(m.lostEmpty)} />
          </Card>
          <Card title="Loss-to-lease burn-off" right={<Pills label="Show by" value={by} onChange={setBy} options={[{ v: 'year', label: 'By year' }, { v: 'quarter', label: 'By quarter' }]} />}>
            <BurnOff {...x} by={by} />
          </Card>
        </div>
      </div>
    </div>
  );
}
interface Timing { startMonth: number; unitsPerMonth: number }
const Key = ({ className, children }: { className: string; children: React.ReactNode }) => <span className="inline-flex items-center gap-1.5"><i className={`size-2.5 rounded-[2px] ${className}`} />{children}</span>;

function Capex({ d, r, set }: Sheet) {
  const reno = r.reno, per = (n: number) => r.units ? usd(n / r.units) : '';
  const edit = (id: string, p: Partial<MfDeal['capex'][number]>) => set('capex', d.capex.map(c => c.id === id ? { ...c, ...p } : c));
  return (
    <Card title="Building-wide CapEx">
      <Grid label="Building-wide CapEx" minW={440} cols={[42, 20, 12, 12, 14]} head={['Item', 'Cost', 'Per unit', 'Year', '']}>
        <Tr label={<>Unit turns <span className="text-muted-foreground">({count(reno.units)} units)</span></>} cells={[usd(reno.inside), per(reno.inside), '', '']} />
        {d.capex.map(c => {
          const who = (c.item === 'Other' ? c.name : c.item) || 'new item';
          return <Tr key={c.id} label={<span className="grid gap-1 py-px">
            <Pick label="CapEx item" className="w-full" value={c.item} onChange={item => edit(c.id, { item })}>
              <option value="">Choose an item</option>{MF_CAPEX_ITEMS.map(i => <option key={i} value={i}>{i === 'Other' ? 'Other, type a name' : i}</option>)}
            </Pick>
            {c.item === 'Other' && <Text label="Item name" placeholder="Name this item" value={c.name} onChange={name => edit(c.id, { name })} className="w-full" />}
          </span>} cells={[
            <Num key="c" label={`Cost, ${who}`} money className="w-20" value={c.cost} onChange={n => edit(c.id, { cost: n ?? 0 })} />, per(c.cost),
            <Pick key="y" label={`Year, ${who}`} className="w-11" value={String(c.year)} onChange={y => edit(c.id, { year: Number(y) })}>{[1, 2, 3, 4, 5].map(y => <option key={y}>{y}</option>)}</Pick>,
            <Lnk key="r" label={`Remove ${who}`} onClick={() => set('capex', d.capex.filter(q => q.id !== c.id))}>Remove</Lnk>]} />;
        })}
      </Grid>
      <div className="px-3 py-2"><Btn onClick={() => set('capex', [...d.capex, { id: mfId(), item: '', name: '', cost: 0, year: 1 }])}>Add item</Btn></div>
      <Rows>
        <SumRow tone="total" label="Building-wide total, before contingency" value={usd(reno.outside)} />
        <AmtRow label="Contingency on all work" value={d.contingency} base={reno.inside + reno.outside} onChange={a => set('contingency', a)} />
        <SumRow tone="total" label="Total capital improvements, with unit turns" value={usd(reno.total)} />
        {reno.laterTotal > 0 && <><SumRow label="Paid from cash raised at purchase" value={usd(reno.upfront)} /><SumRow label="Paid later from cash flow" value={usd(reno.laterTotal)} /></>}
      </Rows>
      <Foot>The cost per unit above already covers HVAC, plumbing and electrical inside the units being turned. Use the lines here for the rest of the property.</Foot>
    </Card>
  );
}

function BurnOff({ r, by }: Sheet & { by: 'year' | 'quarter' }) {
  const m = r.reno.months, n = by === 'year' ? 5 : 20, len = 60 / n, add = by === 'year' ? mfByYear : mfByQuarter;
  const done = Array.from({ length: n }, (_, i) => m.done[(i + 1) * len - 1]);
  const down = add(m.empty), wait = add(m.lostWaiting), empty = add(m.lostEmpty), gain = add(m.gained), old = add(m.oldRentLost);
  const of = (x: number, units: number) => units > 0 ? share(x / (units * len)) : '–';
  return (
    <Grid label="Loss-to-lease burn-off" minW={by === 'year' ? 500 : 1900} cols={by === 'year' ? [35, 13, 13, 13, 13, 13] : [14, ...Array(20).fill(4.3)]} head={['', ...(by === 'year' ? YEARS : QUARTERS)]}>
      <TrGroup label="Units" span={n + 1} />
      <Tr label="Units started" cells={add(m.started).map(count)} />
      <Tr label="Finished and rented by the end" cells={done.map(count)} />
      <Tr label="Unit-months empty" cells={down.map(v => String(+v.toFixed(1)))} />
      <Tr label="Vacancy, units being renovated" cells={down.map(v => of(v, r.reno.units))} />
      <Tr label="Vacancy this adds, whole property" cells={down.map(v => of(v, r.units))} />
      <TrGroup label="Rent" span={n + 1} />
      <Tr label="Loss to lease on units not yet turned" cells={wait.map(usd)} />
      <Tr label="Rent lost while empty" cells={empty.map(usd)} />
      <Tr kind="total" label="Total rent lost" cells={wait.map((v, i) => usd(v + empty[i]))} />
      <Tr label="Rent gained on finished units" cells={gain.map(usd)} />
      <Tr kind="total" label="Net effect, compared with not renovating" cells={gain.map((v, i) => usd(v - old[i]))} />
    </Grid>
  );
}

function LostChart({ waiting, empty }: { waiting: number[]; empty: number[] }) {
  const pos = waiting.map(v => Math.max(0, v)), peak = Math.max(1, ...pos.map((v, i) => v + empty[i]));
  const mag = Math.pow(10, Math.floor(Math.log10(peak))), top = Math.ceil(peak / mag * 2) / 2 * mag;
  const W = 640, L = 54, B = 118, H = 104, step = (W - L - 6) / 20, h = (v: number) => v / top * H;
  return (
    <div className="px-3 pt-2.5 pb-1">
      <svg viewBox={`0 0 ${W} 140`} role="img" className="block h-auto w-full" aria-label={`Rent lost each quarter. Highest quarter ${usd(peak > 1 ? peak : 0)}.`}>
        {[0, 0.5, 1].map(k => <g key={k}><line x1={L} x2={W - 6} y1={B - k * H} y2={B - k * H} stroke={k ? '#e3e6ea' : '#c5c9d0'} /><text x={L - 6} y={B - k * H + 4} textAnchor="end" fontSize="11.5" fill="#5b6372">{usd(peak > 1 ? top * k : 0)}</text></g>)}
        {pos.map((v, i) => {
          const e = h(empty[i]), w = h(v), x = L + i * step + 3;
          return <g key={i}><title>{`${QUARTERS[i]}: ${usd(v)} loss to lease, ${usd(empty[i])} empty`}</title>
            {w > 0 && <rect x={x} y={B - w} width={step - 6} height={w} fill="#3c5bf6" />}{e > 0 && <rect x={x} y={B - w - e - (w > 0 ? 1.5 : 0)} width={step - 6} height={e} fill="#b8651a" />}</g>;
        })}
        {YEARS.map((y, i) => <text key={y} x={L + i * 4 * step + 3} y="135" fontSize="11.5" fill="#5b6372">{y}</text>)}
      </svg>
    </div>
  );
}
