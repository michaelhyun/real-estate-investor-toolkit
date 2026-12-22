/* The multifamily tools, apart from how they are reached or where deals live. */

import { z } from 'zod';
import {
  MF_CAPEX_ITEMS, MF_EXPENSES, MF_INCOME, MF_PERIODS, MF_TARGET_KEYS, computeMf, defaultMfDeal, mfAddStats, mfApplyFill, mfHasData, mfLimits,
  mfMeets, mfStampClaude, mfT12Totals, mfTypeStats, normalizeMfDeal, normalizeMfTargets, type MfDeal, type MfFill, type MfFillResult, type MfTargets,
} from '@reit/core';

export interface Row { id: string; name: string; data: unknown; updated_at: string }
export interface Store {
  list(): Promise<Row[]>;
  get(id: string): Promise<Row | null>;
  insert(deal: MfDeal): Promise<void>;
  /** saves over the version stamped `base`; false when somebody saved since */
  update(deal: MfDeal, base: string | undefined): Promise<boolean>;
  targets(): Promise<unknown>;
}

/* ------------------------------------------------------------------ inputs */
const n = (d: string) => z.number().describe(d).optional();
const s = (d: string) => z.string().max(20000).describe(d).optional();
const amount = (d: string) => z.strictObject({ v: z.number(), u: z.enum(['%', '$']) }).describe(d).optional();
const own = (d: string) => z.number().nullable().describe(`${d}. Null follows the rent roll or T12`).optional();
const five = (d: string) => z.array(z.number()).length(5).describe(`${d}, percent, one number for each of Years 1 to 5`).optional();
const rows: z.ZodTypeAny = z.strictObject(Object.fromEntries([...MF_INCOME, ...MF_EXPENSES, ['mgt', 'Management fee'] as const].map(([k, name]) => [k, n(name)])));
const terms = z.strictObject({
  pref: n('Preferred return, percent a year'), acquisition: amount('Acquisition fee, of price'), organization: amount('Organization and due diligence fee, of price'),
  assetMgmt: n('Asset management fee, percent of effective gross income'), disposition: amount('Disposition fee, of sale price'),
}).optional();
const unit = z.strictObject({
  unit: z.string().max(40).describe('Unit number only, never a tenant name'), sqft: z.number().min(0), status: z.enum(['occupied', 'notice', 'vacant']),
  leaseEnd: z.string().max(20).describe('YYYY-MM-DD, or empty').optional(), market: z.number().describe('Market rent a month').optional(),
  rent: z.number().describe('Current rent a month. 0 when vacant').optional(), balance: z.number().describe('Balance owed').optional(),
});

/* Typed loosely on purpose: spelling this many fields out in the types makes
   the compiler run for minutes. zod still checks every value that comes in. */
