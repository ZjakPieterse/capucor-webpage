// A package built from parts, as stored on a proposal (new pricing model, Build
// 1): what is frozen, what each part says, and strict reading. The wording is
// the text Zjak approved on 29 December 2026; it is what a client signs.

import { describe, expect, it } from 'vitest';
import { buildOption } from '@/lib/builtOption';
import {
  builtAddonsToSign,
  createdEmailContent,
  normaliseChosenAddons,
  optionLineItems,
  optionMonthly,
  readOptions,
} from '@/lib/proposalOptions';
import { extrasOffered, readStepState, signSelection, stepQuery, stepsFor } from '@/lib/proposalThread';
import v1Options from './fixtures/built-v1-options.json';
import { NO_EXTRAS, accounting, contractor, ladder, option } from './helpers/built-package';

const json = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const names = (o: ReturnType<typeof option>, addons = o.default_addons) =>
  optionLineItems(o, addons).map((l) => [l.name, l.price]);

describe('the R7 280 example', () => {
  const o = option(contractor(), { personalTaxPeople: 2 });

  it('stores only the service parts in the base, and shows every line once', () => {
    expect(o.base_monthly_zar).toBe(7130);
    expect(names(o)).toEqual([
      ['Accounting and tax, with a monthly business review', 2560],
      ['Bookkeeping, updated every week', 2150],
      ['VAT returns', 570],
      ['Supplier bills', 680],
      ['Payroll for 10 employees, paid every month and every week', 1170],
      ['Personal tax returns for 2 people', 150],
    ]);
    expect(optionMonthly(o, o.default_addons)).toBe(7280);
    expect(createdEmailContent([o])).toMatchObject({
      totalChargeZAR: 7280,
      options: [{ tierName: 'Finance Team Subscription', monthlyZAR: 7280 }],
    });
  });

  it('prices every extra on offer, chosen or not', () => {
    expect(o.addon_prices).toMatchObject({ 'priority-support': 950, 'kpi-pulse': 950, 'personal-tax:1': 75, 'personal-tax:10': 750 });
    expect(Object.keys(o.addon_prices)).toHaveLength(12);
  });

  it('freezes the approved schedule, allowances and fee notes', () => {
    expect(o.wording.chips).toEqual(['R5m to R10m', 'up to 150 transactions', 'VAT registered', '10 employees']);
    expect(o.wording.schedule).toMatchSnapshot('schedule');
    expect(o.wording.exclusions).toMatchSnapshot('exclusions');
    expect(o.wording.allowances).toMatchSnapshot('allowances');
    expect(o.wording.feeNotes[0]).toBe(
      'Billed monthly in advance, from 1 March 2027. Until then, your current plan and fee stay as they are.',
    );
    expect({ ours: o.wording.ours, yours: o.wording.yours }).toMatchSnapshot('duties');
    expect({ extras: o.wording.extras, lines: o.wording.extraLines['personal-tax:2'] }).toMatchSnapshot('extras');
  });
});

