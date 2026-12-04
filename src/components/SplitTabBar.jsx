// 分帳區的底部導覽列：分帳（根頁 /split）／收款／建立（中間凸起）／付款／匯率。首頁不在這裡，在各頁右上角（components/HomeButton.jsx）。
// active：目前頁對應的格子（'split' | 'receive' | 'pay'）。中間的凸起鈕預設是「建立群組」（去 /create）；
// 收款、付款頁傳 createLabel 與 onCreate，改成「建立收款」「建立付款」並直接開新增表單。
// 建立群組頁傳 createAction：中間改成綠色勾勾的「建立」，{ onClick, disabled }，不能送出時變灰。
// 切換規則：回「分帳」與去「匯率」用 goRoot（記錄只剩一筆）；從分帳根頁進收款或付款是一般跳頁，收款與付款互換用 replace，返回鍵才會回到分帳。
// 訪客不能建立群組，也沒有收款與付款方式：這三格變灰，點了提示。
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { Users, QrCode, Plus, Check, CreditCard, ArrowLeftRight } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import { useGoRoot } from '../hooks/useGoRoot'
import { ROUTES } from '../routes'

const TABS = [
  { id: 'split', Icon: Users, label: 'tab.split', to: ROUTES.split },
  { id: 'receive', Icon: QrCode, label: 'tab.receive', to: ROUTES.paymentMethods, needsAccount: true },
  { id: 'create', Icon: Plus, label: 'tab.createGroup', to: ROUTES.create, needsAccount: true },
  { id: 'pay', Icon: CreditCard, label: 'tab.pay', to: ROUTES.spendMethods, needsAccount: true },
  { id: 'fx', Icon: ArrowLeftRight, label: 'tab.fx', to: ROUTES.fx },
]

const SplitTabBar = ({ active: current = 'split', createLabel = 'tab.createGroup', onCreate, createAction }) => {
  const navigate = useNavigate()
  const goRoot = useGoRoot()
  const { pathname } = useLocation()
  const { user } = useApp()
  const { t } = useI18n()
  const [notice, setNotice] = useState(false)
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])
  const showNotice = () => {
    setNotice(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setNotice(false), 2500)
  }

  const cell = { background: 'none', border: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '2px 0', WebkitTapHighlightColor: 'transparent' }

  return (
    <>
      {notice && (
        <div role="status" style={{ position: 'fixed', left: 16, right: 16, bottom: 'calc(var(--tabbar-h) + 16px + env(safe-area-inset-bottom, 0px))', zIndex: 11, margin: '0 auto', maxWidth: 360, background: 'var(--cs-rc-ink)', color: 'var(--cs-rc-bg)', borderRadius: 6, padding: '10px 14px', fontSize: 13, lineHeight: 1.5, textAlign: 'center', boxShadow: '0 4px 16px rgba(0,0,0,0.25)' }}>
          {t('tab.guestLocked')}
        </div>
      )}
      <nav
        className="cs-tabbar"
        style={{
          background: 'var(--cs-card)', borderTop: '0.5px solid var(--cs-border)', display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', alignItems: 'end',
          padding: '6px 0 calc(6px + env(safe-area-inset-bottom, 0px))', position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 10,
        }}
      >
        {TABS.map((tab) => {
          const active = tab.id === current
          const locked = !!user?.guest && !!tab.needsAccount
          const go = () => {
            if (locked) return showNotice()
            if (tab.id === 'create' && createAction) return createAction.disabled ? undefined : createAction.onClick()
            if (tab.id === 'create' && onCreate) return onCreate()
            if (active) return
            // 分帳、匯率是功能根頁：用 goRoot 換掉整個記錄；收款、付款互換用 replace，從分帳根頁進去才是一般跳頁；建立群組是分帳的子頁
            if (tab.id === 'split' || tab.id === 'fx') goRoot(tab.to)
            else navigate(tab.to, { replace: tab.id !== 'create' && pathname !== ROUTES.split })
          }
          if (tab.id === 'create' && createAction) {
            const off = createAction.disabled
            return (
              <button key={tab.id} onClick={go} aria-label={t('tab.createOk')} aria-disabled={off || undefined} style={{ ...cell, cursor: off ? 'not-allowed' : 'pointer', marginTop: -22, opacity: off ? 0.55 : 1 }}>
                <span style={{ width: 48, height: 48, borderRadius: '50%', background: off ? 'var(--cs-text-mute)' : 'var(--cs-success)', display: 'grid', placeItems: 'center', boxShadow: '0 3px 10px rgba(0,0,0,0.25)' }}>
                  <Check size={26} color="#fff" strokeWidth={3} />
                </span>
                <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: 600, color: off ? 'var(--cs-text-mute)' : 'var(--cs-success)' }}>{t('tab.createOk')}</span>
              </button>
            )
          }
          if (tab.id === 'create') {
            return (
              <button key={tab.id} onClick={go} aria-label={t(createLabel)} aria-disabled={locked || undefined} style={{ ...cell, cursor: 'pointer', marginTop: -22, opacity: locked ? 0.55 : 1 }}>
                <span style={{ width: 48, height: 48, borderRadius: '50%', background: locked ? 'var(--cs-text-mute)' : 'var(--cs-rc-stamp)', display: 'grid', placeItems: 'center', boxShadow: '0 3px 10px rgba(0,0,0,0.25)' }}>
                  <Plus size={26} color="var(--cs-rc-stamp-text)" strokeWidth={2.4} />
                </span>
                <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: 600, color: locked ? 'var(--cs-text-mute)' : 'var(--cs-rc-stamp)' }}>{t(createLabel)}</span>
              </button>
            )
          }
          const color = locked ? 'var(--cs-text-mute)' : active ? 'var(--cs-rc-owe)' : 'var(--cs-text-sub)'
          return (
            <button key={tab.id} onClick={go} aria-label={t(tab.label)} aria-disabled={locked || undefined} aria-current={active ? 'page' : undefined} style={{ ...cell, cursor: active && !locked ? 'default' : 'pointer', opacity: locked ? 0.55 : 1 }}>
              <tab.Icon size={22} color={color} strokeWidth={active ? 2.4 : 1.8} />
              <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: active ? 700 : 500, color }}>{t(tab.label)}</span>
            </button>
          )
        })}
      </nav>
    </>
  )
}

export default SplitTabBar
