import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  // swc emits the decorator metadata that Nest dependency injection reads.
  plugins: [swc.vite({ module: { type: 'es6' } })],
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