describe('each part changes its own words and nothing else', () => {
  const full = option();
  const diff = (a: string[], b: string[]) => ({
    gone: a.filter((x) => !b.includes(x)).map((x) => x.slice(0, 32)),
    added: b.filter((x) => !a.includes(x)).map((x) => x.slice(0, 32)),
  });
  const change = (over: Parameters<typeof accounting>[0]) => {
    const o = option(contractor({ accounting: accounting(over) }));
    return {
      fees: diff(full.line_items.map((l) => l.name), o.line_items.map((l) => l.name)),
      schedule: diff(full.wording.schedule, o.wording.schedule),
      exclusions: diff(full.wording.exclusions, o.wording.exclusions),
      ours: diff(full.wording.ours, o.wording.ours),
      yours: diff(full.wording.yours, o.wording.yours),
    };
  };
  const none = { gone: [], added: [] };

  it('no supplier bills', () => {
    expect(change({ supplierManagement: false })).toEqual({
      fees: { gone: ['Supplier bills'], added: [] },
      schedule: { gone: ['Supplier bills: we record the bi'], added: [] },
      exclusions: { gone: [], added: ['Supplier bills (not part of this'] },
      ours: { gone: ['Record your supplier bills and c'], added: [] },
      yours: { gone: ['Send us your supplier bills as t'], added: [] },
    });
  });
  // Customer invoicing is recorded, never priced (Zjak, 2027-01-02).
  it('no payment matching', () => {
    expect(change({ xeroInvoicing: false })).toEqual({
      fees: none,
      schedule: { gone: ['Customer invoicing from Xero: yo'], added: [] },
      exclusions: { gone: [], added: ['Matching customer payments to yo'] },
      ours: { gone: ['Match the payments you receive t'], added: [] },
      yours: { gone: ['Create and send your invoices in'], added: [] },
    });
  });
  it('invoicing not agreed yet, as from the website: no promise to match before it is', () => {
    expect(change({ xeroInvoicing: null })).toEqual({
      fees: none,
      schedule: { gone: ['Customer invoicing from Xero: yo'], added: ["Customer invoicing from Xero, if"] },
      exclusions: none,
      ours: { gone: ['Match the payments you receive t'], added: ["Agree with you whether you'll se"] },
      yours: { gone: ['Create and send your invoices in'], added: ["Tell us if you'd like to send yo"] },
    });
  });
  it('whatever was agreed, sending invoices and collecting debt stay with the client', () => {
    for (const xeroInvoicing of [true, false, null]) {
      const o = option(contractor({ accounting: accounting({ xeroInvoicing }) }));
      expect(o.wording.exclusions).toContain('Creating or sending invoices to your customers, and collecting what they owe you');
      expect(o.base_monthly_zar).toBe(full.base_monthly_zar);
    }
  });
  it('not VAT registered', () => {
    expect(change({ vatRegistered: false })).toEqual({
      fees: { gone: ['VAT returns'], added: [] },
      schedule: { gone: ['VAT returns (VAT201), prepared a'], added: [] },
      exclusions: { gone: [], added: ['VAT returns, because you told us'] },
      ours: none,
      yours: none,
    });
  });
  it.each([
    ['monthly', 'Bookkeeping, updated every month', 'Books updated every month: we re'],
    ['daily', 'Bookkeeping, updated every worki', 'Books updated every working day:'],
  ] as const)('%s books', (processing, fee, line) => {
    const c = change({ processing });
    expect(c.fees.added.map((x) => x.slice(0, 32))).toEqual([fee.slice(0, 32)]);
    expect(c.schedule).toEqual({ gone: ['Books updated every week: we pro'], added: [line] });
    expect([c.exclusions, c.ours, c.yours]).toEqual([none, none, none]);
  });
  it('a quarterly review', () => {
    const c = change({ review: 'quarterly' });
    expect(c.schedule).toEqual({ gone: ['Monthly business review: a repor'], added: ['Quarterly business review: a rep'] });
    expect([c.exclusions, c.ours, c.yours]).toEqual([none, none, none]);
  });
  it('no payroll', () => {
    const o = option(contractor({ payroll: null }));
    expect(o.wording.exclusions).toContain('Payroll (not part of this package)');
    expect(o.wording.exclusions.join()).not.toMatch(/CCMA/);
    expect([...o.wording.schedule, ...o.wording.ours, ...o.wording.yours].join()).not.toMatch(/payroll|payslip|EMP201/i);
    expect(o.wording.allowances.map((a) => a.slug)).toEqual(['accounting', 'bookkeeping']);
  });
});

describe('pay cycles', () => {
  const pay = (...frequencies: ('monthly' | 'fortnightly' | 'weekly')[]) =>
    option(contractor({ payroll: { employeesOrdinal: 2010, frequencies } }));
  it.each([
    [['monthly'], 'every month', true, false],
    [['fortnightly'], 'every two weeks', false, true],
    [['weekly'], 'every week', false, true],
    [['weekly', 'monthly'], 'every month and every week', true, true],
    [['weekly', 'fortnightly', 'monthly'], 'every month, every two weeks and every week', true, true],
  ] as const)('%j', (frequencies, words, monthly, wages) => {
    const o = pay(...frequencies);
    expect(o.line_items.at(-1)!.name).toBe(`Payroll for 10 employees, paid ${words}`);
    expect(o.wording.schedule).toContain(`Payroll and payslips for every pay run (paid ${words})`);
    const all = [...o.wording.ours, ...o.wording.yours].join('\n');
    expect(all.includes('17:00, two business days before pay day')).toBe(monthly);
    expect(all.includes('Send us the hours for every pay run by the time we agreed with you.')).toBe(wages);
  });
});

