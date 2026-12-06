/**
 * Pricing ladder reset (Zjak, 2026-12-06) → migration 010, locked by test.
 *
 * 1. Re-derives every v2 row from the decision's formulas, independently of the
 *    generator, and checks the VALUES list in 010_pricing_ladder_reset.sql.
 * 2. Applies 010 exactly as Zjak will paste it to a brackets table cut from
 *    000_baseline_funnel.sql (PGlite, in-process), seeded with the October
 *    shape, and checks the switch and the roll back. Nothing touches the live DB.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';

const MIGRATIONS = join(process.cwd(), 'supabase', 'migrations');
const baseline = readFileSync(join(MIGRATIONS, '000_baseline_funnel.sql'), 'utf8');
const m010 = readFileSync(join(MIGRATIONS, '010_pricing_ladder_reset.sql'), 'utf8');

type V = { slug: string; n: number; basic: number; pro: number; premium: number };

/** Up to the next R10 (Zjak, 2026-12-06: "R 1651 always becomes R 1660"). */
const up10 = (x: number) => Math.ceil(Math.round(x * 100) / 1000) * 10;

function expected(): V[] {
  const out: V[] = [];
  const core = (slug: string, dormant: number, first: number, step: number, bands: number) => {
    for (let n = 0; n <= bands; n++) {
      const basic = n === 0 ? dormant : first + step * (n - 1);
      out.push({ slug, n, basic, pro: up10(basic * 1.4), premium: up10(basic * 2.25) });
    }
  };
  core('accounting', 600, 750, 250, 25);
  core('bookkeeping', 0, 750, 200, 59);
  for (let n = 0; n <= 100; n++) {
    const basic = n === 0 ? 250 : 450 + 80 * (n - 1);
    out.push({ slug: 'payroll', n, basic, pro: basic, premium: basic });
  }
  return out;
}

function migrationValues(): V[] {
  return [...m010.matchAll(/^\s+\('(\w+)', (\d+), (\d+), (\d+), (\d+)\)/gm)].map((m) => ({
    slug: m[1]!,
    n: Number(m[2]),
    basic: Number(m[3]),
    pro: Number(m[4]),
    premium: Number(m[5]),
  }));
}

const find = (rows: V[], slug: string, n: number) => rows.find((r) => r.slug === slug && r.n === n)!;
const pkg = (rows: V[], acc: number, bk: number) =>
  (['basic', 'pro', 'premium'] as const).map((k) => find(rows, 'accounting', acc)[k] + find(rows, 'bookkeeping', bk)[k]);

describe('2026-12-06 ladder reset: the figures', () => {
  const rows = migrationValues();

  it('every migration row matches the formulas, and no row is missing or extra', () => {
    expect(rows).toEqual(expected());
    expect(rows).toHaveLength(26 + 60 + 101);
  });

  it('first and top bands, and the dormant rows, are as decided', () => {
    expect(find(rows, 'accounting', 0)).toMatchObject({ basic: 600, pro: 840, premium: 1350 });
    expect(find(rows, 'accounting', 25).basic).toBe(6750);
    expect(find(rows, 'bookkeeping', 0)).toMatchObject({ basic: 0, pro: 0, premium: 0 });
    expect(find(rows, 'bookkeeping', 59).basic).toBe(12350);
    expect(find(rows, 'payroll', 0).basic).toBe(250);
    expect(find(rows, 'payroll', 1).basic).toBe(450);
    expect(find(rows, 'payroll', 100).basic).toBe(8370);
    // Always UP to the next R10: R2 812.50 → R2 820, never R2 810.
    expect(find(rows, 'accounting', 3).premium).toBe(2820);
  });

  it("the decision's worked examples (Basic / Pro / Premium)", () => {
    expect(pkg(rows, 1, 1)).toEqual([1500, 2100, 3380]); // R0–1M, ≤ 50
    expect(pkg(rows, 2, 4)).toEqual([2350, 3290, 5290]); // R1–2.5M, ≤ 125
    expect(pkg(rows, 4, 8)).toEqual([3650, 5110, 8220]); // R5–10M, ≤ 225
  });

  it('payroll is the same price in every package', () => {
    for (const r of rows.filter((x) => x.slug === 'payroll')) {
      expect([r.pro, r.premium]).toEqual([r.basic, r.basic]);
    }
  });
});

// ── Applied to Postgres ─────────────────────────────────────────────────────

const bracketsTable = (() => {
  const i = baseline.indexOf('create table public.brackets (');
  const j = baseline.indexOf('\n);', i);
  return baseline.slice(i, j + 3).replace(/references public\.services\(slug\) on delete cascade/, '');
})();

