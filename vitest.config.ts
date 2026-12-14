import { defineConfig } from 'vitest/config';

const live = process.env.RUN_INTEGRATION === '1';

export default defineConfig({
  test: {
    globals: true,
    maxWorkers: 4,
    testTimeout: 15000,
    include: live ? ['test/integration/**/*.int.test.ts'] : ['test/{unit,contract}/**/*.test.ts'],
    setupFiles: live ? [] : ['test/setup.ts'],
    coverage: { provider: 'v8', include: ['src/**/*.ts'] },
  },
});
