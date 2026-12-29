import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  // Unit tests receive only the environment explicitly provided by the caller.
  // Vite otherwise discovers and reads .env.local before test collection, which
  // both crosses the sandbox credential boundary and makes an offline gate depend
  // on developer-only secrets it does not use.
  //
  // ⚠️ The same reason npm run build:cf:offline exists: verification here must not need a
  // credential it does not use.
  envDir: false,
  test: {
    environment: 'node',
    // The database tests start a real Postgres (PGlite), which is slow when the
    // whole suite runs at once.
    hookTimeout: 60_000,
    testTimeout: 20_000,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
