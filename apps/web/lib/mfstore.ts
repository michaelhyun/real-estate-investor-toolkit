/* Saved multifamily deals: this browser first, mirrored to the account.

   Unlike the other tools, a deal is keyed by its own id, so two deals can share
   a name. Edits are kept as a draft until Save, and each save checks that
   nobody else (Claude, or another device) saved in between. */

import { MF_TARGETS, byId, mergeDeals, normalizeMfDeal, type MfDeal, type MfTargets, type RemoteDealRecord } from '@reit/core';
import { loadJSON, saveJSON } from '../components/ui';
import { supabase } from './supabase';

const STORE_KEY = 'mfDeals.v1';
const DRAFT_KEY = 'mfDrafts.v1';
const TARGET_KEY = 'mfTargets.v1';
const SYNCED_KEY = 'mfSynced.v1';
const TABLE = 'multifamily_deals';
const PHOTOS = 'deal-photos';

/** `base` is the savedAt of the version the edits started from. */
export interface MfDraft { deal: MfDeal; base: string | null }

/* ---------- this browser ---------- */
export const loadDeals = (): MfDeal[] => (loadJSON<unknown[]>(STORE_KEY) || []).map(normalizeMfDeal);
export const storeDeals = (deals: MfDeal[]) => saveJSON(STORE_KEY, deals);

export function loadDrafts(): Record<string, MfDraft> {
  const raw = loadJSON<Record<string, MfDraft>>(DRAFT_KEY) || {};
  return Object.fromEntries(Object.entries(raw).map(([id, d]) => [id, { deal: normalizeMfDeal(d.deal), base: d.base ?? null }]));
}
export function storeDraft(id: string, draft: MfDraft | null) {
  const all = loadJSON<Record<string, MfDraft>>(DRAFT_KEY) || {};
  if (draft) all[id] = draft; else delete all[id];
  saveJSON(DRAFT_KEY, all);
}
export function storeDeal(deal: MfDeal) {
  const deals = loadDeals(), i = deals.findIndex(d => d.id === deal.id);
  if (i >= 0) deals[i] = deal; else deals.push(deal);
  storeDeals(deals);
}

/* ---------- the account ---------- */
interface Row { id: string; name: string; data: unknown; updated_at: string }
const record = (r: Row): RemoteDealRecord<MfDeal> => ({ id: r.id, name: r.name, updated_at: r.updated_at, data: normalizeMfDeal({ ...(r.data as object), id: r.id }) });
const row = (userId: string, d: MfDeal) => ({ id: d.id, user_id: userId, name: d.name, data: d });

async function push(userId: string, deals: MfDeal[]) {
  if (!supabase || !deals.length) return;
  const { error } = await supabase.from(TABLE).upsert(deals.map(d => row(userId, d)), { onConflict: 'id' });
  if (error) throw error;
}

/* Ids known to be in the account. One of these missing from it was deleted on
   another device, so it is dropped here instead of being sent back. */
const loadSynced = (): string[] => loadJSON<string[]>(SYNCED_KEY) || [];
const markSynced = (id: string) => { const all = loadSynced(); if (!all.includes(id)) saveJSON(SYNCED_KEY, [...all, id]); };

/** Reconciles both sides. Newest save wins, and a deal never sent is kept. */
export async function syncDeals(userId: string): Promise<MfDeal[]> {
  const local = loadDeals();
  if (!supabase) return local;
  const { data, error } = await supabase.from(TABLE).select('id,name,data,updated_at');
  if (error) throw error;
  const remote = ((data ?? []) as Row[]).map(record), there = new Set(remote.map(r => r.id)), synced = new Set(loadSynced());
  const { merged, toPush } = mergeDeals(local.filter(d => there.has(d.id) || !synced.has(d.id)), remote, byId);
  storeDeals(merged);
  await push(userId, toPush);
  saveJSON(SYNCED_KEY, merged.map(d => d.id));
  return merged;
}

