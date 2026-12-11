// /auth/callback — LINE OAuth 登入回呼頁：用網址上的 code 與 state 完成登入，成功後導回原本要去的站內頁面。
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import GroupIcon from '../components/GroupIcon'
import { mergeErrorKey, savePreview } from '../utils/mergeUi'
import { ROUTES } from '../routes'
import type { MergePreview } from '../types/merge'

const AuthCallbackPage = () => {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { completeOAuthCallback } = useApp()
  const { t } = useI18n()
  const [exchangeError, setError] = useState<string | null>(null)
  const ranRef = useRef(false)

  const code = params.get('code')
  const state = params.get('state')
  const oauthError = params.get('error')
  const paramError = oauthError
    ? t('auth.failed', { error: oauthError })
    : (!code || !state) ? t('auth.missingParams') : null
  const error = paramError || exchangeError

  useEffect(() => {
    // 使用者按了拒絕（有 error 參數）不處理；缺少 code 或 state 時也試一次，因為登入後按返回鍵退回來的話，已有登入就直接回首頁
    if (ranRef.current || oauthError) return
    ranRef.current = true

    completeOAuthCallback({ code: code as string, state: state as string })
      .then((r) => {
        // 在設定頁綁定 LINE 回來：對方是有資料的帳號就到合併確認頁，否則回設定頁
        if ('purpose' in r && r.purpose === 'bind') {
          const bound = r.result as MergePreview & { status: string }
          if (bound.status === 'merge_required') {
            savePreview(window.localStorage, bound, 'line')
            navigate(ROUTES.merge, { replace: true })
          } else {
            navigate(`/settings?bound=${bound.status === 'bound' ? '1' : 'already'}`, { replace: true })
          }
          return
        }
        const redirect = localStorage.getItem('catsplit_redirect')
        localStorage.removeItem('catsplit_redirect')
        // 只接受站內路徑，避免被塞入奇怪的值
        navigate(redirect?.startsWith('/') && !redirect.startsWith('//') ? redirect : '/', { replace: true })
      })
      .catch((e) => {
        console.error(e)
        // 綁定時雲端函式的錯誤（例如驗證逾時）有對應的說明；其他維持原本的訊息
        setError(e?.code ? t(mergeErrorKey(e.code)) : t('auth.processFailed', { message: e.message }))
      })
  }, [code, state, oauthError, completeOAuthCallback, navigate, t])

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(160deg, var(--cs-bg) 0%, var(--cs-soft-2) 100%)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div style={{ marginBottom: 16 }}>
        <GroupIcon icon="paw" color="orange" size={72} />
      </div>
      {error ? (
        <>
          <div style={{ fontSize: 16, color: 'var(--cs-danger)', marginBottom: 24, textAlign: 'center' }}>{error}</div>
          <button
            onClick={() => navigate('/', { replace: true })}
            style={{ background: 'var(--cs-card)', color: 'var(--cs-text)', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '10px 24px', fontSize: 14, cursor: 'pointer' }}
          >
            {t('group.backHome')}
          </button>
        </>
      ) : (
        <div style={{ fontSize: 14, color: 'var(--cs-text-sub)' }}>{t('auth.signingIn')}</div>
      )}
    </div>
  )
}

export default AuthCallbackPage