// The website no longer asks (Zjak, 2026-12-31): the wording covers every cycle.
describe('pay cycles not asked', () => {
  const o = option(contractor({ payroll: { employeesOrdinal: 2010, frequencies: [] } }));
  const all = [...o.wording.ours, ...o.wording.yours].join('\n');
  it('names no cycle in the fee, and every cycle in the schedule', () => {
    expect(o.line_items.at(-1)!.name).toBe('Payroll for 10 employees');
    expect(o.wording.schedule).toContain(
      'Payroll and payslips for every pay run (every month, every two weeks, every week or a mix, as you pay your staff)',
    );
  });
  it('agrees the pay days and gives both cut-offs', () => {
    expect(all).toContain('Agree your pay days with you before your first pay run.');
    expect(all).toContain('Tell us how often you pay your staff, and on which days.');
    expect(all).toContain('17:00, two business days before pay day');
    expect(all).toContain('by the time we agreed with you');
  });
  it('costs the same as any other cycle', () => {
    const weekly = option(contractor({ payroll: { employeesOrdinal: 2010, frequencies: ['weekly'] } }));
    expect(o.base_monthly_zar).toBe(weekly.base_monthly_zar);
  });
});

describe('payroll on its own', () => {
  const o = option(contractor({ accounting: null, payroll: { employeesOrdinal: 2001, frequencies: ['monthly'] } }));
  it('keeps the R750 minimum, the live slug and its own words', () => {
    expect(o).toMatchObject({ tier_slug: 'payroll-only', base_monthly_zar: 750 });
    expect(names(o)).toEqual([['Payroll for 1 employee, paid every month', 750]]);
    expect(o.wording.exclusions[0]).toBe('Accounting, bookkeeping, business tax returns and VAT returns (not part of this package)');
    expect(o.wording.exclusions.join()).not.toMatch(/VAT registration|R2.3 million/);
    expect([...o.wording.ours, ...o.wording.yours].join()).not.toMatch(/books|Xero|CIPC filings/);
  });
  it('offers priority support and personal tax, never the pulse', () => {
    expect(extrasOffered(o).map((e) => e.slug)).toEqual(['priority-support', 'personal-tax']);
    expect(stepsFor([{ option: o }], { option: o })).toEqual(['welcome', 'extras', 'review', 'sign']);
  });
});

describe('a one-person business on a yearly review', () => {
  const solo = contractor({
    accounting: accounting({ revenueOrdinal: 3001, transactionsOrdinal: 3001, vatRegistered: false, processing: 'monthly', review: 'yearly', xeroInvoicing: false, supplierManagement: false }),
    payroll: null,
    party: { legalForm: 'sole-proprietor', legalName: 'Sam Example' },
  });
  const o = option(solo);
  it('takes the reduction off inside the accounting line', () => {
    expect(names(o)[0]![0]).toBe('Accounting and tax, with a yearly business review');
    expect(o.base_monthly_zar).toBeLessThan(option({ ...solo, accounting: { ...solo.accounting!, review: 'quarterly' } }).base_monthly_zar);
  });
  it('says the owner’s own return is included', () => {
    expect(o.wording.extras.at(-1)!.description).toBe(
      'For your partner or family members. Your own return is already in your package. We prepare and submit one income tax return for each person, every year.',
    );
    expect(o.wording.exclusions).toContain(
      'Provisional tax returns for directors, partners or family members in their own names, which we quote on request. Your own are included.',
    );
    // Payroll on its own holds no tax return, so the normal line stays.
    const payroll = option({ ...solo, accounting: null, payroll: { employeesOrdinal: 2003, frequencies: ['monthly'] } });
    expect(payroll.wording.extras.at(-1)!.description).toMatch(/^For you, your partner/);
  });
  it('is refused above R2.5m or with VAT', () => {
    const refused = buildOption({ ...solo, accounting: { ...solo.accounting!, vatRegistered: true } }, NO_EXTRAS, ladder, '2027-03-01');
    expect(refused.ok).toBe(false);
  });
});

