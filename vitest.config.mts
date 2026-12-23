import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./', import.meta.url)),
      'server-only': fileURLToPath(new URL('./tests/unit/server-only-stub.ts', import.meta.url)),
    },
  },
  // Lets unit tests render small server components to HTML (US-12.6).
  oxc: { jsx: { runtime: 'automatic' } },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
});
