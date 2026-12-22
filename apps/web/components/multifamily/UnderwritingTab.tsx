'use client';

/* The page a deal is judged on: what it costs on the left; the purchase, the
   sale and the five-year pro forma on the right. */

import { useMemo, useState } from 'react';
import {
  MF_EXPENSES, mfAmortize, mfId,
  type MfAmount, type MfDeal, type MfPlainExpense, type MfTerms, type MfYear,
} from '@reit/core';
import { AmortizationDialog } from '@/components/AmortizationDialog';
import { AmtRow, Card, Figure, Foot, Grid, GroupRow, Lnk, Num, NumRow, Over, Pills, Result, Row, Rows, SumRow, Synced, Term, Text, Tr, TrGroup, Unit, UnitSwitch, count, share, sum, toUnit, usd, usd2, type Sheet } from './parts';

export const YEARS = ['Year 1', 'Year 2', 'Year 3', 'Year 4', 'Year 5'];

/** How a fee was entered, in words: "2% of price" or "Set amount". */
export const feeText = (a: MfAmount, of: string) => a.u === '$' ? 'Set amount' : `${+a.v}% of ${of}`;
export const termsOf = (d: MfDeal): MfTerms => d.mode === 'jv' ? d.terms.jv : d.terms.syndication;
export const setTerm = (x: Sheet, patch: Partial<MfTerms>) => x.up(d => {
  const k = d.mode === 'jv' ? 'jv' : 'syndication';
  return { ...d, terms: { ...d.terms, [k]: { ...d.terms[k], ...patch } } };
});

export function UnderwritingTab(x: Sheet) {
  return (
    <div className="grid items-start gap-3 min-[1100px]:grid-cols-[304px_minmax(0,1fr)]">
      <div className="grid min-w-0 gap-3">
        <Property {...x} />
        <Loan {...x} />
        <Fees {...x} />
        <Costs {...x} />
      </div>
      <div className="grid min-w-0 gap-3">
        <Summary {...x} />
        <Assumptions {...x} />
        <ProForma {...x} />
      </div>
    </div>
  );
}

function Property({ d, r, set }: Sheet) {
  const off = (own: number | null, roll: number, k: 'unitsOverride' | 'sqftOverride', what: string) => own != null && roll > 0 && (
    <div role="status" className="flex justify-between gap-2 bg-warning-soft px-3 py-1 text-xs font-semibold text-warning-deep">
      <span>The rent roll has {count(roll)}{what}.</span><Lnk className="text-xs" onClick={() => set(k, null)}>Use that</Lnk>
    </div>
  );
  /* typing the rent roll's own number goes back to following it */
  const own = (n: number | null, roll: number) => n == null || n <= 0 || Math.round(n) === Math.round(roll) ? null : Math.round(n);
  return (
    <Card title="Property" right={r.price > 0 && r.units > 0
      ? <span className="whitespace-nowrap"><b className="text-ink-strong">{usd(r.price / r.units)}</b>/unit{r.sqft > 0 && <> · <b className="text-ink-strong">{usd2(r.price / r.sqft)}</b>/sq ft</>}</span> : null}>
      <Rows>
        <NumRow label="Number of units" value={r.units} grouped unit="units" onChange={n => set('unitsOverride', own(n, r.rentRoll.units))} />
        {off(d.unitsOverride, r.rentRoll.units, 'unitsOverride', '')}
        <NumRow label="Rentable square feet" value={r.sqft} grouped unit="sq ft" onChange={n => set('sqftOverride', own(n, r.rentRoll.sqft))} />
        {off(d.sqftOverride, r.rentRoll.sqft, 'sqftOverride', ' sq ft')}
        <Row label="Year built" unit={<></>}>
          <Text label="Year built" value={d.yearBuilt} onChange={v => set('yearBuilt', v)} className="col-span-2 w-full text-right" />
        </Row>
      </Rows>
    </Card>
  );
}

