// /settings — 設定：上方顯示自己的頭像與名稱，下方分兩個分頁：外觀（顯示名稱、語言、外觀）與帳號（登入方式、危險區）；
// 條款與隱私權連結固定在最下面。
import { lazy, Suspense, type CSSProperties } from 'react'
import { BUILD_COMMIT } from '../utils/buildInfo'
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { collection, query, where, orderBy, onSnapshot } from 'firebase/firestore'
import { Trash2 } from 'lucide-react'
import { db } from '../config/firebase'
import { useApp, NICKNAME_MAX_LENGTH } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import type { Lang } from '../i18n/core'
import type { Group } from '../types/group'
import { useTheme } from '../theme/ThemeProvider'
import Avatar from '../components/Avatar'
import HomeButton from '../components/HomeButton'
import usePlan from '../hooks/usePlan'
import LoginMethodsCard from '../components/LoginMethodsCard'
import OfflineMask from '../components/OfflineMask'
import { deleteMyData, planDeleteMyData } from '../utils/deleteMyData'
import { isBalanceSettled } from '../utils/balanceStatus'
import { START_PAGES, START_PAGE_ENABLED, getStartPage, setStartPage, startPath } from '../utils/startPage'
import { ROUTES } from '../routes'

const card: CSSProperties = { background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14 }

const tabButton = (active: boolean): CSSProperties => ({
  flex: 1, padding: '10px 0', border: 'none', borderBottom: `2px solid ${active ? 'var(--cs-rc-stamp)' : 'transparent'}`, background: 'none',
  fontSize: 14, fontWeight: active ? 600 : 400, color: active ? 'var(--cs-text)' : 'var(--cs-text-sub)', cursor: 'pointer',
})

const AccountCsvSection = lazy(() => import('../features/fx/tripCsv/AccountCsvSection'))

