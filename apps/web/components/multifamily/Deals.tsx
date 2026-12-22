'use client';

/* Every multifamily deal: photo cards, or a list. */

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { computeMf, mfId, mfReady, MF_TARGETS, type MfDeal, type MfResult, type MfTargets } from '@reit/core';
import { useAuth } from '@/components/auth';
import { Icon } from '@/components/Icon';
import { toast } from '@/components/toast';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { fetchTargets, loadDeals, loadDrafts, loadTargets, photoUrls, pushDeal, removeDeal, removePhoto, savePhoto, storeDeal, storeDraft, syncDeals } from '@/lib/mfstore';
import { Btn, Pills, count, usd } from './parts';
import { INK, MODE_NAMES, TARGET_NAMES, addressText, allKeys, shown, verdict } from './results';

interface Item { deal: MfDeal; r: MfResult; saved: boolean; edited: boolean }
type View = 'gallery' | 'list';
const VIEW_KEY = 'mfView.v1';

/** Saved deals, showing unsaved edits where there are some, newest first. */
function read(): Item[] {
  const drafts = loadDrafts(), saved = loadDeals(), ids = new Set(saved.map(d => d.id));
  const all = [...saved.map(d => ({ deal: drafts[d.id]?.deal ?? d, saved: true, edited: !!drafts[d.id] })),
    ...Object.values(drafts).filter(x => !ids.has(x.deal.id)).map(x => ({ deal: x.deal, saved: false, edited: true }))];
  return all.map(x => ({ ...x, r: computeMf(x.deal) })).sort((a, b) => (b.saved ? b.deal.savedAt ?? '' : '9').localeCompare(a.saved ? a.deal.savedAt ?? '' : '9'));
}
const nameOf = (d: MfDeal) => d.name.trim() || d.addresses[0]?.split(',')[0] || 'Untitled deal';
const when = (x: Item) => !x.saved ? 'Not saved yet' : x.edited ? 'Unsaved changes' : x.deal.savedAt ? new Date(x.deal.savedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
const linkTo = (x: Item) => `/multifamily?deal=${x.deal.id}`;

export function Deals() {
  const { user } = useAuth(), router = useRouter();
  const [items, setItems] = useState<Item[] | null>(null);
  const [targets, setTargets] = useState<MfTargets>(MF_TARGETS);
  const [view, setView] = useState<View>('gallery');
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [ask, setAsk] = useState<Item | null>(null);
  const [offline, setOffline] = useState(false);
  const refresh = () => setItems(read());

  useEffect(() => {
    refresh(); setTargets(loadTargets());
    try { if (localStorage.getItem(VIEW_KEY) === 'list') setView('list'); } catch { }
  }, []);
  useEffect(() => {
    if (!user) return;
    syncDeals(user.id).then(() => { setOffline(false); refresh(); }).catch(() => setOffline(true));
    fetchTargets().then(t => { if (t) setTargets(t); });
  }, [user]);

  const photos = useMemo(() => (items ?? []).flatMap(x => x.deal.photo ?? []).join('\n'), [items]);
  useEffect(() => {
    if (!photos) return;
    let live = true;
    photoUrls(photos.split('\n')).then(u => { if (live) setUrls(u); }).catch(() => { });
    return () => { live = false; };
  }, [photos, user]);

  const pick = (v: View) => { setView(v); try { localStorage.setItem(VIEW_KEY, v); } catch { } };

  async function setPhoto(x: Item, file: File) {
    try {
      const old = x.deal.photo, photo = await savePhoto(file, x.deal.id, user?.id);
      const draft = loadDrafts()[x.deal.id], saved = loadDeals().find(d => d.id === x.deal.id);
      let base = draft?.base ?? null;
      if (saved) {
        const next: MfDeal = { ...saved, photo, savedAt: new Date().toISOString(), savedBy: 'you' };
        if (user && await pushDeal(user.id, next, saved.savedAt ?? null)) {
          await removePhoto(photo);
          await syncDeals(user.id); refresh();
          toast('This deal just changed somewhere else. Try the photo again.');
          return;
        }
        storeDeal(next);
        if (base === saved.savedAt) base = next.savedAt!;
      }
      if (draft) storeDraft(x.deal.id, { deal: { ...draft.deal, photo }, base });
      refresh(); toast('Photo saved');
      if (old) removePhoto(old).catch(() => { });
    } catch { toast('That photo couldn’t be saved. Try a JPEG or PNG.'); }
  }
  async function remove(x: Item) {
    setAsk(null);
    try { await removeDeal(x.deal, !!user); toast('Deal deleted'); }
    catch { toast('Couldn’t reach your account, so the deal may come back. Try deleting it again when you’re online.'); }
    refresh();
  }

  if (!items) return null;
  const result = (x: Item, k: typeof allKeys[number]) => { const ready = mfReady(x.r); return { text: ready ? shown(x.r, k) : '–', ink: INK[verdict(x.r, targets, k, ready).tone] }; };
  const del = (x: Item) => (
    <button type="button" aria-haspopup="dialog" aria-label={`Delete ${nameOf(x.deal)}`} onClick={() => setAsk(x)}
      className="relative z-10 inline-flex h-8 items-center gap-1 rounded-md px-2 text-[0.8125rem] font-semibold text-muted-foreground hover:bg-destructive-soft hover:text-destructive-deep"><Icon name="delete" size={16} />Delete</button>
  );
  const chat = (
    <section className="flex flex-col justify-center gap-2 rounded-[10px] border-2 border-dashed border-primary/30 p-6">
      <h2 className="text-lg font-extrabold text-ink-strong">Start a deal from chat</h2>
      <p className="text-[0.9375rem] leading-normal text-[#3a4352]">Give Claude the rent roll and T12. Claude checks the totals, fills in a new deal here and sends you the link.</p>
    </section>
  );
  return (
    <div className="grid gap-[18px]">
      <div className="flex flex-wrap items-end justify-between gap-3.5">
        <div><h1 className="text-[1.75rem] font-extrabold leading-tight tracking-[-0.015em] text-ink-strong">Multifamily Underwriter</h1>
          <p className="mt-0.5 text-[0.9375rem] text-muted-foreground">Every deal you have underwritten, newest first.</p></div>
        <div className="flex flex-wrap items-center gap-3">
          <Pills label="View" value={view} onChange={pick} options={[{ v: 'gallery', label: 'Gallery', icon: 'grid_view' }, { v: 'list', label: 'List', icon: 'view_list' }]} />
          <Btn primary icon="add" onClick={() => router.push(`/multifamily?deal=${mfId()}&new=1`)}>New deal</Btn>
        </div>
      </div>
      {offline && <p role="status" className="rounded-md bg-warning-soft px-3 py-2 text-sm font-semibold text-warning-deep">Couldn’t reach your account. These are the deals saved on this device.</p>}

      {view === 'gallery' ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-[18px]">
          {items.map(x => {
            const d = x.deal, name = nameOf(d), src = d.photo && urls[d.photo];
            return (
              <article key={d.id} className="relative flex flex-col overflow-hidden rounded-[10px] bg-card shadow-tight transition-shadow hover:shadow-fluffy">
                <div className="relative grid h-[196px] place-items-center bg-[#e6eaf0] text-[#8490a3]">
                  {src ? <img src={src} alt={`Photo of ${name}`} className="absolute inset-0 size-full object-cover" /> : <Icon name="apartment" size={56} />}
                  <PhotoButton name={name} has={!!d.photo} onFile={f => setPhoto(x, f)} />
                </div>
                <div className="flex flex-1 flex-col gap-2.5 px-4 pt-3.5 pb-3">
                  <div><h2 className="text-[1.1875rem] font-extrabold leading-tight text-ink-strong">
                    <Link href={linkTo(x)} className="text-inherit no-underline after:absolute after:inset-0 hover:no-underline focus-visible:outline-none focus-visible:after:rounded-[10px] focus-visible:after:outline-3 focus-visible:after:-outline-offset-3 focus-visible:after:outline-primary">{name}</Link></h2>
                    <p className="text-sm text-muted-foreground">{addressText(d) || 'No address yet'}</p></div>
                  <div className="mt-auto flex items-baseline justify-between gap-2.5"><b className="text-[1.375rem] font-extrabold tabular-nums text-ink-strong">{d.price ? usd(d.price) : 'No price yet'}</b>
                    <span className="text-sm text-muted-foreground">{count(x.r.units)} units, {d.mode === 'jv' ? 'JV' : d.mode}</span></div>
                  <dl className="grid grid-cols-3 gap-2 border-t border-line pt-2.5">
                    {allKeys.map(k => { const v = result(x, k); return <div key={k}><dt className="text-xs text-muted-foreground">{TARGET_NAMES[k]}</dt><dd className={cn('font-bold tabular-nums', v.ink)}>{v.text}</dd></div>; })}
                  </dl>
                  <div className="-mr-2 flex items-center justify-between text-[0.8125rem] text-muted-foreground"><span>{x.saved && !x.edited ? `Changed ${when(x)}` : when(x)}</span>{del(x)}</div>
                </div>
              </article>
            );
          })}
          {chat}
        </div>
      ) : <>
        <section className="overflow-x-auto rounded-lg bg-card shadow-tight">
          <table aria-label="Multifamily deals" className="w-full min-w-[1040px] border-collapse text-[0.9375rem] tabular-nums">
            <thead><tr className="border-b border-line-strong text-right text-[0.8125rem] text-[#3a4352]">{['Deal', 'Units', 'Funding', 'LOI price', 'Debt coverage', 'Cash-on-cash', 'IRR', 'Last changed'].map((h, i) => <th key={h} scope="col" className={cn('px-3 py-2 font-bold', !i && 'text-left')}>{h}</th>)}<th><span className="sr-only">Delete</span></th></tr></thead>
            <tbody>{items.map(x => {
              const d = x.deal, src = d.photo && urls[d.photo];
              return (
                <tr key={d.id} className="border-b border-line text-right last:border-0 even:bg-page/45">
                  <th scope="row" className="px-3 py-2 text-left font-normal"><span className="flex items-center gap-3">
                    <span className="relative grid h-11 w-16 shrink-0 place-items-center overflow-hidden rounded-md bg-[#e6eaf0] text-[#8490a3]">{src ? <img src={src} alt="" className="absolute inset-0 size-full object-cover" /> : <Icon name="apartment" size={22} />}</span>
                    <span><Link href={linkTo(x)} className="font-bold text-ink-strong">{nameOf(d)}</Link><span className="block text-[0.8125rem] text-muted-foreground">{addressText(d) || 'No address yet'}</span></span></span></th>
                  <td className="px-3">{count(x.r.units)}</td><td className="px-3">{MODE_NAMES[d.mode]}</td><td className="px-3 font-bold text-ink-strong">{d.price ? usd(d.price) : '–'}</td>
                  {allKeys.map(k => { const v = result(x, k); return <td key={k} className={cn('px-3 font-bold', v.ink)}>{v.text}</td>; })}
                  <td className="px-3 whitespace-nowrap">{when(x)}</td><td className="px-2">{del(x)}</td>
                </tr>
              );
            })}</tbody>
          </table>
          {!items.length && <p className="p-5 text-muted-foreground">No deals yet. Press New deal to start one.</p>}
        </section>
        {chat}
      </>}

      <Dialog open={!!ask} onOpenChange={o => { if (!o) setAsk(null); }}>
        <DialogContent className="max-w-[440px]">
          {ask && <><DialogHeader><DialogTitle>Delete {nameOf(ask.deal)}?</DialogTitle><DialogDescription>This removes its rent roll, T12, notes and photo. You can’t undo it.</DialogDescription></DialogHeader>
            <div className="flex justify-end gap-2.5"><Btn onClick={() => setAsk(null)}>Keep deal</Btn><Btn danger onClick={() => remove(ask)}>Delete deal</Btn></div></>}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PhotoButton({ name, has, onFile }: { name: string; has: boolean; onFile: (f: File) => void }) {
  return (
    <label className="absolute right-3 bottom-3 z-10 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-card px-3 text-[0.8125rem] font-bold text-primary-deep shadow-tight focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary hover:bg-primary-tint">
      <Icon name="photo_camera" size={16} />{has ? 'Change photo' : 'Add photo'}
      <input type="file" accept="image/jpeg,image/png,image/webp" aria-label={`Photo for ${name}`} className="sr-only" onChange={ev => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) onFile(f); }} />
    </label>
  );
}
