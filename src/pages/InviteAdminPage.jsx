// /admin/invites — 管理員專用的邀請碼頁，三個分頁：發放（產生邀請碼）、管理（改到期日與可用次數、刪除）、使用者（有特權的人，可調整權限）。
// 這一頁只是入口：真正的權限檢查在雲端函式 adminAction（plans/{uid}.role 必須是 admin），非管理員打開也只會看到「只有管理員能使用」。
// 資料說明與規則見 docs/guides/permissions.md。
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, Copy, Pencil, Trash2, X } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import identityApi from '../utils/identityApi'
import { dateToExpireMs, expireMsToDate, codeStatus, adminErrorKey } from '../utils/adminUi'
import { ROUTES } from '../routes'

const card = { background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14 }
const label = { fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 6 }
const input = { width: '100%', boxSizing: 'border-box', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '10px 12px', fontSize: 14, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)' }
const primaryButton = (enabled) => ({ width: '100%', padding: '12px 0', borderRadius: 6, border: 'none', fontSize: 14, fontWeight: 500, color: 'var(--cs-rc-stamp-text)', cursor: enabled ? 'pointer' : 'not-allowed', background: enabled ? 'var(--cs-rc-stamp)' : 'var(--cs-line-soft)' })
const iconButton = { background: 'none', border: 'none', padding: 6, cursor: 'pointer', color: 'var(--cs-text-sub)', display: 'flex' }
const tabButton = (active) => ({
  flex: 1, padding: '10px 0', border: 'none', borderBottom: `2px solid ${active ? 'var(--cs-rc-stamp)' : 'transparent'}`, background: 'none',
  fontSize: 14, fontWeight: active ? 600 : 400, color: active ? 'var(--cs-text)' : 'var(--cs-text-sub)', cursor: 'pointer',
})

const copyText = async (text) => {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

const InviteAdminPage = () => {
  const { getIdToken } = useApp()
  const { t, fmt } = useI18n()
  const navigate = useNavigate()
  const [tab, setTab] = useState('create')
  const [errorKey, setErrorKey] = useState(null)

  // 共用：呼叫管理員操作，失敗時記錄錯誤訊息並回傳 null
  // 成功時才清掉上一個錯誤（在 await 之後；進入分頁就載入清單的 effect 裡不能同步 setState）
  const act = useCallback(async (body) => {
    try {
      const res = await identityApi.adminAction(await getIdToken(), body)
      setErrorKey(null)
      return res
    } catch (e) {
      setErrorKey(adminErrorKey(e?.code, e?.data?.field))
      return null
    }
  }, [getIdToken])

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 40 }}>
      <div className="cs-header" style={{ background: 'var(--cs-rc-head)', padding: '16px 16px 20px', position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button onClick={() => (window.history.length > 1 ? navigate(-1) : navigate(ROUTES.settings))} aria-label={t('pay.back')} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.9)', fontSize: 26, cursor: 'pointer', lineHeight: 1, padding: 0 }}>‹</button>
          <div style={{ color: '#fff', fontSize: 16, fontWeight: 500 }}>{t('admin.title')}</div>
        </div>
      </div>

      <div className="cs-body" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div role="tablist" style={{ display: 'flex', borderBottom: '0.5px solid var(--cs-border)' }}>
          {['create', 'manage', 'users'].map((key) => (
            <button key={key} role="tab" aria-selected={tab === key} onClick={() => { setTab(key); setErrorKey(null) }} style={tabButton(tab === key)}>{t(`admin.tab.${key}`)}</button>
          ))}
        </div>

        {errorKey && <div role="alert" style={{ fontSize: 13, color: 'var(--cs-danger)', lineHeight: 1.6 }}>{t(errorKey)}</div>}

        {tab === 'create' && <CreateTab act={act} t={t} />}
        {tab === 'manage' && <ManageTab act={act} t={t} fmt={fmt} />}
        {tab === 'users' && <UsersTab act={act} t={t} />}
      </div>
    </div>
  )
}

// ---------- 發放 ----------

