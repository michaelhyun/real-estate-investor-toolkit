/* One-page deal summary, printed or saved as a PDF from its own window. It may
   be shown to a seller or lender, so it leaves out the notes and the most you
   can pay. */

import { type MfDeal, type MfResult, type MfTargets } from '@reit/core';
import { escapeHtml as esc } from '@/components/ui';
import { share, times, usd } from './parts';
import { TARGET_NAMES, addressText, shown, verdict, type Tone } from './results';

const CSS = `
  @page { size: letter; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; background: #fff; color: #1f2734; font: 14px/1.35 'Source Sans 3', 'Segoe UI', system-ui, sans-serif; font-variant-numeric: tabular-nums; }
  main { width: 816px; min-height: 1050px; margin: 0 auto; padding: 40px 48px 32px; display: flex; flex-direction: column; gap: 16px; }
  .top, .line { display: flex; justify-content: space-between; gap: 10px; }
  .top b { font-size: 17px; font-weight: 800; color: #0e141f; }
  .mute { color: #5b6372; }
  h1 { margin: 0; font-size: 30px; font-weight: 800; letter-spacing: -.015em; line-height: 1.1; color: #0e141f; }
  p { margin: 4px 0 0; }
  h2 { margin: 0; padding-bottom: 4px; border-bottom: 1px solid #c5c9d0; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #5b6372; }
  .res { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
  .res div { padding: 9px 12px; background: #f2f4f7; border-radius: 8px; }
  .res span { display: block; font-size: 13px; }
  .res b { display: block; font-size: 23px; font-weight: 800; line-height: 1.3; color: #0e141f; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 4px; text-align: right; border-bottom: 1px solid #eceef1; font-weight: 400; }
  th:first-child { padding-left: 8px; text-align: left; } td:last-child, th:last-child { padding-right: 8px; }
  thead th { font-weight: 700; }
  .total, .total th, .total td { background: #e8ecfe; font-weight: 700; color: #0e141f; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 16px 32px; }
  .line { padding: 3px 8px; } .line b { color: #0e141f; }
  .foot { margin-top: auto; font-size: 13px; }`;
const INK: Record<Tone, string> = { met: '#1f6b38', missed: '#a33620', note: '#8a4a12', none: '#5b6372' };

export function buildMfReport(d: MfDeal, r: MfResult, t: MfTargets, ready: boolean): string {
  const Y = r.years, n = (s: string) => ready ? s : '–';
  const row = (name: string, t12: string, cells: string[], total = false) => `<tr${total ? ' class="total"' : ''}><th scope="row">${name}</th><td>${t12}</td>${cells.map(c => `<td>${n(c)}</td>`).join('')}</tr>`;
  const years = (f: (y: MfResult['years'][number]) => number) => Y.map(y => usd(f(y)));
  const seller = (v: number) => r.t12.egi ? usd(v) : '';
  const block = (title: string, rows: [string, string, boolean?][]) => `<section><h2>${title}</h2>${rows.map(([a, b, total]) => `<div class="line${total ? ' total' : ''}"><span>${a}</span><b>${b}</b></div>`).join('')}</section>`;
  const terms = d.mode === 'jv' ? d.terms.jv : d.terms.syndication, loi = d.mode === 'syndication' ? 'LP IRR' : 'IRR';
  const years2 = (a: number[]) => a[0] === a[4] ? `${a[0]}%` : `${a[0]}% to ${a[4]}%`;
  const funded = d.mode === 'solo' ? 'Funded by the buyer alone' : `Funded by ${d.mode === 'jv' ? 'a joint venture' : 'syndication'}`;
  const partners: [string, string, boolean?][] = d.mode === 'syndication' ? [
    ['Preferred return', `${terms.pref}% a year`], ['Profit split, LP / GP', `${d.lpSplit}% / ${+(100 - d.lpSplit).toFixed(2)}%`],
    [`${usd(d.lpInvestment)} returns`, n(usd(d.lpInvestment * r.multiple))], ['LP equity multiple', n(times(r.multiple))]]
    : d.mode === 'jv' && r.you && r.partner ? [
      ['Cash, sponsor / partner', `${d.jvCash}% / ${+(100 - d.jvCash).toFixed(2)}%`], ['Profit, sponsor / partner', `${d.jvProfit}% / ${+(100 - d.jvProfit).toFixed(2)}%`],
      ['Sponsor IRR and multiple', n(`${share(r.you.irr)}, ${times(r.you.multiple)}`)], ['Partner IRR and multiple', n(`${share(r.partner.irr)}, ${times(r.partner.multiple)}`)]]
      : [['Cash invested', n(usd(r.cashNeeded))], ['Total returned', n(usd(r.deal.total))], ['Equity multiple', n(times(r.multiple))]];
  const based = [d.t12Period && `the T12 for ${esc(d.t12Period)}`, d.rentRollDate && `the rent roll dated ${esc(d.rentRollDate)}`].filter(Boolean).join(' and ');
  const taxRate = d.tax?.u === '%' ? `${d.tax.v}% of price` : usd(r.yearlyTax);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(d.name || 'Deal')} summary</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@400;600;700;800&display=swap"><style>${CSS}</style></head><body><main>
