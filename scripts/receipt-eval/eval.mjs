// 收據辨識模型比較：把資料夾裡的收據照片依序丟給幾個 Claude 模型，比較準確度、速度與單次費用。
// 用法見同資料夾的 README.md。執行會呼叫 API 並產生費用，請先確認張數與模型。
import fs from 'node:fs'
import path from 'node:path'
import Anthropic from '@anthropic-ai/sdk'
import { GoogleGenAI } from '@google/genai'

// 單價（美元 / 每百萬 token）；價格有變就改這裡
// claude：2026-11-03 的價目表。
// gemini：2026-12-03 只查到網路上彼此矛盾的整理，模型代號與價格「請對照 Google 官方頁面再確認」：
//   價格 https://ai.google.dev/gemini-api/docs/pricing　模型清單 https://ai.google.dev/gemini-api/docs/models
// Gemini 的「思考 token」要按輸出價計費，腳本已算進去。
const MODELS = {
  haiku: { provider: 'claude', id: 'claude-haiku-5-5', input: 0.10, output: 0.50 },
  sonnet: { provider: 'claude', id: 'claude-sonnet-5-5', input: 2, output: 10 },
  opus: { provider: 'claude', id: 'claude-opus-5-5', input: 4, output: 20 },
  // 2.5 系列對新帳號已下架（API 回 404），Google 建議改用 3.5 flash-lite；價格仍需對照官方頁面確認
  'gemini-lite': { provider: 'gemini', id: 'gemini-3.5-flash-lite', input: 0.30, output: 2.50 },
}
// 預設只跑 Claude 三個，Gemini 要用 --models 指定，避免沒設金鑰就失敗
const DEFAULT_MODELS = 'haiku,sonnet,opus'
const MEDIA = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' }
const MAX_BYTES = 5 * 1024 * 1024 // API 單張圖片上限

const PROMPT = `這是一張消費收據的照片。請讀出內容，只回傳一個 JSON 物件，不要任何說明文字或程式碼框，格式：
{
  "merchant": 店名或 null,
  "date": "YYYY-MM-DD" 或 null,
  "currency": 三碼貨幣代碼（例如 TWD、JPY、USD），看不出來就 null,
  "items": [{ "name": 品項名稱（照收據原文）, "nameZh": 品項名稱翻成繁體中文（原文已是繁體中文就填一樣的字）, "quantity": 數量（看不出來填 1）, "amount": 該行小計（數字，不是單價） }],
  "subtotal": 品項小計或 null,
  "tax": 稅金或 null,
  "serviceFee": 服務費或 null,
  "total": 收據上的總計
}
規則：金額一律是數字，不含貨幣符號與千分位逗號；消費明細中的折扣或優惠用負數放進 items；看不清楚的欄位填 null，不要猜。
結帳「合計」之後才出現的內容（點數回饋、還元、付款方式、找零等）不是品項，不要放進 items，也不要影響 total。`

// 參數：第一個不帶 -- 的是資料夾；--models haiku,sonnet,opus；--effort low|medium|high
const args = process.argv.slice(2)
const flag = (name, def) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] ? args[i + 1] : def
}
const dir = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'))
if (!dir || !fs.existsSync(dir)) {
  console.error('用法：node eval.mjs <收據資料夾> [--models haiku,sonnet,opus,gemini-lite] [--effort low|medium|high]')
  process.exit(1)
}
const modelKeys = flag('models', DEFAULT_MODELS).split(',').map(s => s.trim()).filter(k => MODELS[k])
const effort = flag('effort', 'low')
if (!modelKeys.length) {
  console.error('--models 至少要有一個有效的模型：' + Object.keys(MODELS).join('、'))
  process.exit(1)
}

const files = fs.readdirSync(dir).filter(f => MEDIA[path.extname(f).toLowerCase()]).sort()
if (!files.length) {
  console.error(`${dir} 裡沒有圖片（jpg、png、webp、gif）`)
  process.exit(1)
}

// 只在用到時才建立，沒要比的家不需要金鑰
const needs = (provider) => modelKeys.some(k => MODELS[k].provider === provider)
const claude = needs('claude') ? new Anthropic() : null // 讀 ANTHROPIC_API_KEY，或 ant auth login 的登入
const gemini = needs('gemini') ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }) : null // 讀 GEMINI_API_KEY
if (gemini && !process.env.GEMINI_API_KEY) {
  console.error('要比 Gemini 請先設定 GEMINI_API_KEY（Google AI Studio 取得）')
  process.exit(1)
}

