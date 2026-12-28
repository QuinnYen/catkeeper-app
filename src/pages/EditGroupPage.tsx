// /group/:id/edit — 群組設定（所有成員都有「基本」「預算」「進階」三個分頁；進階是固定項目）：改名稱、圖示與封面、預算與分類預算（預算輸入框離開就自動儲存），以及退出、封存或刪除群組（成員管理在 MembersPage）。
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type CSSProperties } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useGoRoot } from '../hooks/useGoRoot'
import { doc, getDoc, updateDoc, deleteField } from 'firebase/firestore'
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage'
import { db, storage } from '../config/firebase'
import { getCurrency, PINNED_CURRENCIES } from '../config/currencies'
import CurrencySelect from '../components/CurrencySelect'
import RequiredMark from '../components/RequiredMark'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import GroupIconPicker from '../components/GroupIconPicker'
import { deleteGroup } from '../utils/deleteGroup'
import { recomputeGroupAggregates } from '../utils/groupAggregates'
import { BUDGET_CATEGORIES, categoryLimitsFromInputs, sameCategoryLimits, isMonthlyBudget } from '../utils/budget'
import { categoryLabel } from '../i18n/codes'
import { detachFromGroups } from '../utils/deleteMyData'
import GroupRecurringSettings from '../components/group/GroupRecurringSettings'
import { ROUTES } from '../routes'
import type { Group, GroupBudget } from '../types/group'
import { confirmDialog, alertDialog } from '../utils/dialogs'

const tabButton = (active: boolean): CSSProperties => ({
  flex: 1, padding: '10px 0', border: 'none', borderBottom: `2px solid ${active ? 'var(--cs-rc-stamp)' : 'transparent'}`, background: 'none',
  fontSize: 14, fontWeight: active ? 600 : 400, color: active ? 'var(--cs-text)' : 'var(--cs-text-sub)', cursor: 'pointer',
})

// 裁圖元件（含 react-easy-crop）選了圖片才需要
const CropModal = lazy(() => import('../components/CropModal'))

// byCategory → 輸入框字串
const limitsToInputs = (byCategory: Record<string, number> | undefined) => Object.fromEntries(Object.entries(byCategory ?? {}).map(([k, v]) => [k, String(v)]))

