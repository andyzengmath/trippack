import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    passWithNoTests: true,
    include: ['test/shared/**/*.test.ts', 'test/web/**/*.test.{ts,tsx}'],
    setupFiles: ['./test/web/setup.ts'],
  },
});
