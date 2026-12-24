// /savings/:goalId — 儲蓄頁：頂部是使用者列（頭像＋招呼語，右上角首頁圓鈕），下面是返回鍵與目標標題；已存金額、進度條、目標日期，可新增紀錄（底部中間的凸起鈕）；紀錄清單在已存金額卡片下方，點一列可編輯或刪除。
// 編輯與刪除目標在目標列表卡片最右邊的鉛筆（彈出視窗），這頁沒有編輯鈕。底部列同目標區，中間凸起鈕是「新增紀錄」。
import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { doc, onSnapshot, updateDoc } from 'firebase/firestore'
import { db } from '../config/firebase'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import { getCurrency } from '../config/currencies'
import SavingsEntryModal from '../components/SavingsEntryModal'
import CollapsibleCard from '../components/CollapsibleCard'
import UserHeader from '../components/UserHeader'
import HomeButton from '../components/HomeButton'
import PageTitle from '../components/PageTitle'
import GoalsTabBar from '../components/GoalsTabBar'
import useSavingsEntries from '../hooks/useSavingsEntries'
import { ProgressBar } from './SavingsListPage'
import { sumSaved, resolveSaved, progressRatio, progressPercent, daysLeft } from '../utils/savings'
import { addSavingsEntry, updateSavingsEntry, deleteSavingsEntry } from '../utils/savingsData'
import { todayStr } from '../utils/expenseHelpers'
import { ROUTES } from '../routes'
import type { SavingsEntry, SavingsEntryInput, SavingsGoal } from '../types/savings'

const card: CSSProperties = { background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 16 }

const SavingsGoalPage = () => {
  const { user } = useApp()
  const { t, fmt } = useI18n()
  const navigate = useNavigate()
  const { goalId } = useParams() as { goalId: string }
  const [goal, setGoal] = useState<SavingsGoal | null>(null)
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<(SavingsEntry & { id: string }) | null>(null)
  const entries = useSavingsEntries(user!.uid, goalId)

  useEffect(() => {
    return onSnapshot(doc(db, 'users', user!.uid, 'savingsGoals', goalId), snap => {
      if (snap.exists()) setGoal({ id: snap.id, ...snap.data() } as SavingsGoal)
      else navigate(ROUTES.savings, { replace: true })
    }, err => {
      console.error('Failed to load savings goal', err)
      navigate(ROUTES.savings, { replace: true })
    })
  }, [user!.uid, goalId, navigate])

  // 日期新到舊；同日以建立時間新到舊（剛寫入、時間戳還沒回填的排最前）
  const sorted = useMemo(() => (entries ?? []).slice().sort((a, b) =>
    (b.date as string).localeCompare(a.date as string) || (b.createdAt?.toMillis?.() ?? Infinity) - (a.createdAt?.toMillis?.() ?? Infinity)), [entries])

  const addEntry = (data: SavingsEntryInput) => addSavingsEntry(user!.uid, goal as SavingsGoal, data)

  const saved = sumSaved(entries ?? [])
  // P31：舊目標沒有 savedAmount，這頁已載入全部紀錄，順手補寫（清單與首頁才不用再讀紀錄）
  useEffect(() => {
    if (!goal || entries === null || resolveSaved(goal) !== null) return
    updateDoc(doc(db, 'users', user!.uid, 'savingsGoals', goal.id), { savedAmount: saved }).catch(err => console.error('Failed to backfill savedAmount', err))
  }, [goal, entries, saved, user!.uid])
  const ratio = goal ? progressRatio(saved, goal.targetAmount) : 0
  const left = goal ? daysLeft(goal.targetDate, todayStr()) : null
  const symbol = goal ? getCurrency(goal.currency).symbol : ''
  const dateText = left === null ? t('savings.noDate') : left > 0 ? t('savings.daysLeft', { n: left }) : left === 0 ? t('savings.dueToday') : t('savings.overdue')

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 'calc(var(--tabbar-h) + 40px + env(safe-area-inset-bottom, 0px))' }}>
      <UserHeader right={<HomeButton />} />

      <div className="cs-body" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <PageTitle title={goal?.title ?? t('savings.title')} to={ROUTES.savings} backLabel={t('savings.back')} />
        {(!goal || entries === null) ? <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--cs-text-sub)' }}>{t('common.loading')}</div> : (
          <>
            <div style={card}>
              <div style={{ fontSize: 12, color: 'var(--cs-text-sub)', marginBottom: 4 }}>{t('savings.saved')}</div>
              <div style={{ fontFamily: 'var(--cs-rc-mono)', fontVariantNumeric: 'tabular-nums', fontSize: 28, fontWeight: 700, color: 'var(--cs-rc-owe)', marginBottom: 12 }}>{symbol} {fmt.num(saved)}</div>
              <ProgressBar ratio={ratio} />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--cs-text-sub)', marginTop: 8 }}>
                <span>{saved >= goal.targetAmount ? t('savings.achieved') : t('savings.progress', { pct: progressPercent(saved, goal.targetAmount) })}</span>
                <span>{symbol} {fmt.num(goal.targetAmount)}</span>
              </div>
              <div style={{ fontSize: 13, color: 'var(--cs-text)', marginTop: 12 }}>
                {goal.targetDate ? `${fmt.date(`${goal.targetDate}T00:00`)}・` : ''}{dateText}
              </div>
            </div>
            <CollapsibleCard label={`${t('savings.entries')} (${sorted.length})`} hasContent={sorted.length > 0}>
              {sorted.length === 0 && <div style={{ textAlign: 'center', padding: '12px 0', color: 'var(--cs-text-sub)', fontSize: 14 }}>{t('savings.entries.empty')}</div>}
              {sorted.map((e, i) => {
                const isSave = e.type === 'save'
                return (
                  <button key={e.id} onClick={() => setEditing(e)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '10px 0', background: 'none', border: 'none', borderTop: i === 0 ? 'none' : '0.5px solid var(--cs-border)', cursor: 'pointer', textAlign: 'left' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--cs-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.title || t(isSave ? 'savings.save' : 'savings.withdraw')}</div>
                      <div style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>{fmt.shortDate(`${e.date}T00:00`)}</div>
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 500, color: isSave ? 'var(--cs-success)' : 'var(--cs-danger)', flexShrink: 0 }}>{isSave ? '+' : '−'}{symbol} {fmt.num(e.amount)}</div>
                  </button>
                )
              })}
            </CollapsibleCard>
          </>
        )}
      </div>

      <GoalsTabBar createLabel="savings.addEntry" onCreate={() => setShowModal(true)} />
      {showModal && <SavingsEntryModal entry={null} onClose={() => setShowModal(false)} onSubmit={addEntry} />}
      {editing && (
        <SavingsEntryModal
          entry={editing}
          onClose={() => setEditing(null)}
          onSubmit={(data) => updateSavingsEntry(user!.uid, goal as SavingsGoal, editing, data)}
          onDelete={() => deleteSavingsEntry(user!.uid, goal as SavingsGoal, editing)}
        />
      )}
    </div>
  )
}

export default SavingsGoalPage
