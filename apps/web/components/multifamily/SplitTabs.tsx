'use client';

/* Who gets what: LPs and the sponsor in a syndication, or two JV partners.
   Sponsor fees are entered on the Underwriting tab and only shown here. */

import type { MfParty } from '@reit/core';
import { Card, Figure, Foot, Grid, GroupRow, Lnk, Num, NumRow, Rows, SumRow, Synced, Term, Tr, Unit, share, sum, times, usd, type Sheet } from './parts';
import { YEARS, feeText, setTerm, termsOf } from './UnderwritingTab';

const HEAD = ['', 'At purchase', ...YEARS, 'Sale', 'Total'];
const COLS = [20, 10, 10, 10, 10, 10, 10, 10, 10];
/** Eight columns from seven amounts, the last one their total. */
const line = (a: number[]) => [...a, sum(a)].map(v => usd(v));
const only = (at: number, v: number) => line(Array.from({ length: 7 }, (_, i) => i === at ? v : 0));
const flows = (p: MfParty) => [-p.invested, ...p.yearly, p.sale];
const cashOnCash = (p: MfParty) => p.invested > 1 ? ['', ...p.yearly.map(v => share(v / p.invested)), '', ''] : Array(8).fill('');
const average = (p: MfParty) => p.invested > 1 ? share(sum(p.yearly) / 5 / p.invested) : '–';

function FeeLines({ d, r, go }: Sheet) {
  const t = termsOf(d);
  return <>
    <GroupRow right={<Lnk onClick={() => go('underwriting')}>Edit in Underwriting</Lnk>}>Sponsor fees</GroupRow>
    <Synced label="Acquisition fee" how={feeText(t.acquisition, 'price')} amount={usd(r.closing.acquisition)} />
    <Synced label="Guarantor fee" how={feeText(d.guarantor, 'loan')} amount={usd(r.closing.guarantor)} />
    <Synced label="Org. and due diligence" how={feeText(t.organization, 'price')} amount={usd(r.closing.organization)} />
    <Synced label="Asset mgmt. fee, Year 1" how={`${t.assetMgmt}% of income`} amount={usd(r.years[0].assetMgmt)} />
    <Synced label="Disposition fee" how={feeText(t.disposition, 'sale')} amount={usd(r.dispositionFee)} />
  </>;
}
const Two = ({ left, right }: { left: React.ReactNode; right: React.ReactNode }) =>
  <div className="grid items-start gap-3 min-[1100px]:grid-cols-[304px_minmax(0,1fr)]"><div className="grid min-w-0 gap-3">{left}</div><div className="grid min-w-0 gap-3">{right}</div></div>;
const Steps = ({ children }: { children: React.ReactNode }) => <Card title="Order of payments"><ol className="list-decimal py-2 pr-3 pl-7 text-[0.8125rem] leading-normal text-[#3a4352]">{children}</ol></Card>;
const Stats = ({ children }: { children: React.ReactNode }) => <div className="flex flex-wrap gap-x-8 gap-y-1.5 px-3 py-2.5">{children}</div>;
const Waiting = () => <Foot className="py-3">Enter a price, rents and expenses, and each side’s returns appear here.</Foot>;
const clamp = (n: number) => Math.min(100, Math.max(0, n));