function Loan({ d, r, set }: Sheet) {
  const [open, setOpen] = useState(false);
  const [which, setWhich] = useState<'1' | '2'>('1');
  const l2 = d.loan2, second = !!l2 && which === '2';
  const [amount, rate, years, io] = second ? [l2.amount, l2.rate, l2.amort, l2.io] : [r.loan, d.rate, d.amort, d.io];
  const amort = useMemo(() => open ? mfAmortize(amount, rate, years, io) : null, [open, amount, rate, years, io]);
  const set2 = (p: Partial<NonNullable<MfDeal['loan2']>>) => l2 && set('loan2', { ...l2, ...p });
  return (
    <Card title="Loan" right={<Lnk pop onClick={() => { setWhich('1'); setOpen(true); }}>Amortization schedule</Lnk>}>
      <Rows>
        <AmtRow label="Down payment" value={d.down} base={r.price} onChange={a => set('down', a)} />
        <NumRow label="Interest rate" value={d.rate} unit="%" onChange={n => set('rate', n)} />
        <NumRow label="Amortization" value={d.amort} unit="yrs" onChange={n => set('amort', n)} />
        <NumRow label="Interest-only period" value={d.io} unit="yrs" onChange={n => set('io', n)} />
        <SumRow label="Loan amount" value={usd(r.loan)} />
        <SumRow label="Yearly payment with principal" value={usd(r.loanPayment)} />
        {!l2 ? <div className="px-3 py-1"><Lnk onClick={() => set('loan2', { amount: 0, rate: d.rate, amort: 30, io: 0 })}>+ Add second loan</Lnk></div> : <>
          <GroupRow right={<Lnk label="Remove second loan" onClick={() => set('loan2', null)}>Remove</Lnk>}>Second loan</GroupRow>
          <NumRow label="Loan amount" name="Second loan amount" value={l2.amount} money unit="$" onChange={n => set2({ amount: n })} />
          <NumRow label="Interest rate" name="Second loan interest rate" value={l2.rate} unit="%" onChange={n => set2({ rate: n })} />
          <NumRow label="Amortization" name="Second loan amortization" value={l2.amort} unit="yrs" onChange={n => set2({ amort: n })} />
          <NumRow label="Interest-only period" name="Second loan interest-only period" value={l2.io} unit="yrs" onChange={n => set2({ io: n })} />
          <SumRow label="Yearly payment with principal" value={usd(r.loan2Payment)} />
          <SumRow label="Owed at sale" value={usd(r.loan2Balance)} />
          <SumRow tone="total" label="Both loans" value={usd(r.loan + r.loan2)} />
          <SumRow tone="total" label="Yearly payments, both" value={usd(r.loanPayment + r.loan2Payment)} />
        </>}
      </Rows>
      {amort && (
        <AmortizationDialog open={open} onOpenChange={setOpen} data={amort}
          notes={amount > 0 ? [`${second ? 'Second loan' : 'Bank loan'} ${usd(amount)} at ${+rate}% for ${+years} yrs${io ? `, after ${+io} yrs interest-only` : ''}`] : []}>
          {l2 && <Pills label="Loan shown" className="w-fit" value={which} onChange={setWhich} options={[{ v: '1', label: 'First loan' }, { v: '2', label: 'Second loan' }]} />}
        </AmortizationDialog>
      )}
    </Card>
  );
}

function Fees(x: Sheet) {
  const { d, r, set } = x, t = termsOf(d), partners = d.mode !== 'solo';
  return (
    <Card title="Sponsor fees" right="Synced everywhere">
      <Rows>
        {partners && <AmtRow label="Acquisition fee" value={t.acquisition} base={r.price} onChange={a => setTerm(x, { acquisition: a })} />}
        <AmtRow label="Guarantor fee" value={d.guarantor} base={r.loan} onChange={a => set('guarantor', a)} />
        {partners && <>
          <AmtRow label="Organization and due diligence fee" value={t.organization} base={r.price} onChange={a => setTerm(x, { organization: a })} />
          <NumRow label="Asset mgmt. fee, Year 1" name="Asset management fee, % of income" value={t.assetMgmt} unit="%" amount={usd(r.years[0].assetMgmt)} onChange={n => setTerm(x, { assetMgmt: n })} />
          <AmtRow label="Disposition fee" value={t.disposition} base={r.salePrice} onChange={a => setTerm(x, { disposition: a })} />
        </>}
        <SumRow tone="total" label="Total over five years" value={usd(r.sponsorFeesTotal)} />
      </Rows>
      {!partners && <Foot className="text-xs">The other sponsor fees apply only in a JV or Syndication.</Foot>}
    </Card>
  );
}