<div class="top"><b>BlueDoor Investor Toolkit</b><span class="mute">${new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</span></div>
<div><h1>${esc(d.name || 'Untitled deal')}</h1><p class="mute">${[esc(addressText(d)), `${r.units} units${d.yearBuilt ? `, built ${esc(d.yearBuilt)}` : ''}`, funded].filter(Boolean).join('. ')}.</p></div>
<div class="res"><div><span class="mute">LOI price</span><b>${usd(r.price)}</b><span class="mute">${r.units ? `${usd(r.price / r.units)} a unit` : ''}</span></div>${(['dscr', 'coc', 'irr'] as const).map(k => {
    const v = verdict(r, t, k, ready);
    return `<div><span class="mute">${k === 'irr' ? loi : TARGET_NAMES[k]}</span><b>${n(shown(r, k))}</b><span style="color:${INK[v.tone]};font-weight:600">${v.text}</span></div>`;
  }).join('')}</div>
<section><h2>Five-year pro forma</h2><table><thead><tr><th></th><th>T12</th>${Y.map((_, i) => `<th>Year ${i + 1}</th>`).join('')}</tr></thead><tbody>
${row('Income', seller(r.t12.egi), years(y => y.egi))}${row('Expenses', seller(-r.t12.expenses), years(y => -y.totalExpenses))}${row('NOI', seller(r.t12.noi), years(y => y.noi), true)}
${row('Replacement reserves', '', years(y => -y.reserves))}${row('Loan payments', '', years(y => -y.debt))}${d.mode !== 'solo' ? row('Asset management fee', '', years(y => -y.assetMgmt)) : ''}${r.reno.laterTotal ? row('CapEx from cash flow', '', years(y => -y.capex)) : ''}
${row('Cash flow', '', years(y => y.cashFlow), true)}${row('Cash-on-cash', '', Y.map(y => share(y.cashOnCash)))}</tbody></table></section>
<div class="two">
${block('Acquisition costs', [['Purchase price', usd(r.price)], ['Closing costs', usd(r.totalClosing)], ['Reserves', usd(r.totalReserves)], ['Capital improvements', usd(r.reno.upfront)], ...(d.repairs ? [['Repairs and maintenance', usd(d.repairs)] as [string, string]] : []), ['Total acquisition cost', usd(r.totalCost), true], ['Cash needed after the loan', usd(r.cashNeeded), true]])}
${block('Loan and sale', [['Loan amount', usd(r.loan)], ['Interest rate', `${d.rate}%`], ['Interest-only', d.io ? `${d.io} ${d.io === 1 ? 'year' : 'years'}` : 'None'], ...(d.loan2 ? [['Second loan', `${usd(r.loan2)} at ${d.loan2.rate}%`] as [string, string]] : []), ['Reversion cap rate, Year 5', `${d.exitCap}%`], ['Sale price', n(usd(r.salePrice))], ['Net sale proceeds', n(usd(r.netSale))]])}
${block(d.mode === 'solo' ? 'Return' : 'Partner terms', partners)}
${block('Main assumptions', [['Vacancy, Year 1 to Year 5', years2(d.vacancy)], ['Rent growth', `${years2(d.growth)} a year`], ['Growth in expenses', `${years2(d.expenseGrowth)} a year`], ['Units renovated', `${r.reno.units} of ${r.units}`], ['Property taxes', taxRate], ['Replacement reserves', `${usd(d.reservesPerUnit)} a unit`]])}
</div>
<p class="mute foot">${based ? `Based on ${based}. ` : ''}Estimates for screening, not an offer.</p></main></body></html>`;
}
