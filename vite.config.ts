import react from '@vitejs/plugin-react';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    // 本物の AI を呼ぶテストは、費用がかかるので分ける（npm run test:live）
    exclude: [...configDefaults.exclude, '**/*.live.test.ts'],
    setupFiles: ['./src/test-setup.ts'],
  },
});
