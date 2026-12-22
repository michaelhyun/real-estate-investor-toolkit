'use client';

/* Building blocks for the Multifamily Underwriter. It shows far more figures
   than the other tools, so its rows are spreadsheet-height and its sections
   share one row style: label, input, unit, amount. */

import { useEffect, useRef, useState } from 'react';
import type { MfAmount, MfDeal, MfLimits, MfResult, MfTargets } from '@reit/core';
import { cn } from '@/lib/utils';
import { Icon } from '@/components/Icon';
import { InfoTip } from '@/components/calc';

/* ---------- what every tab receives ---------- */
export interface Sheet {
  d: MfDeal; r: MfResult; t: MfTargets; lim: MfLimits;
  /** rents and expenses are in, so the results mean something */
  ready: boolean;
  set: <K extends keyof MfDeal>(k: K, v: MfDeal[K]) => void;
  up: (fn: (d: MfDeal) => MfDeal) => void;
  go: (tab: string) => void;
}

/* ---------- figures ---------- */
export const usd = (x: number): string => {
  const n = Math.round(x);
  return isFinite(n) ? (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US') : 'None';
};
export const usd2 = (x: number): string => isFinite(x) ? (x < 0 ? '-$' : '$') + Math.abs(x).toFixed(2) : 'None';
export const share = (x: number, d = 1): string => isFinite(x) ? (x * 100).toFixed(d) + '%' : 'None';
export const count = (x: number): string => Math.round(x).toLocaleString('en-US');
export const times = (x: number): string => isFinite(x) ? x.toFixed(2) + '×' : 'None';
export const sum = (a: number[]): number => a.reduce((x, y) => x + y, 0);
const read = (s: string): number => parseFloat(s.replace(/[^0-9.\-]/g, ''));

/* ---------- Num: a compact number box ----------
   Free typing while focused, tidied on blur. An emptied box reports null, so a
   value that follows the T12 or rent roll can go back to following it. */
const BOX = 'h-6 min-w-0 rounded-[4px] border border-input bg-card px-1.5 text-[0.8125rem] font-semibold text-ink-strong outline-none transition-colors focus:border-primary focus:ring-1 focus:ring-primary max-[900px]:h-8 placeholder:font-normal placeholder:text-muted-foreground';
export function Num({
  value, onChange, money = false, grouped = false, label, className, placeholder, id,
}: {
  value: number; onChange: (n: number | null) => void; money?: boolean;
  /** thousands separators without a dollar sign */
  grouped?: boolean;
  label: string; className?: string; placeholder?: string; id?: string;
}) {
  const [text, setText] = useState<string | null>(null);
  const shown = money ? usd(value) : grouped ? count(value) : String(+value.toFixed(4));
  return (
    <input id={id} aria-label={label} inputMode="decimal" autoComplete="off" placeholder={placeholder}
      className={cn(BOX, 'w-full text-right tabular-nums', className)}
      value={text ?? (placeholder != null && !value ? '' : shown)}
      onFocus={ev => { setText(value ? String(+value.toFixed(4)) : ''); const el = ev.currentTarget; requestAnimationFrame(() => el.select()); }}
      onChange={ev => { setText(ev.target.value); const n = read(ev.target.value); if (isFinite(n)) onChange(n); else if (!ev.target.value.trim()) onChange(null); }}
      onKeyDown={ev => { if (ev.key === 'Enter') ev.currentTarget.blur(); }}
      onBlur={() => setText(null)} />
  );
}
export function Text({ value, onChange, label, className, placeholder }: { value: string; onChange: (v: string) => void; label: string; className?: string; placeholder?: string }) {
  return <input aria-label={label} value={value} placeholder={placeholder} autoComplete="off" onChange={ev => onChange(ev.target.value)} className={cn(BOX, className)} />;
}
export function Pick({ value, onChange, label, className, children }: { value: string; onChange: (v: string) => void; label: string; className?: string; children: React.ReactNode }) {
  return <select aria-label={label} value={value} onChange={ev => onChange(ev.target.value)} className={cn(BOX, 'pr-1', className)}>{children}</select>;
}

/* ---------- units beside a box ---------- */
export const Unit = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <span className={cn('grid h-6 w-9 shrink-0 place-items-center rounded-[4px] border border-input bg-page text-xs font-semibold text-muted-foreground max-[900px]:h-8', className)}>{children}</span>
);
export function UnitSwitch({ value, onChange, label }: { value: '%' | '$'; onChange: (u: '%' | '$') => void; label: string }) {
  return (
    <span role="group" aria-label={`${label} entered as`} className="flex h-6 w-9 shrink-0 overflow-hidden rounded-[4px] border border-input bg-card max-[900px]:h-8">
      {(['%', '$'] as const).map(u => (
        <button key={u} type="button" aria-label={u === '%' ? 'Percent' : 'Dollars'} aria-pressed={value === u} onClick={() => onChange(u)}
          className={cn('flex-1 text-xs font-semibold text-muted-foreground', value === u ? 'bg-primary-soft text-primary-deep' : 'hover:bg-page')}>{u}</button>
      ))}
    </span>
  );
}
/** The same amount in the other unit, so flipping the switch moves nothing. */
export function toUnit(a: MfAmount, u: '%' | '$', base: number): MfAmount {
  if (a.u === u) return a;
  if (!(base > 0)) return { v: 0, u };
  return { u, v: u === '$' ? Math.round(base * a.v / 100) : Math.round(a.v / base * 10000) / 100 };
}

