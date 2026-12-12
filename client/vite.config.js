import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Where the API server runs. Change it with an env var if needed:
//   API_URL=http://localhost:4100 npm run dev
const API_URL = process.env.API_URL ?? 'http://localhost:4000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // During development, React runs on :5173 and the API on :4000.
    // The proxy sends /api calls to the server, so the frontend can just
    // call fetch('/api/split'): no CORS setup and no hard-coded URLs.
    proxy: {
      '/api': API_URL,
      '/health': API_URL,
      // live updates (WebSocket) for group mode
      '/socket.io': { target: API_URL, ws: true },
    },
  },
  test: {
    environment: 'node',
  },
})
