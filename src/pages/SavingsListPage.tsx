// /savings — 目標根頁（儲蓄目標列表）：每張卡片顯示標題、已存／目標金額與進度條，點卡片進該目標的儲蓄頁，卡片最右邊的鉛筆開「編輯目標」彈出視窗；
// 底部中間的「新增目標」開同一個彈出視窗（建立）。頂部是使用者列（頭像＋招呼語），右上角是首頁圓鈕。
import RowsSkeleton from '../components/RowsSkeleton'
import { useEffect, useState, type CSSProperties } from 'react'
import { useNavigate } from 'react-router-dom'
import { Pencil } from 'lucide-react'
import { collection, doc, onSnapshot, updateDoc } from 'firebase/firestore'
import { db } from '../config/firebase'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import GoalsTabBar from '../components/GoalsTabBar'
import SavingsGoalModal from '../components/SavingsGoalModal'
import UserHeader from '../components/UserHeader'
import HomeButton from '../components/HomeButton'
import { getCurrency } from '../config/currencies'
import useSavingsEntries from '../hooks/useSavingsEntries'
import { sumSaved, resolveSaved, progressRatio } from '../utils/savings'
import { ROUTES } from '../routes'
import type { SavingsGoal } from '../types/savings'

const rowBox: CSSProperties = { display: 'flex', alignItems: 'stretch', background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)' }
const mainBtn: CSSProperties = { flex: 1, minWidth: 0, background: 'none', border: 'none', padding: 14, cursor: 'pointer', textAlign: 'left' }
const editBtn: CSSProperties = { background: 'none', border: 'none', borderLeft: '0.5px solid var(--cs-border)', padding: '0 14px', color: 'var(--cs-text-sub)', cursor: 'pointer', display: 'flex', alignItems: 'center' }

export const ProgressBar = ({ ratio }: { ratio: number }) => (
  <div style={{ height: 8, borderRadius: 4, background: 'var(--cs-track)', overflow: 'hidden' }}>
    <div style={{ width: `${Math.round(ratio * 100)}%`, height: '100%', background: ratio >= 1 ? 'var(--cs-rc-get)' : 'var(--cs-rc-stamp)', borderRadius: 4 }} />
  </div>
)

const GoalCard = ({ goal, uid, onEdit }: { goal: SavingsGoal; uid: string; onEdit: () => void }) => {
  const { t, fmt } = useI18n()
  const navigate = useNavigate()
  // P31：有 savedAmount 就不讀紀錄；舊目標沒有欄位，讀一次紀錄並補寫
  const stored = resolveSaved(goal)
  const entries = useSavingsEntries(uid, goal.id, stored === null)
  const saved = stored ?? sumSaved(entries ?? [])
  useEffect(() => {
    if (stored === null && entries) updateDoc(doc(db, 'users', uid, 'savingsGoals', goal.id), { savedAmount: saved }).catch(err => console.error('Failed to backfill savedAmount', err))
  }, [stored, entries, saved, uid, goal.id])
  const symbol = getCurrency(goal.currency).symbol
  return (
    <div style={rowBox}>
    <button onClick={() => navigate(ROUTES.savingsGoal(goal.id))} style={mainBtn}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
        <div style={{ fontSize: 15, fontWeight: 500, color: 'var(--cs-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{goal.title}</div>
        {saved >= goal.targetAmount && <div style={{ fontSize: 12, color: 'var(--cs-rc-get)', fontWeight: 500, flexShrink: 0 }}>{t('savings.achieved')}</div>}
      </div>
      <ProgressBar ratio={progressRatio(saved, goal.targetAmount)} />
      <div style={{ fontSize: 13, color: 'var(--cs-text-sub)', marginTop: 8 }}>{symbol} {fmt.num(saved)} / {fmt.num(goal.targetAmount)}</div>
    </button>
    <button onClick={onEdit} aria-label={t('common.edit')} style={editBtn}><Pencil size={18} /></button>
    </div>
  )
}

const SavingsListPage = () => {
  const { user } = useApp()
  const { t } = useI18n()
  const [goals, setGoals] = useState<SavingsGoal[] | null>(null)
  const [modal, setModal] = useState<{ goal: SavingsGoal | null } | null>(null) // null | { goal: 目標 | null（建立） }

  useEffect(() => {
    return onSnapshot(collection(db, 'users', user!.uid, 'savingsGoals'), snap => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }) as SavingsGoal)
      data.sort((a, b) => (b.createdAt?.toMillis?.() ?? Infinity) - (a.createdAt?.toMillis?.() ?? Infinity))
      setGoals(data)
    }, err => {
      console.error('Failed to load savings goals', err)
      setGoals([])
    })
  }, [user!.uid])

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 'calc(var(--tabbar-h) + 40px + env(safe-area-inset-bottom, 0px))' }}>
      <UserHeader right={<HomeButton />} />

      <div className="cs-body" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ fontSize: 17, fontWeight: 600, color: 'var(--cs-text)' }}>{t('savings.title')}</div>
        {goals === null && <RowsSkeleton rows={3} height={96} gap={12} />}
        {goals?.length === 0 && <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--cs-text-sub)', fontSize: 14 }}>{t('savings.empty')}</div>}
        {goals?.map(g => <GoalCard key={g.id} goal={g} uid={user!.uid} onEdit={() => setModal({ goal: g })} />)}
      </div>
      <GoalsTabBar onCreate={() => setModal({ goal: null })} />
      {modal && <SavingsGoalModal goal={modal.goal} onClose={() => setModal(null)} />}
    </div>
  )
}

export default SavingsListPage