export function GpLpTab(x: Sheet) {
  const { d, r, ready, set } = x, t = termsOf(d), { lp, gp } = r;
  if (!lp || !gp) return null;
  /* one investor's slice of all the cash raised */
  const k = r.cashNeeded > 0 ? d.lpInvestment / r.cashNeeded : 0, theirs = r.cashNeeded * (1 - d.ownCash / 100);
  const one: MfParty = { ...lp, invested: lp.invested * k, yearly: lp.yearly.map(v => v * k), sale: lp.sale * k, total: lp.total * k };
  return <Two left={<>
    <Card title="Terms for this deal"><Rows>
      <NumRow label="Your cash share" value={d.ownCash} unit="%" amount={usd(gp.invested)} onChange={n => set('ownCash', clamp(n))} />
      <NumRow label="Preferred return" value={t.pref} unit="%" amount={usd(r.cashNeeded * t.pref / 100)} onChange={n => setTerm(x, { pref: n })} />
      <NumRow label="Profit to LPs" value={d.lpSplit} unit="%" onChange={n => set('lpSplit', clamp(n))} />
      <SumRow label="Profit to you" value={`${+(100 - d.lpSplit).toFixed(2)}%`} />
      <NumRow label="Second split, above IRR" value={d.hurdle} unit="%" onChange={n => set('hurdle', n)} />
      {d.hurdle > 0 && <NumRow label="Profit to LPs above it" value={d.lpSplit2} unit="%" onChange={n => set('lpSplit2', clamp(n))} />}
      <FeeLines {...x} />
    </Rows></Card>
    <Steps>
      {t.pref > 0 && <li>LPs receive a {t.pref}% preferred return each year. Unpaid amounts carry forward.</li>}
      <li>At the sale, LPs get their cash back.</li>
      <li>Remaining profit is split {d.lpSplit}% to LPs and {+(100 - d.lpSplit).toFixed(2)}% to you{d.hurdle > 0 ? `, then ${d.lpSplit2}% to LPs once they reach a ${d.hurdle}% IRR` : ''}.</li>
    </Steps>
  </>} right={<>
    <Card title="What one LP receives" right={<span className="flex items-center gap-1 text-sm font-semibold text-ink-strong">Investment <Num label="LP investment" money className="ml-1 w-24" value={d.lpInvestment} onChange={n => set('lpInvestment', n ?? 0)} /><Unit>$</Unit></span>}>
      {!ready ? <Waiting /> : <>
        <Stats>
          <Figure label="Total returned" value={usd(one.total)} /><Figure label="Profit" value={usd(one.total - one.invested)} />
          <Figure label={<>Equity multiple<Term k="multiple" /></>} value={times(lp.multiple)} /><Figure label={<>IRR<Term k="irr" /></>} value={share(lp.irr)} />
          <Figure label="Average cash-on-cash" value={average(one)} /><Figure label="Share of LP cash" value={theirs > 0 ? share(d.lpInvestment / theirs, 2) : '–'} />
        </Stats>
        <Grid label="LP cash by year" minW={800} cols={COLS} head={HEAD}>
          <Tr label="Invested" cells={only(0, -one.invested)} />
          <Tr label="Yearly cash" cells={line([0, ...one.yearly, 0])} />
          <Tr label="Cash back and sale profit" cells={only(6, one.sale)} />
          <Tr kind="total" label="Net cash" cells={line(flows(one))} />
          <Tr label="Cash-on-cash" cells={cashOnCash(one)} />
        </Grid></>}
    </Card>
    <Card title="What you receive as GP">
      {!ready ? <Waiting /> : <>
        <Stats>
          <Figure label="Total received" value={usd(gp.total)} /><Figure label="From fees" value={usd(gp.feeTotal)} /><Figure label="From profit split" value={usd(gp.promote)} />
          <Figure label="Your cash invested" value={usd(gp.invested)} />
          <Figure label={<>Equity multiple<Term k="multiple" /></>} value={gp.invested > 1 ? times(gp.multiple) : 'No cash in'} /><Figure label={<>IRR<Term k="irr" /></>} value={gp.invested > 1 ? share(gp.irr) : 'No cash in'} />
        </Stats>
        <Grid label="GP cash by year" minW={800} cols={COLS} head={HEAD}>
          <Tr label="Acquisition fee" cells={only(0, r.closing.acquisition)} />
          <Tr label="Guarantor and organization fees" cells={only(0, r.closing.guarantor + r.closing.organization)} />
          <Tr label="Asset management fee" cells={line([0, ...r.years.map(y => y.assetMgmt), 0])} />
          <Tr label="Disposition fee" cells={only(6, r.dispositionFee)} />
          <Tr label="Profit split" cells={line([0, ...gp.promoteYearly, gp.promoteSale])} />
          <Tr label="Return on your own cash" cells={line(flows(gp))} />
          <Tr kind="total" label="Total" cells={line(flows(gp).map((v, i) => v + gp.fees[i] + (i === 0 ? 0 : i === 6 ? gp.promoteSale : gp.promoteYearly[i - 1])))} />
        </Grid>
        <Foot>{gp.invested > 1 ? 'Your multiple and IRR count your fees and profit split as well as the return on your own cash.' : 'You put in no cash of your own here, so there is no IRR or multiple to show. Enter your cash share to see them.'}</Foot></>}
    </Card>
  </>} />;
}

