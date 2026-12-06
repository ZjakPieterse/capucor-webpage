import { defineCloudflareConfig } from '@opennextjs/cloudflare';
import kvIncrementalCache from '@opennextjs/cloudflare/overrides/incremental-cache/kv-incremental-cache';
import kvNextTagCache from '@opennextjs/cloudflare/overrides/tag-cache/kv-next-tag-cache';
import memoryQueue from '@opennextjs/cloudflare/overrides/queue/memory-queue';

// ISR for the public pages (/ and /pricing, `export const revalidate = 3600`).
// All three overrides are needed; OpenNext defaults each to a no-op "dummy":
// - incrementalCache: stores rendered pages (binding NEXT_INC_CACHE_KV).
// - tagCache: records revalidatePath() calls. Without it /api/revalidate
//   answered 200 and changed nothing (2026-12-06). Binding NEXT_TAG_CACHE_KV,
//   which points at the SAME KV namespace (keys never collide: pages live
//   under `incremental-cache/`, tags under `<buildId>/_N_T_/`). KV is eventually
//   consistent, so a revalidation can take up to ~60 s to show everywhere.
// - queue: regenerates a page after its hour is up. Without it a stale page was
//   served until the next deploy. The memory queue re-requests the page through
//   the WORKER_SELF_REFERENCE service binding (this Worker calling itself).
// See docs/deploy.md § ISR caching.
export default defineCloudflareConfig({
  incrementalCache: kvIncrementalCache,
  tagCache: kvNextTagCache,
  queue: memoryQueue,
});
