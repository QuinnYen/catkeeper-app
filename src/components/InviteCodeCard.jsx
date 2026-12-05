// 設定頁帳號分頁的「邀請碼」：輸入碼、按綠色勾勾（或 Enter）兌換。成功跳 toast，失敗在輸入框下方顯示紅字。
// 權限由雲端函式寫入 plans/{uid}，設定頁名稱下方的權限會即時更新。
import { useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import identityApi from '../utils/identityApi'
import { inviteErrorKey } from '../utils/inviteUi'
import useToast from '../hooks/useToast'
import Toast from './Toast'

const card = { background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14 }

const InviteCodeCard = () => {
  const { getIdToken } = useApp()
  const { t } = useI18n()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const { toast, showToast } = useToast()
  // 失敗時的 i18n key（成功改用 toast，不留文字）
  const [errorKey, setErrorKey] = useState(null)
  const canRedeem = code.trim() !== '' && !busy

  const handleRedeem = async () => {
    if (!canRedeem) return
    setBusy(true)
    setErrorKey(null)
    try {
      const { role } = await identityApi.redeemInviteCode(await getIdToken(), code)
      showToast(t('inviteCode.success', { role: t(`plan.role.${role}`) }))
      setCode('')
    } catch (e) {
      setErrorKey(inviteErrorKey(e?.code))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={card}>
      <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 8 }}>{t('inviteCode.title')}</div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input
          type="text"
          value={code}
          onChange={(e) => { setCode(e.target.value); setErrorKey(null) }}
          onKeyDown={(e) => { if (e.key === 'Enter') handleRedeem() }}
          maxLength={20}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          placeholder={t('inviteCode.placeholder')}
          style={{ flex: 1, minWidth: 0, border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '10px 12px', fontSize: 14, letterSpacing: 1, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)' }}
        />
        <button
          onClick={handleRedeem}
          disabled={!canRedeem}
          aria-label={busy ? t('inviteCode.redeeming') : t('inviteCode.redeem')}
          style={{ width: 40, height: 40, borderRadius: '50%', border: 'none', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', cursor: canRedeem ? 'pointer' : 'not-allowed', background: canRedeem ? 'var(--cs-success)' : 'var(--cs-line-soft)' }}
        >
          {busy ? <Loader2 size={20} className="cs-spin" /> : <Check size={22} strokeWidth={3} />}
        </button>
      </div>
      {errorKey && (
        <div role="status" style={{ fontSize: 12, lineHeight: 1.6, marginTop: 8, color: 'var(--cs-danger)' }}>
          {t(errorKey)}
        </div>
      )}
      <Toast message={toast} />
    </div>
  )
}

export default InviteCodeCard
