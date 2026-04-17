import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/helm-api': {
        target: 'https://helm.byzantium.etsmtl.club',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/helm-api/, ''),
      },
    },
  },
})