const CreateTab = ({ act, t }) => {
  const [role, setRole] = useState('vip')
  const [count, setCount] = useState('1')
  const [maxUses, setMaxUses] = useState('1')
  const [expire, setExpire] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState(null) // { codes, copied }
  const countNum = Number(count)
  const usesNum = Number(maxUses)
  const valid = Number.isInteger(countNum) && countNum >= 1 && Number.isInteger(usesNum) && usesNum >= 1

  const handleCreate = async () => {
    if (!valid || busy) return
    setBusy(true)
    const body = { action: 'createCodes', role, count: countNum, maxUses: usesNum }
    const ms = dateToExpireMs(expire)
    if (ms) body.expireAtMs = ms
    if (note.trim()) body.note = note.trim()
    const res = await act(body)
    setBusy(false)
    if (res) setCreated({ codes: res.codes, copied: false })
  }

  const handleCopyAll = async () => {
    if (await copyText(created.codes.join('\n'))) setCreated((c) => ({ ...c, copied: true }))
  }

  return (
    <>
      <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div>
          <div style={label}>{t('admin.role')}</div>
          <select value={role} onChange={(e) => setRole(e.target.value)} style={input}>
            <option value="vip">{t('plan.role.vip')}</option>
            <option value="paid">{t('plan.role.paid')}</option>
          </select>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <div style={{ flex: 1 }}>
            <div style={label}>{t('admin.count')}</div>
            <input type="number" inputMode="numeric" min="1" max="50" value={count} onChange={(e) => setCount(e.target.value)} style={input} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={label}>{t('admin.maxUses')}</div>
            <input type="number" inputMode="numeric" min="1" max="1000" value={maxUses} onChange={(e) => setMaxUses(e.target.value)} style={input} />
          </div>
        </div>
        <div>
          <div style={label}>{t('admin.expire')}</div>
          <input type="date" value={expire} onChange={(e) => setExpire(e.target.value)} style={input} />
          <div style={{ fontSize: 11, color: 'var(--cs-text-sub)', marginTop: 6 }}>{t('admin.expireHint')}</div>
        </div>
        <div>
          <div style={label}>{t('admin.note')}</div>
          <input type="text" value={note} onChange={(e) => setNote(e.target.value)} maxLength={30} style={input} />
        </div>
        <button onClick={handleCreate} disabled={!valid || busy} style={primaryButton(valid && !busy)}>{busy ? t('admin.creating') : t('admin.create')}</button>
      </div>

      {created && (
        <div style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <div style={{ ...label, marginBottom: 0 }}>{t('admin.created', { n: created.codes.length })}</div>
            <button onClick={handleCopyAll} style={{ ...iconButton, fontSize: 12, gap: 4, alignItems: 'center' }}>
              {created.copied ? <Check size={14} /> : <Copy size={14} />}{created.copied ? t('admin.copied') : t('admin.copyAll')}
            </button>
          </div>
          {created.codes.map((c) => <div key={c} style={{ fontFamily: 'monospace', fontSize: 15, letterSpacing: 1, color: 'var(--cs-text)', padding: '4px 0' }}>{c}</div>)}
        </div>
      )}
    </>
  )
}

// ---------- 管理 ----------

