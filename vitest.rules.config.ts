import { defineConfig } from 'vitest/config';

// Security-rules tests. They need the Firebase Database emulator: run `npm run test:rules`.
export default defineConfig({
  test: {
    include: ['rules-tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20_000,
    fileParallelism: false,
  },
});
