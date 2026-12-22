'use client';

/* Where Claude sends someone to connect it to their toolkit account.

   Supabase's sign-in server opens this page with `?authorization_id=`. The
   shell has already made sure the visitor is signed in, and brings them back
   here if they had to sign in first. Nothing is shared until they press Allow. */

import { useEffect, useState } from 'react';
import type { OAuthAuthorizationDetails } from '@supabase/supabase-js';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../../components/auth';
import { Icon } from '../../../components/Icon';

const CAN = ['See your multifamily deals and targets', 'Create multifamily deals and fill in their numbers', 'Replace a number you typed only when you ask'];
const CANNOT = ['Delete a deal', 'See your Rental, Flip or Portfolio data', 'See your password'];

const hostOf = (url: string) => { try { return new URL(url).host; } catch { return url; } };

export default function ConsentPage() {
  const { user } = useAuth();
  const [ask, setAsk] = useState<OAuthAuthorizationDetails | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const signedIn = !!user;
  useEffect(() => {
    if (!supabase || !signedIn) return;
    const id = new URLSearchParams(window.location.search).get('authorization_id');
    if (!id) { setError('This page opens from Claude when you connect it. Start from Claude’s connector settings.'); return; }
    let gone = false;
    supabase.auth.oauth.getAuthorizationDetails(id).then(({ data, error: e }) => {
      if (gone) return;
      if (e || !data) setError('This request has expired or was already used. Go back to Claude and connect again.');
      /* already allowed before: Supabase answers with the way back */
      else if ('authorization_id' in data) setAsk(data);
      else window.location.replace(data.redirect_url);
    });
    return () => { gone = true; };
  }, [signedIn]);

  async function answer(allow: boolean) {
    if (!supabase || !ask || busy) return;
    setBusy(true);
    const { error: e } = allow
      ? await supabase.auth.oauth.approveAuthorization(ask.authorization_id)
      : await supabase.auth.oauth.denyAuthorization(ask.authorization_id);
    /* on success the browser is already on its way back */
    if (e) { setError('That did not go through. Go back to Claude and connect again.'); setAsk(null); setBusy(false); }
  }

  const list = (items: string[], icon: string, ink: string) => (
    <ul className="mt-1.5 flex flex-col gap-1.5">
      {items.map(x => <li key={x} className="flex items-start gap-2 text-[0.9375rem] leading-snug text-[#3a4352]"><Icon name={icon} size={18} className={`mt-px shrink-0 ${ink}`} />{x}</li>)}
    </ul>
  );

  return (
    <div className="mx-auto mt-4 max-w-[460px]">
      <Card className="gap-4 p-6">
        {!supabase ? <p className="text-[0.9375rem]">Accounts are not set up in this build.</p>
          : error ? (
            <div role="alert">
              <h1 className="text-xl font-extrabold text-ink-strong">Couldn’t connect</h1>
              <p className="mt-1 text-[0.9375rem] leading-snug text-muted-foreground">{error}</p>
            </div>
          ) : !ask ? <p role="status" className="text-[0.9375rem] text-muted-foreground">Checking the request…</p>
          : <>
            <div>
              <h1 className="text-xl font-extrabold text-ink-strong">Connect {ask.client.name || 'this app'} to your toolkit?</h1>
              <p className="mt-1 text-[0.9375rem] leading-snug text-muted-foreground">
                Signed in as <b className="break-all text-ink-strong">{user?.email}</b>. You will go back to <b className="break-all text-ink-strong">{hostOf(ask.redirect_uri)}</b>.
              </p>
            </div>
            <div><h2 className="text-sm font-bold text-ink-strong">It can</h2>{list(CAN, 'check_circle', 'text-success')}</div>
            <div><h2 className="text-sm font-bold text-ink-strong">It can’t</h2>{list(CANNOT, 'block', 'text-muted-foreground')}</div>
            <p className="text-[0.8125rem] leading-snug text-muted-foreground">Allow this only if you just started it yourself. You can disconnect it later in Settings.</p>
            <div className="flex gap-3">
              <Button className="flex-1" onClick={() => answer(true)} disabled={busy}>{busy ? 'Working…' : 'Allow'}</Button>
              <Button variant="outline" className="flex-1" onClick={() => answer(false)} disabled={busy}>Don’t allow</Button>
            </div>
          </>}
      </Card>
    </div>
  );
}
