/* The toolkit's tools, in nav order. A plain module (no 'use client') so the
   server-rendered home page and the client shell can both read it. */

export const TOOLS = [
  { id: 'deal', icon: 'home_work', name: 'Residential Underwriter', short: 'Residential Underwriter', href: '/deal', group: 'Calculators',
    desc: 'Rental or flip: cash flow, returns, scenarios & sensitivity' },
  { id: 'multifamily', icon: 'apartment', name: 'Multifamily Underwriter', short: 'Multifamily Underwriter', href: '/multifamily', group: 'Calculators',
    desc: 'Apartment deals: LOI price, five-year pro forma, renovations & partner returns' },
  { id: 'mortgage', icon: 'account_balance', name: 'Mortgage Calculator', short: 'Mortgage', href: '/mortgage', group: 'Calculators',
    desc: 'Payment breakdown, amortization & extra-payment savings' },
  { id: 'tax', icon: 'receipt_long', name: 'Income Tax Calculator', short: 'Income Tax', href: '/tax', group: 'Calculators',
    desc: 'Federal & California, marginal vs effective, capital gains' },
  { id: 'portfolio', icon: 'donut_small', name: 'Portfolio ROE Dashboard', short: 'Portfolio', href: '/portfolio', group: 'Portfolio',
    desc: 'Equity, cash flow & return on equity across your rentals' },
];

export const GROUPS = ['Calculators', 'Portfolio'];
