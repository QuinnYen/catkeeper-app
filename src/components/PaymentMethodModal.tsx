import { useState, type CSSProperties, type ReactNode } from 'react'
import { Copy, ExternalLink, Check } from 'lucide-react'
import liff from '../config/liff'
import { getProvider, providerName, methodName, describeMethod } from '../config/paymentProviders'
import { useI18n } from '../i18n/I18nProvider'
import BackClose from './BackClose'
import QrImage from './QrImage'
import type { PaymentMethod } from '../types/payment'

const card: CSSProperties = { background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14 }

// 一筆收款方式的內容：名稱、帳號／收款碼，可複製、開啟已安裝的 App
export const PaymentMethodBody = ({ method, heading }: { method: PaymentMethod; heading?: ReactNode }) => {
  const { t } = useI18n()
  const provider = getProvider(method.providerId)
  const [copied, setCopied] = useState(false)
  const url = provider?.openUrl?.(method.value as string) ?? null
  const canCopy = !!(url || method.value) // 只有 QR Code 沒有文字時沒有東西可複製

  const copy = async () => {
    try {
      await navigator.clipboard.writeText((url ?? method.value) as string)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      alert(t('pay.copyFailed'))
    }
  }
  const open = () => {
    if (liff.isInClient()) liff.openWindow({ url: url as string, external: true })
    else window.location.assign(url as string)
  }

  return (
    <>
      {heading && <div style={{ fontSize: 12, color: 'var(--cs-text-sub)', marginBottom: 4 }}>{heading}</div>}
      <div style={{ fontSize: 16, fontWeight: 500, color: 'var(--cs-text)', marginBottom: 12 }}>{methodName(method, t)}{method.label ? `・${method.label}` : ''}</div>
      {method.qr && (
        <div style={{ marginBottom: 12 }}>
          <QrImage text={method.qr} alt={t('pay.qr.alt', { name: methodName(method, t) as string })} />
          <div style={{ fontSize: 11, color: 'var(--cs-text-mute)', textAlign: 'center', marginTop: 6 }}>{t('pay.qr.showHint')}</div>
        </div>
      )}
      {method.value && <div style={{ fontSize: 18, fontWeight: 500, color: 'var(--cs-rc-owe)', wordBreak: 'break-all', marginBottom: 16 }}>{describeMethod(method, t)}</div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {canCopy && <button onClick={copy} style={{ padding: '11px 0', borderRadius: 6, border: '0.5px solid var(--cs-border)', background: 'var(--cs-bg)', color: 'var(--cs-text)', fontSize: 14, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          {copied ? <><Check size={16} />{t('pay.copied')}</> : <><Copy size={16} />{t('pay.copy')}</>}
        </button>}
        {provider?.kind === 'app' && (
          <>
            <button onClick={open} disabled={!url} style={{ padding: '11px 0', borderRadius: 6, border: 'none', background: url ? 'var(--cs-rc-stamp)' : 'var(--cs-line-soft)', color: 'var(--cs-rc-stamp-text)', fontSize: 14, fontWeight: 500, cursor: url ? 'pointer' : 'default', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <ExternalLink size={16} />{t('pay.open', { name: providerName(provider, t) as string })}
            </button>
            {!url && <div style={{ fontSize: 11, color: 'var(--cs-text-mute)', textAlign: 'center' }}>{t('pay.noOpenUrl')}</div>}
          </>
        )}
      </div>
    </>
  )
}

// 管理頁預覽用的彈窗
const PaymentMethodModal = ({ method, heading, onClose }: { method: PaymentMethod; heading?: ReactNode; onClose: () => void }) => (
  <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
    <BackClose onClose={onClose} />
    <div onClick={e => e.stopPropagation()} style={{ ...card, width: '100%', maxWidth: 320, padding: 20 }}>
      <PaymentMethodBody method={method} heading={heading} />
    </div>
  </div>
)

export default PaymentMethodModal
