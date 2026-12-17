import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/integration/**/*.spec.ts'],
    // Files share one Redis logical database: run them one at a time.
    fileParallelism: false,
    testTimeout: 30_000,
    // Starting a PostgreSQL container and applying the migrations takes a few seconds.
    hookTimeout: 120_000,
  },
});
