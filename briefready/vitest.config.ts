// Keep pure tests separate from Vite's Worker runtime.
import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { include: ['src/**/*.test.ts'] } })
