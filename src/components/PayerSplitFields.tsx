// 記帳表單的「誰付錢」與「分帳方式」兩張卡片：新增／編輯帳目（ExpenseForm）與群組固定項目規則（P9）共用。
// 狀態都在父層（props 傳入）；hideSplit 用於逐項分帳（分帳方式由品項決定）；allowExclude 為 false 時不顯示「付款人不分攤」
// （固定項目規則改用「指定成員均分」，避免把分攤名單固定成當下的成員）。
import { useState, type Dispatch, type SetStateAction } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import Avatar from './Avatar'
import { getCurrency } from '../config/currencies'
import { useI18n } from '../i18n/I18nProvider'
import { SPLIT_TYPES } from '../config/expenseForm'
import { inputStyle, cardStyle, labelStyle, chipActiveStyle, chipIdleStyle } from './formStyles'
import type { MemberProfile, SplitType, Uid } from '../types/group'
import { useEscClose } from '../hooks/useEscClose'

// 與 kind 有關的字串 key（用 t(L.xxx) 取字）
const LABELS: Record<'expense' | 'income' | 'sponsorship', Record<'payerTitle' | 'payerPlaceholder' | 'multiPayer' | 'multiPayerHint' | 'excludeLabel' | 'subsetHint', string>> = {
  expense: { payerTitle: 'form.expense.payerTitle', payerPlaceholder: 'form.expense.payerPlaceholder', multiPayer: 'form.expense.multiPayer', multiPayerHint: 'form.expense.multiPayerHint', excludeLabel: 'form.expense.excludeLabel', subsetHint: 'form.expense.subsetHint' },
  income: { payerTitle: 'form.income.payerTitle', payerPlaceholder: 'form.income.payerPlaceholder', multiPayer: 'form.income.multiPayer', multiPayerHint: 'form.income.multiPayerHint', excludeLabel: 'form.income.excludeLabel', subsetHint: 'form.income.subsetHint' },
  sponsorship: { payerTitle: 'form.sponsorship.payerTitle', payerPlaceholder: 'form.sponsorship.payerPlaceholder', multiPayer: 'form.sponsorship.multiPayer', multiPayerHint: 'form.sponsorship.multiPayerHint', excludeLabel: 'form.sponsorship.excludeLabel', subsetHint: 'form.sponsorship.subsetHint' },
}

/** [uid, 成員資料]，通常是 Object.entries(group.memberProfiles) */
export type MemberEntry = [Uid, MemberProfile]

const Checkbox = ({ checked }: { checked: boolean }) => (
  <div style={{
    width: 18, height: 18, borderRadius: 4, flexShrink: 0,
    border: checked ? 'none' : '1.5px solid var(--cs-line-soft)',
    background: checked ? 'var(--cs-rc-stamp)' : 'transparent',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  }}>
    {checked && <Check size={12} color="#fff" strokeWidth={3} />}
  </div>
)

