// /group/:id/expense/:expenseId — 單筆支出明細：金額、付款人、分攤與收據，可進入編輯。
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { doc, getDoc } from 'firebase/firestore'
import { HandCoins, Banknote, Pencil } from 'lucide-react'
import { db } from '../config/firebase'
import { useApp } from '../context/AppContext'
import Avatar from '../components/Avatar'
import GroupTabBar from '../components/GroupTabBar'
import CollapsibleCard from '../components/CollapsibleCard'
import { getCurrency, formatRate } from '../config/currencies'
import { toLocalDateStr, expenseTimeStr, payerLabel, savedHomeRate } from '../utils/expenseHelpers'
import { useStorageImage } from '../hooks/useStorageImage'
import useExchangeRate from '../hooks/useExchangeRate'
import { useI18n } from '../i18n/I18nProvider'
import { categoryLabel } from '../i18n/codes'
import { spendMethodText } from '../utils/spendMethods'
import RecurringTag from '../components/group/RecurringTag'
import { isRecurringEntry } from '../utils/groupRecurring'
import { ROUTES } from '../routes'
import type { EntryDoc, Expense, Group } from '../types/group'
import { Card } from '@/components/ui/card'
import { BackButton } from '@/components/ui/icon-button'
import HomeButton from '../components/HomeButton'
import ImportToLedgerButton from '../features/ledger/ImportToLedgerButton'
import PageSkeleton from '../components/PageSkeleton'

const SPLIT_LABEL: Record<string, string> = {
  equal: 'detail.split.equal',
  subset: 'detail.split.subset',
  shares: 'detail.split.shares',
  percentage: 'detail.split.percentage',
  custom: 'detail.split.custom',
  items: 'detail.split.items',
}

