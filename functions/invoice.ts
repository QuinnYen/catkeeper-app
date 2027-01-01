// 發票存摺 MCP（唯讀，https://github.com/mdata-group/invoice-mcp）的金鑰保存、「測試讀取」與某個月的發票清單。登入的使用者都能用（訪客在 index.ts 的 authedPost 就擋掉）。
// 金鑰以 AES-256-GCM 加密後存在 invoiceKeys/{uid}（客戶端禁讀寫，見 firestore.rules），加密密鑰在 Secret Manager（INVOICE_KEY_SECRET）。
// 每人一把，前端只拿得到末 4 碼與到期時間。
// 端點寫死：官方說明所有使用者同一個網址，不接受使用者輸入（避免伺服器被指去打任意網址）。
// 測試讀取只回傳期別、張數、最新開立時間、欄位名稱與出現過的店家類別，不回傳任何發票內容。清單（list）只回傳給本人，伺服器不保存。
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import type { Firestore } from 'firebase-admin/firestore'
import { MergeError } from './bind.ts'

export const INVOICE_MCP_URL = 'https://mdata-mcp.invos.com.tw/invoice/mcp'
const MAX_PAGES = 50
const KEY_DAYS = [30, 90, 180]
const TIMEOUT_MS = 15_000
// 金鑰會放進 HTTP 標頭：只收 inv_ 開頭、不含空白的可列印 ASCII
const KEY_RE = /^inv_[\x21-\x7e]{1,200}$/
const DATE_RE = /^\d{2,4}[-/]?\d{2}[-/]?\d{2}([T ]\d{2}:\d{2}.*)?$/

type Fetch = typeof fetch
type Json = Record<string, unknown>
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)
const failed = () => new MergeError('invoice_failed', 502)

// 回應可能是 JSON 或 SSE（streamable HTTP）
const readRpc = async (res: Response, id: number): Promise<Json> => {
  const text = await res.text()
  const messages = res.headers.get('content-type')?.includes('text/event-stream')
    ? text.split('\n').filter((l) => l.startsWith('data:')).map((l) => JSON.parse(l.slice(5)) as Json)
    : [JSON.parse(text) as Json]
  const msg = messages.find((m) => m.id === id)
  if (!msg || msg.error || !isObject(msg.result)) throw failed()
  return msg.result
}

// 建立一個 MCP 連線，回傳 callTool
export const openInvoiceMcp = async (key: string, fetchFn: Fetch = fetch) => {
  let sessionId: string | null = null
  let nextId = 1
  const post = async (body: Json) => {
    const res = await fetchFn(INVOICE_MCP_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        ...(sessionId && { 'Mcp-Session-Id': sessionId }),
      },
      body: JSON.stringify({ jsonrpc: '2.0', ...body }),
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (res.status === 401) throw new MergeError('key_invalid', 400)
    if (!res.ok) throw failed()
    return res
  }
  const request = async (method: string, params: Json) => {
    const id = nextId++
    const res = await post({ id, method, params })
    sessionId = res.headers.get('mcp-session-id') ?? sessionId
    return readRpc(res, id)
  }
  await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'catkeeper', version: '1.0' } })
  await post({ method: 'notifications/initialized' })
  return async (name: string, args: Json = {}): Promise<Json> => {
    const result = await request('tools/call', { name, arguments: args })
    if (result.isError) throw failed()
    const data = result.structuredContent ?? JSON.parse((result.content as { text?: string }[] | undefined)?.[0]?.text ?? 'null')
    if (!isObject(data)) throw failed()
    return data
  }
}

// 期別是民國年 3 碼 + 雙數月 2 碼
export const previousPeriod = (period: string) => {
  const year = Number(period.slice(0, 3))
  const month = Number(period.slice(3))
  return month > 2 ? `${year}${String(month - 2).padStart(2, '0')}` : `${year - 1}12`
}

