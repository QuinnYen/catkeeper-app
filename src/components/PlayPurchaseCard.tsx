// 贊助頁在 Google Play（TWA）版的購買區：顯示 Play 上的價格與購買按鈕，買完由雲端函式驗證並升級（見 utils/playBilling.ts）。
// 瀏覽器沒有 Digital Goods API、或 Play Console 還沒有商品時，只顯示說明文字。權限由 plans/{uid} 即時訂閱更新，不用在這裡處理。
import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import identityApi from '../utils/identityApi'
import useToast from '../hooks/useToast'
import Toast from './Toast'
import { isPlayBillingAvailable, getDigitalGoods, loadProduct, buyAndRedeem, formatPrice, playErrorKey, isUserCancel, PLAY_PRODUCT_ID } from '../utils/playBilling'
import type { DigitalGoodsItem, DigitalGoodsService } from '../utils/playBilling'

const card = { background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14, textAlign: 'center' as const }
const note = { fontSize: 13, color: 'var(--cs-text-sub)', padding: '6px 0' }

const PlayPurchaseCard = () => {
  const { getIdToken } = useApp()
  const { t, lang } = useI18n()
  const { toast, showToast } = useToast()
  const [state, setState] = useState<{ status: 'loading' | 'unavailable' | 'ready'; service?: DigitalGoodsService; product?: DigitalGoodsItem; reason?: string }>({ status: 'loading' })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    ;(async () => {
      if (!isPlayBillingAvailable()) return setState({ status: 'unavailable', reason: 'no_api' })
      try {
        const service = await getDigitalGoods()
        const product = await loadProduct(service)
        if (alive) setState(product ? { status: 'ready', service, product } : { status: 'unavailable', reason: 'no_product' })
      } catch (e) {
        if (alive) setState({ status: 'unavailable', reason: `${(e as Error)?.name}: ${(e as Error)?.message}`.slice(0, 120) })
      }
    })()
    return () => { alive = false }
  }, [])

  const handleBuy = async () => {
    if (state.status !== 'ready' || busy) return
    setBusy(true)
    try {
      const idToken = (await getIdToken())!
      await buyAndRedeem({
        service: state.service!,
        product: state.product!,
        createRequest: (methods, details) => new PaymentRequest(methods, details) as never,
        redeem: (purchaseToken) => identityApi.redeemPlayPurchase(idToken, PLAY_PRODUCT_ID, purchaseToken),
      })
    } catch (e) {
      if (!isUserCancel(e)) showToast(t(playErrorKey((e as { code?: string } | null)?.code ?? '')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section style={card}>
      {state.status === 'loading' && <Loader2 size={20} className="cs-spin" aria-label={t('support.play.loading')} />}
      {state.status === 'unavailable' && (
        <div style={note}>
          {t('support.play.unavailable')}
          <div style={{ fontSize: 11, color: 'var(--cs-text-mute)', marginTop: 6 }}>{t('support.play.reason', { reason: state.reason ?? '' })}</div>
        </div>
      )}
      {state.status === 'ready' && (
        <>
          <button
            onClick={handleBuy}
            disabled={busy}
            className="cs-row-btn"
            style={{ border: 'none', borderRadius: 14, padding: '12px 28px', fontSize: 16, fontWeight: 700, background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', cursor: busy ? 'not-allowed' : 'pointer', opacity: busy ? 0.7 : 1 }}
          >
            {busy ? t('support.play.buying') : t('support.play.button', { price: formatPrice(state.product!.price, lang) })}
          </button>
          <div style={{ fontSize: 12, color: 'var(--cs-text-mute)', marginTop: 8 }}>{t('support.play.note')}</div>
        </>
      )}
      <Toast message={toast} />
    </section>
  )
}

export default PlayPurchaseCard
