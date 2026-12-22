'use client';

/* Multifamily Underwriter. One address for both screens: ?deal=<id> opens a
   deal, and without it you see all of them. */

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Deals } from '../../components/multifamily/Deals';
import { Underwriter } from '../../components/multifamily/Underwriter';

function Screen() {
  const q = useSearchParams(), id = q.get('deal');
  return id ? <Underwriter key={id} id={id} isNew={q.has('new')} /> : <Deals />;
}

export default function MultifamilyPage() {
  return <Suspense><Screen /></Suspense>;
}