const FIELDS: z.ZodRawShape = {
  name: s('Property name'), addresses: z.array(z.string().max(300)).max(20).describe('One for each property').optional(), yearBuilt: s('Year built'),
  notes: s('Private deal notes. No tenant names'), rentRollDate: s('Date on the rent roll'), t12Period: s('Months the T12 covers, such as Nov 2024 to Oct 2025'),
  mode: z.enum(['solo', 'jv', 'syndication']).describe('How the deal is funded. Default syndication').optional(), price: n('LOI price. Set it only when the person gave one'),
  buildings: z.array(z.strictObject({
    name: z.string().min(1).max(120),
    types: z.array(z.strictObject({
      name: z.string().min(1).max(120).describe('Unit type, such as 2 bed / 1 bath'),
      list: z.array(unit).max(3000).describe('Every unit of this type. Preferred').optional(),
      units: n('Only without a list: number of units'), occupied: n('Only without a list: occupied units'), sqft: n('Only without a list: average square feet'),
      rent: n('Only without a list: average rent of occupied units'), market: z.number().nullable().describe('Market rent for the type. Leave out to use the listed units').optional(),
    })).min(1).max(100),
  })).max(50).describe('The rent roll. A building you send replaces that whole building; ones you leave out stay').optional(),
  t12: z.strictObject({ t12: rows.optional(), t6: rows.optional(), t3: rows.optional() })
    .describe("The seller's actual dollars for the last 12, 6 and 3 months. Never annualize. Add the seller's accounts up into these rows").optional(),
  customExpenses: z.array(z.strictObject({ name: z.string().min(1).max(120), t12: n('T12 dollars'), t6: n('T6 dollars'), t3: n('T3 dollars'), value: own('Your value for Year 1') })).max(50)
    .describe('Expense lines that fit none of the rows').optional(),
  unitsOverride: own('Unit count, only when it should differ from the rent roll'), sqftOverride: own('Rentable square feet, only when it should differ'),
  down: amount('Down payment. Default 20%'), rate: n('Loan rate, percent'), amort: n('Loan term, years'), io: n('Interest-only years'),
  loan2: z.strictObject({ amount: z.number(), rate: z.number(), amort: z.number(), io: z.number() }).nullable().describe('Second loan').optional(),
  points: n('Loan points, percent of the loan'), guarantor: amount('Guarantor fee, of the loan'),
  terms: z.strictObject({ syndication: terms, jv: terms }).optional(),
  ownCash: n("Your own share of a syndication's cash, percent"), lpSplit: n("Investors' share of profit after the preferred return, percent"),
  hurdle: n('Investor IRR, percent, above which lpSplit2 applies. 0 is off'), lpSplit2: n("Investors' share above the hurdle, percent"),
  jvCash: n('Your share of JV cash, percent'), jvProfit: n('Your share of JV profit, percent'),
  legal: amount('Legal'), appraisal: amount('Appraisal'), title: amount('Title'), dueDiligence: amount('Due diligence'), transferTax: amount('Transfer and mortgage taxes'),
  otherClosing: amount('Other closing costs'), capitalReserves: n('Capital reserves, dollars'), insuranceMonths: n('Months of insurance reserved'), taxMonths: n('Months of property tax reserved'),
  repairs: n('Repairs and maintenance at purchase, dollars'),
  renovations: z.array(z.strictObject({
    building: s('Building name, needed when two buildings share a unit type'), type: z.string().describe('Unit type name as on the rent roll'),
    units: n('Units to renovate'), cost: n('Cost per unit'), newRent: own('Rent after the work'), startMonth: n('Month the first unit starts, from 1'),
    unitsPerMonth: n('Units started a month'), monthsEmpty: n('Months each unit sits empty'),
  })).max(200).optional(),
  capex: z.array(z.strictObject({ item: z.enum(MF_CAPEX_ITEMS), name: s('Name, for Other'), cost: z.number(), year: z.number().int().min(1).max(5).optional() })).max(100)
    .describe('Building-wide work. Replaces the whole list').optional(),
  contingency: amount('Contingency on all work'), exitCap: n('Reversion cap rate, percent'), sellingCosts: amount('Selling costs, of sale price'), reservesLeft: amount('Capital reserves left at the sale'),
  gsr: own('Gross scheduled rent a year'), nonRevenue: own('Non-revenue units, dollars a year'), utility: own('Utility reimbursement a year'), otherIncome: own('Fees and other income a year'),
  tax: amount('Property taxes for Year 1: % of price, or dollars'),
  expenses: z.strictObject(Object.fromEntries(MF_EXPENSES.filter(e => e[0] !== 'tax').map(([k, name]) => [k, n(name)])))
    .describe("Year 1 plan for each expense, when it should differ from the T12. Leave out to follow the T12").optional(),
  mgmtPct: own('Property management, percent of income'), reservesPerUnit: n('Replacement reserves, dollars per unit a year. Default 250'),
  growth: five('Rent growth'), vacancy: five('Vacancy'), concessions: five('Concessions'), lossToLease: five('Loss to lease'), unpaid: five('Unpaid rent'), expenseGrowth: five('Expense growth'),
};
const deal = z.strictObject(FIELDS);
const id = z.string().uuid().describe('Deal id, from list_multifamily_deals');

