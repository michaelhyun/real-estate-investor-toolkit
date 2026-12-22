'use client';

/* Settings: connect Claude to the account, and see or end what is connected. */

import { useCallback, useEffect, useState } from 'react';
import type { OAuthGrant } from '@supabase/supabase-js';
import { Button } from '@/components/ui/button';
import { supabase } from '../lib/supabase';
import { Panel } from './calc';
import { useAuth } from './auth';
import { toast } from './toast';

const BACKEND = process.env.NEXT_PUBLIC_SUPABASE_URL;

export function ConnectOnline({ step: Step, code: Code }: {
  step: React.ComponentType<{ n: number; title: string; children: React.ReactNode }>;
  code: React.ComponentType<{ children: string; label: string }>;
}) {
  const { user } = useAuth();
  const [grants, setGrants] = useState<OAuthGrant[]>([]);
  const load = useCallback(async () => {
    if (!supabase || !user) return;
    /* fails quietly where the sign-in server is not switched on */
    const { data } = await supabase.auth.oauth.listGrants();
    setGrants(data ?? []);
  }, [user]);
  useEffect(() => { void load(); }, [load]);
  if (!BACKEND) return null;

  async function end(g: OAuthGrant) {
    const { error } = await supabase!.auth.oauth.revokeGrant({ clientId: g.client.id });
    toast(error ? 'Couldn’t disconnect. Try again' : 'Disconnected');
    void load();
  }

  return (
    <Panel title="Let Claude fill in multifamily deals">
      <p className="text-[0.9375rem] leading-snug text-[#3a4352]">
        Connect Claude once, then give it a rent roll and T12 in any chat. It fills in a deal in the Multifamily Underwriter and sends you the link.
      </p>
      <ol className="mt-4 flex flex-col gap-4 py-1">
        <Step n={1} title="Copy this address"><Code label="connection address">{`${BACKEND}/functions/v1/toolkit-mcp`}</Code></Step>
        <Step n={2} title="Add it to Claude">
          <p>Open <a href="https://claude.ai/customize/connectors" target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline">Claude’s connectors</a>, add a custom connector, name it Investor Toolkit and paste the address.</p>
        </Step>
        <Step n={3} title="Press Connect, then Allow"><p>You sign in with your toolkit account. Claude can’t delete a deal or see your Rental, Flip or Portfolio data.</p></Step>
      </ol>
      {grants.length > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <h3 className="text-sm font-bold text-ink-strong">Connected now</h3>
          <ul>
            {grants.map(g => (
              <li key={g.client.id} className="flex items-center justify-between gap-3 py-1.5 text-[0.9375rem]">
                <span>{g.client.name || 'App'} <span className="text-[0.8125rem] text-muted-foreground">since {new Date(g.granted_at).toLocaleDateString()}</span></span>
                <Button variant="outline" size="sm" onClick={() => end(g)}>Disconnect</Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}