// 欄位路徑（只有名稱，沒有值）
const fieldPaths = (value: unknown, prefix: string, out: Set<string>) => {
  if (Array.isArray(value)) value.forEach((v) => fieldPaths(v, `${prefix}[]`, out))
  else if (isObject(value)) {
    for (const [k, v] of Object.entries(value)) {
      const path = prefix ? `${prefix}.${k}` : k
      out.add(path)
      fieldPaths(v, path, out)
    }
  }
}

// 一個期別：逐頁讀完（最多 MAX_PAGES 頁）
const readPeriod = async (call: Awaited<ReturnType<typeof openInvoiceMcp>>, period: string, fields: Set<string>, categories: Set<string>) => {
  let page = 1
  let totalPages = 1
  let total: number | null = null
  let read = 0
  let latest: string | null = null
  do {
    const data = await call('list_invoices', { period, page })
    fieldPaths(data, '', fields)
    const list = (Object.values(data).find(Array.isArray) ?? []) as unknown[]
    const paging = isObject(data.paging) ? data.paging : {}
    totalPages = Number(paging.total_pages) || 1
    if (typeof paging.total_count === 'number') total = paging.total_count
    read += list.length
    for (const invoice of list) {
      if (!isObject(invoice)) continue
      if (isObject(invoice.seller) && invoice.seller.category) categories.add(String(invoice.seller.category))
      for (const v of Object.values(invoice)) if (typeof v === 'string' && DATE_RE.test(v) && (latest === null || v > latest)) latest = v
    }
  } while (++page <= Math.min(totalPages, MAX_PAGES))
  return { period, count: total ?? read, latest }
}

export const testInvoiceRead = async (key: string, fetchFn: Fetch = fetch) => {
  try {
    const call = await openInvoiceMcp(key, fetchFn)
    const { period } = await call('get_current_invoice_period')
    if (typeof period !== 'string' || !/^\d{5}$/.test(period)) throw failed()
    const fields = new Set<string>()
    const categories = new Set<string>()
    const periods = [await readPeriod(call, period, fields, categories), await readPeriod(call, previousPeriod(period), fields, categories)]
    return { periods, fields: [...fields].sort(), categories: [...categories].sort() }
  } catch (e) {
    // 逾時、連不上、回應不是 JSON 都回同一個錯誤碼
    throw e instanceof MergeError ? e : failed()
  }
}

// 'YYYY-MM' → 期別（民國年 3 碼 + 該雙月的偶數月）
export const periodOfMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number)
  return `${y - 1911}${String(m + (m % 2)).padStart(2, '0')}`
}

export interface Invoice { id: string; date: string; amount: number; currency: string; seller: string; sellerCategory: string; items: string[] }

// MCP 回傳的一張發票 → 清單要的欄位。invoice_datetime 是台灣時間（'2027-01-01 21:14:31 +0800'），日期直接取前 10 碼。
// id 以開立日期開頭，前端才能用文件 id 範圍查「這個月記過哪些發票」。缺號碼、日期，或金額不大於 0 的回傳 null。
export const toInvoice = (raw: unknown): Invoice | null => {
  if (!isObject(raw)) return null
  const date = String(raw.invoice_datetime ?? '').slice(0, 10)
  const number = String(raw.invoice_number ?? '').replace(/[^A-Za-z0-9]/g, '')
  const amount = Number(raw.price)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !number || !(amount > 0)) return null
  const currency = String(raw.currency ?? '')
  return {
    id: `einv_${date.replaceAll('-', '')}_${number.slice(0, 20)}`,
    date,
    amount,
    currency: /^[A-Z]{3}$/.test(currency) ? currency : 'TWD',
    seller: String((isObject(raw.seller) && raw.seller.name) || ''),
    sellerCategory: String((isObject(raw.seller) && raw.seller.category) || ''),
    items: (Array.isArray(raw.items) ? raw.items : []).map((i) => String((isObject(i) && i.name) || '')).filter(Boolean),
  }
}

