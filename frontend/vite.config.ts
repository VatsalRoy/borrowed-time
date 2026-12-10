import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// base './' so the built files work from any folder (Vercel, GitHub Pages, a plain file host)
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  server: {
    // during development, API calls go to the local FastAPI server
    proxy: { '/v1': 'http://localhost:8000', '/health': 'http://localhost:8000' },
  },
})