const PayerSelect = ({ members, value, onChange, placeholder }: { members: MemberEntry[]; value: Uid; onChange: (uid: Uid) => void; placeholder: string }) => {
  const [open, setOpen] = useState(false)
  useEscClose(() => setOpen(false), open)
  const current = members.find(([uid]) => uid === value)?.[1]
  return (
    <div style={{ position: 'relative' }}>
      <button
        onClick={() => setOpen(v => !v)}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 6, cursor: 'pointer', border: 'none',
          background: 'var(--cs-soft)', outline: '1.5px solid var(--cs-rc-stamp)',
        }}
      >
        <Avatar src={current?.avatar} name={current?.name} size={28} />
        <span style={{ fontSize: 14, color: 'var(--cs-text)', fontWeight: 500, flex: 1, textAlign: 'left' }}>{current?.name || placeholder}</span>
        <ChevronDown size={16} color="var(--cs-rc-stamp)" style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
      </button>
      {open && (
        <>
          <div onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 10 }} />
          <div style={{
            position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0, zIndex: 11, maxHeight: 240, overflowY: 'auto',
            background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', boxShadow: '0 4px 16px rgba(255,140,66,0.18)', padding: 4,
          }}>
            {members.map(([uid, profile]) => (
              <button
                key={uid}
                onClick={() => { onChange(uid); setOpen(false) }}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 6, cursor: 'pointer', border: 'none',
                  background: value === uid ? 'var(--cs-soft)' : 'transparent',
                }}
              >
                <Avatar src={profile.avatar} name={profile.name} size={28} />
                <span style={{ fontSize: 14, color: 'var(--cs-text)', fontWeight: value === uid ? 500 : 400, flex: 1, textAlign: 'left' }}>{profile.name}</span>
                {value === uid && <Check size={16} color="var(--cs-rc-stamp)" strokeWidth={3} />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

interface PayerSplitFieldsProps {
  kind?: 'expense' | 'income' | 'sponsorship'
  members: MemberEntry[]
  currency: string
  amount: string
  paidBy: Uid
  setPaidBy: (uid: Uid) => void
  multiPayer: boolean
  setMultiPayer: Dispatch<SetStateAction<boolean>>
  payerAmounts: Record<Uid, string>
  setPayerAmounts: Dispatch<SetStateAction<Record<Uid, string>>>
  payerTotal: number
  payerExcluded: boolean
  setPayerExcluded: Dispatch<SetStateAction<boolean>>
  splitType: SplitType
  setSplitType: (type: SplitType) => void
  subsetMembers: Record<Uid, boolean>
  setSubsetMembers: Dispatch<SetStateAction<Record<Uid, boolean>>>
  shares: Record<Uid, string>
  setShares: Dispatch<SetStateAction<Record<Uid, string>>>
  percentages: Record<Uid, string>
  setPercentages: Dispatch<SetStateAction<Record<Uid, string>>>
  customAmounts: Record<Uid, string>
  setCustomAmounts: Dispatch<SetStateAction<Record<Uid, string>>>
  sharesTotal: number
  percentageTotal: number
  customTotal: number
  effectiveUids: Uid[]
  hideSplit?: boolean
  allowExclude?: boolean
}

const PayerSplitFields = ({
  kind = 'expense',
  members, // [[uid, profile], ...]
  currency, amount,
  paidBy, setPaidBy,
  multiPayer, setMultiPayer,
  payerAmounts, setPayerAmounts, payerTotal,
  payerExcluded, setPayerExcluded,
  splitType, setSplitType,
  subsetMembers, setSubsetMembers,
  shares, setShares,
  percentages, setPercentages,
  customAmounts, setCustomAmounts,
  sharesTotal, percentageTotal, customTotal,
  effectiveUids,
  hideSplit = false,
  allowExclude = true,
}: PayerSplitFieldsProps) => {
  const { t, fmt } = useI18n()
  const L = LABELS[kind]
  const amountNum = parseFloat(amount) || 0
  return (
    <>
      {/* 誰付錢 */}
      <div style={cardStyle}>
        <div style={{ ...labelStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{t(L.payerTitle)}</span>
          <button
            onClick={() => { setMultiPayer(v => !v); setPayerExcluded(false) }}
            style={{
              padding: '3px 10px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12,
              ...(multiPayer ? chipActiveStyle : chipIdleStyle),
            }}
          >
            {t(L.multiPayer)}
          </button>
        </div>
        {multiPayer ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 11, color: 'var(--cs-text-sub)', marginBottom: 2 }}>{t(L.multiPayerHint)}</div>
            {members.map(([uid, profile]) => (
              <div key={uid} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Avatar src={profile.avatar} name={profile.name} size={24} />
                <span style={{ flex: 1, fontSize: 13, color: 'var(--cs-text)' }}>{profile.name}</span>
                <div style={{ position: 'relative', width: 110 }}>
                  <span style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', color: 'var(--cs-text-sub)', fontSize: 12 }}>
                    {getCurrency(currency).symbol}
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={payerAmounts[uid] ?? ''}
                    onChange={e => setPayerAmounts(prev => ({ ...prev, [uid]: e.target.value }))}
                    placeholder="0"
                    style={{ width: '100%', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '7px 8px 7px 34px', fontSize: 13, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)' }}
                  />
                </div>
              </div>
            ))}
            <div style={{ textAlign: 'right', fontSize: 12, fontWeight: 500, color: Math.abs(payerTotal - amountNum) < 0.01 ? 'var(--cs-rc-get)' : 'var(--cs-rc-owe)' }}>
              {t('form.paidSum', { symbol: getCurrency(currency).symbol, paid: fmt.amount(payerTotal, currency), total: amount ? fmt.amount(amountNum, currency) : 0 })}
            </div>
          </div>
        ) : (
          <>
            <PayerSelect members={members} value={paidBy} onChange={setPaidBy} placeholder={t(L.payerPlaceholder)} />
            {allowExclude && <button
              onClick={() => setPayerExcluded(v => !v)}
              style={{
                marginTop: 10, display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 6, border: 'none', cursor: 'pointer', width: '100%',
                background: payerExcluded ? 'var(--cs-soft)' : 'var(--cs-bg)',
                outline: payerExcluded ? '1.5px solid var(--cs-rc-stamp)' : '0.5px solid var(--cs-border)',
              }}
            >
              <Checkbox checked={payerExcluded} />
              <span style={{ fontSize: 13, color: payerExcluded ? 'var(--cs-rc-owe)' : 'var(--cs-text-sub)', fontWeight: payerExcluded ? 500 : 400 }}>
                {t(L.excludeLabel)}
              </span>
            </button>}
          </>
        )}
      </div>

      {/* 分帳方式（逐項模式由頂部的切換決定，不顯示） */}
      {!hideSplit && <div style={cardStyle}>
        <div style={labelStyle}>{t('form.splitMethod')}</div>
        <select value={splitType} onChange={e => setSplitType(e.target.value as SplitType)} style={{ ...inputStyle, marginBottom: 12 }}>
          {SPLIT_TYPES.filter(type => type.key !== 'items').map(type => <option key={type.key} value={type.key}>{t(type.labelKey)}</option>)}
        </select>

        {/* 均分預覽 */}
        {splitType === 'equal' && amount && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {members
              .filter(([uid]) => !payerExcluded || uid !== paidBy)
              .map(([uid, profile]) => (
                <div key={uid} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Avatar src={profile.avatar} name={profile.name} size={24} />
                  <span style={{ flex: 1, fontSize: 13, color: 'var(--cs-text)' }}>{profile.name}</span>
                  <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--cs-rc-owe)' }}>
                    {fmt.money(effectiveUids.length > 0 ? amountNum / effectiveUids.length : 0, currency)}
                  </span>
                </div>
              ))}
          </div>
        )}

        {/* 部分人分攤 */}
        {splitType === 'subset' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 11, color: 'var(--cs-text-sub)', marginBottom: 2 }}>{t(L.subsetHint)}</div>
            {members.map(([uid, profile]) => {
              const excluded = payerExcluded && uid === paidBy
              const checked = !excluded && subsetMembers[uid]
              return (
                <button
                  key={uid}
                  onClick={() => !excluded && setSubsetMembers(prev => ({ ...prev, [uid]: !prev[uid] }))}
                  disabled={excluded}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px', borderRadius: 6, border: 'none',
                    cursor: excluded ? 'default' : 'pointer', transition: 'all 0.15s',
                    background: excluded ? 'var(--cs-track)' : checked ? 'var(--cs-soft)' : 'var(--cs-bg)',
                    outline: checked ? '1.5px solid var(--cs-rc-stamp)' : '0.5px solid var(--cs-border)',
                    opacity: excluded ? 0.4 : 1,
                  }}
                >
                  <Checkbox checked={checked} />
                  <Avatar src={profile.avatar} name={profile.name} size={24} />
                  <span style={{ flex: 1, fontSize: 13, color: 'var(--cs-text)', textAlign: 'left' }}>{profile.name}</span>
                  {amount && checked && effectiveUids.length > 0 && (
                    <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--cs-rc-owe)' }}>
                      {fmt.money(amountNum / effectiveUids.length, currency)}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        )}

        {/* 依份數 */}
        {splitType === 'shares' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 11, color: 'var(--cs-text-sub)', marginBottom: 2 }}>{t('form.sharesHint')}</div>
            {members
              .filter(([uid]) => !payerExcluded || uid !== paidBy)
              .map(([uid, profile]) => {
                const s = parseFloat(shares[uid]) || 0
                return (
                  <div key={uid} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Avatar src={profile.avatar} name={profile.name} size={24} />
                    <span style={{ flex: 1, fontSize: 13, color: 'var(--cs-text)' }}>{profile.name}</span>
                    <input
                      type="number"
                      min="0"
                      value={shares[uid]}
                      onChange={e => setShares(prev => ({ ...prev, [uid]: e.target.value }))}
                      placeholder="0"
                      style={{ width: 70, border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '7px 8px', fontSize: 13, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)', textAlign: 'center' }}
                    />
                    <span style={{ fontSize: 11, color: 'var(--cs-text-sub)', width: 16 }}>{t('form.shareUnit')}</span>
                    <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--cs-rc-owe)', width: 64, textAlign: 'right', visibility: amount ? 'visible' : 'hidden' }}>
                      {fmt.money(sharesTotal > 0 ? s / sharesTotal * amountNum : 0, currency)}
                    </span>
                  </div>
                )
              })}
            <div style={{ textAlign: 'right', fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)' }}>
              {t('form.sharesTotal', { n: sharesTotal })}
            </div>
          </div>
        )}

        {/* 依比例 */}
        {splitType === 'percentage' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {members
              .filter(([uid]) => !payerExcluded || uid !== paidBy)
              .map(([uid, profile]) => (
                <div key={uid} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Avatar src={profile.avatar} name={profile.name} size={24} />
                  <span style={{ flex: 1, fontSize: 13, color: 'var(--cs-text)' }}>{profile.name}</span>
                  <div style={{ position: 'relative', width: 90 }}>
                    <input
                      type="number"
                      value={percentages[uid]}
                      onChange={e => setPercentages(prev => ({ ...prev, [uid]: e.target.value }))}
                      placeholder="0"
                      style={{ width: '100%', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '7px 24px 7px 8px', fontSize: 13, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)' }}
                    />
                    <span style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', color: 'var(--cs-text-sub)', fontSize: 12 }}>%</span>
                  </div>
                  {amount && percentages[uid] && (
                    <span style={{ fontSize: 12, color: 'var(--cs-rc-owe)', width: 60, textAlign: 'right' }}>
                      {fmt.money((parseFloat(percentages[uid]) || 0) / 100 * amountNum, currency)}
                    </span>
                  )}
                </div>
              ))}
            <div style={{ textAlign: 'right', fontSize: 12, fontWeight: 500, color: Math.abs(percentageTotal - 100) < 0.01 ? 'var(--cs-rc-get)' : 'var(--cs-rc-owe)' }}>
              {t('form.allocatedPercent', { p: percentageTotal.toFixed(0) })}
            </div>
          </div>
        )}

        {/* 自訂金額 */}
        {splitType === 'custom' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {members
              .filter(([uid]) => !payerExcluded || uid !== paidBy)
              .map(([uid, profile]) => (
                <div key={uid} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Avatar src={profile.avatar} name={profile.name} size={24} />
                  <span style={{ flex: 1, fontSize: 13, color: 'var(--cs-text)' }}>{profile.name}</span>
                  <div style={{ position: 'relative', width: 110 }}>
                    <span style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', color: 'var(--cs-text-sub)', fontSize: 12 }}>
                      {getCurrency(currency).symbol}
                    </span>
                    <input
                      type="number"
                      value={customAmounts[uid]}
                      onChange={e => setCustomAmounts(prev => ({ ...prev, [uid]: e.target.value }))}
                      placeholder="0"
                      style={{ width: '100%', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '7px 8px 7px 34px', fontSize: 13, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)' }}
                    />
                  </div>
                </div>
              ))}
            <div style={{ textAlign: 'right', fontSize: 12, fontWeight: 500, color: Math.abs(customTotal - amountNum) < 0.01 ? 'var(--cs-rc-get)' : 'var(--cs-rc-owe)' }}>
              {t('form.allocatedSum', { symbol: getCurrency(currency).symbol, a: fmt.amount(customTotal, currency), b: amount ? fmt.amount(amountNum, currency) : 0 })}
              {amountNum > 0 && Math.abs(amountNum - customTotal) >= 0.01 && (
                // 還差多少或超出多少，免得另外開計算機；最多顯示到小數兩位
                ` · ${t(customTotal < amountNum ? 'form.remaining' : 'form.overAllocated', { symbol: getCurrency(currency).symbol, n: fmt.amount(Math.abs(amountNum - customTotal), currency) })}`
              )}
            </div>
          </div>
        )}
      </div>}

    </>
  )
}

export default PayerSplitFields
