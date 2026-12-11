// 說明網站（public/learn/，靜態頁，由 scripts/learn/build.mjs 產生）的入口網址：App 用英文介面的人直接進英文版。
// 之後新增語言版本時，在這裡加一個對應（網址前綴要和 scripts/learn/langs/index.mjs 的 prefix 一致）。
const LEARN_PREFIX: Record<string, string> = { en: '/learn/en/' }

export const learnUrl = (lang: string) => LEARN_PREFIX[lang] ?? '/learn/'