const EditGroupPage = () => {
  const { id } = useParams() as { id: string }
  const { user } = useApp()
  const { t } = useI18n()
  const navigate = useNavigate()
  const goRoot = useGoRoot()
  const [group, setGroup] = useState<(Group & { id: string }) | null>(null)
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [iconSaving, setIconSaving] = useState(false)
  const [cropSrc, setCropSrc] = useState<string | null>(null)
  const [coverSaving, setCoverSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [budgetInput, setBudgetInput] = useState('')
  const [periodType, setPeriodType] = useState<'trip' | 'monthly'>('trip')
  const [budgetSaving, setBudgetSaving] = useState(false)
  const [savedRecently, setSavedRecently] = useState(false) // 剛自動儲存成功：短暫顯示「已儲存」
  const [catInputs, setCatInputs] = useState<Record<string, string>>({}) // 各分類上限的輸入框：{ 分類代碼: 字串 }
  const [searchParams] = useSearchParams()
  const [tab, setTab] = useState<string>(['budget', 'advanced'].includes(searchParams.get('tab') as string) ? searchParams.get('tab') as string : 'basic') // 'basic' | 'budget' | 'advanced'（統計頁的「前往設定預算」用 ?tab=budget 直接開預算分頁）
  const [advancedSeen, setAdvancedSeen] = useState(tab === 'advanced') // 進階分頁第一次開啟才載入規則（訂閱子集合）
  // 預算輸入框離開時自動儲存：用 ref 讀最新的輸入與已儲存的預算，連續離開兩個輸入框時不會漏存
  const latestInputs = useRef<{ budgetInput: string; catInputs: Record<string, string>; periodType: 'trip' | 'monthly' }>({ budgetInput: '', catInputs: {}, periodType: 'trip' })
  useLayoutEffect(() => { latestInputs.current = { budgetInput, catInputs, periodType } })
  const savedBudget = useRef<GroupBudget | undefined>(undefined)
  const budgetSaveRunning = useRef(false)
  const budgetSaveAgain = useRef(false)
  const totalsEnsured = useRef(false) // 群組文件上已經有 categoryTotals（或這次已補過）

  useEffect(() => {
    const fetch = async () => {
      const snap = await getDoc(doc(db, 'groups', id))
      if (snap.exists()) {
        const data = { id: snap.id, ...(snap.data() as Group) }
        setGroup(data)
        setName(data.name)
        setBudgetInput(data.budget?.amount ? String(data.budget.amount) : '')
        setPeriodType(isMonthlyBudget(data.budget) ? 'monthly' : 'trip')
        setCatInputs(limitsToInputs(data.budget?.byCategory))
        savedBudget.current = data.budget
        totalsEnsured.current = !!data.categoryTotals
      }
    }
    fetch()
  }, [id])

  useEffect(() => {
    if (!savedRecently) return
    const timer = setTimeout(() => setSavedRecently(false), 2000)
    return () => clearTimeout(timer)
  }, [savedRecently])

  const handleSaveName = async () => {
    const trimmed = name.trim()
    if (!trimmed || trimmed === group!.name) return
    setSaving(true)
    await updateDoc(doc(db, 'groups', id), { name: trimmed })
    setGroup(prev => ({ ...prev!, name: trimmed }))
    setSaving(false)
  }

  // 群組預算（所有成員都能改）；單位為群組基準幣。總預算必填，各分類上限選填（只有內建支出分類）。
  // 沒有儲存鈕：輸入框離開時自動存（Enter 等於離開）。沒有變更就不寫；總預算空白或不合法時還原成已存的值（要取消預算用「清除」）
  const saveBudget = async () => {
    if (budgetSaveRunning.current) { budgetSaveAgain.current = true; return }
    budgetSaveRunning.current = true
    setBudgetSaving(true)
    try {
      do {
        budgetSaveAgain.current = false
        const { budgetInput: totalText, catInputs: catTexts, periodType: period } = latestInputs.current
        const stored = savedBudget.current
        const amount = parseFloat(totalText)
        if (!(amount > 0)) {
          setBudgetInput(stored?.amount ? String(stored.amount) : '')
          continue
        }
        const byCategory = categoryLimitsFromInputs(catTexts)
        if (amount === stored?.amount && sameCategoryLimits(byCategory, stored?.byCategory) && period === (isMonthlyBudget(stored) ? 'monthly' : 'trip')) continue
        const hasCategories = Object.keys(byCategory).length > 0
        const budget = { amount, period: { type: period }, ...(hasCategories && { byCategory }) }
        await updateDoc(doc(db, 'groups', id), { budget })
        savedBudget.current = budget
        setGroup(prev => ({ ...prev!, budget }))
        setSavedRecently(true)
        // 舊群組沒有 categoryTotals，記帳提示要靠它：第一次設分類預算時重算彙總補齊（之後新增用 increment、編輯刪除會重算，不用再補）。失敗不影響預算已儲存
        if (hasCategories && !totalsEnsured.current) {
          try {
            await recomputeGroupAggregates(id, group!.members)
            totalsEnsured.current = true
          } catch (error) {
            console.error('Failed to recompute category totals', error)
          }
        }
      } while (budgetSaveAgain.current)
    } catch (error) {
      console.error('Failed to save budget', error)
      void alertDialog(t('eg.budgetFailed'))
    }
    budgetSaveRunning.current = false
    setBudgetSaving(false)
  }

  // 母國貨幣只用於明細頁的參考金額，選了就直接存；空字串代表不顯示
  const handleChangeHomeCurrency = async (code: string) => {
    try {
      await updateDoc(doc(db, 'groups', id), { homeCurrency: code || deleteField() })
      setGroup(prev => ({ ...prev!, homeCurrency: code || undefined }))
    } catch (error) {
      console.error('Failed to update home currency', error)
    }
  }

  const handleChangeIcon = async (patch: Partial<Group>) => {
    if (iconSaving) return
    setIconSaving(true)
    try {
      await updateDoc(doc(db, 'groups', id), patch)
      setGroup(prev => ({ ...prev!, ...patch }))
    } catch (error) {
      console.error('Failed to update icon', error)
    }
    setIconSaving(false)
  }

  const closeCrop = () => {
    if (cropSrc) URL.revokeObjectURL(cropSrc)
    setCropSrc(null)
  }

  const handleCoverFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !file.type.startsWith('image/')) return
    try {
      // 先縮小，避免相機原圖過大塞爆 canvas；同時修正 EXIF 旋轉。
      // 不設 maxSizeMB：裁切後會再輸出較小的圖，這裡只縮尺寸一次，不反覆降畫質
      const { default: imageCompression } = await import('browser-image-compression')
      const resized = await imageCompression(file, { maxWidthOrHeight: 1600, useWebWorker: true })
      setCropSrc(URL.createObjectURL(resized))
    } catch (error) {
      console.error('Failed to read image', error)
    }
  }

  const deleteOldCover = async (url: string | null | undefined) => {
    if (!url) return
    try {
      await deleteObject(ref(storage, url))
    } catch (error) {
      console.warn('Failed to delete old cover', error)
    }
  }

  const handleCoverConfirm = async (blob: Blob) => {
    closeCrop()
    setCoverSaving(true)
    try {
      const storageRef = ref(storage, `groups/${id}/cover/${Date.now()}.jpg`)
      const snapshot = await uploadBytes(storageRef, blob, { contentType: 'image/jpeg', cacheControl: 'public, max-age=31536000, immutable' })
      const coverUrl = await getDownloadURL(snapshot.ref)
      await updateDoc(doc(db, 'groups', id), { coverUrl })
      setGroup(prev => ({ ...prev!, coverUrl }))
      // 刪舊檔不用等，背景進行（失敗只記警告）
      deleteOldCover(group!.coverUrl)
    } catch (error) {
      console.error('Failed to upload cover', error)
    }
    setCoverSaving(false)
  }

  const handleRemoveCover = async () => {
    if (!group!.coverUrl || coverSaving) return
    setCoverSaving(true)
    try {
      await updateDoc(doc(db, 'groups', id), { coverUrl: null })
      setGroup(prev => ({ ...prev!, coverUrl: null }))
      deleteOldCover(group!.coverUrl)
    } catch (error) {
      console.error('Failed to remove cover', error)
    }
    setCoverSaving(false)
  }

  const handleDeleteGroup = async () => {
    if (!await confirmDialog(t('eg.confirmDelete', { name: group!.name }), { danger: true })) return
    setDeleting(true)
    try {
      await deleteGroup(id)
      goRoot(ROUTES.split)
    } catch (error) {
      console.error('Failed to delete group', error)
      setDeleting(false)
    }
  }

  const handleArchiveToggle = async () => {
    const isArchived = !!group!.archived
    const msg = isArchived
      ? t('eg.confirmUnarchive', { name: group!.name })
      : t('eg.confirmArchive', { name: group!.name })
    if (!await confirmDialog(msg)) return
    setArchiving(true)
    try {
      await updateDoc(doc(db, 'groups', id), { archived: !isArchived })
      setGroup(prev => ({ ...prev!, archived: !isArchived }))
    } catch (error) {
      console.error('Failed to toggle archive', error)
    }
    setArchiving(false)
  }

  const handleLeaveGroup = async () => {
    if (!await confirmDialog(t('eg.confirmLeave', { name: group!.name }), { danger: true })) return
    setLeaving(true)
    try {
      await detachFromGroups([id])
      goRoot(ROUTES.split)
    } catch (error) {
      console.error('Failed to leave group', error)
      setLeaving(false)
    }
  }

  if (!group) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', background: 'var(--cs-bg)', color: 'var(--cs-text-sub)' }}>
        {t('common.loading')}
      </div>
    )
  }

  const isCreator = user?.uid === group.createdBy

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 40 }}>

      {/* Header */}
      <div className="cs-header cs-header-static" style={{ background: 'var(--cs-rc-head)', position: 'relative' }}>
        <div className="cs-header-row" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            onClick={() => navigate(ROUTES.group(id))}
            style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.9)', fontSize: 26, cursor: 'pointer', lineHeight: 1, padding: 0 }}
          >
            ‹
          </button>
          <div style={{ color: '#fff', fontSize: 16, fontWeight: 500 }}>{t('group.menu.edit')}</div>
        </div>
      </div>

      <div className="cs-body" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>

        {/* 分頁（所有成員）。兩個面板都保持掛載、只切換顯示，切換時輸入的內容不會消失 */}
        <div role="tablist" style={{ display: 'flex', borderBottom: '0.5px solid var(--cs-border)' }}>
          {['basic', 'budget', 'advanced'].map((key) => (
            <button key={key} role="tab" aria-selected={tab === key} aria-controls={`eg-panel-${key}`} onClick={() => { setTab(key); if (key === 'advanced') setAdvancedSeen(true) }} style={tabButton(tab === key)}>
              {t(`eg.tab.${key}`)}
            </button>
          ))}
        </div>

        <div role="tabpanel" id="eg-panel-basic" style={{ display: tab === 'basic' ? 'flex' : 'none', flexDirection: 'column', gap: 12 }}>

          {/* 群組：標題（右側是名稱字數）→ 顏色與圖示（並排，點了跳出選擇框）→ 名稱與儲存（並排） */}
          <div style={{ background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: '12px 14px' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 8 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--cs-text)' }}>{t('tab.group')}</div>
              <div style={{ fontSize: 11, color: 'var(--cs-text-mute)' }}>{name.length} / 20</div>
            </div>
            <div style={{ marginBottom: 10 }}>
              <GroupIconPicker
                compact
                icon={group.icon}
                color={group.iconColor}
                onChange={handleChangeIcon}
                disabled={iconSaving}
              />
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                maxLength={20}
                aria-required="true"
                aria-label={t('eg.name')}
                placeholder={t('eg.name')}
                style={{ flex: 1, minWidth: 0, border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '10px 12px', fontSize: 14, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)' }}
              />
              <button
                onClick={handleSaveName}
                disabled={saving || !name.trim() || name.trim() === group.name}
                style={{
                  padding: '10px 16px', borderRadius: 6, border: 'none', fontSize: 13, fontWeight: 500, cursor: 'pointer', flexShrink: 0,
                  background: saving || !name.trim() || name.trim() === group.name ? 'var(--cs-line-soft)' : 'var(--cs-rc-stamp)',
                  color: 'var(--cs-rc-stamp-text)',
                }}
              >
                {saving ? t('eg.saving') : t('common.save')}
              </button>
            </div>
          </div>

          {/* 母國貨幣（明細頁參考用） */}
          <div style={{ background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 8 }}>{t('cg.homeCurrency')}</div>
            <CurrencySelect
              value={group.homeCurrency || ''}
              onChange={handleChangeHomeCurrency}
              exclude={[group.baseCurrency || 'TWD']}
              pinned={PINNED_CURRENCIES}
              noneLabel={t('cg.homeCurrencyNone')}
            />
            <div style={{ fontSize: 11, color: 'var(--cs-text-mute)', marginTop: 8 }}>{t('cg.homeCurrencyHint')}</div>
          </div>

          {/* 群組封面 */}
          <div style={{ background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 10 }}>{t('eg.cover')}</div>
            <div style={{ fontSize: 13, color: 'var(--cs-text)', marginBottom: 10 }}>
              {coverSaving ? t('common.processing') : group.coverUrl ? t('eg.coverSet') : t('eg.coverNone')}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <label style={{
                flex: 1, textAlign: 'center', padding: '10px 0', borderRadius: 6, fontSize: 13, fontWeight: 500,
                background: coverSaving ? 'var(--cs-line-soft)' : 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', cursor: coverSaving ? 'not-allowed' : 'pointer',
              }}>
                {group.coverUrl ? t('eg.coverChange') : t('eg.coverChoose')}
                <input type="file" accept="image/*" onChange={handleCoverFile} disabled={coverSaving} style={{ display: 'none' }} />
              </label>
              {group.coverUrl && (
                <button
                  onClick={handleRemoveCover}
                  disabled={coverSaving}
                  style={{ padding: '10px 16px', borderRadius: 6, border: '1px solid var(--cs-border)', background: 'var(--cs-card)', color: 'var(--cs-danger)', fontSize: 13, cursor: coverSaving ? 'not-allowed' : 'pointer' }}
                >
                  {t('eg.remove')}
                </button>
              )}
            </div>
            <div style={{ fontSize: 11, color: 'var(--cs-text-mute)', marginTop: 8 }}>{t('eg.coverHint')}</div>
          </div>

          {/* 退出群組（非建立者；訪客退出等於刪掉這個名字，不開放） */}
          {!isCreator && !user?.guest && (
            <button
              onClick={handleLeaveGroup}
              disabled={leaving}
              style={{
                width: '100%', padding: '14px 0', borderRadius: 6, border: '1px solid var(--cs-danger-border)', background: 'var(--cs-card)',
                color: leaving ? 'var(--cs-text-sub)' : 'var(--cs-danger)', fontSize: 14, fontWeight: 500, cursor: leaving ? 'not-allowed' : 'pointer',
              }}
            >
              {leaving ? t('eg.leaving') : t('eg.leave')}
            </button>
          )}

          {/* 封存 / 刪除群組（建立者） */}
          {isCreator && (
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={handleArchiveToggle}
                disabled={archiving}
                style={{
                  flex: 1, padding: '14px 0', borderRadius: 6, border: '1px solid var(--cs-border)', background: 'var(--cs-card)',
                  color: archiving ? 'var(--cs-text-sub)' : 'var(--cs-rc-stamp)', fontSize: 14, fontWeight: 500, cursor: archiving ? 'not-allowed' : 'pointer',
                }}
              >
                {archiving ? t('common.processing') : group.archived ? t('eg.unarchive') : t('eg.archive')}
              </button>
              <button
                onClick={handleDeleteGroup}
                disabled={deleting}
                style={{
                  flex: 1, padding: '14px 0', borderRadius: 6, border: '1px solid var(--cs-danger-border)', background: 'var(--cs-card)',
                  color: deleting ? 'var(--cs-text-sub)' : 'var(--cs-danger)', fontSize: 14, fontWeight: 500, cursor: deleting ? 'not-allowed' : 'pointer',
                }}
              >
                {deleting ? t('home.menu.deleting') : t('common.delete')}
              </button>
            </div>
          )}

        </div>

        {/* 預算分頁（所有成員）：總預算 + 各分類預算，輸入框離開就自動儲存 */}
        {(() => {
          const budgetNum = parseFloat(budgetInput)
          const limits = categoryLimitsFromInputs(catInputs)
          const limitsSum = Object.values(limits).reduce((a, b) => a + b, 0)
          const symbol = getCurrency(group.baseCurrency).symbol
          const card = { background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14 }
          return (
            <div role="tabpanel" id="eg-panel-budget" style={{ display: tab === 'budget' ? 'flex' : 'none', flexDirection: 'column', gap: 12 }}>
              <div style={card}>
                <div role="radiogroup" aria-label={t('eg.budgetPeriod')} style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                  {(['trip', 'monthly'] as const).map((type) => (
                    <button
                      key={type}
                      role="radio"
                      aria-checked={periodType === type}
                      onClick={() => { if (periodType === type) return; latestInputs.current.periodType = type; setPeriodType(type); saveBudget() }}
                      style={{
                        flex: 1, padding: '8px 0', borderRadius: 6, fontSize: 13, cursor: 'pointer',
                        border: periodType === type ? '1.5px solid var(--cs-rc-stamp)' : '0.5px solid var(--cs-border)',
                        background: periodType === type ? 'var(--cs-soft)' : 'var(--cs-card)',
                        color: periodType === type ? 'var(--cs-rc-owe)' : 'var(--cs-text-sub)',
                      }}
                    >
                      {t(type === 'trip' ? 'eg.periodTrip' : 'eg.periodMonthly')}
                    </button>
                  ))}
                </div>
                <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 8 }}>{t(periodType === 'monthly' ? 'eg.budgetMonthly' : 'eg.budget')}<RequiredMark /></div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '0 12px', background: 'var(--cs-bg)' }}>
                  <span style={{ fontSize: 14, color: 'var(--cs-text-sub)', flexShrink: 0 }}>{symbol}</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={budgetInput}
                    onChange={e => /^\d{0,12}(\.\d{0,2})?$/.test(e.target.value) && setBudgetInput(e.target.value)}
                    onBlur={saveBudget}
                    onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
                    placeholder={t('eg.budgetPlaceholder')}
                    aria-label={t('eg.budget')}
                    aria-required="true"
                    style={{ flex: 1, minWidth: 0, border: 'none', padding: '10px 0', fontSize: 14, color: 'var(--cs-text)', outline: 'none', background: 'transparent' }}
                  />
                </div>
                <div style={{ fontSize: 11, color: 'var(--cs-text-mute)', marginTop: 8 }}>{t(periodType === 'monthly' ? 'eg.budgetHintMonthly' : 'eg.budgetHint')}</div>
              </div>

              <div style={card}>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 8 }}>
                  <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)' }}>{t('eg.catBudgetTitle')}</div>
                  <div role="status" style={{ fontSize: 11, color: 'var(--cs-text-mute)' }}>
                    {budgetSaving ? t('eg.saving') : savedRecently ? t('eg.budgetSaved') : t('eg.budgetAutoHint')}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, opacity: budgetNum > 0 ? 1 : 0.5 }}>
                  {BUDGET_CATEGORIES.map((code) => (
                    <div key={code} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <label htmlFor={`eg-cat-${code}`} style={{ flex: 1, minWidth: 0, fontSize: 14, color: 'var(--cs-text)' }}>{categoryLabel(code, t)}</label>
                      <div style={{ width: 150, display: 'flex', alignItems: 'center', gap: 6, border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '0 10px', background: 'var(--cs-bg)' }}>
                        <span style={{ fontSize: 14, color: 'var(--cs-text-sub)', flexShrink: 0 }}>{symbol}</span>
                        <input
                          id={`eg-cat-${code}`}
                          type="text"
                          inputMode="decimal"
                          value={catInputs[code] ?? ''}
                          disabled={!(budgetNum > 0)}
                          onBlur={saveBudget}
                          onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
                          onChange={e => /^\d{0,12}(\.\d{0,2})?$/.test(e.target.value) && setCatInputs(prev => ({ ...prev, [code]: e.target.value }))}
                          placeholder={t('eg.catBudgetPlaceholder')}
                          style={{ flex: 1, minWidth: 0, border: 'none', padding: '8px 0', fontSize: 14, color: 'var(--cs-text)', outline: 'none', background: 'transparent' }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                {!(budgetNum > 0) && <div style={{ fontSize: 11, color: 'var(--cs-text-mute)', marginTop: 8 }}>{t('eg.catBudgetNeedTotal')}</div>}
                {budgetNum > 0 && limitsSum > budgetNum && (
                  <div role="status" style={{ fontSize: 11, color: 'var(--cs-warn)', marginTop: 8 }}>{t('eg.catBudgetOverTotal', { sum: `${symbol}\u00a0${limitsSum.toLocaleString()}` })}</div>
                )}
                <div style={{ fontSize: 11, color: 'var(--cs-text-mute)', marginTop: 8 }}>{t('eg.catBudgetHint')}</div>
              </div>

            </div>
          )
        })()}

        {/* 進階：固定項目（所有成員；第一次開啟才載入，之後保持掛載） */}
        <div role="tabpanel" id="eg-panel-advanced" style={{ display: tab === 'advanced' ? 'flex' : 'none', flexDirection: 'column', gap: 12 }}>
          {advancedSeen && <GroupRecurringSettings group={group} user={user!} />}
        </div>

      </div>

      {cropSrc && (
        <Suspense fallback={null}>
          <CropModal imageSrc={cropSrc} onCancel={closeCrop} onConfirm={handleCoverConfirm} />
        </Suspense>
      )}
    </div>
  )
}

export default EditGroupPage