/* ------------------------------------------------------------------ replies */
const r2 = (x: number) => (isFinite(x) ? Math.round(x * 100) / 100 : null);
const r0 = (x: number) => (isFinite(x) ? Math.round(x) : null);
const pct = (x: number) => (isFinite(x) ? Math.round(x * 1000) / 10 : null);
const reply = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data) }] });
const fail = (text: string) => ({ isError: true, content: [{ type: 'text' as const, text }] });
const NOTE = 'Screening estimate. Not tax, legal or lending advice.';

function results(d: MfDeal, targets: MfTargets) {
  const r = computeMf(d);
  const ready = mfHasData(r), limit = ready ? mfLimits(d, targets) : null;
  return {
    rent_roll: {
      buildings: d.buildings.map(b => { const x = mfAddStats(b.types.map(mfTypeStats)); return { name: b.name, unit_types: b.types.length, units: x.units, occupied: x.occupied, sqft: x.sqft, rent_a_month: r2(x.billed) }; }),
      units: r.rentRoll.units, occupied: r.rentRoll.occupied, sqft: r.rentRoll.sqft, rent_a_month: r2(r.rentRoll.billed), loss_to_lease_a_month: r2(r.rentRoll.lossToLease),
    },
    t12_totals: Object.fromEntries(MF_PERIODS.map(p => { const t = mfT12Totals(d, p); return [p, { rental_income: r2(t.rent), effective_gross_income: r2(t.egi), expenses: r2(t.expenses), noi: r2(t.noi) }]; })),
    most_you_can_pay: limit?.most ?? null, limited_by: limit?.limitedBy ?? null,
    at_this_price: d.price > 0 && ready ? {
      price: d.price, cash_needed: r0(r.cashNeeded), debt_coverage: r2(r.dscr), debt_coverage_on_t12: r2(r.t12Dscr), cash_on_cash_year_1_pct: pct(r.cashOnCash), irr_pct: pct(r.irr), equity_multiple: r2(r.multiple),
      net_sale_proceeds: r0(r.netSale), sale_price: r0(r.salePrice), going_in_cap_pct: pct(r.goingInCap), noi_by_year: r.years.map(y => r0(y.noi)), cash_flow_by_year: r.years.map(y => r0(y.cashFlow)),
    } : null,
    targets: Object.fromEntries(MF_TARGET_KEYS.map(k => [k, { target: targets[k].value, required: targets[k].required, met: d.price > 0 && ready ? mfMeets(r, targets, k) : null }])),
    note: NOTE,
  };
}

/* The one method used from McpServer. Its own signature works out the type of
   every input, which takes the compiler minutes on a schema this size. */
interface ToolServer {
  registerTool(name: string, config: { title: string; description: string; annotations: Record<string, boolean>; inputSchema: z.ZodRawShape },
    run: (args: any) => Promise<ReturnType<typeof reply> | ReturnType<typeof fail>>): unknown;
}

