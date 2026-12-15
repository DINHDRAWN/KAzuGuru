import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['shared/src/**/*.test.ts', 'app/src/**/*.test.ts'],
    environment: 'node',
    // IndexedDB for the database tests; test data lives only here (rule 9).
    setupFiles: ['fake-indexeddb/auto'],
  },
});
