/**
 * Price list v3, Xero included (Zjak, 2027-01-02) → migration 012, applied
 * exactly as Zjak will paste it, on top of 010 (PGlite, in-process). Nothing
 * touches the live database.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { ladder } from './helpers/built-package';

const read = (f: string) => readFileSync(join(process.cwd(), 'supabase', 'migrations', f), 'utf8');
const m012 = read('012_xero_included.sql');

type Row = {
  service_slug: string; ordinal: number; label: string; display_order: number; is_enterprise: boolean;
  active: boolean; basic: number; pro: number; premium: number;
};

/** The list live since 010: its prices, with a label of its own on every band. */
function v2Seed(): string {
  const baseline = read('000_baseline_funnel.sql');
  const i = baseline.indexOf('create table public.brackets (');
  const table = baseline.slice(i, baseline.indexOf('\n);', i) + 3).replace(/references public\.services\(slug\) on delete cascade/, '');
  const values = [...read('010_pricing_ladder_reset.sql').matchAll(/^\s+\('(\w+)', (\d+), (\d+), (\d+), (\d+)\)/gm)].flatMap((m) => [
    `('${m[1]}', ${2000 + Number(m[2])}, '${m[1]} ${m[2]}', false, ${m[2]}, true, ${m[3]}, ${m[4]}, ${m[5]})`,
    // A retired October row of the same band.
    `('${m[1]}', ${(m[1] === 'payroll' ? 1000 : 0) + Number(m[2])}, 'old', false, ${m[2]}, false, 1, 1, 1)`,
  ]);
  return `${table};
    insert into public.brackets (service_slug, ordinal, label, is_enterprise, display_order, active, basic_price, pro_price, premium_price)
    values ${values.join(',\n')};`;
}
const all = async (db: PGlite) =>
  (await db.query<Row>(`select service_slug, ordinal, label, display_order, is_enterprise, active, basic_price::float8 as basic,
     pro_price::float8 as pro, premium_price::float8 as premium from public.brackets order by 1, 2`)).rows;
const section = (title: string) => {
  const sql = m012.slice(m012.indexOf(title)).split('\n').filter((l) => l.startsWith('-- ')).map((l) => l.slice(3));
  return sql.slice(sql.indexOf('begin;'), sql.indexOf('commit;') + 1).join('\n');
};
/** Up to the next R10, in cents, so 1.4 and 2.25 cannot drift. */
const up = (basic: number, pct: number) => Math.ceil((basic * pct) / 1000) * 10;

describe('migration 012: Xero included', { timeout: 30_000 }, () => {
  let db: PGlite;
  let before: Row[];
  let after: Row[];
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(v2Seed());
    before = await all(db);
    await db.exec(m012);
    after = await all(db);
  }, 30_000);

  it('sells exactly the decided ladder, which is the one every other test prices from', () => {
    const live = after.filter((r) => r.active).map((r) => [r.service_slug, r.ordinal, r.basic]);
    expect(live).toHaveLength(26 + 60 + 101);
    const want = ladder.map((b) => [b.service_slug, b.ordinal, b.basic_price]);
    expect(live.map(String).sort()).toEqual(want.map(String).sort());
    const basic = (slug: string, n: number) => after.find((r) => r.service_slug === slug && r.ordinal === n)!.basic;
    expect([1, 2, 3, 25].map((n) => basic('accounting', 3000 + n))).toEqual([850, 1100, 1350, 6850]);
    expect([1, 2, 3, 59].map((n) => basic('bookkeeping', 3000 + n))).toEqual([850, 1050, 1250, 12450]);
  });

  it('keeps every band: same label, order and flag as the row it replaces', () => {
    for (const r of after.filter((x) => x.ordinal >= 3000)) {
      const v2 = before.find((x) => x.service_slug === r.service_slug && x.ordinal === r.ordinal - 1000)!;
      expect(r).toMatchObject({ label: v2.label, display_order: v2.display_order, is_enterprise: v2.is_enterprise });
      const dormant = r.ordinal === 3000;
      expect([r.pro, r.premium]).toEqual(dormant ? [v2.pro, v2.premium] : [up(r.basic, 140), up(r.basic, 225)]);
      if (dormant) expect(r.basic).toBe(v2.basic);
    }
  });

  it('changes no earlier row but the active flag, so every sent proposal keeps its price', () => {
    const same = (rows: Row[]) => rows.filter((r) => r.ordinal < 3000).map((r) => ({ ...r, active: null }));
    expect(same(after)).toEqual(same(before));
    expect(after.filter((r) => r.service_slug === 'payroll')).toEqual(before.filter((r) => r.service_slug === 'payroll'));
  });

  it('refuses a second run, and a list that is not v2, and changes nothing', async () => {
    await expect(db.exec(m012)).rejects.toThrow(/already there/);
    await db.exec('rollback;');
    expect(await all(db)).toEqual(after);
    const other = new PGlite();
    await other.exec(v2Seed());
    await other.exec(`update public.brackets set active = false where service_slug = 'accounting' and ordinal = 2007`);
    await expect(other.exec(m012)).rejects.toThrow(/not v2/);
    await other.exec('rollback;');
    expect((await all(other)).some((r) => r.ordinal >= 3000)).toBe(false);
    await other.close();
  });

  it('the roll back puts v2 on sale again and keeps the v3 rows', async () => {
    await db.exec(section('── ROLL BACK'));
    const rows = await all(db);
    expect(rows.filter((r) => r.ordinal < 3000)).toEqual(before);
    expect(rows.filter((r) => r.ordinal >= 3000).map((r) => r.active)).toEqual(Array(86).fill(false));
  });
});