function Costs({ d, r, set, go }: Sheet) {
  const amt = (k: 'legal' | 'appraisal' | 'title' | 'dueDiligence' | 'transferTax' | 'otherClosing', label: string) =>
    <AmtRow key={k} label={label} value={d[k]} base={r.price} onChange={a => set(k, a)} />;
  return (
    <Card title="Acquisition costs">
      <Rows>
        <SumRow label="Purchase price" value={usd(r.price)} />
        <GroupRow>Closing costs</GroupRow>
        <SumRow tone="light" label="Sponsor fees at closing" value={usd(r.sponsorFeesAtClosing)} />
        <NumRow label="Loan points" value={d.points} unit="%" amount={usd(r.closing.points)} onChange={n => set('points', n)} />
        {amt('legal', 'Legal')}{amt('appraisal', 'Appraisal')}{amt('title', 'Title')}{amt('dueDiligence', 'Due diligence')}
        {amt('transferTax', 'Transfer and mortgage taxes')}{amt('otherClosing', 'Other closing costs')}
        <SumRow tone="total" label="Total closing costs" value={usd(r.totalClosing)} />
        <GroupRow>Reserves</GroupRow>
        <NumRow label="Capital reserves" value={d.capitalReserves} money unit="$" amount={usd(d.capitalReserves)} onChange={n => set('capitalReserves', n)} />
        <NumRow label="First-year insurance" name="First-year insurance, months" value={d.insuranceMonths} unit="mo." amount={usd(r.insuranceReserve)} onChange={n => set('insuranceMonths', n)} />
        <NumRow label="Property taxes" name="Property taxes, months" value={d.taxMonths} unit="mo." amount={usd(r.taxReserve)} onChange={n => set('taxMonths', n)} />
        <SumRow tone="total" label="Total reserves" value={usd(r.totalReserves)} />
        <GroupRow>Improvements</GroupRow>
        <SumRow tone="light" label={<Lnk onClick={() => go('renovations')}>Capital improvements</Lnk>} value={usd(r.reno.upfront)} />
        <NumRow label="Repairs and maintenance" value={d.repairs} money unit="$" amount={usd(d.repairs)} onChange={n => set('repairs', n)} />
        <div className="my-1.5 flex items-center justify-between gap-3 bg-[#d5dcfd] px-3 py-2 text-ink-strong">
          <span className="text-sm font-bold">Total acquisition cost{r.units > 0 && <span className="block text-xs font-medium text-[#3a4352]">{usd(r.totalCost / r.units)} a unit</span>}</span>
          <b className="text-lg font-extrabold tabular-nums">{usd(r.totalCost)}</b>
        </div>
        <SumRow label="Less first loan" value={usd(-r.loan)} />
        {d.loan2 && <SumRow label="Less second loan" value={usd(-r.loan2)} />}
        <SumRow tone="total" label="Cash needed" value={usd(r.cashNeeded)} />
      </Rows>
    </Card>
  );
}

