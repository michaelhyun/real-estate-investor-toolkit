'use client';

/* Portfolio ROE Dashboard. Math lives in @reit/core; storage keys unchanged
   (portfolio.v1, reads rentalDeals.v3). Built from components/calc.

   Four headline figures, then one table that is also the leaderboard: rows
   are ranked and the top three are numbered.

   Adding or editing a property happens in a popup that is the Residential Underwriter's
   rental sheet, so cash flow and cash-on-cash come from the same itemized
   underwriting. Above the sheet sit the four things only the portfolio knows:
   date acquired, ownership share, today's value and today's loan balance. A
   new property can start from a rental deal saved in the Residential Underwriter. */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  metrics, migrate, money, money0, defaultDealState, dealFromProperty, summaryFromDeal,
  type PropertyState, type DealState,
} from '@reit/core';
import { RentalAnalyzer, normalizeDeal } from '../../components/RentalAnalyzer';
import { loadJSON, saveJSON } from '../../components/ui';
import { Panel, NumberField, Stat, Note, InfoTip } from '../../components/calc';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from '../../components/toast';
import { useAuth } from '../../components/auth';
import { dealStore, mergeDeals } from '../../lib/dealsync';
import { Icon } from '../../components/Icon';
import { cn } from '@/lib/utils';

const PKEY = 'portfolio.v1';
/* the account-side copy: one row per property, keyed by its address */
const cloud = dealStore<PropertyState>('property');
const RENTAL_DEALS_KEY = 'rentalDeals.v3';
/* Podium places are shown as a numbered badge. */
const PODIUM = 3;
/* Under this return on equity, with real equity behind it, a property is "lazy". */
const LAZY_ROE = 6, LAZY_EQUITY = 25000;
const pctf = (n: number, d = 1) => (isFinite(n) ? n.toFixed(d) : '—') + '%';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/* "2022-01-08" as "Jan 8, 2022", read as written so no time zone can shift the day */
const dateLabel = (iso: string) => {
  const [y, mo, d] = iso.split('-').map(Number);
  return y && mo && d ? `${MONTHS[mo - 1]} ${d}, ${y}` : iso;
};

type SortBy = 'roe' | 'coc' | 'cf' | 'equity';

const EMPTY: PropertyState = {
  name: '', dateAcq: '', ownPct: 100, price: 0, down: 0, other: 0,
  value: 0, loan: 0, rate: 0, pay: 0,
  income: { v: 0, unit: 'mo' }, opex: { v: 0, unit: 'mo' },
  taxes: { v: 0, unit: 'mo' }, ins: { v: 0, unit: 'mo' }, cfOverride: null,
};