const ManageTab = ({ act, t, fmt }) => {
  const [codes, setCodes] = useState(null)
  const [editing, setEditing] = useState(null) // { code, expire, maxUses }
  const [copiedCode, setCopiedCode] = useState(null)
  const [now] = useState(() => Date.now())

  // 重新載入用計數觸發（effect 內不直接呼叫會 setState 的函式）
  const [reloadKey, setReloadKey] = useState(0)
  const load = () => setReloadKey((k) => k + 1)
  useEffect(() => {
    let alive = true
    act({ action: 'listCodes' }).then((res) => { if (alive) setCodes(res?.codes ?? []) })
    return () => { alive = false }
  }, [act, reloadKey])

  const handleSave = async () => {
    const body = { action: 'updateCode', code: editing.code, maxUses: Number(editing.maxUses) }
    // 到期日沒改就不送（已過期的碼原本的日期在過去，送出去會被拒絕）
    const ms = editing.expire !== editing.origExpire ? dateToExpireMs(editing.expire) : null
    if (ms) body.expireAtMs = ms
    if (await act(body)) {
      setEditing(null)
      load()
    }
  }

  const handleDelete = async (code) => {
    if (!confirm(t('admin.deleteConfirm'))) return
    if (await act({ action: 'deleteCode', code })) load()
  }

  const handleCopy = async (code) => {
    if (await copyText(code)) {
      setCopiedCode(code)
      setTimeout(() => setCopiedCode((c) => (c === code ? null : c)), 1500)
    }
  }

  if (codes === null) return <div style={{ ...card, color: 'var(--cs-text-sub)', fontSize: 13 }}>{t('common.loading')}</div>
  if (codes.length === 0) return <div style={{ ...card, color: 'var(--cs-text-sub)', fontSize: 13 }}>{t('admin.empty')}</div>

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {codes.map((c) => {
        const status = codeStatus(c, now)
        const isEditing = editing?.code === c.code
        return (
          <div key={c.code} style={{ ...card, opacity: status === 'active' ? 1 : 0.6 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ fontFamily: 'monospace', fontSize: 15, letterSpacing: 1, color: 'var(--cs-text)' }}>{c.code}</div>
              <div style={{ display: 'flex' }}>
                <button onClick={() => handleCopy(c.code)} aria-label={t('admin.copy')} style={iconButton}>{copiedCode === c.code ? <Check size={16} /> : <Copy size={16} />}</button>
                <button onClick={() => setEditing(isEditing ? null : { code: c.code, expire: expireMsToDate(c.expireAtMs), origExpire: expireMsToDate(c.expireAtMs), maxUses: String(c.maxUses) })} aria-label={t('admin.edit')} style={iconButton}><Pencil size={16} /></button>
                <button onClick={() => handleDelete(c.code)} aria-label={t('common.delete')} style={{ ...iconButton, color: 'var(--cs-danger)' }}><Trash2 size={16} /></button>
              </div>
            </div>
            <div style={{ fontSize: 12, color: 'var(--cs-text-sub)', lineHeight: 1.7, marginTop: 4 }}>
              {t(`plan.role.${c.role}`)} · {t('admin.uses', { used: c.usedCount, max: c.maxUses })}
              {' · '}{status === 'active' ? t('admin.expires', { date: fmt.date(c.expireAtMs) }) : t(`admin.status.${status}`)}
              {c.note && <> · {c.note}</>}
            </div>
            {isEditing && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', marginTop: 10 }}>
                <div style={{ flex: 1 }}>
                  <div style={label}>{t('admin.expire')}</div>
                  <input type="date" value={editing.expire} onChange={(e) => setEditing({ ...editing, expire: e.target.value })} style={input} />
                </div>
                <div style={{ width: 90 }}>
                  <div style={label}>{t('admin.maxUses')}</div>
                  <input type="number" inputMode="numeric" min="1" max="1000" value={editing.maxUses} onChange={(e) => setEditing({ ...editing, maxUses: e.target.value })} style={input} />
                </div>
                <button onClick={handleSave} aria-label={t('common.save')} style={{ width: 40, height: 40, borderRadius: '50%', border: 'none', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', cursor: 'pointer', background: 'var(--cs-success)' }}><Check size={20} strokeWidth={3} /></button>
                <button onClick={() => setEditing(null)} aria-label={t('common.cancel')} style={{ ...iconButton, height: 40, alignItems: 'center' }}><X size={18} /></button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ---------- 使用者 ----------

const UsersTab = ({ act, t }) => {
  const [users, setUsers] = useState(null)

  const [reloadKey, setReloadKey] = useState(0)
  const load = () => setReloadKey((k) => k + 1)
  useEffect(() => {
    let alive = true
    act({ action: 'listPlans' }).then((res) => { if (alive) setUsers(res?.users ?? []) })
    return () => { alive = false }
  }, [act, reloadKey])

  const handleChange = async (u, role) => {
    if (role === u.role) return
    if (!confirm(t('admin.users.confirm', { name: u.name || t('admin.users.unnamed'), role: t(`plan.role.${role}`) }))) return
    if (await act({ action: 'setUserRole', uid: u.uid, role })) load()
  }

  if (users === null) return <div style={{ ...card, color: 'var(--cs-text-sub)', fontSize: 13 }}>{t('common.loading')}</div>
  if (users.length === 0) return <div style={{ ...card, color: 'var(--cs-text-sub)', fontSize: 13 }}>{t('admin.users.empty')}</div>

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {users.map((u) => (
        <div key={u.uid} style={{ ...card, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14, color: 'var(--cs-text)', wordBreak: 'break-word' }}>{u.name || t('admin.users.unnamed')}</div>
            <div style={{ fontSize: 11, color: 'var(--cs-text-sub)', fontFamily: 'monospace', wordBreak: 'break-all' }}>{u.uid}</div>
          </div>
          {u.role === 'admin' ? (
            <div style={{ fontSize: 13, color: 'var(--cs-text-sub)', flexShrink: 0 }}>{t('plan.role.admin')}</div>
          ) : (
            <select value={u.role} onChange={(e) => handleChange(u, e.target.value)} style={{ ...input, width: 'auto', flexShrink: 0 }}>
              {['vip', 'paid', 'free'].map((r) => <option key={r} value={r}>{t(`plan.role.${r}`)}</option>)}
            </select>
          )}
        </div>
      ))}
    </div>
  )
}

export default InviteAdminPage