export function JvTab(x: Sheet) {
  const { d, r, ready, set } = x, t = termsOf(d), { you, partner } = r;
  if (!you || !partner) return null;
  const rest = (n: number) => +(100 - n).toFixed(2);
  const side = (p: MfParty, label: string, fees: boolean) => <>
    <Stats>
      <Figure label="Total returned" value={usd(p.total)} /><Figure label="Profit" value={usd(p.total - p.invested)} />
      <Figure label={<>Equity multiple<Term k="multiple" /></>} value={p.invested > 1 ? times(p.multiple) : 'No cash in'} /><Figure label={<>IRR<Term k="irr" /></>} value={p.invested > 1 ? share(p.irr) : 'No cash in'} />
      <Figure label="Average cash-on-cash" value={average(p)} />
    </Stats>
    <Grid label={label} minW={800} cols={COLS} head={HEAD}>
      <Tr label="Cash invested" cells={only(0, -p.invested)} />
      <Tr label="Yearly cash" cells={line([0, ...p.yearly, 0])} />
      <Tr label="Cash back and sale profit" cells={only(6, p.sale)} />
      {fees && <Tr label="Fees paid to you" cells={line(p.fees)} />}
      <Tr kind="total" label="Net cash" cells={line(flows(p).map((v, i) => v + p.fees[i]))} />
      <Tr label="Cash-on-cash" cells={cashOnCash(p)} />
    </Grid>
  </>;
  return <Two left={<>
    <Card title="Terms for this JV"><Rows>
      <NumRow label="Your cash share" value={d.jvCash} unit="%" amount={usd(you.invested)} onChange={n => set('jvCash', clamp(n))} />
      <SumRow label={`Partner’s cash share, ${rest(d.jvCash)}%`} value={usd(partner.invested)} />
      <NumRow label="Your profit share" value={d.jvProfit} unit="%" onChange={n => set('jvProfit', clamp(n))} />
      <SumRow label="Partner’s profit share" value={`${rest(d.jvProfit)}%`} />
      <NumRow label="Preferred return" value={t.pref} unit="%" amount={usd(r.cashNeeded * t.pref / 100)} onChange={n => setTerm(x, { pref: n })} />
      <FeeLines {...x} />
    </Rows></Card>
    <Steps>
      {t.pref > 0 && <li>You and your partner each receive a {t.pref}% preferred return on your cash. Unpaid amounts carry forward.</li>}
      <li>At the sale, you each get your cash back.</li>
      <li>Profit, from yearly cash flow and the sale, is split {d.jvProfit}% to you and {rest(d.jvProfit)}% to your partner.</li>
    </Steps>
  </>} right={<>
    <Card title="What you receive">{!ready ? <Waiting /> : <>{side(you, 'Your cash by year', true)}<Foot>Fees start at 0 in a JV. Any fee you add is paid to you. If you have more than one JV partner, their numbers are combined below.</Foot></>}</Card>
    <Card title="What your JV partner receives">{!ready ? <Waiting /> : side(partner, 'JV partner cash by year', false)}</Card>
  </>} />;
}
