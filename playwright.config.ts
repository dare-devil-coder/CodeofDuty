// Run against the built Cloudflare Worker or an explicit deployed URL.
import { defineConfig } from '@playwright/test'
const baseURL = process.env.LIVE_URL || 'http://127.0.0.1:4187'
export default defineConfig({
  testDir: 'tests',
  workers: 1,
  timeout: 150000,
  use: {
    actionTimeout: 8000,
    baseURL,
    permissions: ['clipboard-read', 'clipboard-write'],
    screenshot: 'only-on-failure',
  },
  webServer: process.env.LIVE_URL
    ? undefined
    : {
        command: 'npx vite preview --host 127.0.0.1 --port 4187 --strictPort',
        url: baseURL,
        reuseExistingServer: true,
      },
})