export default function PortfolioPage() {
  const [props, setProps] = useState<PropertyState[]>([]);
  const [deals, setDeals] = useState<DealState[]>([]);
  const [sortBy, setSortBy] = useState<SortBy>('roe');
  const [hydrated, setHydrated] = useState(false);
  const [now, setNow] = useState(0);

  /* add / edit popup */
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);  /* index into props */
  const [m, setM] = useState<PropertyState>(EMPTY);
  /* the sheet in the popup: what it started from, and what it holds now */
  const [sheet, setSheet] = useState<{ key: number; initial: DealState }>({ key: 0, initial: defaultDealState() });
  const live = useRef<DealState>(sheet.initial);
  const [, bump] = useState(0);

  useEffect(() => {
    setProps((loadJSON<any[]>(PKEY) || []).map(migrate));
    setDeals((loadJSON<any[]>(RENTAL_DEALS_KEY) || []).map(normalizeDeal));
    setNow(Date.now());
    setHydrated(true);
  }, []);
  useEffect(() => { if (hydrated) saveJSON(PKEY, props); }, [props, hydrated]);

  /* ---------- account sync ----------
     The same rule as saved deals: once per sign-in, pull the account's
     properties and merge them with this browser's, newest save winning per
     address. After that each save and removal is mirrored up on its own. */
  const { user } = useAuth();
  const syncedFor = useRef<string | null>(null);
  useEffect(() => { if (!user) syncedFor.current = null; }, [user]);
  useEffect(() => {
    if (!hydrated || !user || syncedFor.current === user.id) return;
    syncedFor.current = user.id;
    (async () => {
      try {
        const remote = await cloud.fetch();
        const { merged, toPush } = mergeDeals(props.filter(p => p.name), remote);
        setProps(merged.map(migrate));
        if (toPush.length) await cloud.push(user.id, toPush);
      } catch {
        syncedFor.current = null;
        toast('Could not sync the portfolio. It is safe in this browser');
      }
    })();
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [hydrated, user]);

  const setField = <K extends keyof PropertyState>(k: K, v: PropertyState[K]) =>
    setM(prev => ({ ...prev, [k]: v }));

  const at = now || Date.now();
  /* the popup's returns: the sheet's figures on top of the portfolio's own */
  const mm = metrics({ ...m, ...summaryFromDeal(live.current) }, at);

  const sortKey = (p: PropertyState) => {
    const x = metrics(p, at);
    return sortBy === 'coc' ? (isFinite(x.coc) ? x.coc : -1e9)
      : sortBy === 'cf' ? x.cfShare
      : sortBy === 'equity' ? x.equityShare
      : (isFinite(x.roe) ? x.roe : -1e9);
  };
  const rows = useMemo(() => [...props].sort((a, b) => sortKey(b) - sortKey(a)).map(p => ({ p, x: metrics(p, at) })),
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
    [props, sortBy, at]);

  let tv = 0, teq = 0, tcf = 0, tinv = 0, tret = 0;
  rows.forEach(({ p, x }) => {
    tv += (p.value || 0) * x.own;
    teq += x.equityShare;
    tcf += x.cfShare;
    tinv += ((p.down || 0) + (p.other || 0)) * x.own;
    tret += (x.cfY + x.paydownY) * x.own;
  });
  const bRoe = teq > 0 ? tret / teq * 100 : NaN;
  const bCoc = tinv > 0 ? (tcf * 12) / tinv * 100 : NaN;

  const isLazy = (x: ReturnType<typeof metrics>) => isFinite(x.roe) && x.roe < LAZY_ROE && x.equityShare > LAZY_EQUITY;
  const lazy = rows.filter(r => isLazy(r.x));

  function startSheet(d: DealState) {
    live.current = d;
    setSheet(prev => ({ key: prev.key + 1, initial: d }));
  }
  function openModal(idx: number | null) {
    setEditing(idx);
    const p = idx != null ? props[idx] : { ...EMPTY };
    setM({ ...p });
    startSheet(idx != null ? dealFromProperty(p) : { ...defaultDealState(), rehab: 0, closing: 0 });
    setModalOpen(true);
  }
  function saveModal() {
    const sum = summaryFromDeal(live.current);
    if (!sum.name) { toast('Enter the property address'); return; }
    if (props.some((p, i) => i !== editing && p.name === sum.name)) { toast('That address is already in your portfolio'); return; }
    const clean: PropertyState = { ...m, ...sum, savedAt: new Date().toISOString() };
    const was = editing != null ? props[editing]?.name : null;
    if (user) {
      (async () => {
        /* the address is the key, so a changed address is a new row */
        if (was && was !== clean.name) await cloud.remove(was);
        await cloud.push(user.id, [clean]);
      })().catch(() => toast('Saved in this browser. Account sync failed'));
    }
    setProps(prev => editing != null
      ? prev.map((p, i) => i === editing ? clean : p)
      : [...prev, clean]);
    setModalOpen(false);
    toast(editing != null ? 'Property updated' : `"${clean.name}" added to your portfolio`);
    setEditing(null);
  }
  /* start a new property from a rental deal saved in the Residential Underwriter */
  function pickSavedDeal(idx: string) {
    const d = deals[+idx];
    if (!d) return;
    const r = summaryFromDeal(d);
    startSheet(d);
    /* until told otherwise: worth what was paid, and the loan not yet paid down */
    setM(prev => ({ ...prev, value: prev.value || d.prop?.list || d.price, loan: prev.loan || Math.max(0, d.price - r.down) }));
    toast('Deal loaded. Set today\'s value and loan balance, then save');
  }
  function removeProp(p: PropertyState) {
    if (!confirm(`Remove "${p.name || 'this property'}" from the portfolio?`)) return;
    setProps(prev => prev.filter(x => x !== p));
    if (user && p.name) cloud.remove(p.name).catch(() => toast('Removed in this browser. Account sync failed'));
  }

  const th = 'px-2 py-2 text-xs font-bold uppercase tracking-[0.08em] text-muted-foreground whitespace-nowrap';
  const td = 'px-2 py-2.5 text-right tabular-nums whitespace-nowrap';
  const own = 'text-sm font-semibold text-ink-strong';
  const place = 'inline-grid size-6 place-items-center rounded-full bg-primary-tint text-xs font-bold text-primary-deep';

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-[-0.015em] text-ink-strong">Portfolio</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => openModal(null)}><Icon name="add" size={18} />Add property</Button>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 min-[1100px]:grid-cols-4">
        <Stat label="Portfolio Value" value={props.length ? money0(tv) : '—'}
          note={`your share of ${props.length} propert${props.length === 1 ? 'y' : 'ies'}`} />
        <Stat label="Your Equity" value={props.length ? money0(teq) : '—'}
          note={tv > 0 ? `${Math.round(teq / tv * 100)}% of portfolio value` : 'value less loans'} />
        <Stat label="Monthly Cash Flow" value={props.length ? money(tcf) : '—'} tone={!props.length ? undefined : tcf >= 0 ? 'pos' : 'neg'}
          note="your share, after debt" />
        <Stat label="Blended ROE" value={props.length && isFinite(bRoe) ? pctf(bRoe) : '—'}
          note={isFinite(bCoc) ? `blended cash-on-cash ${pctf(bCoc)}` : 'return on equity'}
          info="Return on equity: a year of cash flow plus loan paydown, divided by the equity in the property today. It shows how hard the money tied up there is working." />
      </div>

      {lazy.length > 0 && (
        <Note tone="warn" icon="hourglass_bottom" title={`Lazy equity: ${lazy.map(r => r.p.name || 'unnamed').join(', ')}`}>
          Returning under {LAZY_ROE}% on {money0(lazy.reduce((a, r) => a + r.x.equityShare, 0))} of your equity.
          Worth modeling a cash-out refinance, a HELOC, or a 1031 exchange into a stronger deal.
        </Note>
      )}

      <Panel title="Properties" className="mt-4"
        tag={rows.length > 1 ? (
          <span className="flex items-center gap-2 font-normal">
            <label htmlFor="rank-by" className="sr-only">Rank by</label>
            <NativeSelect id="rank-by" size="sm" className="w-44" value={sortBy} onChange={ev => setSortBy(ev.target.value as SortBy)}>
              <option value="roe">Rank by ROE</option>
              <option value="coc">Rank by cash-on-cash</option>
              <option value="cf">Rank by cash flow</option>
              <option value="equity">Rank by equity</option>
            </NativeSelect>
          </span>
        ) : undefined}>
        {!rows.length ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <Icon name="home_work" size={28} className="text-muted-foreground" />
            <p className="text-[0.9375rem] text-[#3a4352]">No properties yet.</p>
            <p className="max-w-sm text-[0.8125rem] text-muted-foreground">Add one by hand{deals.length ? ', or start from a deal you saved in the Residential Underwriter' : ''}. Your portfolio is saved to your account.</p>
            <Button className="mt-1" onClick={() => openModal(null)}><Icon name="add" size={18} />Add property</Button>
          </div>
        ) : (
          <div className="-mx-4 overflow-x-auto">
            <table className="w-full min-w-[1000px] text-sm">
              <thead>
                <tr className="border-b border-line">
                  <th scope="col" className={cn(th, 'w-10 pl-4 text-left')}><span className="sr-only">Rank</span></th>
                  <th scope="col" className={cn(th, 'text-left')}>Property</th>
                  <th scope="col" className={cn(th, 'text-left')}>Acquired</th>
                  <th scope="col" className={cn(th, 'text-right')}>Value</th>
                  <th scope="col" className={cn(th, 'text-right')}>Loan</th>
                  <th scope="col" className={cn(th, 'text-right')}>Rate</th>
                  <th scope="col" className={cn(th, 'text-right')}>Equity<InfoTip>Value less the loan, times your ownership share.</InfoTip></th>
                  <th scope="col" className={cn(th, 'text-right')}>Cash flow<InfoTip>Per month, your share, after the loan payment.</InfoTip></th>
                  <th scope="col" className={cn(th, 'text-right')}>CoC<InfoTip>Cash-on-cash: a year of cash flow divided by the cash you put in (down payment plus rehab and closing).</InfoTip></th>
                  <th scope="col" className={cn(th, 'text-right')}>ROE<InfoTip>Return on equity: a year of cash flow plus loan paydown, divided by today&apos;s equity. Low ROE on a lot of equity is lazy equity.</InfoTip></th>
                  <th scope="col" className={cn(th, 'w-20 pr-4')}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ p, x }, i) => {
                  const sub: string[] = [];
                  if ((p.ownPct || 100) !== 100) sub.push(`${p.ownPct}% owned`);
                  if (isFinite(x.appr)) sub.push(`${x.appr >= 0 ? 'up' : 'down'} ${Math.abs(x.appr).toFixed(0)}% since purchase`);
                  const low = isLazy(x);
                  const edit = () => openModal(props.indexOf(p));
                  return (
                    <tr key={i} onClick={edit} className="cursor-pointer border-b border-line/60 last:border-b-0 hover:bg-muted/50">
                      <td className="py-2.5 pl-4 pr-1">{i < PODIUM && isFinite(x.roe) ? <span className={place}>{i + 1}</span> : null}</td>
                      <th scope="row" className="px-2 py-2.5 text-left font-normal">
                        <span className="block whitespace-nowrap font-bold text-ink-strong">{p.name || 'Unnamed property'}</span>
                        {sub.length > 0 && <span className="block text-[0.8125rem] text-muted-foreground">{sub.join(' · ')}</span>}
                      </th>
                      <td className="whitespace-nowrap px-2 py-2.5 text-left tabular-nums">{p.dateAcq ? dateLabel(p.dateAcq) : '—'}</td>
                      <td className={td}>{money0(p.value || 0)}</td>
                      <td className={td}>{money0(p.loan || 0)}</td>
                      <td className={td}>{p.loan > 0 && p.rate ? `${+(+p.rate).toFixed(3)}%` : '—'}</td>
                      <td className={cn(td, 'font-semibold', x.equityShare < 0 ? 'text-destructive' : 'text-ink-strong')}>{money(x.equityShare)}</td>
                      <td className={cn(td, 'font-semibold', x.cfShare >= 0 ? 'text-success' : 'text-destructive')}>{money(x.cfShare)}</td>
                      <td className={td}>{isFinite(x.coc) ? pctf(x.coc) : '—'}</td>
                      <td className={cn(td, 'font-bold', low ? 'text-warning' : 'text-ink-strong')}>
                        {isFinite(x.roe) ? pctf(x.roe) : '—'}
                      </td>
                      <td className="py-2.5 pl-1 pr-3 text-right">
                        <span className="inline-flex">
                          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${p.name || 'property'}`} title="Edit"
                            onClick={ev => { ev.stopPropagation(); edit(); }}><Icon name="edit" size={16} /></Button>
                          <Button variant="ghost" size="icon-sm" aria-label={`Remove ${p.name || 'property'}`} title="Remove"
                            className="text-muted-foreground hover:bg-destructive-soft hover:text-destructive"
                            onClick={ev => { ev.stopPropagation(); removeProp(p); }}><Icon name="close" size={16} /></Button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* ---------- add / edit property popup: the rental sheet ---------- */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="flex max-h-[92vh] w-[min(1240px,calc(100vw-2rem))] max-w-none flex-col gap-0 p-0 sm:max-w-none">
          <DialogHeader className="border-b border-line px-5 py-4">
            <DialogTitle>{editing != null ? 'Edit property' : 'Add property'}</DialogTitle>
            <DialogDescription>The same sheet as the Residential Underwriter. The portfolio&apos;s returns come from these numbers.</DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto bg-background px-5 py-4">
            <div className="mb-4 grid gap-x-5 gap-y-3 rounded-lg bg-card p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-4">
              {editing == null && deals.length > 0 && (
                <label className="flex flex-col gap-1 sm:col-span-2 lg:col-span-4">
                  <span className={own}>Start from a saved deal</span>
                  <NativeSelect className="max-w-md" value="" onChange={ev => pickSavedDeal(ev.target.value)}>
                    <option value="">Choose a rental deal from the Residential Underwriter…</option>
                    {deals.map((d, i) => <option key={i} value={i}>{d.prop?.address || d.name} · {money0(d.price)}</option>)}
                  </NativeSelect>
                </label>
              )}
              <label className="flex flex-col gap-1">
                <span className={own}>Date acquired</span>
                <Input type="date" className="h-9 tabular-nums" value={m.dateAcq} onChange={ev => setField('dateAcq', ev.target.value)} />
              </label>
              <div className="flex flex-col gap-1">
                <span className={own}>Ownership<InfoTip>Your share. Equity and cash flow on the dashboard are scaled by it.</InfoTip></span>
                <NumberField value={m.ownPct} onChange={v => setField('ownPct', v || 100)} fmt="raw" suffix="%" />
              </div>
              <div className="flex flex-col gap-1">
                <span className={own}>Market value today</span>
                <NumberField value={m.value} onChange={v => setField('value', v)} />
              </div>
              <div className="flex flex-col gap-1">
                <span className={own}>Loan balance today<InfoTip>What is still owed across every loan on the property.</InfoTip></span>
                <NumberField value={m.loan} onChange={v => setField('loan', v)} />
              </div>
            </div>

            <RentalAnalyzer key={sheet.key} embedded={{ initial: sheet.initial, onChange: d => { live.current = d; bump(n => n + 1); } }} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3">
            <p className="text-sm tabular-nums text-muted-foreground">
              Your equity <b className="text-ink-strong">{money0(mm.equityShare)}</b>
              <span className="mx-2">·</span>Return on equity <b className="text-ink-strong">{isFinite(mm.roe) ? pctf(mm.roe) : '—'}</b>
              <span className="mx-2">·</span>Cash-on-cash <b className="text-ink-strong">{isFinite(mm.coc) ? pctf(mm.coc) : '—'}</b>
            </p>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setModalOpen(false)}>Cancel</Button>
              <Button onClick={saveModal}>Save property</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
