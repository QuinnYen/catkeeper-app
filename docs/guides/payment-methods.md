# 收款方式

使用者可以在首頁頭像選單的「收款方式」設定自己的收款資訊。轉帳時，付款人選了付款方式，就會自動帶出收款人對應的收款方式，可以複製，或一鍵開啟已安裝的支付 App。

## 支援的收款方式

| 收款方式 | 使用者填什麼 | 開啟 App |
| --- | --- | --- |
| Richart | 貼上 Richart App 分享的收款連結（整段文字也可以，會自動抓出連結） | 開啟收款連結 |
| 街口支付 | 街口帳號（貼上整段分享文字也可以） | 開啟街口的轉帳連結 |
| 銀行轉帳 | 搜尋選銀行（代碼表見 `src/config/bankCodes.json`）＋帳號 | 無，只能複製 |
| PayPal | PayPal.Me 連結（可帶金額）或使用者名稱 | 開啟 `paypal.me/名稱` |
| 自行輸入 | 自訂名稱＋收款資訊（文字）、掃描 QR Code，兩者至少一個 | 無；有 QR Code 時顯示大圖給對方掃描，有文字時可複製 |

## 地區分頁與排序

- 新增表單先選地區：**台灣**（Richart、街口、銀行轉帳）、**大陸**（沒有專屬的收款方式）、**海外**（PayPal）。每個地區最底下固定是「自行輸入」（`region: '*'`，所有地區共用）。要加收款方式就在 `PROVIDERS` 指定 `region`；`REGIONS` 在 `paymentProviders.js`。
- 管理頁的卡片可以**長按後上下拖曳**排序（`@dnd-kit`，觸控長按 250ms、滑鼠移動 8px 才開始拖，不影響捲動）。放開後把 `order`（0 起算的整數）整批寫回；新增的排在最後；舊資料沒有 `order` 時，排序規則見 `sortMethods`（沒有 `order` 的排後面、再依建立時間），第一次拖曳會把全部補上 `order`。不限數量。
- 對方（轉帳頁）看到的順序與你排的一致：`getPayeeMethods` 依 `order` 排序（`sortPublicMethods`）。

## 自行輸入與 QR Code

- 「掃描 QR Code」開相機即時辨識（`QrScanModal`），也可以從相簿選圖（相機被拒或 LINE 內建瀏覽器不支援時的備案）。解碼用瀏覽器內建的 `BarcodeDetector`，沒有（iOS Safari、Firefox）就動態載入 `jsqr`（獨立 chunk，進收款方式頁掃描時才下載）。
- 存的是**解出來的文字**（`qr` 欄位，最長 1000 字），不存圖片，所以不需要 Storage。顯示時用 `qrcode` 套件重畫（`QrImage`，固定黑白，深色模式也能掃）。重畫的圖與原圖長得不同（沒有原圖的 logo 與樣式），但內容一樣，支付 App 掃得到。
- 收款人有**多筆自行輸入**時，轉帳頁選「其他」會先出現選單，選一筆再顯示內容；只有一筆就直接顯示。

- Richart 連結裡的 `token` 由 Richart App 產生，無法自行組出，所以一定要請使用者貼上自己的連結。token 失效時需要重新貼一次。
- LINE Pay、大陸的支付 App（微信、支付寶）目前沒有專屬的串接，需要先取得各家的連結格式；暫時請用「自行輸入」存 QR Code。
- 轉帳頁的付款方式下拉選單裡，名稱與收款方式名稱相同的項目（街口支付、Richart、PayPal、銀行轉帳）會自動帶出對應收款方式；選「其他」時會帶出收款人所有「自行輸入」的。

## 資料結構

`users/{uid}/paymentMethods/{id}`

| 欄位 | 說明 |
| --- | --- |
| `providerId` | `richart`、`jkopay`、`bank`、`paypal`、`custom` |
| `value` | Richart 為 token、街口為帳號、PayPal 為 PayPal.Me 名稱、銀行為帳號、自行輸入為收款資訊（最長 200） |
| `bankCode` | 僅銀行轉帳，3 碼；銀行名稱由代碼表查出，不存進資料庫 |
| `customName` | 僅自行輸入，使用者自訂的收款方式名稱 |
| `qr` | 僅自行輸入，選填，掃描到的 QR Code 內容（文字，最長 1000）；自行輸入的 `value` 可以是空字串，但 `value` 與 `qr` 至少要有一個 |
| `order` | 排序（0 起算的整數），管理頁拖曳後寫入 |
| `label` | 備註（選填） |
| `isPublic` | 是否公開顯示 |
| `createdAt` | 建立時間 |

## 可見範圍

- 每一筆有一個「公開顯示」開關。關閉時只有本人看得到。
- **Firestore 只有本人能讀寫**（`firestore.rules` 的 `users/{userId}/paymentMethods`）。別人要看「公開顯示」的收款方式，走雲端函式 `getPayeeMethods`（`functions/index.js`，純函式在 `functions/payInfo.js`）：驗證呼叫者與收款人**都是同一個群組的成員**後，用 Admin SDK 讀出 `isPublic == true` 的，只回傳 `providerId`、`value`、`label`、`bankCode`、`customName`、`qr`、`order`。前端在 `src/utils/payeeApi.js` 的 `fetchPayeeMethods(groupId, payeeUid)`，目前只有轉帳頁（`TransferPage`）用。
- 這是 2026-12 的改動。**以前**規則是任何登入者知道 uid 就能讀公開的，而 uid 在群組文件的 `members` 裡、持有邀請連結的人（含免註冊的訪客）都看得到，所以等於邀請連結的持有者能讀到所有成員公開的銀行帳號與 Richart token。
- 訪客沒有穩定身分，不能設定收款方式，但在群組內可以看到收款人公開的收款方式（`getPayeeMethods` 允許訪客呼叫，條件同樣是他在群組的 `members` 裡）。虛擬成員（`p_` 開頭）沒有帳號，沒有收款方式，函式回 403 `no_account`；前端也不會查詢。
- 讀取失敗（函式沒部署、網路、不同群組）時轉帳頁當作沒有收款資訊，不影響記錄轉帳。
- 「刪除我的資料」會一併刪除自己的收款方式。
- 部署：規則（`firebase deploy --only firestore:rules`）與函式（`--only functions`）都要部署；CI 的合併流程會一起部署。新增任何要讀別人收款方式的畫面，都要走 `fetchPayeeMethods`，不要在客戶端直接查。

## 新增一種收款方式

在 `src/config/paymentProviders.js` 的 `PROVIDERS` 加一筆：

- `kind: 'app'`：填一組識別資料。需要 `parse(raw)`（把使用者輸入轉成要儲存的值，格式不對回傳空字串）和 `openUrl(value)`（組出開啟 App 的連結）。可選 `display`（畫面顯示文字）、`hint`、`placeholder`。
- 想讓轉帳頁自動帶出，`id` 要同時加進 `src/i18n/codes.js` 的 `PAYMENT_METHOD_CODES`，並補 `payMethod.<id>` 字典。`firestore.rules` 的 `validPaymentMethod` 也要把新 `providerId` 加進白名單，否則寫入會被拒絕。
- 補上 `src/config/paymentProviders.test.js` 的解析測試。

開啟 App 用的是 https 連結（universal link）。在 LINE 內用 `liff.openWindow({ external: true })` 開啟，一般瀏覽器則直接導向。各家的連結格式官方沒有公開，確認格式的做法：用相機掃對方的收款 QR Code 看內容、查該網站的 `/.well-known/apple-app-site-association` 看註冊了哪些路徑。
