import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    globalSetup: 'tests/globalSetup.ts',
    setupFiles: ['tests/env.ts'],
    // Every file gets its own database (see tests/env.ts), so they can run side by side.
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
