import { useState } from 'react'
import { getBankName, searchBanks } from '../config/paymentProviders'
import { useI18n } from '../i18n/I18nProvider'
import type { CSSProperties } from 'react'
import { Input } from '@/components/ui/input'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'

const box: CSSProperties = { width: '100%', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '10px 12px', fontSize: 14, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)', boxSizing: 'border-box' }

// 銀行選擇：輸入名稱關鍵字或代碼搜尋，點選後顯示「代碼 名稱」，可按「更換」重選
const BankPicker = ({ value, onChange }: { value: string; onChange: (code: string) => void }) => {
  const { t } = useI18n()
  const [keyword, setKeyword] = useState('')

  if (value) {
    return (
      <div style={{ ...box, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span>{value} {getBankName(value)}</span>
        <Button variant="link" className="h-auto p-0" onClick={() => { onChange(''); setKeyword('') }} style={{ color: 'var(--cs-rc-owe)', fontSize: 13, flexShrink: 0 }}>{t('bank.change')}</Button>
      </div>
    )
  }

  const results = searchBanks(keyword)
  return (
    <div>
      <Input type="text" value={keyword} onChange={e => setKeyword(e.target.value)} placeholder={t('bank.placeholder')} />
      {keyword.trim() && (
        <Card className="block flex-row gap-0 py-0" style={{ marginTop: 6, overflow: 'hidden' }}>
          {results.length === 0
            ? <div style={{ padding: '10px 12px', fontSize: 13, color: 'var(--cs-text-mute)' }}>{t('bank.none')}</div>
            : results.map(b => (
                <button key={b.code} onClick={() => onChange(b.code)} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '10px 12px', border: 'none', borderTop: '0.5px solid var(--cs-track)', background: 'none', fontSize: 14, color: 'var(--cs-text)', cursor: 'pointer' }}>
                  <span style={{ color: 'var(--cs-text-sub)', marginRight: 8 }}>{b.code}</span>{b.name}
                </button>
              ))}
        </Card>
      )}
    </div>
  )
}

export default BankPicker
