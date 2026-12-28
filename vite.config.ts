import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { developmentArtwork, offlinePlugin } from './scripts/offlinePlugin.ts'

export default defineConfig({
  plugins: [react(), developmentArtwork(), offlinePlugin()],
  base: './',
  define: { 'import.meta.env.EMOJI_CATALOG_REVISION': JSON.stringify(createHash('sha256').update(readFileSync('src/lib/emojiCatalog.json')).digest('hex')) },
  server: { watch: { ignored: ['**/public/emoji/**', '**/test-results*/**'] } },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