const readMonth = async (key: string, month: string, fetchFn: Fetch) => {
  try {
    const call = await openInvoiceMcp(key, fetchFn)
    const out: Invoice[] = []
    let page = 1
    let totalPages = 1
    do {
      const data = await call('list_invoices', { period: periodOfMonth(month), page })
      if (!Array.isArray(data.invoices)) throw failed()
      totalPages = Number(isObject(data.paging) ? data.paging.total_pages : 1) || 1
      for (const raw of data.invoices) {
        const invoice = toInvoice(raw)
        if (invoice?.date.startsWith(month)) out.push(invoice)
      }
    } while (++page <= Math.min(totalPages, MAX_PAGES))
    return out
  } catch (e) {
    throw e instanceof MergeError ? e : failed()
  }
}

interface StoredKey { enc: string; iv: string; tag: string; last4: string; savedAt: number; expiresAt: number }

const aesKey = (secret: string) => createHash('sha256').update(secret).digest()
// uid 當 AAD：密文搬到別人的文件就解不開
const encrypt = (key: string, secret: string, uid: string) => {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', aesKey(secret), iv).setAAD(Buffer.from(uid))
  const enc = Buffer.concat([cipher.update(key, 'utf8'), cipher.final()])
  return { enc: enc.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64') }
}
const decrypt = (k: StoredKey, secret: string, uid: string) => {
  const decipher = createDecipheriv('aes-256-gcm', aesKey(secret), Buffer.from(k.iv, 'base64'), { authTagLength: 16 })
    .setAAD(Buffer.from(uid))
    .setAuthTag(Buffer.from(k.tag, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(k.enc, 'base64')), decipher.final()]).toString('utf8')
}

const keyRef = (db: Firestore, uid: string) => db.doc(`invoiceKeys/${uid}`)
const publicKey = (k: StoredKey | null) => ({ key: k ? { last4: k.last4, expiresAt: k.expiresAt } : null })

export const deleteInvoiceKeyOf = async (db: Firestore, uid: string) => { await keyRef(db, uid).delete() }

// body.action：status | save（key、days）| delete | test | list（month 'YYYY-MM'）
export const runInvoiceAction = async (db: Firestore, { callerUid, body, secret, fetchFn = fetch, now = Date.now() }: { callerUid: string; secret: string; body: Record<string, unknown> | null | undefined; fetchFn?: Fetch; now?: number }) => {
  const data = (await keyRef(db, callerUid).get()).data()
  const stored = data?.enc ? (data as StoredKey) : null
  const requireKey = () => {
    if (!stored) throw new MergeError('no_key', 404)
    return decrypt(stored, secret, callerUid)
  }
  switch (body?.action) {
    case 'status':
      return publicKey(stored)
    case 'save': {
      const key = typeof body.key === 'string' ? body.key.trim() : ''
      const days = Number(body.days)
      if (!KEY_DAYS.includes(days)) throw new MergeError('invalid_request', 400)
      if (!KEY_RE.test(key)) throw new MergeError('key_format', 400)
      const next = { ...encrypt(key, secret, callerUid), last4: key.slice(-4), savedAt: now, expiresAt: now + days * 86_400_000 }
      await keyRef(db, callerUid).set(next)
      return publicKey(next)
    }
    case 'delete':
      await keyRef(db, callerUid).delete()
      return publicKey(null)
    case 'test':
      return testInvoiceRead(requireKey(), fetchFn)
    case 'list': {
      const month = String(body.month ?? '')
      if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) throw new MergeError('invalid_request', 400)
      const byId = new Map((await readMonth(requireKey(), month, fetchFn)).map((i) => [i.id, i]))
      return { invoices: [...byId.values()].sort((a, b) => b.id.localeCompare(a.id)) }
    }
    default:
      throw new MergeError('invalid_request', 400)
  }
}
