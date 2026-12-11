// 邀請碼兌換的畫面用工具：伺服器錯誤代碼 → i18n 後綴（inviteCode.err.<kind>）。
// 「不存在」與「碼本身不合法」都顯示「邀請碼不正確」，不讓人從錯誤訊息分辨碼存不存在。
const KIND_BY_CODE: Record<string, string> = {
  code_not_found: 'invalid',
  code_invalid: 'invalid',
  code_expired: 'expired',
  code_used_up: 'usedUp',
  already_redeemed: 'already',
  not_an_upgrade: 'notUpgrade',
  rate_limited: 'rate',
  network: 'network',
  timeout: 'network',
}

export const inviteErrorKey = (code: string) => `inviteCode.err.${KIND_BY_CODE[code] ?? 'generic'}`
