import test from 'node:test'
import assert from 'node:assert/strict'
import { getProvider, normalizeValue, validatePayment, getBankName, searchBanks, describeMethod, methodName, sortMethods, PROVIDERS, REGIONS } from '../../../src/config/paymentProviders.ts'
import { loose } from '../helpers/loose.ts'

const jko = getProvider('jkopay')
const richart = getProvider('richart')
const bank = getProvider('bank')

test('街口：接受帳號或整條收款連結', () => {
  assert.equal(normalizeValue(jko as never, '123456789'), '123456789')
  assert.equal(normalizeValue(jko as never, 'https://service.jkopay.com/r/transfer?j=Transfer:123456789'), '123456789')
  assert.equal(normalizeValue(jko as never, 'abc'), '')
  assert.equal(jko!.openUrl!('123456789'), 'https://service.jkopay.com/r/transfer?j=Transfer:123456789')
})

test('Richart：從連結取出 token，也接受單獨 token', () => {
  const token = '0123456789ABCDEF0123456789ABCDEF'
  assert.equal(normalizeValue(richart as never, `https://richart.tw/TSDIB_RichartWeb/RC04/RC040300?token=${token}`), token)
  assert.equal(normalizeValue(richart as never, token), token)
  const message = `台新銀行(812)帳號是12345678901234或是點擊連結開啟Richart APP可以直接帶入我的帳號唷  https://richart.tw/TSDIB_RichartWeb/RC04/RC040300?token=${token}`
  assert.equal(normalizeValue(richart as never, message), token)
  assert.equal(normalizeValue(richart as never, 'https://example.com'), '')
  assert.equal(richart!.openUrl!(token), `https://richart.tw/TSDIB_RichartWeb/RC04/RC040300?token=${token}`)
})

test('銀行：代碼 3 碼、帳號 6～16 碼數字，空白與連字號會被移除', () => {
  const value = normalizeValue(bank as never, '1234-5678 901234')
  assert.equal(value, '12345678901234')
  assert.equal(validatePayment(bank as never, { value, bankCode: '812' }), '')
  assert.notEqual(validatePayment(bank as never, { value, bankCode: '81' }), '')
  assert.notEqual(validatePayment(bank as never, { value, bankCode: '999' }), '')
  assert.notEqual(validatePayment(bank as never, { value: '123', bankCode: '812' }), '')
})

test('銀行代碼表：查名稱、依代碼或關鍵字搜尋、顯示文字帶銀行名稱', () => {
  assert.equal(getBankName('812'), '台新國際商業銀行')
  assert.equal(getBankName('xyz'), undefined)
  assert.ok(searchBanks('812').some(b => b.code === '812'))
  assert.ok(searchBanks('台新').some(b => b.code === '812'))
  assert.deepEqual(searchBanks(' '), [])
  assert.equal(describeMethod({ providerId: 'bank', bankCode: '812', value: '12345678901234' }), '台新國際商業銀行 (812) 12345678901234')
})

test('自行輸入：名稱與收款資訊都必填，顯示用使用者填的名稱', () => {
  const custom = getProvider('custom')
  assert.equal(validatePayment(custom as never, { value: 'abc', customName: '全支付' }), '')
  assert.notEqual(validatePayment(custom as never, { value: 'abc', customName: '' }), '')
  assert.notEqual(validatePayment(custom as never, { value: '', customName: '全支付' }), '')
  assert.equal(methodName({ providerId: 'custom', customName: '全支付' }), '全支付')
  assert.equal(describeMethod({ providerId: 'custom', value: 'abc123' }), 'abc123')
})

test('PayPal：接受 PayPal.Me 連結（可帶金額）或單獨的使用者名稱', () => {
  const pp = getProvider('paypal')
  assert.equal(normalizeValue(pp as never, 'https://paypal.me/CatKeeper'), 'CatKeeper')
  assert.equal(normalizeValue(pp as never, 'https://www.paypal.me/CatKeeper/25TWD'), 'CatKeeper')
  assert.equal(normalizeValue(pp as never, 'catkeeper'), 'catkeeper')
  assert.equal(normalizeValue(pp as never, 'https://example.com/foo'), '')
  assert.equal(normalizeValue(pp as never, 'a'.repeat(21)), '')
  assert.equal(pp!.openUrl!('CatKeeper'), 'https://paypal.me/CatKeeper')
  assert.notEqual(validatePayment(pp as never, { value: '' }), '')
})

test('地區：台灣、大陸、海外；大陸沒有專屬收款方式；PayPal 在海外；自行輸入各地區共用且排在最後', () => {
  assert.deepEqual(REGIONS.map(r => r.id), ['tw', 'cn', 'intl'])
  const inRegion = (id: string) => PROVIDERS.filter(p => p.region === id || p.region === '*').map(p => p.id)
  assert.deepEqual(inRegion('cn'), ['custom'])
  assert.deepEqual(inRegion('intl'), ['paypal', 'custom'])
  assert.equal(inRegion('tw').at(-1), 'custom')
})

test('自行輸入：要有名稱；收款資訊與 QR Code 至少一個', () => {
  const custom = getProvider('custom')
  assert.notEqual(validatePayment(custom as never, { value: '', customName: '', qr: 'x' }), '')
  assert.notEqual(validatePayment(custom as never, { value: '', customName: '支付寶', qr: '' }), '')
  assert.equal(validatePayment(custom as never, { value: '', customName: '支付寶', qr: 'https://qr.alipay.com/abc' }), '')
  assert.equal(validatePayment(custom as never, { value: 'abc@example.com', customName: '支付寶', qr: '' }), '')
  assert.equal(describeMethod({ providerId: 'custom', customName: '支付寶', value: '', qr: 'x' }), '已儲存 QR Code')
  assert.equal(describeMethod({ providerId: 'custom', customName: '支付寶', value: 'abc', qr: 'x' }), 'abc')
})

test('sortMethods：依 order，沒有 order 的排後面並依建立時間，不改動傳入的陣列', () => {
  const ts = (ms: number) => ({ toMillis: () => ms })
  const input = [
    { id: 'old2', createdAt: ts(20) },
    { id: 'b', order: 1, createdAt: ts(5) },
    { id: 'old1', createdAt: ts(10) },
    { id: 'a', order: 0, createdAt: ts(50) },
  ]
  assert.deepEqual(sortMethods(input as never).map(m => (m as unknown as { id: string }).id), ['a', 'b', 'old1', 'old2'])
  assert.equal(input[0].id, 'old2')
})