const ExpenseDetailPage = ({ kind = 'expense' }: { kind?: 'expense' | 'income' }) => {
  const { id, expenseId } = useParams() as { id: string; expenseId: string }
  const isIncome = kind === 'income'
  const col = isIncome ? 'incomes' : 'expenses'
  const payField = isIncome ? 'received' : 'payments'
  const routeSeg = isIncome ? 'income' : 'expense'
  const { user } = useApp()
  const { t, fmt } = useI18n()
  const navigate = useNavigate()
  const [group, setGroup] = useState<(Group & { id: string }) | null>(null)
  const [expense, setExpense] = useState<EntryDoc | null>(null)
  const [ruleTitle, setRuleTitle] = useState<string | null>(null) // 固定項目帳目：來源規則的名稱（規則已刪除或讀不到時維持 null，只顯示標籤）
  const [ruleGone, setRuleGone] = useState(false) // 確定規則文件不存在才為 true（讀取中或讀取失敗不宣稱已刪除）
  const isSponsorship = !!expense?.isSponsorship
  const receiptUrl = useStorageImage(expense?.receiptPath)
  // 母國貨幣參考：1 基底幣 = ? 母國幣。優先用記帳時存下的匯率，沒有（舊帳目）才抓即時匯率；
  // 不需要即時匯率時傳空字串，hook 不會去抓
  const homeCode = group?.homeCurrency && group.homeCurrency !== (group.baseCurrency || 'TWD') ? group.homeCurrency : ''
  const savedRate = savedHomeRate(expense, homeCode)
  const { exchangeRate: liveRate } = useExchangeRate(group?.baseCurrency || 'TWD', savedRate ? '' : homeCode)
  const homeRate = savedRate ?? liveRate

  useEffect(() => {
    const fetchData = async () => {
      const [groupSnap, expenseSnap] = await Promise.all([
        getDoc(doc(db, 'groups', id)),
        getDoc(doc(db, 'groups', id, col, expenseId)),
      ])
      if (!groupSnap.exists() || !expenseSnap.exists()) return
      setGroup({ id: groupSnap.id, ...(groupSnap.data() as Group) })
      const data = expenseSnap.data() as Expense & Partial<EntryDoc>
      setExpense({ id: expenseSnap.id, ...data })
      if (isRecurringEntry(data) && data.source!.ruleId) {
        getDoc(doc(db, 'groups', id, 'recurring', data.source!.ruleId)).then((r) => { if (r.exists()) setRuleTitle(r.data().title); else setRuleGone(true) }).catch(() => {})
      }
    }
    fetchData()
  }, [id, expenseId, col])

  if (!group || !expense) {
    return <PageSkeleton title={isIncome ? t('detail.incomeTitle') : t('detail.expenseTitle')} onBack={() => navigate(ROUTES.group(id), { state: { restoreList: true } })} blocks={[250, 94, 72]} tabBar={<GroupTabBar groupId={id} active={null} action={{ label: t('common.edit'), Icon: Pencil, tone: 'stamp', onClick: () => {}, disabled: true }} />} />
  }

  const baseCurr = getCurrency(group.baseCurrency || 'TWD')
  const expCurr = getCurrency(expense.currency || group.baseCurrency || 'TWD')
  const hasFx = expense.currency && expense.currency !== (group.baseCurrency || 'TWD')
  // 支出本身就是母國貨幣時，主金額已經是了，不再重複；匯率抓不到就不顯示
  const showHomeRef = !!homeCode && homeRate! > 0 && expense.currency !== homeCode
  const payerEntries = Object.entries((isIncome ? expense.received : expense.payments) || {})
  const isPayer = (user?.uid as string) in ((isIncome ? expense.received : expense.payments) || {})

  const dateStr = expense.createdAt?.toDate
    ? toLocalDateStr(expense.createdAt.toDate())
    : ''
  const timeStr = expenseTimeStr(expense)

  const totalShares = expense.shares
    ? Object.values(expense.shares).reduce((s, v) => s + (Number(v) || 0), 0)
    : 0

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 'calc(var(--tabbar-h) + 40px + env(safe-area-inset-bottom, 0px))' }}>

      {/* Header */}
      <div className="cs-header cs-header-static" style={{ background: 'var(--cs-rc-head)', position: 'relative' }}>
        <div className="cs-header-row" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <BackButton
            onClick={() => navigate(ROUTES.group(id), { state: { restoreList: true } })} tone="onBrand"
          >‹</BackButton>
          <div style={{ flex: 1, color: '#fff', fontSize: 16, fontWeight: 500 }}>{isSponsorship ? t('detail.sponsorshipTitle') : isIncome ? t('detail.incomeTitle') : t('detail.expenseTitle')}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {!isIncome && !user?.guest && (expense.splits?.[user?.uid as string] ?? 0) > 0 && (
              <ImportToLedgerButton uid={user!.uid} groupId={id} groupName={group.name} itemId={expenseId} />
            )}
            <HomeButton />
          </div>
        </div>
      </div>

      <div className="cs-body" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>

        {/* 主卡片 */}
        <Card className="block flex-row gap-0 py-0" style={{ padding: 16 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 14 }}>
            <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--cs-rc-owe)', flexShrink: 0, whiteSpace: 'nowrap' }}>
              {categoryLabel(expense.category, t)}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 17, fontWeight: 600, color: 'var(--cs-text)', marginBottom: 4, wordBreak: 'break-word' }}>{expense.title}</div>
              <div style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>{dateStr}{timeStr && ` ${timeStr}`}</div>
              {isRecurringEntry(expense) && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, fontSize: 12, color: 'var(--cs-text-sub)' }}>
                  <RecurringTag compact />
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                    {ruleTitle ? t('groupRecurring.detail', { name: ruleTitle, date: expense.source!.scheduled as string }) : t('groupRecurring.detailNoRule', { date: expense.source!.scheduled as string })}
                  </span>
                </div>
              )}
              {isRecurringEntry(expense) && ruleGone && (
                <div style={{ marginTop: 2, fontSize: 12, color: 'var(--cs-text-mute)' }}>{t('groupRecurring.detailRuleDeleted')}</div>
              )}
            </div>
          </div>

          {/* 金額 */}
          <div style={{ background: 'var(--cs-soft)', borderRadius: 6, padding: '12px 14px', marginBottom: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <div style={{ fontSize: 11, color: 'var(--cs-text-sub)' }}>{isSponsorship ? t('detail.amountSponsorship') : isIncome ? t('detail.amountIncome') : t('detail.amountExpense')}</div>
              <div style={{ fontFamily: 'var(--cs-rc-mono)', fontVariantNumeric: 'tabular-nums', fontSize: 24, fontWeight: 600, color: 'var(--cs-rc-owe)' }}>
                {fmt.money(expense.originalAmount ?? expense.amount, expCurr.code)}
              </div>
            </div>
            {hasFx && (
              <div style={{ textAlign: 'right', fontSize: 11, color: 'var(--cs-text-mute)', marginTop: 2 }}>
                ≈ {fmt.money(expense.amount, baseCurr.code)}{t('detail.rate', { rate: formatRate(expense.exchangeRate) })}
              </div>
            )}
            {showHomeRef && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, fontSize: 12, color: 'var(--cs-text-sub)', marginTop: 4 }}>
                <span style={{ fontSize: 11, color: 'var(--cs-text-mute)' }}>
                  {t('detail.homeRate', { rate: formatRate(homeRate) })}
                </span>
                <span style={{ flexShrink: 0 }}>
                  {t('detail.homeApprox', { amount: fmt.money(expense.amount * homeRate!, homeCode) })}
                </span>
              </div>
            )}
          </div>

          {/* 付款人 */}
          {payerEntries.length > 1 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>{isSponsorship ? t('detail.whoSponsored') : isIncome ? t('detail.whoReceived') : t('detail.whoPaid')}</div>
              {payerEntries.map(([uid, amt]) => (
                <div key={uid} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Avatar src={group.memberProfiles?.[uid]?.avatar} name={group.memberProfiles?.[uid]?.name} size={28} />
                  <span style={{ flex: 1, fontSize: 14, fontWeight: 500, color: 'var(--cs-text)' }}>{group.memberProfiles?.[uid]?.name}</span>
                  <span style={{ fontSize: 14, color: 'var(--cs-rc-owe)', fontWeight: 500 }}>
                    {fmt.money(hasFx && expense.exchangeRate ? amt / expense.exchangeRate : amt, expCurr.code)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Avatar
                src={group.memberProfiles?.[payerEntries[0]?.[0]]?.avatar}
                name={group.memberProfiles?.[payerEntries[0]?.[0]]?.name}
                size={32}
              />
              <div>
                <div style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>{isSponsorship ? t('detail.whoSponsored') : isIncome ? t('detail.whoReceived') : t('detail.whoPaid')}</div>
                <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--cs-text)' }}>
                  {payerLabel(expense[payField], group.memberProfiles, t)}
                  {!((expense.splits?.[payerEntries[0]?.[0]] ?? 0) > 0) && <span style={{ fontSize: 11, color: 'var(--cs-text-sub)', fontWeight: 400 }}> {isIncome ? t('detail.notInIncome') : t('detail.notInSplit')}</span>}
                </div>
              </div>
            </div>
          )}

          {!isIncome && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 12, paddingTop: 12, borderTop: '0.5px solid var(--cs-border)', fontSize: 12 }}>
              <span style={{ color: 'var(--cs-text-sub)' }}>{t('group.detail.method')}</span>
              <span style={{ color: 'var(--cs-text)', fontWeight: 500 }}>{spendMethodText(expense, t)}</span>
            </div>
          )}
        </Card>

        {/* 分攤明細 */}
        <Card className="block flex-row gap-0 py-0" style={{ padding: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)' }}>{isSponsorship ? t('detail.splitSponsorship') : isIncome ? t('detail.splitIncome') : t('detail.splitExpense')}</div>
            <div style={{ fontSize: 12, color: 'var(--cs-rc-stamp)', fontWeight: 500 }}>
              {SPLIT_LABEL[expense.splitType as string] ? t(SPLIT_LABEL[expense.splitType as string]) : expense.splitType}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {group.members.map(uid => {
              const profile = group.memberProfiles?.[uid]
              const splitAmt = expense.splits?.[uid]
              if (splitAmt == null) return null

              const originalSplitAmt = hasFx && expense.exchangeRate
                ? splitAmt / expense.exchangeRate
                : splitAmt

              let hint = null
              if (expense.splitType === 'shares' && expense.shares?.[uid] != null) {
                hint = t('detail.sharesHint', { n: expense.shares[uid], total: totalShares })
              } else if (expense.splitType === 'percentage') {
                const pct = expense.amount > 0 ? ((splitAmt / expense.amount) * 100).toFixed(1) : '0'
                hint = `${pct}%`
              }

              return (
                <div key={uid} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Avatar src={profile?.avatar} name={profile?.name} size={34} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--cs-text)' }}>{profile?.name}</div>
                    {hint && <div style={{ fontSize: 11, color: 'var(--cs-text-sub)' }}>{hint}</div>}
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--cs-rc-owe)' }}>
                      {fmt.money(originalSplitAmt, expCurr.code)}
                    </div>
                    {hasFx && (
                      <div style={{ fontSize: 11, color: 'var(--cs-text-mute)' }}>
                        ≈ {fmt.money(splitAmt, baseCurr.code)}
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </Card>

        {/* 逐項分帳：品項明細（原幣金額）與稅服務費 */}
        {expense.splitType === 'items' && (expense.items?.length ?? 0) > 0 && (
          <Card className="block flex-row gap-0 py-0" style={{ padding: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 12 }}>{t('items.detail.items')}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {expense.items!.map((it, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--cs-text)', wordBreak: 'break-word' }}>{it.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--cs-text-sub)' }}>
                      {(it.uids || []).map(uid => group.memberProfiles?.[uid]?.name).filter(Boolean).join(', ')}
                    </div>
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--cs-text)', flexShrink: 0 }}>{fmt.money(it.amount, expCurr.code)}</div>
                </div>
              ))}
              {!!expense.fee?.amount && (
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, paddingTop: 10, borderTop: '0.5px solid var(--cs-border)' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--cs-text)' }}>{t('items.detail.fee')}</div>
                    <div style={{ fontSize: 11, color: 'var(--cs-text-sub)' }}>{t(expense.fee.mode === 'equal' ? 'items.feeEqual' : 'items.feeProportional')}</div>
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--cs-text)', flexShrink: 0 }}>{fmt.money(expense.fee.amount, expCurr.code)}</div>
                </div>
              )}
            </div>
          </Card>
        )}

        {/* 備註 */}
        {expense.note && (
          <CollapsibleCard label={t('group.detail.note')} hasContent>
            <div style={{ fontSize: 14, color: 'var(--cs-text)', wordBreak: 'break-word', whiteSpace: 'pre-wrap' }}>{expense.note}</div>
          </CollapsibleCard>
        )}

        {/* 收據圖片 */}
        {expense.receiptPath && (
          <CollapsibleCard label={t('detail.receipt')} hasContent>
            {receiptUrl && (
              <a href={receiptUrl} target="_blank" rel="noopener noreferrer">
                <img
                  src={receiptUrl}
                  alt={t('form.receiptAlt')}
                  style={{ width: '100%', maxHeight: 260, objectFit: 'contain', borderRadius: 6, background: 'var(--cs-track)', display: 'block' }}
                />
              </a>
            )}
          </CollapsibleCard>
        )}

        {/* 我的份額卡 */}
        {expense.splits?.[user?.uid as string] != null && (
          <div style={{ background: isPayer ? 'var(--cs-success-bg)' : 'var(--cs-soft)', borderRadius: 6, border: `0.5px solid ${isPayer ? 'var(--cs-success-border)' : 'var(--cs-border)'}`, padding: '14px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: 12, color: isPayer ? 'var(--cs-rc-get)' : 'var(--cs-text-sub)', marginBottom: 2 }}>
                {isSponsorship ? (isPayer ? t('detail.myShare.sponsorPayer') : t('detail.myShare.sponsorOther')) : isIncome ? (isPayer ? t('detail.myShare.incomePayer') : t('detail.myShare.incomeOther')) : (isPayer ? t('detail.myShare.expensePayer') : t('detail.myShare.expenseOther'))}
              </div>
              <div style={{ fontSize: 20, fontWeight: 600, color: isPayer ? 'var(--cs-success)' : 'var(--cs-rc-owe)' }}>
                {fmt.money(hasFx && expense.exchangeRate ? expense.splits![user!.uid] / expense.exchangeRate : expense.splits![user!.uid], expCurr.code)}
              </div>
            </div>
            <div>{isPayer ? <HandCoins size={32} color="var(--cs-rc-get)" /> : <Banknote size={32} color="var(--cs-rc-owe)" />}</div>
          </div>
        )}

      </div>

      <GroupTabBar
        groupId={id}
        active={null}
        action={{ label: t('common.edit'), Icon: Pencil, tone: 'stamp', onClick: () => navigate(ROUTES.groupEntryEdit(id, routeSeg, expenseId)) }}
      />
    </div>
  )
}

export default ExpenseDetailPage
