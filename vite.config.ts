import react from '@vitejs/plugin-react';
import { configDefaults, defineConfig } from 'vitest/config';
import { apiServer } from './dev/api-server';

export default defineConfig({
  plugins: [react(), apiServer()],
  test: {
    environment: 'jsdom',
    // 本物の AI を呼ぶテストは、費用がかかるので分ける（npm run test:live）
    exclude: [...configDefaults.exclude, '**/*.live.test.ts'],
    setupFiles: ['./src/test-setup.ts'],
  },
});
