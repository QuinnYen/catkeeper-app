// 設定頁帳號分頁的「邀請碼」：輸入碼、按綠色勾勾（或 Enter）兌換。成功與失敗都用 toast 提示。
// 權限由雲端函式寫入 plans/{uid}，設定頁名稱下方的權限會即時更新。
import { useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import identityApi from '../utils/identityApi'
import { inviteErrorKey } from '../utils/inviteUi'
import useToast from '../hooks/useToast'
import Toast from './Toast'
import { Input } from '@/components/ui/input'
import { Card } from '@/components/ui/card'


const InviteCodeCard = () => {
  const { getIdToken } = useApp()
  const { t } = useI18n()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const { toast, showToast } = useToast()
  const canRedeem = code.trim() !== '' && !busy

  const handleRedeem = async () => {
    if (!canRedeem) return
    setBusy(true)
    try {
      const { role } = await identityApi.redeemInviteCode((await getIdToken())!, code)
      showToast(t('inviteCode.success', { role: t(`plan.role.${role}`) }))
      setCode('')
    } catch (e) {
      showToast(t(inviteErrorKey((e as { code?: string } | null)?.code ?? '')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="block flex-row gap-0 py-0" style={{ padding: 14 }}>
      <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 8 }}>{t('inviteCode.title')}</div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <Input style={{ flex: 1, minWidth: 0, letterSpacing: 1 }}
          type="text"
          value={code}
          onChange={(e) => { setCode(e.target.value) }}
          onKeyDown={(e) => { if (e.key === 'Enter') handleRedeem() }}
          maxLength={20}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          placeholder={t('inviteCode.placeholder')}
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
      <Toast message={toast} />
    </Card>
  )
}

export default InviteCodeCard
