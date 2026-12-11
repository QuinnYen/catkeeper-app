import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summarizeCspReport } from './cspReport.ts'
import { buildCsp, DIRECTIVES, CSP_REPORT_URI } from './csp.ts'

test('summarizeCspReport：舊格式（report-uri）只留需要的欄位，網址去掉查詢字串與 #', () => {
  const raw = JSON.stringify({ 'csp-report': {
    'document-uri': 'https://catkeeper.org/auth/callback?code=SECRET&state=x#frag',
    'violated-directive': 'script-src-elem', 'effective-directive': 'script-src-elem',
    'blocked-uri': 'https://evil.example/x.js?token=abc', 'source-file': 'https://catkeeper.org/assets/index.js', 'line-number': 12,
    'original-policy': 'default-src …', disposition: 'report', referrer: 'https://x', 'script-sample': 'alert(1)',
  } })
  assert.deepEqual(summarizeCspReport(raw), { directive: 'script-src-elem', blocked: 'https://evil.example/x.js', document: 'https://catkeeper.org/auth/callback', source: 'https://catkeeper.org/assets/index.js', line: 12, disposition: 'report' })
})

test('summarizeCspReport：新格式（Reporting API）', () => {
  const raw = JSON.stringify([{ type: 'csp-violation', body: { documentURL: 'https://catkeeper.org/group/abc?x=1', effectiveDirective: 'connect-src', blockedURL: 'https://api.example.com/v1', disposition: 'report' } }])
  assert.deepEqual(summarizeCspReport(raw), { directive: 'connect-src', blocked: 'https://api.example.com/v1', document: 'https://catkeeper.org/group/abc', source: undefined, line: undefined, disposition: 'report' })
})

test('summarizeCspReport：關鍵字（inline、eval）原樣保留；壞資料、太大、不是違規報告回傳 null', () => {
  assert.equal(summarizeCspReport(JSON.stringify({ 'csp-report': { 'blocked-uri': 'inline', 'violated-directive': 'script-src' } }))!.blocked, 'inline')
  for (const bad of [undefined, '', 'not json', '{}', '[]', JSON.stringify({ a: 1 }), JSON.stringify([{ type: 'deprecation', body: {} }]), 'x'.repeat(9000)]) assert.equal(summarizeCspReport(bad), null)
})

test('summarizeCspReport：欄位過長會被截斷', () => {
  const r = summarizeCspReport(JSON.stringify({ 'csp-report': { 'blocked-uri': 'https://a.example/' + 'x'.repeat(500), 'violated-directive': 'img-src' } }))
  assert.ok(r!.blocked!.length <= 200)
})

test('buildCsp：指令用分號隔開、最後帶 report-uri；腳本不放行內嵌與 eval（樣式因 Google 登入需要 unsafe-inline）', () => {
  const csp = buildCsp()
  assert.ok(csp.endsWith(`report-uri ${CSP_REPORT_URI}`))
  for (const d of Object.keys(DIRECTIVES)) assert.match(csp, new RegExp(`(^|; )${d} `))
  assert.ok(!csp.includes('unsafe-eval'), '不能放行 eval')
  for (const d of ['default-src', 'script-src']) assert.ok(!DIRECTIVES[d].includes("'unsafe-inline'"), `${d} 不能放行內嵌`)
  assert.match(csp, /object-src 'none'/)
  assert.match(csp, /frame-ancestors 'none'/)
  assert.ok(!buildCsp({ reportUri: null as never }).includes('report-uri'))
})
