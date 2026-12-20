import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Unit tests. Logic tests run in Node. Component tests opt into a browser-like
// DOM with a `// @vitest-environment jsdom` line at the top of the file.
// Nothing here touches the network: fetch, the clock and the map library are
// replaced at the boundary in each test.
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // tsconfig keeps JSX as written for Next to compile. Tests compile it here.
  oxc: { jsx: { runtime: 'automatic' } },
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.mjs'],
    environment: 'node',
    setupFiles: ['./vitest.setup.ts'],
    restoreMocks: true,
    unstubGlobals: true,
    unstubEnvs: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}', 'scripts/**/*.mjs'],
      exclude: ['**/*.test.*', 'src/**/*.d.ts'],
      reporter: ['text', 'html', 'json-summary', 'lcov'],
      reportsDirectory: './coverage',
      thresholds: {
        lines: 80,
        statements: 80,
        functions: 80,
        branches: 70,
      },
    },
  },
});
