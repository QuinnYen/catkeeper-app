// 分享連結預覽（og: 標籤）的文字。語言由網址的 ?hl= 決定，只認 'en'，其他值一律是繁體中文；
// 不使用 ?lang=，避免與 App 內手動選擇語言的參數混在一起。
export const normalizeHl = (value: unknown): 'en' | 'zh-TW' => (value === 'en' ? 'en' : 'zh-TW')

const TEXT: Record<'en' | 'zh-TW', { site: string; description: string; title: (name: string) => string }> = {
  'zh-TW': { site: '貓掌櫃 CatKeeper', description: '分帳群組・點開進入記帳', title: (name: string) => `${name}｜貓掌櫃 CatKeeper` },
  en: { site: 'CatKeeper', description: 'Expense group · Tap to open and start recording', title: (name: string) => `${name} | CatKeeper` },
}

export const previewText = (groupName: string | null | undefined, hlParam: unknown) => {
  const text = TEXT[normalizeHl(hlParam)]
  return { site: text.site, description: text.description, title: groupName ? text.title(groupName) : text.site }
}

export const escapeHtml = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c as '&' | '<' | '>' | '"' | "'"])

/**
 * 把群組專屬的預覽塞進 index.html：換掉 <title>、在 </head> 前加上 og: 標籤，英文版再把 lang 改成 en。
 * 取代文字一律用函式回傳：String.replace 的取代字串會解讀 $&、$`、$' 等特殊序列，群組名稱含這些字元時
 * （例如「$&」）會把整段文件塞進標題與屬性裡，預覽頁就壞了。title 在這裡跳脫；tags 呼叫端要自己對每個值跳脫。
 */
export const injectPreview = (html: string, { title, tags, hl }: { title: string; tags: string; hl?: unknown }) => {
  let out = html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(title)}</title>`)
    .replace('</head>', () => `    ${tags}\n  </head>`)
  if (normalizeHl(hl) === 'en') out = out.replace('<html lang="zh-Hant">', () => '<html lang="en">')
  return out
}

