'use client';

/* One multifamily deal: header, the results strip that stays in view, and the
   tabs. Edits are kept in this browser as you type and join the saved deal,
   here and in your account, when you press Save. */

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { computeMf, defaultMfDeal, mfHasData, mfLimits, mfReady, MF_TARGETS, type MfDeal, type MfMode, type MfTargetKey, type MfTargets } from '@reit/core';
import { AddressInput } from '@/components/AddressInput';
import { useAuth } from '@/components/auth';
import { Icon } from '@/components/Icon';
import { toast } from '@/components/toast';
import { openReportWindow } from '@/components/ui';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { fetchDeal, fetchTargets, loadDeals, loadDrafts, loadTargets, pushDeal, saveTargets, storeDeal, storeDraft } from '@/lib/mfstore';
import { Btn, Card, Lnk, Num, Pills, Term, Unit, share, times, usd, useWatch, type Sheet } from './parts';
import { CHIP, TARGET_NAMES, shown, verdict } from './results';
import { UnderwritingTab } from './UnderwritingTab';
import { RentRollTab } from './RentRollTab';
import { T12Tab } from './T12Tab';
import { RenovationsTab } from './RenovationsTab';
import { GpLpTab, JvTab } from './SplitTabs';
import { buildMfReport } from './report';

