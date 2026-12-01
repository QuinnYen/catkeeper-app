import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

// index.html 引用的 /boot.js、/boot.css（public/ 裡，繪製前要同步載入）網址換成帶內容雜湊的版本（?v=…）：
// 內容改了網址就變，firebase.json 才能放心設長期快取，不用手動改版本號
const bootAssets = () => ({
  name: 'boot-assets',
  transformIndexHtml(html) {
    const hashOf = (file) => createHash('sha256').update(readFileSync(new URL(`./public/${file}`, import.meta.url))).digest('hex').slice(0, 10)
    return html.replace(/(["'])\/(boot\.(?:js|css))\1/g, (_, q, file) => `${q}/${file}?v=${hashOf(file)}${q}`)
  },
})

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    bootAssets(),
  ],
  build: {
    rolldownOptions: {
      output: {
        // 把不常變動的第三方套件拆成獨立檔案，改版後使用者不用重新下載
        codeSplitting: {
          groups: [
            { name: 'firebase', test: /node_modules[\\/](@firebase|firebase)[\\/]/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/ },
            { name: 'liff', test: /node_modules[\\/]@line[\\/]liff[\\/]/ },
          ],
        },
      },
    },
  },
  optimizeDeps: {
    include: ['@line/liff', 'tslib'],
  },
})