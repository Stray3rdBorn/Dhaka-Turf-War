// Vite runs the game on the laptop and packs it up for launch
import { defineConfig } from 'vite'
// lets Vite understand React files
import react from '@vitejs/plugin-react'
// turns Tailwind class names into real CSS
import tailwindcss from '@tailwindcss/vite'
// runs the server code locally, the same way Cloudflare runs it online
import { cloudflare } from '@cloudflare/vite-plugin'

// hand all three helpers to Vite
export default defineConfig({
  // the list of helpers
  plugins: [react(), tailwindcss(), cloudflare()],
})
