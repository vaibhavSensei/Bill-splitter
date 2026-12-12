import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // During development, React runs on :5173 and the API on :4000.
    // The proxy sends /api calls to the server, so the frontend can just
    // call fetch('/api/split'): no CORS setup and no hard-coded URLs.
    proxy: {
      '/api': 'http://localhost:4000',
      '/health': 'http://localhost:4000',
    },
  },
  test: {
    environment: 'node',
  },
})
