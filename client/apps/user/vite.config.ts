import react from '@vitejs/plugin-react'
import { seedDesignPlugin } from '@seed-design/vite-plugin'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const { KIOSK_API_ORIGIN } = loadEnv(mode, process.cwd(), 'KIOSK_API_ORIGIN')

  return {
    plugins: [react(), seedDesignPlugin()],
    resolve: {
      tsconfigPaths: true,
    },
    server: {
      host: true,
      port: 5173,
      proxy: {
        '^/api/v1/kiosk/(current-session|recognitions|check-ins)(?:\\?|$)': {
          target: new URL(KIOSK_API_ORIGIN || 'http://43.203.41.116:8080').origin,
          changeOrigin: true,
          configure(proxy) {
            // The upstream receives a server-to-server request with device headers.
            proxy.on('proxyReq', (request) => request.removeHeader('Origin'))
          },
        },
      },
    },
  }
})
