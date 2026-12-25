import { defineConfig } from '@playwright/test';

// Browsertests gegen einen Produktions-Build (Modus e2e gibt den Tests Zugriff auf das Spiel).
// Eigener Port und nie ein laufender Server: sonst prüft Playwright womöglich eine fremde App (B12).
// WebGL läuft über SwiftShader (kein GPU-Zugriff nötig).
const port = Number(process.env.ELMO_PORT ?? 4317);
export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts', // Vitest sammelt nur *.test.ts und *.spec.ts, daher keine Doppelläufe
  fullyParallel: false,
  // Weltgenerierung läuft über SwiftShader langsam, der Standard von 30 s reicht nicht.
  timeout: 120_000,
  workers: 1,
  reporter: [['list']],
  outputDir: 'test-results',
  use: {
    baseURL: `http://localhost:${port}/`,
    viewport: { width: 1280, height: 720 },
    launchOptions: {
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
      // Optional eigener Chromium-basierter Browser, z. B. ELMO_BROWSER=/usr/bin/brave-browser
      executablePath: process.env.ELMO_BROWSER || undefined,
    },
  },
  webServer: {
    command: `npx vite build --mode e2e --outDir dist-e2e && npx vite preview --outDir dist-e2e --port ${port} --strictPort`,
    url: `http://localhost:${port}/`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
