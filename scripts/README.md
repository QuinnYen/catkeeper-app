# scripts/

開發與維護用的檔案（不會被打包進網站）。

| 資料夾 | 用途 |
|---|---|
| `tests/` | 前端單元測試（TypeScript），結構鏡像 `src/`；`npm test` 執行，`npm run typecheck` 一併檢查型別 |
| `firestore-tests/` | Firestore 安全規則測試（TypeScript），需要模擬器與 Java；`npm run test:rules` 執行，CI 不跑 |
| `checks/` | 程式碼掃描腳本：寫死的中文（`npm run check:cjk`）與寫死的色碼（`npm run check:colors`），含它們自己的測試 |
| `learn/` | `/learn/` 說明網站的產生器（`node scripts/learn/build.mjs`），產出到 `public/learn/` |
| `fonts/` | 產生登入前介紹頁標題字型子集的腳本（Python） |
| `storage/` | Cloud Storage bucket 的 CORS 與生命週期設定檔，需手動套用（見 operations 文件） |

後端（`functions/`）自己的腳本與測試（都是 TypeScript）在 `functions/scripts/`、`functions/emulator-tests/`、`functions/emulator-e2e/` 與 `functions/*.test.ts`，不在這裡。
