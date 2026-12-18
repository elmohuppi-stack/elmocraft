import { defineConfig } from '@playwright/test';

// Browsertests gegen den Vite-Entwicklungsserver. WebGL läuft über SwiftShader (kein GPU-Zugriff nötig).
export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts', // Vitest sammelt nur *.test.ts und *.spec.ts, daher keine Doppelläufe
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  outputDir: 'test-results',
  use: {
    baseURL: 'http://localhost:5173/',
    viewport: { width: 1280, height: 720 },
    launchOptions: {
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    },
  },
  webServer: {
    command: 'npx vite --port 5173 --strictPort',
    url: 'http://localhost:5173/',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
