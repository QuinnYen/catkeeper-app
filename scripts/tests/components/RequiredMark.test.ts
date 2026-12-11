// 防漏標：用到 <RequiredMark /> 的檔案，至少要有一個輸入欄帶 aria-required
// （星號純視覺、aria-hidden；輔助工具靠 aria-required 得知必填）
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'src')

function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) yield* walk(p)
    else if (p.endsWith('.tsx')) yield p
  }
}

test('用到 <RequiredMark /> 的檔案都有 aria-required', () => {
  const missing = []
  for (const file of walk(SRC)) {
    const s = readFileSync(file, 'utf8')
    if (s.includes('<RequiredMark') && !s.includes('aria-required')) missing.push(file.slice(SRC.length + 1))
  }
  assert.deepEqual(missing, [])
})