const SettingsPage = () => {
  const { user, logout, saveNickname } = useApp()
  const { t, lang, setLang } = useI18n()
  const { mode, setMode } = useTheme()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [groups, setGroups] = useState<(Group & { id: string })[] | null>(null)
  const [deletingData, setDeletingData] = useState(false)
  const [startPageRaw, setStartPageState] = useState(getStartPage)
  // 訪客選不到記帳與目標：顯示實際會開的頁面
  const startPage = START_PAGES.find(p => p.path === startPath(startPageRaw, !!user?.guest))?.id ?? startPageRaw
  const canDelete = !!user && !user.guest
  const role = usePlan(user?.uid, canDelete)
  // 綁定、合併、連結登入完成後會帶 ?bound= / ?merged= / ?link= 回到設定頁，結果顯示在登入方式，所以直接開帳號分頁
  const [tab, setTab] = useState(() => (params.has('bound') || params.has('merged') || params.has('link') || params.get('tab') === 'account' ? 'account' : 'appearance'))
  // 訪客沒有帳號可管理，只有外觀分頁
  const activeTab = canDelete ? tab : 'appearance'
  // 有暱稱時 user.lineName 才有值；輸入框沒動過就顯示目前暱稱
  const currentNickname = user?.lineName ? user.name : ''
  const [nicknameInput, setNicknameInput] = useState<string | null>(null)
  const [nicknameSaving, setNicknameSaving] = useState(false)
  const nicknameDirty = nicknameInput !== null && nicknameInput!.trim() !== currentNickname
  // Google 帳號沒有 LINE 名字可退回，顯示名稱不能清空
  const isGoogleUser = user?.provider === 'google'
  const canSaveNickname = nicknameDirty && !nicknameSaving && (!isGoogleUser || nicknameInput!.trim() !== '')

  const handleSaveNickname = async () => {
    setNicknameSaving(true)
    try {
      await saveNickname(nicknameInput as string)
      setNicknameInput(null)
    } catch (error) {
      console.error('Failed to save nickname', error)
      alert(t('settings.nicknameFailed'))
    } finally {
      setNicknameSaving(false)
    }
  }

  // 刪除資料要知道自己在哪些群組；訪客不能刪除，不需要讀取
  useEffect(() => {
    if (!canDelete) return
    const q = query(collection(db, 'groups'), where('members', 'array-contains', user!.uid), orderBy('createdAt', 'desc'))
    return onSnapshot(q, (snap) => {
      setGroups(snap.docs.map(d => ({ id: d.id, ...d.data() }) as Group & { id: string }))
    }, (error) => {
      console.error('Failed to load groups:', error)
      setGroups([])
    })
  }, [canDelete, user?.uid])

  const handleDeleteMyData = async () => {
    const { toDelete, toLeave, toDissolve } = planDeleteMyData(groups!, user!.uid)
    const dissolveIds = new Set(toDissolve.map(g => g.id))
    const keep = toLeave.filter(g => !dissolveIds.has(g.id))
    const owing = keep.filter(g => !isBalanceSettled(g.memberBalances?.[user!.uid], g.baseCurrency))
    const lines = [
      t('home.del.title'),
      '',
      t('home.del.leave', { n: keep.length }),
      t('home.del.delete', { n: toDelete.length + toDissolve.length }),
    ]
    if (owing.length > 0) {
      lines.push('', t('home.del.owing'), ...owing.map(g => `  - ${g.name}`))
    }
    lines.push('', t('home.del.footer'))
    if (!confirm(lines.join('\n'))) return
    setDeletingData(true)
    try {
      await deleteMyData(groups!, user!.uid)
      logout()
    } catch (error) {
      console.error('Failed to delete data', error)
      alert(t('home.del.failed'))
      setDeletingData(false)
    }
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 24 }}>
      <div className="cs-header" style={{ background: 'var(--cs-rc-head)', padding: '16px 16px 20px', position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button onClick={() => (window.history.length > 1 ? navigate(-1) : navigate(ROUTES.home))} aria-label={t('pay.back')} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.9)', fontSize: 26, cursor: 'pointer', lineHeight: 1, padding: 0 }}>‹</button>
          <div style={{ color: '#fff', fontSize: 16, fontWeight: 500, flex: 1 }}>{t('group.settings')}</div>
          <HomeButton />
        </div>
      </div>

      <div className="cs-body" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* 頭像與名稱 */}
        <div style={{ ...card, display: 'flex', alignItems: 'center', gap: 14, padding: 14 }}>
          <Avatar src={user?.avatar} name={user?.name} size={56} style={{ background: 'var(--cs-soft-2)', border: '2px solid var(--cs-border)', flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 18, fontWeight: 500, color: 'var(--cs-text)', wordBreak: 'break-word' }}>
              {user?.lineName ?? user?.name}{user?.lineName && ` / ${user.name}`}
            </div>
            {canDelete && <div style={{ fontSize: 12, color: 'var(--cs-text-sub)', marginTop: 2 }}>{t(`plan.role.${role}`)}</div>}
          </div>
        </div>

        {/* 分頁：兩個面板都保持掛載、只切換顯示，產生到一半的連結與輸入中的暱稱不會因為切換分頁而消失 */}
        {canDelete && (
          <div role="tablist" style={{ display: 'flex', borderBottom: '0.5px solid var(--cs-border)' }}>
            {['appearance', 'account'].map((key) => (
              <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)} style={tabButton(tab === key)}>
                {t(`settings.tab.${key}`)}
              </button>
            ))}
          </div>
        )}

        <div role="tabpanel" style={{ display: activeTab === 'appearance' ? 'flex' : 'none', flexDirection: 'column', gap: 12 }}>
        {/* 顯示名稱（全域暱稱）：訪客的名字屬於群組，不能在這裡改 */}
        {canDelete && (
          <div style={card}>
            <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 8 }}>{t('settings.nickname')}</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                value={nicknameInput ?? currentNickname}
                onChange={e => setNicknameInput(e.target.value)}
                maxLength={NICKNAME_MAX_LENGTH}
                placeholder={t('settings.nicknamePlaceholder')}
                style={{ flex: 1, minWidth: 0, border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '10px 12px', fontSize: 14, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)' }}
              />
              <button
                onClick={handleSaveNickname}
                disabled={!canSaveNickname}
                style={{ padding: '10px 14px', borderRadius: 6, border: 'none', fontSize: 13, fontWeight: 500, flexShrink: 0, color: 'var(--cs-rc-stamp-text)', cursor: canSaveNickname ? 'pointer' : 'not-allowed', background: canSaveNickname ? 'var(--cs-rc-stamp)' : 'var(--cs-line-soft)' }}
              >
                {nicknameSaving ? t('settings.nicknameSaving') : t('settings.nicknameSave')}
              </button>
            </div>
            <div style={{ fontSize: 11, color: 'var(--cs-text-sub)', lineHeight: 1.6, marginTop: 8 }}>
              {isGoogleUser ? t('settings.nicknameHintRequired') : t('settings.nicknameHint', { name: (user?.lineName ?? user?.name) as string })}
            </div>
          </div>
        )}

        {/* 語言：所有人都能手動切換；EN_READY 只影響「沒選過語言時」是否依瀏覽器語言自動判定 */}
        <div style={card}>
            <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 8 }}>{t('settings.language')}</div>
            <select
              value={lang}
              onChange={e => setLang(e.target.value as Lang)}
              style={{ width: '100%', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '10px 12px', fontSize: 14, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)' }}
            >
              <option value="zh-TW">{t('lang.zh-TW')}</option>
              <option value="en">{t('lang.en')}</option>
            </select>
        </div>

        {/* 外觀：跟隨系統／淺色／深色，只存在這台裝置 */}
        <div style={card}>
            <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 8 }}>{t('settings.theme')}</div>
            <select
              value={mode}
              onChange={e => setMode(e.target.value)}
              style={{ width: '100%', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '10px 12px', fontSize: 14, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)' }}
            >
              <option value="system">{t('settings.theme.system')}</option>
              <option value="light">{t('settings.theme.light')}</option>
              <option value="dark">{t('settings.theme.dark')}</option>
            </select>
        </div>

        {/* 預設開啟頁面：開 App 時先到哪個功能，只存在這台裝置；訪客沒有記帳與目標 */}
        {START_PAGE_ENABLED && <div style={card}>
            <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 8 }}>{t('settings.startPage')}</div>
            <select
              value={startPage}
              onChange={e => { setStartPage(e.target.value); setStartPageState(e.target.value) }}
              style={{ width: '100%', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '10px 12px', fontSize: 14, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)' }}
            >
              {START_PAGES.map(p => <option key={p.id} value={p.id} disabled={!!user?.guest && !!p.needsAccount}>{t(p.label)}</option>)}
            </select>
        </div>}
        </div>

        {canDelete && (
          <div role="tabpanel" style={{ display: activeTab === 'account' ? 'flex' : 'none', flexDirection: 'column', gap: 12 }}>
        {/* 帳號分頁的內容全都需要網路：離線時整個分頁蓋上「離線中」遮罩（OfflineMask），三張卡片同時強制收起 */}
        <OfflineMask>
        {/* 登入方式：綁定 LINE／Google、解除綁定；訪客沒有帳號可綁，不顯示 */}
        <LoginMethodsCard />

        {/* 匯入/匯出 CSV（付費樣式）：只在帳號分頁打開時才載入並訂閱帳本資料 */}
        {activeTab === 'account' && <Suspense fallback={null}><AccountCsvSection /></Suspense>}

        {/* 危險區：訪客名字屬於群組，不能自行刪除；由群組建立者移除 */}
        {canDelete && (
          <div style={{ marginTop: 24, paddingTop: 20, borderTop: '1px dashed var(--cs-danger-border)' }}>
            <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--cs-danger)', marginBottom: 8 }}>{t('settings.dangerZone')}</div>
            <div style={{ ...card, border: '0.5px solid var(--cs-danger-border)' }}>
              <div style={{ fontSize: 12, color: 'var(--cs-text-sub)', lineHeight: 1.6, marginBottom: 12 }}>{t('settings.deleteHint')}</div>
              <button
                onClick={handleDeleteMyData}
                disabled={deletingData || groups === null}
                style={{ width: '100%', padding: '12px 0', borderRadius: 6, border: '1px solid var(--cs-danger-border)', background: 'var(--cs-card)', color: 'var(--cs-danger)', fontSize: 14, fontWeight: 500, cursor: deletingData || groups === null ? 'not-allowed' : 'pointer', opacity: groups === null ? 0.6 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
              >
                <Trash2 size={16} /> {deletingData ? t('home.menu.deleting') : t('home.menu.deleteData')}
              </button>
            </div>
          </div>
        )}
        </OfflineMask>
          </div>
        )}

        {/* 條款與隱私權：英文版是另一份靜態頁；中文版維持原網址 */}
        <div style={{ display: 'flex', justifyContent: 'center', gap: 16, fontSize: 12 }}>
          <a href={lang === 'en' ? '/terms.html#english' : '/terms.html'} style={{ color: 'var(--cs-text-sub)' }}>{t('home.menu.terms')}</a>
          <a href={lang === 'en' ? '/privacy.html#english' : '/privacy.html'} style={{ color: 'var(--cs-text-sub)' }}>{t('home.menu.privacy')}</a>
        </div>
        {BUILD_COMMIT && <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--cs-text-mute)', fontVariantNumeric: 'tabular-nums' }}>{t('settings.version', { commit: BUILD_COMMIT })}</div>}
      </div>

    </div>
  )
}

export default SettingsPage
