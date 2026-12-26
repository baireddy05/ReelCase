import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

const IMDB_ID_RE = /^tt\d{6,10}$/

const createOmdbMiddleware = (getApiKey) => async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')

  if (req.method !== 'GET') {
    res.statusCode = 405
    res.end(JSON.stringify({ Response: 'False', Error: 'Method not allowed' }))
    return
  }

  const apiKey = (getApiKey() || '').trim()
  if (!apiKey) {
    res.statusCode = 503
    res.end(JSON.stringify({
      Response: 'False',
      Error: 'OMDB_API_KEY is not configured',
      code: 'OMDB_UNCONFIGURED',
    }))
    return
  }

  const url = new URL(req.url || '/', 'http://127.0.0.1')
  const imdbId = (url.searchParams.get('i') || '').trim()
  const seasonRaw = (url.searchParams.get('season') || '').trim()
  const seasonNum = Number(seasonRaw)

  if (!IMDB_ID_RE.test(imdbId)) {
    res.statusCode = 400
    res.end(JSON.stringify({ Response: 'False', Error: 'Invalid IMDb ID' }))
    return
  }

  if (!/^\d+$/.test(seasonRaw) || !Number.isInteger(seasonNum) || seasonNum < 1 || seasonNum > 200) {
    res.statusCode = 400
    res.end(JSON.stringify({ Response: 'False', Error: 'Invalid season number' }))
    return
  }

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 8000)

  try {
    const upstreamUrl = `https://www.omdbapi.com/?i=${encodeURIComponent(imdbId)}&Season=${seasonNum}&apikey=${encodeURIComponent(apiKey)}`
    const upstream = await fetch(upstreamUrl, { signal: controller.signal })
    const contentType = upstream.headers.get('content-type') || ''

    if (!contentType.includes('application/json')) {
      res.statusCode = 502
      res.end(JSON.stringify({ Response: 'False', Error: 'Unexpected response from OMDb' }))
      return
    }

    const data = await upstream.json()
    res.statusCode = upstream.ok ? 200 : (upstream.status === 401 ? 401 : (upstream.status === 429 ? 429 : 502))
    res.end(JSON.stringify(data))
  } catch (error) {
    res.statusCode = error?.name === 'AbortError' ? 504 : 502
    res.end(JSON.stringify({
      Response: 'False',
      Error: error?.name === 'AbortError' ? 'OMDb request timed out' : 'Failed to reach OMDb',
    }))
  } finally {
    clearTimeout(timeoutId)
  }
}

const omdbProxyPlugin = (mode) => {
  const env = loadEnv(mode, process.cwd(), '')
  const getApiKey = () => process.env.OMDB_API_KEY || env.OMDB_API_KEY || ''
  const middleware = createOmdbMiddleware(getApiKey)
  return {
    name: 'omdb-api-proxy',
    configureServer(server) {
      server.middlewares.use('/api/omdb', middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/omdb', middleware)
    },
  }
}

const tmdbProxy = {
  '/api/tmdb': {
    target: 'https://api.themoviedb.org/3',
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/api\/tmdb/, ''),
  },
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), omdbProxyPlugin(mode)],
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
}))
