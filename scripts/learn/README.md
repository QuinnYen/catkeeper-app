# 說明網站（/learn/）的產生器

`public/learn/**/index.html` 與 `public/sitemap.xml` 是這裡產生的，**不要直接改產出的檔案**。

```powershell
node scripts/learn/build.mjs
```

改了下面任何一個檔案之後都要重跑，並把產出的檔案一起提交：

| 檔案 | 內容 |
|---|---|
| `scripts/learn/build.mjs` | 共用版型：`<head>`、結構化資料、側邊欄、語言切換、hreflang、sitemap |
| `scripts/learn/learn.css` | 樣式，建置時內嵌進每一頁（不單獨載入） |
| `public/learn/learn.js` | 導覽與語言導向腳本（網址帶內容雜湊，build 會更新） |
| `scripts/learn/langs/index.mjs` | 語言清單（順序就是目錄底下切換的順序，第一個是預設語言） |
| `scripts/learn/langs/<code>.mjs` | 該語言的全部文字：介面字串、目錄、每一頁內容 |

截圖在 `public/learn/img/`，所有語言共用；圖的寬高由 build 從 webp 檔頭自動讀取。

## 新增一個語言（例如日文）

1. 複製 `langs/en.mjs` 為 `langs/ja.mjs`，翻譯 `ui`、`nav`、`pages` 內的文字。頁面代號（home、travel…）與 `c.u('代號')` 不要動。
2. `langs/index.mjs` 裡把 `ja` 那一行的 `soon: true` 拿掉，並加上 `load: () => import('./ja.mjs')`。
3. `src/utils/learnUrl.js` 加上 `ja: '/learn/ja/'`，App 內的說明連結才會依介面語言進對應版本。
4. 執行 build。缺少任何一頁或目錄項目時 build 會直接報錯。

hreflang、sitemap 的語言對照、目錄底下的語言切換、依瀏覽器語言導向，都由語言清單自動帶出，不用另外改。

## 自動導向的規則（learn.js）

- 只有預設語言的**說明首頁**（`<html data-autolang>`）會導向，子頁一律不導。
- 依瀏覽器語言偏好清單依序比對；先遇到「目前這頁的語言」就留下，先遇到有對應版本的語言就導過去。
- 使用者點過語言切換後記在 `localStorage['learn-lang']`，之後不再自動導向。
- User-Agent 含 bot、crawl、spider、lighthouse、headless 等字樣時不導向，避免搜尋引擎爬蟲與 PageSpeed 被導走。