/** The October shape: accounting 0–25, bookkeeping 0–59, payroll 1000–1100 live, 0–100 retired. */
function octoberSeed(): string {
  const v: string[] = [];
  const add = (slug: string, ord: number, label: string, active: boolean, p: [number, number, number]) =>
    v.push(`('${slug}', ${ord}, '${label}', false, ${ord % 1000}, ${active}, ${p.join(', ')})`);
  for (let n = 0; n <= 25; n++) add('accounting', n, `acc ${n}`, true, [725, 950, 1525]);
  for (let n = 0; n <= 59; n++) add('bookkeeping', n, `bk ${n}`, true, [850, 1125, 1800]);
  for (let n = 0; n <= 100; n++) {
    add('payroll', n, `Employees: ${n}`, false, [450, 600, 950]);
    add('payroll', 1000 + n, `Employees: ${n}`, true, [450, 450, 450]);
  }
  return `insert into public.brackets (service_slug, ordinal, label, is_enterprise, display_order, active,
    basic_price, pro_price, premium_price) values ${v.join(',\n')};`;
}

function rollbackSql(): string {
  const lines = m010.slice(m010.indexOf('── ROLL BACK')).split('\n').slice(1);
  const sql = lines.filter((l) => l.startsWith('-- ')).map((l) => l.slice(3));
  return sql.slice(sql.indexOf('begin;'), sql.indexOf('commit;') + 1).join('\n');
}

async function freshDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(`${bracketsTable};\n${octoberSeed()}`);
  return db;
}

async function activeRanges(db: PGlite) {
  const r = await db.query<{ service_slug: string; n: number; lo: number; hi: number }>(
    `select service_slug, count(*)::int as n, min(ordinal) as lo, max(ordinal) as hi
       from public.brackets where active group by service_slug order by 1`,
  );
  return r.rows;
}

describe('2026-12-06 ladder reset: migration 010 on Postgres', { timeout: 30_000 }, () => {
  it('switches the live ladder to 2000+n, copying labels, and leaves October prices untouched', async () => {
    const db = await freshDb();
    await db.exec(m010);
    expect(await activeRanges(db)).toEqual([
      { service_slug: 'accounting', n: 26, lo: 2000, hi: 2025 },
      { service_slug: 'bookkeeping', n: 60, lo: 2000, hi: 2059 },
      { service_slug: 'payroll', n: 101, lo: 2000, hi: 2100 },
    ]);
    const spot = await db.query<{ label: string; display_order: number; basic_price: string }>(
      `select label, display_order, basic_price from public.brackets
        where service_slug = 'payroll' and ordinal = 2005`,
    );
    expect(spot.rows[0]).toMatchObject({ label: 'Employees: 5', display_order: 5, basic_price: '770.00' });
    const labels = await db.query<{ service_slug: string; ordinal: number; label: string }>(
      `select service_slug, ordinal, label from public.brackets where ordinal in (2004, 2059) order by 1, 2`,
    );
    expect(labels.rows).toEqual([
      { service_slug: 'accounting', ordinal: 2004, label: 'acc 4' },
      { service_slug: 'bookkeeping', ordinal: 2004, label: 'bk 4' },
      { service_slug: 'bookkeeping', ordinal: 2059, label: 'bk 59' },
      { service_slug: 'payroll', ordinal: 2004, label: 'Employees: 4' },
      { service_slug: 'payroll', ordinal: 2059, label: 'Employees: 59' },
    ]);
    const old = await db.query<{ c: number }>(
      `select count(*)::int as c from public.brackets
        where ordinal < 2000 and not (basic_price in (725, 850, 450))`,
    );
    expect(old.rows[0]!.c).toBe(0);
  });

  it('refuses to run twice (unique ordinal), leaving the first run intact', async () => {
    const db = await freshDb();
    await db.exec(m010);
    await expect(db.exec(m010)).rejects.toThrow();
    await db.exec('rollback;').catch(() => {});
    expect((await activeRanges(db)).map((r) => r.lo)).toEqual([2000, 2000, 2000]);
  });

  it('the roll back re-activates the October rows and retires v2', async () => {
    const db = await freshDb();
    await db.exec(m010);
    await db.exec(rollbackSql());
    expect(await activeRanges(db)).toEqual([
      { service_slug: 'accounting', n: 26, lo: 0, hi: 25 },
      { service_slug: 'bookkeeping', n: 60, lo: 0, hi: 59 },
      { service_slug: 'payroll', n: 101, lo: 1000, hi: 1100 },
    ]);
  });
});
