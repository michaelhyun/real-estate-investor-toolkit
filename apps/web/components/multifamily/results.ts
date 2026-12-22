/* The three results a deal is tested on, in the words used on every screen. */

import { MF_TARGET_KEYS, mfMeets, type MfDeal, type MfMode, type MfResult, type MfTargetKey, type MfTargets } from '@reit/core';
import { share } from './parts';

export const TARGET_NAMES: Record<MfTargetKey, string> = { dscr: 'Debt coverage', coc: 'Cash-on-cash', irr: 'IRR' };
export const MODE_NAMES: Record<MfMode, string> = { solo: 'Solo', jv: 'JV', syndication: 'Syndication' };

export const shown = (r: MfResult, k: MfTargetKey): string =>
  k === 'dscr' ? isFinite(r.dscr) ? r.dscr.toFixed(2) : 'No loan' : share(k === 'coc' ? r.cashOnCash : r.irr);
export const targetText = (t: MfTargets, k: MfTargetKey): string => k === 'dscr' ? t.dscr.value.toFixed(2) : `${+t[k].value}%`;

export type Tone = 'met' | 'missed' | 'note' | 'none';
export function verdict(r: MfResult, t: MfTargets, k: MfTargetKey, ready: boolean): { tone: Tone; text: string } {
  if (!ready) return { tone: 'none', text: 'No data yet' };
  if (mfMeets(r, t, k)) return { tone: 'met', text: `Met, ${targetText(t, k)}` };
  if (t[k].required) return { tone: 'missed', text: `Missed, ${targetText(t, k)}` };
  const y = k === 'coc' ? r.years.findIndex(z => z.cashOnCash >= t.coc.value / 100) : -1;
  return { tone: 'note', text: y > 0 ? `Reaches ${targetText(t, k)} in Year ${y + 1}` : `Below ${targetText(t, k)}` };
}
export const INK: Record<Tone, string> = { met: 'text-success-deep', missed: 'text-destructive-deep', note: 'text-warning-deep', none: 'text-muted-foreground' };
export const CHIP: Record<Tone, string> = { met: 'bg-success-soft text-success-deep', missed: 'bg-destructive-soft text-destructive-deep', note: 'bg-warning-soft text-warning-deep', none: 'bg-page text-muted-foreground' };

export const addressText = (d: MfDeal): string => d.addresses.filter(a => a.trim()).join(' and ');
export const allKeys = MF_TARGET_KEYS;