export async function fetchDeal(id: string): Promise<MfDeal | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from(TABLE).select('id,name,data,updated_at').eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? record(data as Row).data : null;
}

/** Saves over the version the edits started from. Returns the newer version
    instead of saving when there is one. */
export async function pushDeal(userId: string, deal: MfDeal, base: string | null): Promise<MfDeal | null> {
  if (!supabase) return null;
  if (base) {
    const { data, error } = await supabase.from(TABLE)
      .update({ name: deal.name, data: deal }).eq('id', deal.id).eq('data->>savedAt', base).select('id');
    if (error) throw error;
    if (data?.length) { markSynced(deal.id); return null; }
  }
  const theirs = await fetchDeal(deal.id);
  if (theirs && (!base || (theirs.savedAt ?? '') > base)) return theirs;
  await push(userId, [deal]);
  markSynced(deal.id);
  return null;
}

export async function removeDeal(deal: MfDeal, signedIn: boolean) {
  storeDeals(loadDeals().filter(d => d.id !== deal.id));
  storeDraft(deal.id, null);
  if (!supabase || !signedIn) return;
  const { error } = await supabase.from(TABLE).delete().eq('id', deal.id);
  if (error) throw error;
  await removePhoto(deal.photo);
}

/* ---------- photos ---------- */
const isData = (p?: string) => !!p && p.startsWith('data:');

/** Shrinks a photo to a card-sized JPEG, so it saves and loads quickly. */
async function shrink(file: File, max = 1200): Promise<Blob> {
  const img = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('no image')), 'image/jpeg', 0.82));
}
const dataUrl = (b: Blob) => new Promise<string>((ok, no) => {
  const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(b);
});

/** Returns what to keep in `deal.photo`: a private path, or the picture itself
    when there is no account to put it in. */
export async function savePhoto(file: File, dealId: string, userId?: string): Promise<string> {
  if (!supabase || !userId) return dataUrl(await shrink(file, 800));
  const path = `${userId}/${dealId}/${Date.now()}.jpg`;
  const { error } = await supabase.storage.from(PHOTOS).upload(path, await shrink(file), { contentType: 'image/jpeg' });
  if (error) throw error;
  return path;
}
export async function removePhoto(photo?: string) {
  if (supabase && photo && !isData(photo)) await supabase.storage.from(PHOTOS).remove([photo]);
}
/** Links that work for an hour, by photo path. */
export async function photoUrls(photos: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {}, paths: string[] = [];
  for (const p of photos) if (isData(p)) out[p] = p; else paths.push(p);
  if (supabase && paths.length) {
    const { data } = await supabase.storage.from(PHOTOS).createSignedUrls(paths, 3600);
    data?.forEach(x => { if (x.path && x.signedUrl) out[x.path] = x.signedUrl; });
  }
  return out;
}

/* ---------- targets ---------- */
const asTargets = (x: any): MfTargets => Object.fromEntries((['dscr', 'coc', 'irr'] as const).map(k => [k, {
  value: isFinite(x?.[k]?.value) ? Number(x[k].value) : MF_TARGETS[k].value,
  required: typeof x?.[k]?.required === 'boolean' ? x[k].required : MF_TARGETS[k].required,
}])) as unknown as MfTargets;

export const loadTargets = (): MfTargets => asTargets(loadJSON(TARGET_KEY));
export async function fetchTargets(): Promise<MfTargets | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('multifamily_settings').select('data').maybeSingle();
  if (error || !data) return null;
  const t = asTargets((data.data as any)?.targets);
  saveJSON(TARGET_KEY, t);
  return t;
}
export async function saveTargets(t: MfTargets, userId?: string) {
  saveJSON(TARGET_KEY, t);
  if (!supabase || !userId) return;
  const { error } = await supabase.from('multifamily_settings').upsert({ user_id: userId, data: { targets: t } }, { onConflict: 'user_id' });
  if (error) throw error;
}