function Summary({ d, r, ready, set }: Sheet) {
  const v = (s: string) => ready ? s : '–', t = termsOf(d), hasT12 = r.t12.egi > 0 && r.price > 0;
  return (
    <section aria-label="Deal summary" className="min-w-0 rounded-lg bg-card pb-1 shadow-tight">
      <Over className="px-3 pt-2">At purchase</Over>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 px-3 py-1.5 min-[700px]:grid-cols-5">
        <Figure small label="Cash needed" value={r.price > 0 ? usd(r.cashNeeded) : '–'} note={r.price > 0 ? `${share(r.cashNeeded / r.totalCost, 0)} of total cost` : 'Enter a price'} />
        <Figure small label={<>Going-in cap rate<Term k="cap" math={hasT12 && `${usd(r.t12.noi)} ÷ ${usd(r.price)}`} /></>} value={hasT12 ? share(r.goingInCap, 2) : '–'} note="on T12 NOI" />
        <Figure small label="Cash flow, Year 1" value={v(usd(r.years[0].cashFlow))} note="after loans and reserves" />
        <Figure small label={<>Yield on cost<Term k="yield" math={ready && `${usd(r.years[2].noi)} ÷ ${usd(r.totalCost + r.reno.laterTotal)}`} /></>} value={v(share(r.yieldOnCost))} note="Year 3 NOI ÷ total cost" />
        <Figure small label="Break-even occupancy" value={v(share(r.breakEven))} note="Year 1, with principal" />
      </div>
      <Over className="border-t border-line/70 px-3 pt-2 pb-1">At the sale, end of Year 5</Over>
      <div className="grid text-[0.8125rem] min-[700px]:grid-cols-2">
        <div className="min-w-0 border-line/70 min-[700px]:border-r">
          <div className="grid min-h-[25px] grid-cols-[minmax(0,1fr)_112px_72px] items-center gap-x-1 border-b border-line/60 px-3 text-[#3a4352] max-[900px]:min-h-10 max-[900px]:grid-cols-[minmax(0,1fr)_136px_84px]">
            <label htmlFor="mf-exit">Reversion cap rate</label>
            <input id="mf-exit" type="range" min={5} max={10} step={0.25} value={d.exitCap} title="5% to 10%" aria-valuetext={`${d.exitCap}%`} onChange={ev => set('exitCap', Number(ev.target.value))}
              className="mf-range w-full" />
            <b className="text-right tabular-nums text-ink-strong">{d.exitCap.toFixed(2)}%</b>
          </div>
          <AmtRow label="Selling costs" value={d.sellingCosts} base={r.salePrice} onChange={a => set('sellingCosts', a)} />
          {d.mode !== 'solo' && <Synced label="Disposition fee" how={feeText(t.disposition, 'sale')} amount={usd(r.dispositionFee)} />}
          <AmtRow label="Capital reserves left" value={d.reservesLeft} base={d.capitalReserves} onChange={a => set('reservesLeft', a)} />
        </div>
        <div className="min-w-0">
          <Result label="Sale price" how={ready ? `${usd(r.years[4].noi)} NOI ÷ ${d.exitCap}%` : ''} amount={v(usd(r.salePrice))} />
          <Result label="Cost of sale" how={d.mode === 'solo' ? 'selling costs' : 'selling costs and your fee'} amount={v(usd(-r.sellingCosts - r.dispositionFee))} />
          <Result label={d.loan2 ? 'Loan balances' : 'Loan balance'} how="paid off at the sale" amount={v(usd(-r.loanBalance - r.loan2Balance))} />
          <Result label="Cap rate before sale" how="Year 5 NOI ÷ your price" amount={v(share(r.capBeforeSale, 2))} />
        </div>
      </div>
    </section>
  );
}

const ASSUMPTIONS = [
  ['growth', 'Rent growth'], ['vacancy', 'Physical vacancy', 'vac'], ['concessions', 'Concessions', 'conc'], ['lossToLease', 'Loss to lease', 'ltl'],
  ['unpaid', 'Unpaid rent', 'bd'], ['expenseGrowth', 'Expense and other income growth'],
] as const;
function Assumptions({ d, set }: Sheet) {
  const t = d.t12.t12;
  return (
    <Card title="Yearly assumptions" right="Used by the pro forma below">
      <Grid label="Yearly assumptions" cols={[25, 10, 13, 13, 13, 13, 13]} minW={680} head={['', 'T12', ...YEARS]}>
        {ASSUMPTIONS.map(([k, name, row]) => (
          <Tr key={k} label={name} cells={[
            row && t.gpr ? share(-(t[row] ?? 0) / t.gpr) : '',
            ...YEARS.map((y, i) => (
              <span key={y} className="flex justify-end gap-1">
                <Num label={`${name}, ${y}, percent`} className="w-14" value={d[k][i]} onChange={n => set(k, d[k].map((v, j) => j === i ? n ?? 0 : v) as MfDeal['growth'])} />
                <Unit className="w-6.5">%</Unit>
              </span>
            ))]} />
        ))}
      </Grid>
    </Card>
  );
}