export function registerMultifamily(server: ToolServer, store: Store, site: string) {
  const link = (dealId: string) => `${site}/multifamily/?deal=${dealId}`;
  const goals = async () => normalizeMfTargets(await store.targets());
  const open = async (dealId: string) => { const row = await store.get(dealId); return row && normalizeMfDeal({ ...(row.data as object), id: row.id }); };
  const report = (r: MfFillResult) => ({
    ...(r.kept.length ? { kept: r.kept, kept_note: 'The person typed these, so they were left alone. Tell them, and replace one only if they ask.' } : {}),
    ...(r.problems.length ? { problems: r.problems } : {}),
  });
  const MISSING = 'There is no deal with that id in this account. Use list_multifamily_deals.';

  server.registerTool('list_multifamily_deals', {
    title: 'List multifamily deals', annotations: { readOnlyHint: true, openWorldHint: false },
    description: "The person's saved multifamily deals, newest first, with ids and links.", inputSchema: {},
  }, async () => reply({ deals: (await store.list()).map(row => {
    const d = normalizeMfDeal({ ...(row.data as object), id: row.id });
    return { id: d.id, name: d.name, addresses: d.addresses.filter(Boolean), units: computeMf(d).units, price: d.price || null, saved_at: d.savedAt ?? row.updated_at, link: link(d.id) };
  }) }));

  server.registerTool('get_multifamily_deal', {
    title: 'Read a multifamily deal', annotations: { readOnlyHint: true, openWorldHint: false },
    description: 'Everything entered in one deal, with its results. Unit lists are left out unless you ask.',
    inputSchema: { id, include_units: z.boolean().describe('Also return every unit on the rent roll').optional() },
  }, async a => {
    const d = await open(a.id);
    if (!d) return fail(MISSING);
    const { filled, photo, ...inputs } = d;
    const buildings = a.include_units ? d.buildings : d.buildings.map(b => ({ ...b, types: b.types.map(({ list, ...t }) => ({ ...t, listed_units: list.length })) }));
    return reply({ link: link(d.id), inputs: { ...inputs, buildings }, results: results(d, await goals()) });
  });

  server.registerTool('create_multifamily_deal', {
    title: 'Create a multifamily deal', annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    description: 'Saves a new deal from a rent roll and T12. Send what the files say and what the person told you; leave out assumptions they did not give, and the defaults apply. Check the returned totals against the totals printed in the files. Tenant names are refused.',
    inputSchema: { deal },
  }, async a => {
    const r = mfApplyFill(defaultMfDeal(), a.deal as MfFill);
    const d = mfStampClaude({ ...r.deal, name: r.deal.name.trim() || r.deal.addresses[0]?.split(',')[0]?.trim() || 'Untitled deal' });
    const twins = (await store.list()).filter(x => x.name.trim().toLowerCase() === d.name.toLowerCase());
    await store.insert(d);
    return reply({ saved: true, id: d.id, name: d.name, link: link(d.id),
      ...(twins.length ? { same_name: twins.map(t => link(t.id)), same_name_note: 'Another deal already has this name. Tell the person in case this is a duplicate.' } : {}), ...report(r), results: results(d, await goals()) });
  });

  server.registerTool('update_multifamily_deal', {
    title: 'Update a multifamily deal', annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    description: "Changes the fields you send and leaves the rest. A number the person typed on the page is kept and returned under `kept`. Only when the person has asked to replace it, name it in `replace`.",
    inputSchema: { id, deal, replace: z.array(z.string().max(200)).max(200).describe("Fields to overwrite even though the person typed them, as named in `kept`, such as price or t12.t12.gpr. A group name such as t12 covers everything in it").optional() },
  }, async a => {
    /* a save on the page can land between the read and the write: read again */
    for (let tries = 0; tries < 3; tries++) {
      const cur = await open(a.id);
      if (!cur) return fail(MISSING);
      const r = mfApplyFill(cur, a.deal as MfFill, a.replace);
      const d = r.changed.length ? mfStampClaude(r.deal, cur.savedAt) : cur;
      if (!r.changed.length || await store.update(d, cur.savedAt)) {
        return reply({ saved: r.changed.length > 0, link: link(d.id), changed: r.changed, ...report(r), results: results(d, await goals()) });
      }
    }
    return fail('The deal kept changing while this was saving, so nothing was saved. Try again in a minute.');
  });

  server.registerTool('calculate_multifamily_deal', {
    title: 'Calculate without saving', annotations: { readOnlyHint: true, openWorldHint: false },
    description: 'Results for a deal without saving anything. Give an id to start from a saved deal and test changes to it, or leave it out to start from the defaults.',
    inputSchema: { id: id.optional(), deal },
  }, async a => {
    const cur = a.id ? await open(a.id) : defaultMfDeal();
    if (!cur) return fail(MISSING);
    /* nothing is saved, so every value may be tried */
    const all = Object.keys(a.deal);
    const r = mfApplyFill(cur, a.deal as MfFill, all);
    return reply({ saved: false, ...(r.problems.length ? { problems: r.problems } : {}), results: results(r.deal, await goals()) });
  });
}
