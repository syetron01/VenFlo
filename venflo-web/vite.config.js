import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// HACKATHON WORKTREE — ports are shifted so this stack can run at the same
// time as the capstone checkout in D:\Development\VenFlo (backend 8000,
// frontend 5173). Do not merge this port change back into main.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5174,
    proxy: {
      // Forward API calls to the FastAPI backend and strip the /api prefix
      '/api': {
        target: 'http://localhost:8001',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
