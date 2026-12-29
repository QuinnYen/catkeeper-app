// 贊助頁在 Google Play（TWA）版的購買區：按鈕叫起 App 的原生購買畫面，回來後用網址帶的購買代碼兌換（見 utils/playBilling.ts）。
// 權限由 plans/{uid} 即時訂閱更新，不用在這裡處理。
import { useCallback, useEffect, useState } from 'react'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import identityApi from '../utils/identityApi'
import useToast, { TOAST_MS } from '../hooks/useToast'
import Toast from './Toast'
import { getPlayPrice, parsePlayReturn, playErrorKey, PLAY_PRODUCT_ID, PURCHASE_URL } from '../utils/playBilling'
import { Button } from '@/components/ui/button'

const card = { background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14, textAlign: 'center' as const }

const PlayPurchaseCard = () => {
  const { getIdToken } = useApp()
  const { t } = useI18n()
  const { toast, showToast } = useToast()
  const [busy, setBusy] = useState(false)
  const price = getPlayPrice()

  const showError = useCallback((code: string) => showToast(t(playErrorKey(code), { code }), TOAST_MS * 2), [showToast, t])

  const handleReturn = useCallback(async () => {
    const result = parsePlayReturn(window.location.hash)
    if (!result) return
    // 先清掉網址上的結果，重新整理或重複觸發時不會再處理一次
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
    if ('error' in result) return showError(result.error)
    setBusy(true)
    try {
      await identityApi.redeemPlayPurchase((await getIdToken())!, PLAY_PRODUCT_ID, result.token)
    } catch (e) {
      showError((e as { code?: string } | null)?.code ?? '')
    } finally {
      setBusy(false)
    }
  }, [getIdToken, showError])

  // App 回來時可能整頁重開（掛載時處理），也可能只換網址的 # 後面（hashchange）
  useEffect(() => {
    handleReturn()
    window.addEventListener('hashchange', handleReturn)
    return () => window.removeEventListener('hashchange', handleReturn)
  }, [handleReturn])

  return (
    <section style={card}>
      <Button size="lg" className="px-7 text-base font-bold" onClick={() => { window.location.href = PURCHASE_URL }} disabled={busy}>
        {busy ? t('support.play.buying') : price ? t('support.play.buttonPrice', { price }) : t('support.play.button')}
      </Button>
      <div style={{ fontSize: 12, color: 'var(--cs-text-mute)', marginTop: 8 }}>{t('support.play.note')}</div>
      <Toast message={toast} />
    </section>
  )
}

export default PlayPurchaseCard
