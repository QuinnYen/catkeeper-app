// 收據辨識模型比較：把資料夾裡的收據照片依序丟給幾個 Claude 模型，比較準確度、速度與單次費用。
// 用法見同資料夾的 README.md。執行會呼叫 API 並產生費用，請先確認張數與模型。
import fs from 'node:fs'
import path from 'node:path'
import Anthropic from '@anthropic-ai/sdk'

// 單價（美元 / 每百萬 token），2026-11-03 的價目表；價格有變就改這裡
const MODELS = {
  haiku: { id: 'claude-haiku-5-5', input: 0.10, output: 0.50 },
  sonnet: { id: 'claude-sonnet-5-5', input: 2, output: 10 },
  opus: { id: 'claude-opus-5-5', input: 4, output: 20 },
}
const MEDIA = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' }
const MAX_BYTES = 5 * 1024 * 1024 // API 單張圖片上限

const PROMPT = `這是一張消費收據的照片。請讀出內容，只回傳一個 JSON 物件，不要任何說明文字或程式碼框，格式：
{
  "merchant": 店名或 null,
  "date": "YYYY-MM-DD" 或 null,
  "currency": 三碼貨幣代碼（例如 TWD、JPY、USD），看不出來就 null,
  "items": [{ "name": 品項名稱（照收據原文）, "quantity": 數量（看不出來填 1）, "amount": 該行小計（數字，不是單價） }],
  "subtotal": 品項小計或 null,
  "tax": 稅金或 null,
  "serviceFee": 服務費或 null,
  "total": 收據上的總計
}
規則：金額一律是數字，不含貨幣符號與千分位逗號；折扣或優惠用負數放進 items；看不清楚的欄位填 null，不要猜。`

// 參數：第一個不帶 -- 的是資料夾；--models haiku,sonnet,opus；--effort low|medium|high
const args = process.argv.slice(2)
const flag = (name, def) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] ? args[i + 1] : def
}
const dir = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'))
if (!dir || !fs.existsSync(dir)) {
  console.error('用法：node eval.mjs <收據資料夾> [--models haiku,sonnet,opus] [--effort low|medium|high]')
  process.exit(1)
}
const modelKeys = flag('models', 'haiku,sonnet,opus').split(',').map(s => s.trim()).filter(k => MODELS[k])
const effort = flag('effort', 'low')
if (!modelKeys.length) {
  console.error('--models 至少要有 haiku、sonnet、opus 其中一個')
  process.exit(1)
}

const files = fs.readdirSync(dir).filter(f => MEDIA[path.extname(f).toLowerCase()]).sort()
if (!files.length) {
  console.error(`${dir} 裡沒有圖片（jpg、png、webp、gif）`)
  process.exit(1)
}

const client = new Anthropic() // 讀 ANTHROPIC_API_KEY，或 ant auth login 的登入

const parseJson = (text) => {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  try { return JSON.parse(t) } catch { /* 試著抓第一個大括號區段 */ }
  const m = t.match(/\{[\s\S]*\}/)
  try { return m ? JSON.parse(m[0]) : null } catch { return null }
}
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

// 可選的標準答案：和圖片同名的 .json，例如 lunch.jpg 對 lunch.json：{ "total": 1280, "items": [{ "name": "拉麵", "amount": 980 }] }
const loadTruth = (file) => {
  const p = path.join(dir, path.basename(file, path.extname(file)) + '.json')
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null
}

// 品項金額是否被正確讀到：標準答案的每個金額，在辨識結果裡找得到（各用一次）的比例
const amountRecall = (truthItems, gotItems) => {
  const pool = gotItems.map(i => num(i.amount)).filter(v => v !== null)
  let hit = 0
  for (const t of truthItems) {
    const idx = pool.findIndex(v => Math.abs(v - t.amount) < 0.01)
    if (idx >= 0) { hit++; pool.splice(idx, 1) }
  }
  return truthItems.length ? hit / truthItems.length : null
}

