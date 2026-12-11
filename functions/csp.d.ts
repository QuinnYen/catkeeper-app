// 讓前端測試（scripts/tests/utils/hostingHeaders.test.ts）能以型別引用 functions/csp.js；functions 轉 TS 時可刪除。
export const CSP_REPORT_URI: string
export const DIRECTIVES: Record<string, string[]>
export const buildCsp: (opts?: { reportUri?: string }) => string
export const CSP_HEADER_NAME: string
