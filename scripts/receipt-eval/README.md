# 收據辨識模型比較

P7 第二階段（收據辨識）決定用哪個模型之前，先拿真實收據比較準確度、速度與費用。這個資料夾**獨立於 App**，有自己的 `package.json`，不會影響專案的相依套件與部署。

**會呼叫 Claude API 並產生費用**：每張收據每個模型各一次。20 張收據跑三個模型，依 spec 的估算大約幾美分到一美元多，但請先小量試跑。收據照片會傳到 Anthropic，不要用含敏感資料的收據。

## 準備

1. 安裝（只需一次）：

```powershell
cd scripts/receipt-eval
npm install
```

2. 登入或設定金鑰，擇一：

```powershell
# 方式一：瀏覽器登入（Claude Console 帳號）
ant auth login

# 方式二：設定 API 金鑰（只在這個 PowerShell 視窗有效）
$env:ANTHROPIC_API_KEY = "你的金鑰"
```

   要比 Gemini 的話，到 [Google AI Studio](https://aistudio.google.com/apikey) 取得金鑰再設定（只在這個視窗有效）：

```powershell
$env:GEMINI_API_KEY = "你的金鑰"
```

   Gemini 與 Firebase AI Logic 用的是同一批模型，這裡直接呼叫 Gemini API 來比較準確度與費用，結果可以直接當作選 Firebase AI Logic 的依據。

3. 建立 `receipts` 資料夾，放入 15～20 張真實收據的照片（jpg、png、webp，單張不超過 5MB）。盡量涵蓋：中文、日文、熱感紙褪色、皺褶、手寫、有折扣、有服務費。`receipts/` 與 `results/` 已加入 `.gitignore`，不會被提交。

## 執行

```powershell
node eval.mjs ./receipts
```

常用參數：

| 參數 | 說明 | 預設 |
|---|---|---|
| `--models haiku,sonnet,opus,gemini-lite` | 要比較的模型，可只挑幾個（逗號分隔） | `haiku,sonnet,opus` |
| `--effort low` | 思考強度（`low`、`medium`、`high`）；收據擷取不需要太高 | `low` |

例如先用最便宜的兩張試跑：把兩張照片放進一個小資料夾，再執行 `node eval.mjs ./receipts-small --models haiku`。

Claude 與 Gemini 一起比：

```powershell
node eval.mjs ./receipts --models haiku,sonnet,gemini-lite
```

`--effort` 只對 Claude 有效；Gemini 用預設的思考設定，思考 token 會照輸出價算進費用。

## 看結果

終端機最後會印出比較表。`results/` 底下的 `.md` 除了彙總表，還有「總覽」（每張收據的品項加總、稅、總計與差額）與「逐張明細」（每項品名、數量、金額），可以對著原圖逐項核對；`.json` 是原始資料。彙總表欄位：

| 欄位 | 意思 |
|---|---|
| 成功 | 模型有回傳可解析的 JSON 的張數 |
| 加總一致 | 品項加總（或加上稅、服務費）和收據總計差距在 1 元或 1% 內。**不需要標準答案**，也是 App 之後用來提醒使用者的檢查 |
| 總計正確、品項金額召回 | 需要標準答案才會算 |
| 推算 1000 次 | 用平均單次費用乘以 1000，是估算，不是帳單 |

### 選填：標準答案

要比準確度，在照片旁放一個同名的 `.json`，例如 `lunch.jpg` 對 `lunch.json`：

```json
{ "total": 1280, "items": [{ "name": "拉麵", "amount": 980 }, { "name": "啤酒", "amount": 300 }] }
```

沒有標準答案的照片仍會跑，只是「總計正確」與「品項金額召回」不會計入。

## 怎麼用結果決定

- 先看「加總一致」與「成功」：這兩個最能反映能不能直接用。
- 便宜模型的準確度與貴的差不多，就選便宜的；差距明顯，才考慮升級。
- 單價與模型代號在 `eval.mjs` 最上面的 `MODELS`。Gemini 的價格與代號我當時只查到彼此矛盾的整理，**跑之前請對照 [官方價格頁](https://ai.google.dev/gemini-api/docs/pricing) 與 [模型清單](https://ai.google.dev/gemini-api/docs/models) 更新**；Claude 部分是 2026-11-03 的價目。
- 圖片的寬高會影響 token 與費用。App 實際上傳前會縮到約 1600～2000px，若原圖很大，費用會比這裡估的高。
