import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { selectPrecache, precacheVersion, renderSw } from './scripts/build/swPrecache.ts'

// index.html 引用的 /boot.js、/boot.css（public/ 裡，繪製前要同步載入）網址換成帶內容雜湊的版本（?v=…）：
// 內容改了網址就變，firebase.json 才能放心設長期快取，不用手動改版本號
const bootAssets = () => ({
  name: 'boot-assets',
  transformIndexHtml(html) {
    const hashOf = (file) => createHash('sha256').update(readFileSync(new URL(`./public/${file}`, import.meta.url))).digest('hex').slice(0, 10)
    return html.replace(/(["'])\/(boot\.(?:js|css))\1/g, (_, q, file) => `${q}/${file}?v=${hashOf(file)}${q}`)
  },
})

// 建置完成後把 dist/sw-app.js 的版本與預快取清單換成真的（離線外殼，見 public/sw-app.js、scripts/build/swPrecache.ts）
const swPrecache = () => {
  let outDir = 'dist'
  return {
    name: 'sw-precache',
    apply: 'build',
    configResolved(config) { outDir = config.build.outDir },
    closeBundle() {
      const root = new URL(`./${outDir}`, import.meta.url).pathname
      const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]))
      const files = walk(root).map((f) => relative(root, f).split(sep).join('/'))
      const urls = selectPrecache(files)
      const hashOf = (rel) => createHash('sha256').update(readFileSync(join(root, rel))).digest('hex').slice(0, 16)
      const version = precacheVersion(urls.map((u) => ({ path: u, hash: hashOf(u.slice(1)) })))
      const swPath = join(root, 'sw-app.js')
      writeFileSync(swPath, renderSw(readFileSync(swPath, 'utf8'), version, urls))
    },
  }
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    bootAssets(),
    swPrecache(),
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