function ProForma(x: Sheet) {
  const { d, r, set, up } = x, t = d.t12.t12, tot = r.t12, v = r.values;
  const per = (n: number) => r.units > 0 ? usd(n / r.units) : '';
  const y = (f: (y: MfYear) => number, fmt = usd) => r.years.map(z => fmt(f(z)));
  const t12 = (n: number) => tot.egi || tot.expenses ? [usd(n), per(n)] : ['', ''];
  const box = (label: string, value: number, on: (n: number | null) => void) => <Num key={label} label={`${label}, your value`} money className="w-[76px]" value={value} onChange={on} />;
  const tax: MfAmount = d.tax ?? { v: t.tax ?? 0, u: '$' };
  const custom = (i: number, patch: Partial<MfDeal['customExpenses'][number]>) => set('customExpenses', d.customExpenses.map((c, j) => j === i ? { ...c, ...patch } : c));
  return (
    <Card title="Five-year pro forma" right={<Lnk onClick={() => up(p => ({ ...p, customExpenses: [...p.customExpenses, { id: mfId(), name: '', value: null, t12: 0, t6: 0, t3: 0 }] }))}>Add expense line</Lnk>}>
      <Grid label="Five-year pro forma" minW={840} cols={[18.2, 8.6, 6.4, 12.4, 6.4, 9.5, 9.5, 9.5, 9.5, 10]} head={['', 'T12', 'Per unit', 'Your value', 'Per unit', ...YEARS]}>
        <TrGroup label="Income" span={10} />
        <Tr label={<>Gross scheduled rent at 100%{d.gsr != null && <> <Lnk label="Reset gross scheduled rent to the rent roll" onClick={() => set('gsr', null)}>Reset</Lnk></>}</>}
          cells={[...t12(t.gpr ?? 0), box('Gross scheduled rent', v.gsr, n => set('gsr', n)), per(v.gsr), ...y(z => z.scheduled)]} />
        <Tr label="Loss to lease until renovated" cells={['', '', '', '', ...y(z => -z.waiting)]} />
        <Tr label="Empty during renovation" cells={['', '', '', '', ...y(z => -z.empty)]} />
        <Tr label="Physical vacancy" cells={[...t12(t.vac ?? 0), '', '', ...y(z => -z.vacancy)]} />
        <Tr label="Concessions" cells={[...t12(t.conc ?? 0), '', '', ...y(z => -z.concessions)]} />
        <Tr label="Loss to lease" cells={[...t12(t.ltl ?? 0), '', '', ...y(z => -z.lossToLease)]} />
        <Tr label="Non-revenue units" cells={[...t12(t.nru ?? 0), box('Non-revenue units', v.nonRevenue, n => set('nonRevenue', n)), per(v.nonRevenue), ...y(z => -z.nonRevenue)]} />
        <Tr label="Unpaid rent" cells={[...t12(t.bd ?? 0), '', '', ...y(z => -z.unpaid)]} />
        <Tr kind="total" label="Total rental income" cells={[...t12(tot.rent), '', per(r.years[0].rent), ...y(z => z.rent)]} />
        <Tr label="Utility reimbursement" cells={[...t12(t.util ?? 0), box('Utility reimbursement', v.utility, n => set('utility', n)), per(v.utility), ...y(z => z.utility)]} />
        <Tr label="Fees and other income" cells={[...t12(t.fees ?? 0), box('Fees and other income', v.otherIncome, n => set('otherIncome', n)), per(v.otherIncome), ...y(z => z.otherIncome)]} />
        <Tr kind="total" label="Effective gross income" cells={[...t12(tot.egi), '', per(r.years[0].egi), ...y(z => z.egi)]} />

        <TrGroup label="Expenses" span={10} />
        {MF_EXPENSES.map(([k, name]) => k === 'tax' ? (
          <Tr key={k} label={<>{name}<Term k="tax" math={`${usd(r.yearlyTax)} a year before growth`} /></>} cells={[...t12(t.tax ?? 0),
            <span key="tax" className="flex justify-end gap-1">
              <Num label="Property taxes, your value" className={tax.u === '$' ? 'w-[76px]' : 'w-[52px]'} money={tax.u === '$'} value={tax.v} onChange={n => set('tax', n == null ? null : { ...tax, v: n })} />
              <UnitSwitch label="Property taxes" value={tax.u} onChange={u => set('tax', toUnit(tax, u, r.price))} />
            </span>, per(r.yearlyTax), ...y(z => z.expenses.tax)]} />
        ) : (
          <Tr key={k} label={name} cells={[...t12(t[k] ?? 0),
            box(name, v.expenses[k as MfPlainExpense], n => up(p => {
              const { [k as MfPlainExpense]: _, ...rest } = p.expenses;
              return { ...p, expenses: n == null ? rest : { ...rest, [k]: n } };
            })), per(v.expenses[k as MfPlainExpense]), ...y(z => z.expenses[k])]} />
        ))}
        {d.customExpenses.map((c, i) => (
          <Tr key={c.id} label={<CustomName c={c} onName={name => custom(i, { name })} onRemove={() => set('customExpenses', d.customExpenses.filter(q => q.id !== c.id))} />}
            cells={[...t12(c.t12), box(c.name || 'New expense', v.custom[i], n => custom(i, { value: n })), per(v.custom[i]), ...y(z => z.custom[i])]} />
        ))}
        <Tr label="Management, % of income" cells={[...t12(t.mgt ?? 0),
          <span key="m" className="flex justify-end gap-1"><Num label="Management fee, % of income" className="w-[46px]" value={v.mgmtPct} onChange={n => set('mgmtPct', n)} /><Unit className="w-6.5">%</Unit></span>,
          per(r.years[0].management), ...y(z => z.management)]} />
        <Tr kind="total" label="Total expenses" cells={[...t12(tot.expenses), '', per(r.years[0].totalExpenses), ...y(z => z.totalExpenses)]} />
        <Tr label="Expense ratio" cells={[tot.egi ? share(tot.expenses / tot.egi) : '', '', '', '', ...y(z => z.egi > 0 ? z.totalExpenses / z.egi : NaN, z => isFinite(z) ? share(z) : '')]} />
        <Tr kind="total" label="Net operating income" cells={[...t12(tot.noi), '', per(r.years[0].noi), ...y(z => z.noi)]} />

        <TrGroup label="Cash flow" span={10} />
        <Tr label={<>Replacement reserves<Term k="reserves" math={`${count(r.units)} units × ${usd(d.reservesPerUnit)} = ${usd(r.units * d.reservesPerUnit)} a year`} /></>} cells={['', '',
          <span key="r" className="flex justify-end gap-1"><Num label="Replacement reserves, dollars per unit a year" className="w-[46px]" value={d.reservesPerUnit} onChange={n => set('reservesPerUnit', n ?? 0)} /><Unit className="w-[42px]">/unit</Unit></span>,
          '', ...y(z => -z.reserves)]} />
        <Tr label="First loan payments" cells={['', '', '', '', ...y(z => -z.loan1)]} />
        {d.loan2 && <Tr label="Second loan payments" cells={['', '', '', '', ...y(z => -z.loan2)]} />}
        {d.mode !== 'solo' && <Tr label="Asset management" cells={['', '', <span key="a" className="text-xs text-muted-foreground">{termsOf(d).assetMgmt}% of income</span>, '', ...y(z => -z.assetMgmt)]} />}
        {sum(r.reno.later) > 0 && <Tr label="CapEx paid from cash flow" cells={['', '', '', '', ...y(z => -z.capex)]} />}
        <Tr kind="total" label="Cash flow" cells={['', '', '', '', ...y(z => z.cashFlow)]} />
        <Tr label="Cash-on-cash" cells={['', '', '', '', ...y(z => z.cashOnCash, z => share(z))]} />
        <Tr label="Debt coverage, actual payments" cells={['', '', '', '', ...y(z => z.dscrActual, ratio)]} />
        <Tr label="Debt coverage, with principal" cells={[tot.egi && r.price > 0 ? ratio(r.t12Dscr) : '', '', '', '', ...y(z => z.dscr, ratio)]} />
      </Grid>
      <Foot>Your value is a yearly amount in today’s dollars. Empty a box to follow the T12 again. Each year adds the growth set in Yearly assumptions. Expense ratio is total expenses ÷ effective gross income. Debt coverage is after replacement reserves.</Foot>
    </Card>
  );
}
export const ratio = (x: number): string => isFinite(x) ? x.toFixed(2) : 'No loan';
export const CustomName = ({ c, onName, onRemove }: { c: { name: string }; onName: (v: string) => void; onRemove: () => void }) => (
  <span className="flex items-center gap-1.5"><Text label="Expense name" placeholder="Expense name" value={c.name} onChange={onName} className="w-full max-w-60" /><Lnk label={`Remove ${c.name || 'expense'}`} onClick={onRemove}>Remove</Lnk></span>
);