describe('extras', () => {
  const o = option(contractor(), { personalTaxPeople: 2 });
  it('all on, all off, one and ten people', () => {
    expect(optionMonthly(o, [])).toBe(7130);
    expect(optionMonthly(o, ['priority-support', 'kpi-pulse', 'personal-tax:10'])).toBe(9780);
    expect(names(o, ['personal-tax:1']).at(-1)).toEqual(['Personal tax returns for 1 person', 75]);
  });
  it('a reload keeps the choice and the total', () => {
    const state = { step: 'extras' as const, tierSlug: 'custom', ticks: { 'priority-support': 1, 'kpi-pulse': 1, 'personal-tax': 3 } };
    const again = readStepState(new URLSearchParams(stepQuery('', state)), [{ option: o }]);
    expect(again).toEqual(state);
    expect(optionMonthly(o, signSelection({ option: o }, again.ticks).addons)).toBe(7130 + 950 + 950 + 225);
  });
  it('a direct link to Sign opens there with the extras in the proposal', () => {
    const state = readStepState(new URLSearchParams('step=sign'), [{ option: o }]);
    expect(state).toEqual({ step: 'sign', tierSlug: 'custom', ticks: { 'personal-tax': 2 } });
  });
  it('the pulse needs weekly or daily books', () => {
    const monthly = option(contractor({ accounting: accounting({ processing: 'monthly' }) }));
    expect(extrasOffered(monthly).map((e) => e.slug)).toEqual(['priority-support', 'personal-tax']);
    expect(normaliseChosenAddons(monthly, ['kpi-pulse'])).toEqual([]);
    expect(buildOption(monthly.built, { ...NO_EXTRAS, kpiPulse: true }, ladder, '2027-03-01').ok).toBe(false);
  });
  it('signing refuses an unknown extra or one extra twice', () => {
    expect(builtAddonsToSign(o, ['personal-tax:2'])).toEqual(['personal-tax:2']);
    expect(builtAddonsToSign(o, [])).toEqual([]);
    for (const bad of [['whatsapp-support'], ['personal-tax:11'], ['personal-tax:1', 'personal-tax:2'], ['kpi-pulse', 'kpi-pulse']]) {
      expect(builtAddonsToSign(o, bad)).toBeNull();
    }
  });
});

// Issued by the code before Xero was included (made-up clients, v1, price list
// 2000+n): they must show, and sign, exactly as they were sent.
describe('proposals sent before Xero was included', () => {
  it.each([
    ['invoicing', 1950, 'Customer invoicing from Xero'],
    ['suppliers', 2600, 'Xero plan for supplier bills'],
    ['both', 5880, 'Customer invoicing from Xero'],
    ['neither', 1500, null],
  ] as const)('%s: still R%i, with its own Xero line', (key, total, xeroLine) => {
    const stored = v1Options[key];
    const read = readOptions([stored], 'custom');
    if (read.kind !== 'ok') throw new Error(read.kind);
    const o = read.options[0]!;
    expect(o).toEqual(stored);
    expect(optionMonthly(o, o.default_addons)).toBe(total);
    const line = optionLineItems(o, []).find((l) => l.slug === 'xero');
    expect(line && [line.name, line.price]).toEqual(xeroLine ? [xeroLine, 450] : undefined);
  });
  it('a v1 package with the Xero line missing, or a new one with it, is damaged', () => {
    const v1 = json(v1Options.suppliers);
    v1.line_items = v1.line_items.filter((l) => l.slug !== 'xero');
    v1.base_monthly_zar -= 450;
    expect(readOptions([v1], 'custom').kind).toBe('damaged');
    expect(readOptions([{ ...v1Options.suppliers, built: { ...v1Options.suppliers.built, v: 2 } }], 'custom').kind).toBe('damaged');
  });
  it('an unanswered invoicing question is damage in v1, and allowed since', () => {
    const v1 = v1Options.neither;
    const unasked = (v: number) => [{ ...v1, built: { ...v1.built, v, accounting: { ...v1.built.accounting, xeroInvoicing: null } } }];
    expect(readOptions(unasked(1), 'custom').kind).toBe('damaged');
    expect(readOptions(unasked(2), 'custom').kind).toBe('ok');
  });
});

