import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const tmdbProxy = {
  '/api/tmdb': {
    target: 'https://api.themoviedb.org/3',
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/api\/tmdb/, ''),
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: tmdbProxy,
  },
  preview: {
    proxy: tmdbProxy,
  },
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    assetsInlineLimit: 4096,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react-vendor', test: /node_modules[\\/](react|react-dom|lucide-react)/ },
            { name: 'firebase-vendor', test: /node_modules[\\/]firebase/ },
          ],
        },
      },
    },
  },
})
