import { defineConfig } from 'vitest/config';

export default defineConfig(({ command }) => ({
  base: command === 'build' && process.env.GITHUB_ACTIONS === 'true' ? '/number-gate-legion/' : '/',
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
}));