const rows = []
for (const key of modelKeys) {
  const m = MODELS[key]
  for (const file of files) {
    const full = path.join(dir, file)
    const row = { model: key, file, ok: false, ms: 0, inTok: 0, outTok: 0, cost: 0 }
    rows.push(row)
    const size = fs.statSync(full).size
    if (size > MAX_BYTES) {
      row.error = `圖片超過 5MB（${(size / 1048576).toFixed(1)}MB），請先縮小`
      console.log(`[${key}] ${file}：略過，${row.error}`)
      continue
    }
    const data = fs.readFileSync(full).toString('base64')
    const t0 = Date.now()
    try {
      const res = await client.messages.create({
        model: m.id,
        max_tokens: 8000,
        output_config: { effort },
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: MEDIA[path.extname(file).toLowerCase()], data } },
            { type: 'text', text: PROMPT },
          ],
        }],
      })
      row.ms = Date.now() - t0
      row.inTok = res.usage.input_tokens
      row.outTok = res.usage.output_tokens
      row.cost = (row.inTok * m.input + row.outTok * m.output) / 1e6
      if (res.stop_reason === 'refusal') { row.error = '模型拒絕處理'; continue }
      const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('')
      const parsed = parseJson(text)
      if (!parsed) {
        row.error = '回傳不是有效的 JSON'
        row.raw = text.slice(0, 300)
        console.log(`[${key}] ${file}：${row.error}`)
        continue
      }
      row.ok = true
      row.parsed = parsed
      const items = Array.isArray(parsed.items) ? parsed.items : []
      const sum = items.reduce((s, i) => s + (num(i.amount) ?? 0), 0)
      const total = num(parsed.total)
      row.itemCount = items.length
      // 內部一致：品項加總（或加上稅與服務費）要接近總計，差距在 1 元或 1% 內算一致
      const withFees = sum + (num(parsed.tax) ?? 0) + (num(parsed.serviceFee) ?? 0)
      const tol = total === null ? 1 : Math.max(1, total * 0.01)
      row.consistent = total !== null && (Math.abs(sum - total) <= tol || Math.abs(withFees - total) <= tol)
      const truth = loadTruth(file)
      if (truth) {
        row.totalMatch = total !== null && Math.abs(total - truth.total) < 0.01
        row.recall = amountRecall(truth.items ?? [], items)
      }
      console.log(`[${key}] ${file}：${row.itemCount} 項，總計 ${total ?? '?'}，${row.consistent ? '加總一致' : '加總不一致'}，${(row.ms / 1000).toFixed(1)} 秒，$${row.cost.toFixed(4)}`)
    } catch (e) {
      row.ms = Date.now() - t0
      row.error = e?.message ?? String(e)
      console.log(`[${key}] ${file}：失敗，${row.error}`)
    }
  }
}

// 彙總
const pct = (v) => (v === null || v === undefined ? '-' : `${Math.round(v * 100)}%`)
const avg = (arr, f) => (arr.length ? arr.reduce((s, x) => s + f(x), 0) / arr.length : 0)
const lines = [
  '| 模型 | 成功 | 加總一致 | 總計正確 | 品項金額召回 | 平均秒數 | 平均單次費用 | 推算 1000 次 |',
  '|---|---|---|---|---|---|---|---|',
]
for (const key of modelKeys) {
  const r = rows.filter(x => x.model === key)
  const ok = r.filter(x => x.ok)
  const withTruth = ok.filter(x => x.totalMatch !== undefined)
  const costPer = avg(r.filter(x => x.cost > 0), x => x.cost)
  lines.push(
    `| ${key} | ${ok.length}/${r.length} | ${pct(ok.length ? ok.filter(x => x.consistent).length / ok.length : null)}`
    + ` | ${pct(withTruth.length ? withTruth.filter(x => x.totalMatch).length / withTruth.length : null)}`
    + ` | ${pct(withTruth.length ? avg(withTruth, x => x.recall ?? 0) : null)}`
    + ` | ${(avg(r.filter(x => x.ms), x => x.ms) / 1000).toFixed(1)} | $${costPer.toFixed(4)} | $${(costPer * 1000).toFixed(2)} |`,
  )
}
console.log(`\n${lines.join('\n')}\n`)
console.log('「總計正確」「品項金額召回」只有放了標準答案 .json 的圖片才會算；沒有的顯示 -。')

const out = path.resolve('results')
fs.mkdirSync(out, { recursive: true })
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
fs.writeFileSync(path.join(out, `${stamp}.json`), JSON.stringify({ effort, models: modelKeys, rows }, null, 2))
fs.writeFileSync(path.join(out, `${stamp}.md`), `# 收據辨識比較（effort=${effort}）\n\n${lines.join('\n')}\n`)
console.log(`詳細結果已存到 ${path.join(out, stamp)}.json／.md`)
