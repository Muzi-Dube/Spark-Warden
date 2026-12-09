import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
    coverage: {
      provider: 'v8',
      include: [
        'app.js',
        'errors.js',
        'extraction.js',
        'gemini.js',
        'responseCache.js',
        'rules.js',
        'validation.js',
      ],
      exclude: ['**/node_modules/**'],
      thresholds: {
        statements: 80,
        branches: 80,
        functions: 90,
        lines: 80,
      },
    },
  },
})
