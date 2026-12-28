import { useEffect, useState } from 'react'
import { useApp, fetchGuestList, MAX_GUEST_NAMES } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import type { TFn } from '../types/i18n.ts'
import { confirmDialog } from '../utils/dialogs'
import { Input } from '@/components/ui/input'

const errorText = (t: TFn): Record<string, string> => ({
  guest_limit: t('guest.limit', { max: MAX_GUEST_NAMES }),
  name_taken: t('guest.nameTaken'),
  group_full: t('guest.groupFull'),
  invalid_name: t('guest.invalidName'),
  rate_limited: t('guest.rateLimited'),
})

/**
 * 邀請連結的訪客入口：輸入自己的名字加入，或點選之前用過的訪客名字（名字不鎖定，換裝置再點一次即可）。
 * guests 不傳時自行向 guestLogin 取得（未登入時讀不到群組文件）。
 */
interface GuestEntry { id: string; name: string }

const GuestJoin = ({ groupId, guests: guestsProp }: { groupId: string; guests?: GuestEntry[] }) => {
  const { loginAsGuest, joinAsGuest } = useApp()
  const { t } = useI18n()
  const [fetchedGuests, setFetchedGuests] = useState<GuestEntry[] | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const guests = guestsProp ?? fetchedGuests ?? []

  useEffect(() => {
    if (guestsProp) return
    fetchGuestList(groupId)
      .then(data => setFetchedGuests(data.guests))
      .catch(e => console.error('Failed to fetch guest names', e))
  }, [groupId, guestsProp])

  const run = async (key: string, action: () => Promise<unknown>) => {
    if (busy) return
    setBusy(key)
    setError('')
    try {
      await action()
    } catch (e) {
      console.error(e)
      setError(errorText(t)[(e as Error).message] || t('guest.failed'))
      setBusy(null)
    }
  }

  const submitName = () => name.trim() && run('new', () => joinAsGuest(groupId, name))

  return (
    <div style={{ width: '100%', maxWidth: 320, background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14, boxSizing: 'border-box' }}>
      <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 10 }}>{t('guest.title')}</div>

      {guests.length > 0 && (
        <>
          <div style={{ fontSize: 12, color: 'var(--cs-text-mute)', marginBottom: 8 }}>{t('guest.usedBefore')}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            {guests.map((g: GuestEntry) => (
              <button
                key={g.id}
                onClick={async () => { if (await confirmDialog(t('guest.confirmContinue', { name: g.name }))) run(g.id, () => loginAsGuest(groupId, g.id)) }}
                disabled={!!busy}
                style={{ padding: '7px 14px', borderRadius: 6, border: '0.5px solid var(--cs-border)', background: busy === g.id ? 'var(--cs-rc-stamp)' : 'var(--cs-soft)', color: busy === g.id ? '#fff' : 'var(--cs-text)', fontSize: 14, cursor: busy ? 'not-allowed' : 'pointer' }}
              >
                {g.name}
              </button>
            ))}
          </div>
        </>
      )}

      <div style={{ display: 'flex', gap: 8 }}>
        <Input style={{ flex: 1, minWidth: 0, border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '10px 12px', fontSize: 14, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)' }}
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && submitName()}
          maxLength={20}
          aria-required="true"
          placeholder={guests.length > 0 ? t('guest.newPlaceholder') : t('guest.namePlaceholder')}
        />
        <button
          onClick={submitName}
          disabled={!!busy || !name.trim()}
          style={{ padding: '10px 16px', borderRadius: 6, border: 'none', fontSize: 14, fontWeight: 500, flexShrink: 0, color: 'var(--cs-rc-stamp-text)', background: busy || !name.trim() ? 'var(--cs-line-soft)' : 'var(--cs-rc-stamp)', cursor: busy || !name.trim() ? 'not-allowed' : 'pointer' }}
        >
          {busy === 'new' ? t('guest.joining') : t('guest.join')}
        </button>
      </div>

      {error && <div style={{ fontSize: 13, color: 'var(--cs-danger)', marginTop: 8 }}>{error}</div>}
      <div style={{ fontSize: 11, color: 'var(--cs-text-mute)', lineHeight: 1.5, marginTop: 10 }}>
        {t('guest.note1')}<br />
        {t('guest.note2', { max: MAX_GUEST_NAMES })}
      </div>
    </div>
  )
}

export default GuestJoin