describe('strict reading', () => {
  const stored = () => json(option(contractor(), { personalTaxPeople: 2 })) as unknown as Record<string, never>;
  it('reads back exactly what was stored', () => {
    expect(readOptions([stored()], 'custom')).toEqual({ kind: 'ok', options: [stored()] });
  });
  it('today’s rows: none and ok, never damaged', () => {
    expect(readOptions(null, 'pro')).toEqual({ kind: 'none' });
    expect(readOptions(null, 'payroll-only')).toEqual({ kind: 'none' });
    expect(readOptions([{ tier_slug: 'pro' }], 'pro')).toEqual({ kind: 'none' });
    expect(readOptions([{ tier_slug: 'pro', base_monthly_zar: 100 }], 'pro').kind).toBe('ok');
  });
  type Edit = (o: Record<string, never>) => unknown;
  const set = (path: string, value: unknown): Edit => (o) => {
    const keys = path.split('.');
    const last = keys.pop()!;
    const target = keys.reduce<Record<string, unknown>>((t, k) => t[k] as Record<string, unknown>, o);
    if (value === undefined) delete target[last];
    else target[last] = value;
  };
  it.each<[string, Edit]>([
    ['no marker', set('model', undefined)],
    ['another marker', set('model', 'built-9')],
    ['no choices', set('built', undefined)],
    ['no wording', set('wording', undefined)],
    ['no terms version', set('terms_version', undefined)],
    ['unknown terms version', set('terms_version', '2031.1')],
    ['the wrong package name', set('tier_slug', 'basic')],
    ['a missing choice', set('built.accounting.review', undefined)],
    ['an unknown pay cycle', set('built.payroll.frequencies', ['daily'])],
    ['no legal name', set('built.party.legalName', '')],
    ['a base that differs from its lines', set('base_monthly_zar', 7600)],
    ['a line missing', (o) => (o.line_items as unknown[]).pop()],
    ['an extra saved as a service line', (o) => (o.line_items as unknown[]).push({ slug: 'personal-tax', name: 'x', bracket_label: null, price_zar: 150 })],
    ['an extra without a price', set('addon_prices.kpi-pulse', undefined)],
    ['an extra from today’s list', set('addon_prices.whatsapp-support', 750)],
    ['an extra switched on that is not offered', set('default_addons', ['category-tracking'])],
    ['an empty schedule', set('wording.schedule', [])],
    ['no words for an extra', set('wording.extraLines.personal-tax:3', undefined)],
  ])('damaged: %s', (_, change) => {
    const o = stored();
    change(o);
    expect(readOptions([o], 'custom')).toEqual({ kind: 'damaged' });
  });
  it('damaged: Payroll on its own that lost its marks, which today’s Payroll package shares a slug with', () => {
    const o = json(option(contractor({ accounting: null }))) as unknown as Record<string, unknown>;
    expect(readOptions([o], 'payroll-only', 'review').kind).toBe('ok');
    for (const k of ['model', 'built', 'wording']) delete o[k];
    expect(readOptions([o], 'payroll-only', 'review').kind).toBe('damaged');
    expect(readOptions(null, 'payroll-only', 'review').kind).toBe('damaged');
    // Today's own rows still read as before.
    expect(readOptions(null, 'payroll-only', 'new').kind).toBe('none');
    expect(readOptions([{ tier_slug: 'payroll-only', base_monthly_zar: 750, addon_prices: {} }], 'payroll-only', 'review').kind).toBe('ok');
  });
  it('damaged: two packages, no list, or a row that names another package', () => {
    expect(readOptions([stored(), stored()], 'custom').kind).toBe('damaged');
    expect(readOptions(null, 'custom').kind).toBe('damaged');
    expect(readOptions(stored(), 'custom').kind).toBe('damaged');
    expect(readOptions([stored()], 'payroll-only').kind).toBe('damaged');
  });
});
