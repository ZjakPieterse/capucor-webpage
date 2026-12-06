// /api/revalidate must actually clear the cached / and /pricing pages
// (incident 2026-12-06: it answered 200 `revalidated: true` and changed nothing,
// so new prices only appeared after a redeploy). Two faults, both locked here:
// 1. OpenNext's tag cache and queue default to no-op "dummy" overrides, so
//    revalidatePath() was recorded nowhere and stale pages never regenerated.
// 2. revalidatePath('/pricing', 'page') writes a tag the (site) route group's
//    page never carries. The tag written must be one the page render carries.
// What this cannot prove: live KV behaviour. That is the post-deploy check in
// docs/deploy.md § ISR caching.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { getImplicitTags } from 'next/dist/server/lib/implicit-tags';
import { NEXT_CACHE_IMPLICIT_TAG_ID } from 'next/dist/lib/constants';

const revalidatePath = vi.fn();
vi.mock('next/cache', () => ({ revalidatePath: (...a: unknown[]) => revalidatePath(...a) }));

const SECRET = 'test-revalidate-secret';
const call = (secret: string) =>
  import('@/app/api/revalidate/route').then(({ POST }) =>
    POST(new NextRequest(`https://capucor.com/api/revalidate?secret=${secret}`, { method: 'POST' })),
  );

// The tag Next's revalidatePath(path, type) writes (next/cache, revalidate.js).
const tagWritten = (path: string, type?: string) => {
  const trimmed = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
  const tag = `${NEXT_CACHE_IMPLICIT_TAG_ID}${trimmed}`;
  return type ? `${tag}${tag.endsWith('/') ? '' : '/'}${type}` : tag;
};

describe('/api/revalidate', () => {
  beforeEach(() => {
    revalidatePath.mockClear();
    vi.stubEnv('REVALIDATE_SECRET', SECRET);
  });

  it('refuses a wrong secret and revalidates nothing', async () => {
    const res = await call('wrong');
    expect(res.status).toBe(401);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    ['/', '/(site)/page'],
    ['/pricing', '/(site)/pricing/page'],
  ])('revalidates %s with a tag its cached render carries', async (path, page) => {
    const res = await call(SECRET);
    expect(res.status).toBe(200);
    const args = revalidatePath.mock.calls.find(([p]) => p === path);
    expect(args, `${path} not revalidated`).toBeDefined();
    const { tags } = await getImplicitTags(page, path, null);
    expect(tags).toContain(tagWritten(args![0] as string, args![1] as string | undefined));
  });

  it("the old 'page' form would have matched nothing (why the type is omitted)", async () => {
    const { tags } = await getImplicitTags('/(site)/pricing/page', '/pricing', null);
    expect(tags).not.toContain(tagWritten('/pricing', 'page'));
  });
});

describe('OpenNext cache wiring', () => {
  const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

  it('open-next.config.ts sets a real tag cache and queue, not the dummy defaults', () => {
    const cfg = read('open-next.config.ts');
    expect(cfg).toMatch(/tagCache:\s*kvNextTagCache/);
    expect(cfg).toMatch(/queue:\s*memoryQueue/);
    expect(cfg).toMatch(/incrementalCache:\s*kvIncrementalCache/);
  });

  it('wrangler.jsonc binds what those overrides read', () => {
    const w = read('wrangler.jsonc');
    expect(w).toMatch(/"binding":\s*"NEXT_TAG_CACHE_KV"/);
    expect(w).toMatch(/"binding":\s*"NEXT_INC_CACHE_KV"/);
    const name = w.match(/"name":\s*"([^"]+)"/)![1];
    expect(w).toContain(`{ "binding": "WORKER_SELF_REFERENCE", "service": "${name}" }`);
  });
});
