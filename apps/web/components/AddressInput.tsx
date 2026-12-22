'use client';

/* Address field with type-ahead suggestions.

   Suggestions come from Photon (photon.komoot.io), an OpenStreetMap geocoder
   built for type-ahead: no API key, CORS enabled, and — unlike Nominatim —
   its usage policy actually permits autocomplete. Nothing else in the toolkit
   talks to the network, so this is the one outbound call: the characters typed
   here are sent to that service to be matched. Everything else, including the
   saved deals, stays in the browser.

   The lookup is strictly an enhancement. Requests are debounced, only fire
   while the field has focus, and any failure — offline, blocked, rate-limited —
   is swallowed, leaving an ordinary text input that works exactly as before. */

import { useEffect, useId, useRef, useState } from 'react';

const ENDPOINT = 'https://photon.komoot.io/api/';
const MIN_CHARS = 4;
const DEBOUNCE_MS = 280;

interface Suggestion { line1: string; line2: string; full: string; key: string }

/* OSM spells states out in full ("District of Columbia"), which makes for a very
   long deal title. Abbreviate so addresses read the way people write them. */
const STATES: Record<string, string> = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA',
  colorado: 'CO', connecticut: 'CT', delaware: 'DE', 'district of columbia': 'DC',
  florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL',
  indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY', louisiana: 'LA',
  maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI', minnesota: 'MN',
  mississippi: 'MS', missouri: 'MO', montana: 'MT', nebraska: 'NE', nevada: 'NV',
  'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY',
  'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK',
  oregon: 'OR', pennsylvania: 'PA', 'puerto rico': 'PR', 'rhode island': 'RI',
  'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX',
  utah: 'UT', vermont: 'VT', virginia: 'VA', washington: 'WA',
  'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY',
};

/* Photon returns GeoJSON; fold one feature into a single-line US-style address */
function toSuggestion(f: any, i: number): Suggestion | null {
  const p = f?.properties;
  if (!p) return null;
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const line1 = street || p.name || '';
  if (!line1) return null;

  const city = p.city || p.district || p.county || '';
  const state = p.state ? (STATES[String(p.state).toLowerCase()] || p.state) : '';
  /* "Springfield, IL 62704" — no comma between state and ZIP */
  const tail = [state, p.postcode].filter(Boolean).join(' ');
  const line2 = [city, tail].filter(Boolean).join(', ');

  return {
    line1, line2,
    full: [line1, line2].filter(Boolean).join(', '),
    key: `${p.osm_type || ''}${p.osm_id || i}-${i}`,
  };
}

export function AddressInput({
  value, onChange, onPick, placeholder, className, label = 'Property address',
}: {
  value: string;
  onChange: (v: string) => void;
  /** Called instead of onChange when a suggestion is chosen, so a page can
      act on a confirmed address (for example, look the property up). */
  onPick?: (v: string) => void;
  placeholder?: string;
  /** Replaces the page-title look, for an address that is not the title. */
  className?: string;
  label?: string;
}) {
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [focused, setFocused] = useState(false);
  const skipNext = useRef(false);          /* don't re-query the text we just inserted */
  const abortRef = useRef<AbortController | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!focused) return;
    if (skipNext.current) { skipNext.current = false; return; }
    const q = value.trim();
    if (q.length < MIN_CHARS) { setItems([]); setOpen(false); return; }

    const timer = setTimeout(() => {
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      fetch(`${ENDPOINT}?limit=6&lang=en&q=${encodeURIComponent(q)}`, { signal: ac.signal })
        .then(res => res.ok ? res.json() : Promise.reject(new Error(String(res.status))))
        .then(json => {
          const list = (json?.features || []).map(toSuggestion).filter(Boolean) as Suggestion[];
          /* de-dupe — Photon happily returns the same address twice */
          const seen = new Set<string>();
          const uniq = list.filter(s => !seen.has(s.full) && seen.add(s.full));
          setItems(uniq);
          setActive(-1);
          setOpen(uniq.length > 0);
        })
        .catch(() => { /* offline, blocked or rate-limited — stay a plain text field */ });
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [value, focused]);

  /* close when the click lands outside */
  useEffect(() => {
    const onDoc = (ev: MouseEvent) => {
      if (!wrapRef.current?.contains(ev.target as Node)) setOpen(false);
    };
    document.addEventListener('click', onDoc);
    return () => document.removeEventListener('click', onDoc);
  }, []);

  function choose(s: Suggestion) {
    skipNext.current = true;
    (onPick ?? onChange)(s.full);
    setOpen(false);
    setItems([]);
    setActive(-1);
  }

  function onKeyDown(ev: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || !items.length) {
      if (ev.key === 'Enter') ev.currentTarget.blur();
      return;
    }
    if (ev.key === 'ArrowDown') { ev.preventDefault(); setActive(a => (a + 1) % items.length); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); setActive(a => (a <= 0 ? items.length : a) - 1); }
    else if (ev.key === 'Enter') {
      ev.preventDefault();
      if (active >= 0) choose(items[active]); else { setOpen(false); ev.currentTarget.blur(); }
    } else if (ev.key === 'Escape') { setOpen(false); setActive(-1); }
  }

  return (
    <div className="relative" ref={wrapRef}>
      <input
        className={className ?? "-ml-2 w-[calc(100%+0.5rem)] truncate rounded-md border border-transparent bg-transparent px-2 py-1 text-[1.75rem] font-extrabold leading-tight tracking-[-0.015em] text-ink-strong outline-none transition-colors placeholder:font-semibold placeholder:text-muted-foreground hover:border-line focus:border-primary focus:bg-card focus:ring-1 focus:ring-primary max-[640px]:text-[1.375rem]"}
        type="text"
        value={value}
        placeholder={placeholder}
        aria-label={label}
        role="combobox"
        aria-controls={listId}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
        aria-autocomplete="list"
        aria-expanded={open}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={ev => onChange(ev.target.value)}
        onKeyDown={onKeyDown}
      />
      {open && items.length > 0 && (
        <div id={listId} role="listbox" aria-label="Suggested addresses"
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 max-h-[60vh] min-w-[280px] max-w-[92vw] overflow-auto rounded-lg bg-card p-1.5 shadow-fluffy">
          {items.map((s, i) => (
            <div
              key={s.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={`cursor-pointer rounded-md px-2.5 py-2 ${i === active ? 'bg-primary-tint' : ''}`}
              onMouseEnter={() => setActive(i)}
              /* mousedown, not click — it fires before the input blurs */
              onMouseDown={ev => { ev.preventDefault(); choose(s); }}
            >
              <div className="text-[0.9375rem] font-semibold text-ink-strong">{s.line1}</div>
              {s.line2 && <div className="text-[0.8125rem] text-muted-foreground">{s.line2}</div>}
            </div>
          ))}
          <div className="mt-1 border-t border-line px-2.5 pt-2 pb-1 text-xs text-muted-foreground">Addresses from OpenStreetMap. Arrow keys to pick, Esc to dismiss.</div>
        </div>
      )}
    </div>
  );
}
