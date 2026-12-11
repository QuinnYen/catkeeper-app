// 群組設定「進階」分頁的固定項目：規則列表（名稱、金額、頻率、下次日期、停用與成員離開的警示）、新增與編輯（所有成員都可以）。
// 補入由 GroupPage 開啟群組時執行；沒有後端排程。規則最多 MAX_RULES 條（只在前端限制）。
import { useEffect, useState } from 'react'
import { collection, onSnapshot } from 'firebase/firestore'
import { Plus } from 'lucide-react'
import { db } from '../../config/firebase'
import { useI18n } from '../../i18n/I18nProvider'
import useToast from '../../hooks/useToast'
import Toast from '../Toast'
import { todayStr } from '../../utils/expenseHelpers'
import { addDays, scheduledDates } from '../../utils/recurrenceDates'
import { scheduleOf, MAX_RULES, ruleDegraded } from '../../utils/groupRecurring'
import GroupRecurringSheet from './GroupRecurringSheet'
import type { TFn } from '../../types/i18n'
import type { Group } from '../../types/group'
import type { SessionUser } from '../../types/session'
import type { GroupRecurringRule } from '../../types/recurring'

const shortDate = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`

const freqText = (rule: GroupRecurringRule, t: TFn) => {
  const weekday = () => new Date(`${rule.startDate}T00:00:00`).getDay()
  if (rule.frequency === 'weekly') return t('ledger.recurring.sumWeekly', { weekday: t(`date.weekday.${weekday()}`) })
  if (rule.frequency === 'monthly') return rule.monthDay === 0 ? t('ledger.recurring.sumMonthEnd') : t('ledger.recurring.sumMonthly', { n: rule.monthDay ?? Number(rule.startDate.slice(8)) })
  if (rule.frequency === 'yearly') return t('ledger.recurring.sumYearly', { date: shortDate(rule.startDate) })
  return t('ledger.recurring.sumDaily')
}

const GroupRecurringSettings = ({ group, user }: { group: Group & { id: string }; user: SessionUser }) => {
  const { t, fmt } = useI18n()
  const { toast, showToast } = useToast()
  const [rules, setRules] = useState<GroupRecurringRule[] | null>(null)
  const [sheet, setSheet] = useState<{ rule?: GroupRecurringRule } | null>(null)
  const today = todayStr()
  const memberUids = Object.keys(group.memberProfiles || {})

  useEffect(() => onSnapshot(collection(db, 'groups', group.id, 'recurring'), (snap) => {
    setRules(snap.docs.map((d) => ({ id: d.id, ...d.data() } as GroupRecurringRule)).sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)) || a.id.localeCompare(b.id)))
  }, (e) => { console.error('Failed to load recurring rules', e); setRules([]) }), [group.id])

  const nextDate = (rule: GroupRecurringRule) => (rule.enabled === false ? null : scheduledDates(scheduleOf(rule), { after: rule.generatedThrough ?? null, upTo: addDays(today, 800), limit: 1 })[0] ?? null)
  const full = (rules?.length ?? 0) >= MAX_RULES

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ fontSize: 11.5, color: 'var(--cs-text-mute)', lineHeight: 1.7 }}>{t('groupRecurring.hint')}</div>
      <div style={{ background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: '12px 14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--cs-text)' }}>{t('groupRecurring.title')}</div>
          <button
            onClick={() => setSheet({})} disabled={full || rules === null} aria-label={t('groupRecurring.newTitle')}
            style={{ background: 'none', border: '1px solid var(--cs-border)', borderRadius: 6, padding: 6, color: 'var(--cs-text)', cursor: full ? 'not-allowed' : 'pointer', opacity: full ? 0.4 : 1, display: 'flex' }}
          ><Plus size={16} /></button>
        </div>
        {rules === null && <div style={{ fontSize: 12, color: 'var(--cs-text-mute)', padding: '8px 0' }}>{t('common.loading')}</div>}
        {rules?.length === 0 && <div style={{ fontSize: 12, color: 'var(--cs-text-mute)', padding: '8px 0' }}>{t('groupRecurring.empty')}</div>}
        {full && <div style={{ fontSize: 11.5, color: 'var(--cs-warn)', padding: '4px 0 8px' }}>{t('groupRecurring.limit', { n: MAX_RULES })}</div>}
        {rules?.map((r) => {
          const next = nextDate(r)
          const sign = r.kind === 'income' ? '+' : '−'
          const meta = [
            freqText(r, t),
            r.enabled === false ? t('ledger.recurring.disabled') : next ? t('ledger.recurring.next', { date: shortDate(next) }) : t('groupRecurring.ended'),
            ruleDegraded(r, memberUids) && t('groupRecurring.degradedShort'),
          ].filter(Boolean).join(' · ')
          return (
            <button key={r.id} onClick={() => setSheet({ rule: r })} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', background: 'none', border: 'none', borderTop: '0.5px solid var(--cs-border)', textAlign: 'left', cursor: 'pointer', color: 'var(--cs-text)', opacity: r.enabled === false ? 0.55 : 1 }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 14, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.title}</span>
                <span style={{ display: 'block', fontSize: 11.5, color: 'var(--cs-text-sub)', marginTop: 2 }}>{meta}</span>
              </span>
              <span style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{sign}{fmt.money(r.amount, r.currency)}</span>
            </button>
          )
        })}
      </div>
      {sheet && <GroupRecurringSheet key={sheet.rule?.id ?? 'new'} group={group} user={user} rule={sheet.rule} onClose={() => setSheet(null)} onDone={showToast} />}
      <Toast message={toast} />
    </div>
  )
}

export default GroupRecurringSettings
