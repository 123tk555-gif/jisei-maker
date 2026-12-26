import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['**/*.live.test.ts'],
    env: loadEnv('', process.cwd(), 'GEMINI_'),
    testTimeout: 25_000,
    maxConcurrency: 12,
  },
});