// 統一回傳 { text, inTok, outTok, refused }，後面的流程不用管是哪一家
const callModel = async (m, mediaType, data) => {
  if (m.provider === 'claude') {
    const res = await claude.messages.create({
      model: m.id,
      max_tokens: 8000,
      output_config: { effort },
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data } },
          { type: 'text', text: PROMPT },
        ],
      }],
    })
    return {
      text: res.content.filter(b => b.type === 'text').map(b => b.text).join(''),
      inTok: res.usage.input_tokens,
      outTok: res.usage.output_tokens,
      refused: res.stop_reason === 'refusal',
    }
  }
  const res = await gemini.models.generateContent({
    model: m.id,
    contents: [{ role: 'user', parts: [{ inlineData: { mimeType: mediaType, data } }, { text: PROMPT }] }],
    config: { responseMimeType: 'application/json' },
  })
  const u = res.usageMetadata ?? {}
  return {
    text: res.text ?? '',
    inTok: u.promptTokenCount ?? 0,
    // 思考 token 與輸出同價，一起算
    outTok: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
    refused: !res.text && res.promptFeedback?.blockReason != null,
  }
}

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
      const res = await callModel(m, MEDIA[path.extname(file).toLowerCase()], data)
      row.ms = Date.now() - t0
      row.inTok = res.inTok
      row.outTok = res.outTok
      row.cost = (row.inTok * m.input + row.outTok * m.output) / 1e6
      if (res.refused) { row.error = '模型拒絕處理'; continue }
      const text = res.text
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
      row.itemSum = sum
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

// 人工核對用的明細：總覽表 + 每張收據每個模型的品項表，輸出成 .md 方便對著原圖檢查
const fmt = (v) => (v === null || v === undefined ? '-' : Number.isInteger(v) ? String(v) : v.toFixed(2))
const esc = (v) => String(v ?? '-').replaceAll('|', '\\|').replaceAll('\n', ' ')
const detail = []

detail.push('## 總覽（先看「差額」不是 0 的）', '')
detail.push('| 收據 | 模型 | 狀態 | 品項數 | 品項加總 | 稅 | 服務費 | 收據總計 | 差額（總計 - 品項 - 稅 - 服務費） | 加總一致 |')
detail.push('|---|---|---|---|---|---|---|---|---|---|')
for (const file of files) {
  for (const key of modelKeys) {
    const r = rows.find(x => x.file === file && x.model === key)
    if (!r) continue
    if (!r.ok) { detail.push(`| ${esc(file)} | ${key} | 失敗：${esc(r.error)} | | | | | | | |`); continue }
    const t = num(r.parsed.total)
    const diff = t === null ? null : t - r.itemSum - (num(r.parsed.tax) ?? 0) - (num(r.parsed.serviceFee) ?? 0)
    detail.push(`| ${esc(file)} | ${key} | 成功 | ${r.itemCount} | ${fmt(r.itemSum)} | ${fmt(num(r.parsed.tax))} | ${fmt(num(r.parsed.serviceFee))} | ${fmt(t)} | ${fmt(diff)} | ${r.consistent ? '是' : '**否**'} |`)
  }
}

detail.push('', '## 逐張明細（對著原圖逐項核對）', '')
for (const file of files) {
  detail.push(`### ${file}`, '')
  for (const key of modelKeys) {
    const r = rows.find(x => x.file === file && x.model === key)
    if (!r) continue
    if (!r.ok) { detail.push(`**${key}**：失敗，${esc(r.error)}`, ''); continue }
    const d = r.parsed
    detail.push(`**${key}**　店名：${esc(d.merchant)}　日期：${esc(d.date)}　幣別：${esc(d.currency)}　${(r.ms / 1000).toFixed(1)} 秒　$${r.cost.toFixed(4)}`, '')
    detail.push('| # | 品項（原文） | 翻譯 | 數量 | 金額 |', '|---|---|---|---|---|')
    const items = Array.isArray(d.items) ? d.items : []
    items.forEach((it, i) => detail.push(`| ${i + 1} | ${esc(it.name)} | ${esc(it.nameZh)} | ${fmt(num(it.quantity))} | ${fmt(num(it.amount))} |`))
    detail.push(`| | **品項加總** | | | **${fmt(r.itemSum)}** |`)
    detail.push(`| | 小計（收據上） | | | ${fmt(num(d.subtotal))} |`)
    detail.push(`| | 稅 | | | ${fmt(num(d.tax))} |`)
    detail.push(`| | 服務費 | | | ${fmt(num(d.serviceFee))} |`)
    detail.push(`| | **收據總計** | | | **${fmt(num(d.total))}** |`, '')
  }
}

const out = path.resolve('results')
fs.mkdirSync(out, { recursive: true })
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
fs.writeFileSync(path.join(out, `${stamp}.json`), JSON.stringify({ effort, models: modelKeys, rows }, null, 2))
fs.writeFileSync(path.join(out, `${stamp}.md`), `# 收據辨識比較（effort=${effort}）\n\n## 模型彙總\n\n${lines.join('\n')}\n\n${detail.join('\n')}\n`)
console.log(`詳細結果已存到 ${path.join(out, stamp)}.json／.md（.md 內有逐張逐項的對照表）`)
