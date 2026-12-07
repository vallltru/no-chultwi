import react from '@vitejs/plugin-react'
import { seedDesignPlugin } from '@seed-design/vite-plugin'
import { defineConfig, loadEnv, type ProxyOptions } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const { ADMIN_API_ORIGIN } = loadEnv(mode, process.cwd(), 'ADMIN_API_')
  const proxy: Record<string, ProxyOptions> = {
    '/api/v1/admin/': {
      target: ADMIN_API_ORIGIN || 'http://localhost:8080',
      changeOrigin: true,
      configure(server) {
        server.on('proxyReq', (request) => request.removeHeader('origin'))
      },
    },
  }

  return {
    plugins: [react(), seedDesignPlugin()],
    resolve: { tsconfigPaths: true },
    server: { host: 'localhost', port: 5174, proxy },
    preview: { host: 'localhost', port: 4174, proxy },
  }
})