/* ---------- Card: a titled section ---------- */
export function Card({ title, right, children, className }: { title: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('min-w-0 overflow-hidden rounded-lg bg-card shadow-tight', className)}>
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line/70 px-3 py-0.5">
        <Over>{title}</Over>
        {right != null && <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-muted-foreground">{right}</div>}
      </div>
      {children}
    </section>
  );
}
export const Over = ({ children, className }: { children: React.ReactNode; className?: string }) =>
  <h2 className={cn('text-xs font-bold uppercase tracking-[0.08em] text-muted-foreground', className)}>{children}</h2>;
export const Foot = ({ children, className }: { children: React.ReactNode; className?: string }) =>
  <p className={cn('px-3 pt-1.5 pb-2 text-[0.8125rem] leading-snug text-muted-foreground', className)}>{children}</p>;

/* ---------- rows of an input section ---------- */
export const Rows = ({ children }: { children: React.ReactNode }) => <div className="pb-0.5 text-[0.8125rem]">{children}</div>;
const ROW = 'grid min-h-[25px] grid-cols-[minmax(0,1fr)_72px_36px_72px] items-center gap-x-1 border-b border-line/60 px-3 leading-tight text-[#3a4352] odd:bg-page/45 max-[900px]:min-h-10 max-[900px]:grid-cols-[minmax(0,1fr)_96px_36px_84px]';
export function Row({ label, children, unit, amount }: { label: React.ReactNode; children?: React.ReactNode; unit?: React.ReactNode; amount?: React.ReactNode }) {
  return (
    <div className={ROW}>
      <span className="py-0.5">{label}</span>
      {children ?? <span />}
      {unit ?? <span />}
      <span className="text-right font-semibold tabular-nums text-ink-strong">{amount}</span>
    </div>
  );
}
/** A plain number with a fixed unit. */
export function NumRow({ label, name, value, onChange, unit, money, grouped, amount }: {
  label: React.ReactNode; name?: string; value: number; onChange: (n: number) => void; unit: string; money?: boolean; grouped?: boolean; amount?: React.ReactNode;
}) {
  return (
    <Row label={label} unit={<Unit>{unit}</Unit>} amount={amount}>
      <Num label={name ?? String(label)} value={value} onChange={n => onChange(n ?? 0)} money={money} grouped={grouped} />
    </Row>
  );
}
/** A number that can be typed as a percentage or in dollars. */
export function AmtRow({ label, value, base, onChange }: { label: string; value: MfAmount; base: number; onChange: (a: MfAmount) => void }) {
  return (
    <Row label={label} unit={<UnitSwitch label={label} value={value.u} onChange={u => onChange(toUnit(value, u, base))} />}
      amount={usd(value.u === '$' ? value.v : base * value.v / 100)}>
      <Num label={label} value={value.v} money={value.u === '$'} onChange={n => onChange({ ...value, v: n ?? 0 })} />
    </Row>
  );
}
/** A figure worked out elsewhere: how it was set, and what it comes to. */
export const Synced = ({ label, how, amount }: { label: string; how: string; amount: React.ReactNode }) => (
  <div className={ROW}><span className="py-0.5">{label}</span><span className="col-span-2 text-right text-xs text-muted-foreground">{how}</span><span className="text-right font-semibold tabular-nums text-ink-strong">{amount}</span></div>
);
/** A result and how it was reached, given all the room the row has. */
export const Result = ({ label, how, amount }: { label: string; how: string; amount: React.ReactNode }) => (
  <div className="flex min-h-[25px] items-center gap-x-3 border-b border-line/60 px-3 leading-tight text-[#3a4352] odd:bg-page/45 max-[900px]:min-h-10">
    <span className="shrink-0">{label}</span><span className="min-w-0 flex-1 text-right text-xs text-muted-foreground">{how}</span><span className="min-w-[78px] shrink-0 text-right font-semibold tabular-nums text-ink-strong">{amount}</span>
  </div>
);
export function SumRow({ label, value, tone = 'plain' }: { label: React.ReactNode; value: React.ReactNode; tone?: 'plain' | 'total' | 'light' }) {
  return (
    <div className={cn('flex min-h-[25px] items-center justify-between gap-3 border-b border-line/60 px-3 leading-tight text-ink-strong',
      tone === 'light' ? 'font-medium' : 'font-bold', tone === 'total' && 'border-y border-primary/25 bg-primary-soft')}>
      <span>{label}</span><span className="tabular-nums">{value}</span>
    </div>
  );
}
export const GroupRow = ({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) => (
  <div className="flex min-h-[30px] items-end justify-between border-b border-line/60 px-3 pb-1 text-[0.8125rem] font-bold text-muted-foreground"><h3>{children}</h3>{right}</div>
);

/* ---------- tables ---------- */
export function Grid({ label, cols, minW, head, children, first = 'left' }: {
  label: string;
  /** column widths, in percent */
  cols: number[]; minW: number; head: React.ReactNode[]; children: React.ReactNode; first?: 'left';
}) {
  return (
    <div className="overflow-x-auto">
      <table aria-label={label} className="w-full table-fixed border-collapse text-[0.8125rem] tabular-nums" style={{ minWidth: minW }}>
        <colgroup>{cols.map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
        <thead><tr>{head.map((h, i) => (
          <th key={i} scope="col" className={cn('border-b border-line-strong bg-card px-1 py-1 align-bottom text-xs font-bold leading-tight text-[#3a4352] last:pr-2.5', i || first !== 'left' ? 'text-right' : 'pl-3 text-left')}>{h}</th>
        ))}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function Tr({ label, cells, kind = 'row' }: { label: React.ReactNode; cells: React.ReactNode[]; kind?: 'row' | 'total' }) {
  const total = kind === 'total';
  return (
    <tr className={total ? 'bg-primary-soft font-bold text-ink-strong' : 'text-ink-strong even:bg-page/45'}>
      <th scope="row" className={cn('py-[2px] pr-1 pl-3 text-left leading-tight', total ? 'border-y border-primary/25 font-bold' : 'border-b border-line/60 font-medium text-[#3a4352]')}>{label}</th>
      {cells.map((c, i) => <td key={i} className={cn('h-[23px] whitespace-nowrap px-1 py-[1px] text-right last:pr-2.5', total ? 'border-y border-primary/25' : 'border-b border-line/60')}>{c}</td>)}
    </tr>
  );
}
export const TrGroup = ({ label, span }: { label: React.ReactNode; span: number }) => (
  <tr><th scope="rowgroup" colSpan={span} className="h-[23px] border-b border-line/60 bg-page px-3 text-left font-bold text-muted-foreground">{label}</th></tr>
);

/* ---------- small controls ---------- */
/** `pop` marks a link that opens a pop-up. */
export function Lnk({ children, onClick, pop = false, danger = false, className, label }: { children: React.ReactNode; onClick: () => void; pop?: boolean; danger?: boolean; className?: string; label?: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} aria-haspopup={pop ? 'dialog' : undefined}
      className={cn('inline-flex items-center gap-1 rounded-sm text-left text-[0.8125rem] font-semibold outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50', danger ? 'text-destructive-deep' : 'text-primary-deep', className)}>
      {children}{pop && <Icon name="open_in_new" size={14} />}
    </button>
  );
}
export function Btn({ children, onClick, primary = false, danger = false, icon, pop = false, disabled = false, className }: { children: React.ReactNode; onClick?: () => void; primary?: boolean; danger?: boolean; icon?: string; pop?: boolean; disabled?: boolean; className?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-haspopup={pop ? 'dialog' : undefined}
      className={cn('inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-[0.9375rem] font-bold whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50',
        danger ? 'bg-destructive-deep text-white hover:bg-destructive' : primary ? 'bg-primary text-white shadow-[0_2px_6px_rgba(60,91,246,0.35)] hover:bg-primary-hover'
          : 'bg-card text-primary-deep shadow-[inset_0_0_0_1.5px_#c9d3fd] hover:bg-primary-tint', className)}>
      {icon && <Icon name={icon} size={18} />}{children}{pop && <Icon name="open_in_new" size={14} />}
    </button>
  );
}
export function Pills<T extends string>({ options, value, onChange, label, className }: {
  options: { v: T; label: string; icon?: string }[]; value: T | null; onChange: (v: T) => void; label: string; className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn('flex rounded-full bg-line p-0.5', className)}>
      {options.map(o => (
        <button key={o.v} type="button" aria-pressed={value === o.v} onClick={() => onChange(o.v)}
          className={cn('inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full px-3.5 text-sm font-bold whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
            value === o.v ? 'bg-card text-ink-strong shadow-[0_1px_3px_rgba(14,20,31,0.18)]' : 'text-muted-foreground hover:text-ink-strong')}>
          {o.icon && <Icon name={o.icon} size={17} />}{o.label}
        </button>
      ))}
    </div>
  );
}
export function StatCard({ label, value, note, strong = false }: { label: React.ReactNode; value: React.ReactNode; note: React.ReactNode; strong?: boolean }) {
  return (
    <div className={cn('min-w-0 flex-[1_1_150px] rounded-lg px-3 py-2 shadow-tight', strong ? 'bg-primary-soft' : 'bg-card')}>
      <div className="text-[0.6875rem] font-bold uppercase tracking-[0.08em] text-muted-foreground">{label}</div>
      <div className="text-xl font-extrabold leading-tight tabular-nums text-ink-strong">{value}</div>
      <div className="text-[0.8125rem] text-muted-foreground">{note}</div>
    </div>
  );
}
export const Figure = ({ label, value, note, small = false }: { label: React.ReactNode; value: React.ReactNode; note?: React.ReactNode; small?: boolean }) => (
  <div className="min-w-0">
    <div className={cn('flex min-h-4 items-center [&_button]:translate-y-0 leading-tight text-muted-foreground', small ? 'text-xs' : 'text-[0.8125rem]')}>{label}</div>
    <div className={cn('font-extrabold leading-snug tabular-nums text-ink-strong', small ? 'text-[1.1875rem]' : 'text-[1.375rem]')}>{value}</div>
    {note != null && <div className="text-xs text-muted-foreground">{note}</div>}
  </div>
);

/** Runs a check now, on returning to the tab, and every half minute while it is in view. */
export function useWatch(check: () => void, on: boolean) {
  const ref = useRef(check); ref.current = check;
  useEffect(() => {
    if (!on) return;
    const run = () => { if (document.visibilityState === 'visible') ref.current(); };
    run();
    const timer = setInterval(run, 30000);
    document.addEventListener('visibilitychange', run);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', run); };
  }, [on]);
}

/* ---------- what the terms mean ---------- */
const TERMS = {
  tax: ['Property tax rate', 'Yearly property tax as a share of your price. Many counties raise the assessed value after a sale, so the seller’s old bill can be too low. To find the rate, multiply the local tax rate by the share of value the county taxes, or ask the county assessor.'],
  reserves: ['Replacement reserves', 'Money set aside each year for things that wear out, such as roofs, HVAC and appliances. Lenders subtract it before testing debt coverage. Fannie Mae uses $200 to $300 a unit, depending on condition. It stays out of NOI, so it does not change cap rates.'],
  cap: ['Going-in cap rate', 'The property’s income over the past 12 months, before loan payments, as a share of your price. It’s roughly what you’d earn in a year if you paid all cash. A higher rate means you pay less for each dollar of income.'],
  yield: ['Yield on cost', 'The income you expect in Year 3 as a share of everything you spend, including renovations. Compare it with the cap rate you expect to sell at. The further above it, the more value your plan adds.'],
  multiple: ['Equity multiple', 'How many times over the cash comes back. At 2.00×, every $1 invested returns $2, including the original $1. It ignores how long that takes, so read it together with IRR.'],
  irr: ['IRR (internal rate of return)', 'The yearly return on the cash invested, counting each year’s cash flow and the sale. Money that comes back sooner raises it. Much of it can depend on the sale, so try a higher reversion cap rate to test it.'],
} as const;
export function Term({ k, math }: { k: keyof typeof TERMS; math?: React.ReactNode }) {
  const [name, text] = TERMS[k];
  return <InfoTip label={`About ${name}`}><b className="block">{name}</b>{text}{math ? <span className="mt-1.5 block border-t border-line pt-1.5 font-semibold text-ink-strong">{math}</span> : null}</InfoTip>;
}

/* ---------- editing one unit type or building ---------- */
type Type = MfDeal['buildings'][number]['types'][number];
type Building = MfDeal['buildings'][number];
export const editBuilding = (id: string, fn: (b: Building) => Building) => (d: MfDeal): MfDeal =>
  ({ ...d, buildings: d.buildings.map(b => b.id === id ? fn(b) : b) });
export const editType = (id: string, fn: (t: Type) => Type) => (d: MfDeal): MfDeal =>
  ({ ...d, buildings: d.buildings.map(b => ({ ...b, types: b.types.map(t => t.id === id ? fn(t) : t) })) });