export function Underwriter({ id, isNew }: { id: string; isNew: boolean }) {
  const { user, ready: authReady } = useAuth();
  const [deal, setDeal] = useState<MfDeal | null>(null);
  /* not in this browser, so the account has to be asked */
  const [away, setAway] = useState(false);
  const [missing, setMissing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  /* the savedAt of the version these edits started from */
  const [base, setBase] = useState<string | null>(null);
  const [newer, setNewer] = useState<MfDeal | null>(null);
  const [targets, setTargets] = useState<MfTargets>(MF_TARGETS);

  useEffect(() => {
    setTargets(loadTargets());
    const draft = loadDrafts()[id], saved = loadDeals().find(d => d.id === id);
    if (draft) { setDeal(draft.deal); setBase(draft.base); setDirty(true); }
    else if (saved) { setDeal(saved); setBase(saved.savedAt ?? null); }
    else if (isNew) setDeal({ ...defaultMfDeal(), id });
    else setAway(true);
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [id]);

  /* a link to a deal this browser has not seen yet */
  useEffect(() => {
    if (!away || !authReady) return;
    let live = true;
    (user ? fetchDeal(id) : Promise.resolve(null)).catch(() => null).then(d => {
      if (!live) return;
      if (d) { storeDeal(d); setDeal(d); setBase(d.savedAt ?? null); setAway(false); } else setMissing(true);
    });
    return () => { live = false; };
  }, [away, authReady, user, id]);

  useEffect(() => { if (user) fetchTargets().then(t => { if (t) setTargets(t); }); }, [user]);
  useEffect(() => { if (deal && dirty) storeDraft(id, { deal, base }); }, [deal, dirty, base, id]);

  const open = (d: MfDeal) => { storeDeal(d); storeDraft(id, null); setDeal(d); setBase(d.savedAt ?? null); setDirty(false); setNewer(null); };

  useWatch(() => {
    if (!deal || saving || newer) return;
    fetchDeal(id).then(d => {
      if (!d?.savedAt || (base && d.savedAt <= base)) return;
      if (dirty) setNewer(d);
      else { open(d); if (base) toast(`Updated with ${d.savedBy === 'claude' ? 'Claude’s' : 'your other device’s'} changes`); }
    }).catch(() => { /* offline: the check on Save still runs */ });
  }, !!user && !!deal);

  async function save() {
    if (!deal || saving) return;
    const next: MfDeal = { ...deal, name: deal.name.trim() || deal.addresses[0]?.split(',')[0]?.trim() || 'Untitled deal', savedAt: new Date().toISOString(), savedBy: 'you' };
    setSaving(true);
    let msg = 'Deal saved';
    if (user) {
      try {
        const theirs = await pushDeal(user.id, next, base);
        if (theirs) { setNewer(theirs); setSaving(false); return; }
      } catch { msg = 'Saved on this device. It will reach your account next time you’re online.'; }
    }
    storeDeal(next);
    /* anything typed while saving stays an unsaved edit */
    setDeal(now => {
      const same = now === deal;
      setDirty(!same);
      if (same) storeDraft(id, null);
      return same ? next : now;
    });
    setBase(next.savedAt!); setSaving(false); toast(msg);
    if (isNew) window.history.replaceState(null, '', `${window.location.pathname}?deal=${id}`);
  }

  if (missing) return (
    <div className="max-w-xl rounded-lg bg-card p-6 shadow-tight">
      <h1 className="text-xl font-extrabold text-ink-strong">That deal isn’t here</h1>
      <p className="mt-1 text-muted-foreground">It may have been deleted, or saved under another account.</p>
      <Link href="/multifamily" className="mt-3 inline-block font-bold text-primary-deep">See all multifamily deals</Link>
    </div>
  );
  if (!deal) return null;
  return <Editor d={deal} t={targets} dirty={dirty} saving={saving} newer={newer} onSave={save}
    up={fn => { setDeal(d => d && fn(d)); setDirty(true); }}
    onTargets={t => { setTargets(t); saveTargets(t, user?.id).catch(() => { /* kept in this browser */ }); }}
    onKeep={() => { setBase(newer!.savedAt ?? null); setNewer(null); }} onOpenNewer={() => open(newer!)} />;
}

const TABS = [['underwriting', 'Underwriting'], ['rentroll', 'Rent roll'], ['t12', 'T12'], ['renovations', 'Renovations'], ['split', ''], ['notes', 'Notes']] as const;
type Tab = typeof TABS[number][0];

function Editor({ d, t, dirty, saving, newer, onSave, up, onTargets, onKeep, onOpenNewer }: {
  d: MfDeal; t: MfTargets; dirty: boolean; saving: boolean; newer: MfDeal | null;
  onSave: () => void; up: Sheet['up']; onTargets: (t: MfTargets) => void; onKeep: () => void; onOpenNewer: () => void;
}) {
  const [tab, setTab] = useState<Tab>('underwriting');
  const [editTargets, setEditTargets] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const r = useMemo(() => computeMf(d), [d]), ready = mfReady(r), data = mfHasData(r);
  const lim = useMemo(() => data ? mfLimits(d, t) : { by: { dscr: 0, coc: 0, irr: 0 }, most: null, limitedBy: null }, [d, t, data]);
  const go = (k: string) => { setTab(k as Tab); top.current?.scrollIntoView({ block: 'start' }); };
  const x: Sheet = { d, r, t, lim, ready, up, go, set: (k, v) => up(q => ({ ...q, [k]: v })) };
  const now: Tab = tab === 'split' && d.mode === 'solo' ? 'underwriting' : tab;
  const band = '-mx-4 px-4 min-[900px]:-mx-5 min-[900px]:px-5';
  const pdf = () => openReportWindow(buildMfReport(d, r, t, ready), '', () => toast('Allow pop-ups to open the PDF summary'));

  return (
    <div className="grid min-w-0 gap-3">
      <div className={cn('-mt-4 bg-card pt-3 pb-2.5 min-[900px]:-mt-[18px]', band)}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
          <div className="flex min-w-0 flex-[1_1_320px] items-center gap-1.5">
            <Link href="/multifamily" aria-label="All multifamily deals" title="All multifamily deals" className="-ml-1.5 grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-page hover:text-ink-strong"><Icon name="arrow_back" size={22} /></Link>
            <input aria-label="Property name" placeholder="Property name" value={d.name} onChange={ev => x.set('name', ev.target.value)} autoComplete="off"
              className="w-full min-w-0 truncate rounded-md border border-transparent px-1.5 py-0.5 text-[1.625rem] font-extrabold leading-tight tracking-[-0.015em] text-ink-strong outline-none placeholder:font-semibold placeholder:text-muted-foreground hover:border-line focus:border-primary focus:ring-1 focus:ring-primary max-[640px]:text-[1.375rem]" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Pills label="Who funds the deal" value={d.mode} onChange={(m: MfMode) => x.set('mode', m)} options={[{ v: 'solo', label: 'Solo' }, { v: 'jv', label: 'JV' }, { v: 'syndication', label: 'Syndication' }]} />
            <Btn icon="tune" pop onClick={() => setEditTargets(true)}>Targets</Btn>
            <Btn icon="picture_as_pdf" onClick={pdf}>PDF</Btn>
            <Btn primary icon="save" disabled={saving || (!dirty && !!d.savedAt)} onClick={onSave}>{saving ? 'Saving' : dirty || !d.savedAt ? 'Save deal' : 'Saved'}</Btn>
          </div>
        </div>
        <Addresses list={d.addresses} onChange={v => x.set('addresses', v)} />
      </div>

      <div ref={top} className={cn('z-20 -mt-3 grid grid-cols-2 gap-x-5 gap-y-2.5 border-y border-line bg-card py-2 min-[700px]:grid-cols-4 min-[1200px]:sticky min-[1200px]:top-0 min-[1200px]:grid-cols-[auto_repeat(6,minmax(0,1fr))]', band)}>
        <div>
          <label htmlFor="mf-price" className={OVER}>Your LOI price</label>
          <Num id="mf-price" label="Your LOI price" money placeholder="$0" value={d.price} onChange={n => x.set('price', Math.max(0, n ?? 0))} className="h-8 w-full max-w-40 text-left text-[1.3125rem] font-extrabold max-[900px]:h-10" />
          <div className={UNDER}>{r.price > 0 && r.t12.egi > 0 ? `${share(r.goingInCap, 2)} cap on T12` : 'Type a price to test'}</div>
        </div>
        <Cell label="Most you can pay" value={lim.most ? usd(lim.most) : '–'}>
          {!data ? 'Needs rents and a T12' : lim.most == null ? 'No required target' : !lim.most ? `No price meets ${TARGET_NAMES[lim.limitedBy!].toLowerCase()}` : <>
            Limit: {lim.limitedBy === 'irr' ? 'IRR' : TARGET_NAMES[lim.limitedBy!].toLowerCase()} {d.price !== lim.most && <Lnk onClick={() => x.set('price', lim.most!)}>Use this</Lnk>}</>}
        </Cell>
        {(['dscr', 'coc', 'irr'] as const).map(k => {
          const v = verdict(r, t, k, ready);
          return <Cell key={k} label={<>{TARGET_NAMES[k]}{k === 'irr' && <Term k="irr" math={ready && d.mode !== 'solo' && `Whole deal, before the split: ${share(r.deal.irr)}`} />}</>} value={ready ? shown(r, k) : '–'}>
            <span className={cn('rounded-full px-2 py-px font-bold', CHIP[v.tone])}>{v.text}</span>{k === 'dscr' && ready && r.t12.egi > 0 && isFinite(r.t12Dscr) && <> <span className="whitespace-nowrap">{r.t12Dscr.toFixed(2)} on T12</span></>}
          </Cell>;
        })}
        <Cell label={<>Equity multiple<Term k="multiple" math={ready && d.mode !== 'solo' && `Whole deal, before the split: ${times(r.deal.multiple)}`} /></>} value={ready ? times(r.multiple) : '–'}>{d.mode === 'syndication' ? 'to LPs' : d.mode === 'jv' ? 'lower of the two sides' : 'to you'}</Cell>
        <Cell label="Net sale proceeds" value={ready ? usd(r.netSale) : '–'}>end of Year 5</Cell>
      </div>

      <div role="tablist" aria-label="Sections" className={cn('-mt-1 flex gap-6 overflow-x-auto border-b border-line-strong', band)}>
        {TABS.filter(([k]) => k !== 'split' || d.mode !== 'solo').map(([k, name]) => (
          <button key={k} type="button" role="tab" aria-selected={now === k} onClick={() => setTab(k)}
            className={cn('-mb-px h-9 shrink-0 border-b-[3px] text-[0.9375rem] font-bold outline-none focus-visible:ring-2 focus-visible:ring-ring/50 max-[900px]:h-11', now === k ? 'border-primary text-primary-deep' : 'border-transparent text-muted-foreground hover:text-ink-strong')}>
            {k === 'split' ? d.mode === 'jv' ? 'JV split' : 'GP/LP split' : name}</button>
        ))}
      </div>

      {newer && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5 rounded-lg border border-[#f0c795] bg-warning-soft px-4 py-3 text-[0.9375rem] text-warning-deep">
          <span><b className="block text-ink-strong">This deal changed while you had it open</b>
            {newer.savedBy === 'claude' ? 'Claude' : 'Another device'} saved a newer version{newer.savedAt ? ` at ${new Date(newer.savedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}. Your unsaved changes are still here.</span>
          <span className="flex flex-wrap gap-2.5"><Btn onClick={onKeep}>Keep mine</Btn><Btn primary onClick={onOpenNewer}>Open the newer version</Btn></span>
        </div>
      )}

      <div role="tabpanel" className="min-w-0">
        {now === 'underwriting' ? <UnderwritingTab {...x} /> : now === 'rentroll' ? <RentRollTab {...x} /> : now === 't12' ? <T12Tab {...x} />
          : now === 'renovations' ? <RenovationsTab {...x} /> : now === 'split' ? d.mode === 'jv' ? <JvTab {...x} /> : <GpLpTab {...x} /> : (
            <Card title="Deal notes" right="Saved with the deal. Not in the PDF.">
              <textarea aria-label="Deal notes" value={d.notes} onChange={ev => x.set('notes', ev.target.value)} placeholder="Seller situation, broker comments, questions to ask, things to check on the tour."
                className="block min-h-[420px] w-full resize-y bg-transparent p-4 text-[0.9375rem] leading-relaxed text-ink-strong outline-none placeholder:text-muted-foreground" />
            </Card>
          )}
      </div>
      <p className="text-[0.8125rem] text-muted-foreground">Results are estimates for screening, not offers.</p>

      <Dialog open={editTargets} onOpenChange={setEditTargets}>
        <DialogContent className="max-w-[540px]"><Targets t={t} onChange={onTargets} onDone={() => setEditTargets(false)} /></DialogContent>
      </Dialog>
    </div>
  );
}

const OVER = 'flex h-4 items-center [&_button]:translate-y-0 text-[0.6875rem] font-bold uppercase tracking-[0.08em] text-muted-foreground';
const UNDER = 'mt-0.5 text-[0.8125rem] leading-snug text-muted-foreground';
const Cell = ({ label, value, children }: { label: React.ReactNode; value: string; children: React.ReactNode }) => (
  <div className="min-w-0"><div className={OVER}>{label}</div><div className="text-[1.375rem] font-extrabold leading-8 tabular-nums text-ink-strong max-[900px]:leading-10">{value}</div><div className={UNDER}>{children}</div></div>
);

function Addresses({ list, onChange }: { list: string[]; onChange: (v: string[]) => void }) {
  const all = list.length ? list : [''];
  const put = (i: number, v: string) => onChange(all.map((a, j) => j === i ? v : a));
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-2 min-[640px]:pl-8">
      {all.map((a, i) => {
        const q = encodeURIComponent(a.trim()), what = all.length > 1 ? `Property address ${i + 1}` : 'Property address';
        return (
          <div key={i} className="flex h-8 min-w-0 items-center rounded-full bg-page pr-1 pl-2.5 text-[0.8125rem] focus-within:ring-2 focus-within:ring-primary max-[900px]:h-10">
            <Icon name="place" size={16} className="shrink-0 text-muted-foreground" />
            <AddressInput label={what} value={a} onChange={v => put(i, v)} placeholder="Property address" className="field-sizing-content w-auto min-w-44 max-w-[min(26rem,52vw)] truncate bg-transparent px-1.5 py-1 font-semibold text-ink-strong outline-none placeholder:font-normal placeholder:text-muted-foreground" />
            {q && <a href={`https://www.google.com/maps/search/?api=1&query=${q}`} target="_blank" rel="noopener noreferrer" className="shrink-0 px-1.5 font-semibold text-primary-deep">Google Maps</a>}
            {(q || all.length > 1) && (
              <Popover>
                <PopoverTrigger aria-label={`More for ${a || what}`} className="grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-line hover:text-ink-strong max-[900px]:size-8"><Icon name="more_horiz" size={18} /></PopoverTrigger>
                <PopoverContent align="end" className="w-48 gap-0 p-1.5 text-sm">
                  {q && <><a className={ITEM} href={`https://www.zillow.com/homes/${q}_rb/`} target="_blank" rel="noopener noreferrer">Open in Zillow</a>
                    <a className={ITEM} href={`https://www.realtor.com/search?query=${q}`} target="_blank" rel="noopener noreferrer">Open in Realtor</a></>}
                  <button type="button" className={ITEM} onClick={() => onChange(all.filter((_, j) => j !== i))}>Remove address</button>
                </PopoverContent>
              </Popover>
            )}
          </div>
        );
      })}
      {all.every(a => a.trim()) && <Lnk onClick={() => onChange([...all, ''])}>Add address</Lnk>}
    </div>
  );
}
const ITEM = 'block w-full rounded-md px-2.5 py-2 text-left font-semibold text-ink-strong no-underline hover:bg-primary-tint hover:no-underline';

function Targets({ t, onChange, onDone }: { t: MfTargets; onChange: (t: MfTargets) => void; onDone: () => void }) {
  const row = (k: MfTargetKey, unit: string, sub: string) => (
    <div className="flex flex-wrap items-center gap-3 border-b border-line/70 py-2.5">
      <div className="flex-[1_1_170px]"><div className="font-bold text-ink-strong">{TARGET_NAMES[k]}</div><div className="text-[0.8125rem] text-muted-foreground">{sub}</div></div>
      <div className="flex items-center gap-1.5"><Num label={`${TARGET_NAMES[k]} target`} className="w-14" value={t[k].value} onChange={n => onChange({ ...t, [k]: { ...t[k], value: n ?? 0 } })} /><Unit>{unit}</Unit></div>
      <Pills label={`${TARGET_NAMES[k]} is`} value={t[k].required ? 'required' : 'guide'} onChange={v => onChange({ ...t, [k]: { ...t[k], required: v === 'required' } })} options={[{ v: 'required', label: 'Required' }, { v: 'guide', label: 'Guide' }]} />
    </div>
  );
  return (
    <>
      <DialogHeader><DialogTitle>Targets</DialogTitle>
        <DialogDescription>These apply to every multifamily deal. A required target limits the most you can pay. A guide only shows a note.</DialogDescription></DialogHeader>
      <div>
        {row('dscr', '×', 'Lowest year')}{row('coc', '%', 'Year 1')}
        {row('irr', '%', 'LPs in a syndication, the lower of you and your partner in a JV, or you when solo')}
      </div>
      <div className="flex justify-end"><Btn primary onClick={onDone}>Done</Btn></div>
    </>
  );
}
