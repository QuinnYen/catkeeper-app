// 給 check-cjk、check-colors 用的 tokenizer：能讀 .ts/.tsx（型別標註、JSX 都行）。
// 回傳的 token 長得跟 espree 一樣（type 是 String／Template／JSXText／Identifier／Punctuator…，有 value 與 loc），
// 這樣原本依賴 espree token 的判斷（例如往回找屬性鍵）不用改。
import { parse } from '@babel/parser'

const PUNCT = new Set([',', '{', '}', '(', ')', ';', ':', '=', '[', ']', '?', '.'])

export const tokenize = (source) => {
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx', 'typescript'], tokens: true, errorRecovery: false })
  const out = []
  for (const t of ast.tokens) {
    const label = t.type.label
    let type
    let value = t.value
    if (label === 'string') type = 'String'
    else if (label === 'template') type = 'Template'
    else if (label === 'jsxText') type = 'JSXText'
    else if (label === 'name') type = 'Identifier'
    else if (label === 'jsxName') type = 'JSXIdentifier'
    else if (PUNCT.has(label)) { type = 'Punctuator'; value = label }
    else { type = 'Other'; value = value ?? label }
    // 字串用原始碼文字（espree 也是）：\u3000 這類跳脫寫法不算「寫死的中文」
    if (type === 'String' || type === 'Template' || type === 'JSXText') value = source.slice(t.start, t.end)
    out.push({ type, value, loc: t.loc })
  }
  return out
}
