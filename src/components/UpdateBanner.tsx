// 有新版本時的提示：App 回到前景或每隔一段時間檢查一次（見 utils/versionCheck.ts）。
// 不自動重新載入（可能正在填資料），由使用者按「立即更新」才重新載入；提示沒有「稍後」，會一直顯示到更新為止。
import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../i18n/I18nProvider'
import { currentEntryScript, findNewVersion, fetchLatestBuild, isSameBuild } from '../utils/versionCheck'
import { BUILD_COMMIT } from '../utils/buildInfo'
import { onWaitingWorker, checkForWorkerUpdate, applyUpdate, prepareUpdateInBackground } from '../utils/swRegister'

const MIN_GAP_MS = 5 * 60 * 1000 // 回到前景的檢查最少間隔
const POLL_MS = 30 * 60 * 1000 // 一直在前景時的定期檢查

const UpdateBanner = () => {
  const { t } = useI18n()
  const [latest, setLatest] = useState<string | null>(null)
  const [latestCommit, setLatestCommit] = useState<string | null>(null)
  const [updating, setUpdating] = useState(false)
  const lastCheck = useRef(0)
  const waiting = useRef<ServiceWorker | null>(null) // 離線外殼版：新版已裝好、等使用者按更新

  useEffect(() => {
    if (!currentEntryScript()) return undefined // 開發模式
    const off = onWaitingWorker((w) => {
      waiting.current = w
      // 先讀線上最新版的提交代碼：和目前跑的是同一個提交就不提示（避免「目前 a → 最新 a」還跳更新）；讀不到就照常提示
      fetchLatestBuild().then((b) => {
        if (isSameBuild(BUILD_COMMIT, b?.commit)) return
        setLatest('worker') // 一律只顯示提示，由使用者按「立即更新」才 reload（不自動重新載入，避免開啟後畫面閃爍）
        if (b?.commit) setLatestCommit(b.commit)
      })
    })
    // 退到背景時先讓新版接手（不重新載入）：離線外殼是由「接手中的版本」提供，不接手的話離線重開還是舊版
    const onHide = () => { if (document.visibilityState === 'hidden') prepareUpdateInBackground(waiting.current) }
    document.addEventListener('visibilitychange', onHide)
    return () => { off(); document.removeEventListener('visibilitychange', onHide) }
  }, [])

  useEffect(() => {
    const current = currentEntryScript()
    if (!current) return undefined // 開發模式
    lastCheck.current = Date.now() // 剛載入的就是最新的，不用立刻檢查
    const check = async () => {
      lastCheck.current = Date.now()
      checkForWorkerUpdate() // 離線外殼版：請瀏覽器檢查新版 sw-app.js（沒有註冊就什麼都不做）
      const found = await findNewVersion(current)
      if (found && !isSameBuild(BUILD_COMMIT, found.commit)) { setLatest(found.entry); if (found.commit) setLatestCommit(found.commit) }
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastCheck.current >= MIN_GAP_MS) check()
    }
    document.addEventListener('visibilitychange', onVisible)
    const timer = setInterval(() => { if (document.visibilityState === 'visible') check() }, POLL_MS)
    return () => { document.removeEventListener('visibilitychange', onVisible); clearInterval(timer) }
  }, [])

  if (!latest) return null
  return (
    <div
      role="status"
      style={{ position: 'fixed', left: 'calc(var(--sidenav-w, 0px) + 16px)', right: 16, bottom: 'calc(var(--tabbar-h) + 16px + env(safe-area-inset-bottom, 0px))', zIndex: 400, margin: '0 auto', maxWidth: 360, background: 'var(--cs-rc-ink)', color: 'var(--cs-rc-bg)', borderRadius: 8, padding: '10px 12px 10px 14px', fontSize: 13, display: 'flex', alignItems: 'center', gap: 10, boxShadow: '0 4px 16px rgba(0,0,0,0.25)' }}
    >
      <span style={{ flex: 1, lineHeight: 1.4 }}>
        {t('update.available')}
        {BUILD_COMMIT && <span style={{ display: 'block', fontSize: 11, opacity: 0.7, fontVariantNumeric: 'tabular-nums' }}>{latestCommit ? t('update.versionLine', { current: BUILD_COMMIT, latest: latestCommit }) : t('update.versionCurrent', { current: BUILD_COMMIT })}</span>}
      </span>
      <button disabled={updating} onClick={() => { setUpdating(true); applyUpdate(waiting.current) }} style={{ opacity: updating ? 0.6 : 1, background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', border: 'none', borderRadius: 6, padding: '6px 12px', fontSize: 13, fontWeight: 600, cursor: updating ? 'default' : 'pointer' }}>{t(updating ? 'update.updating' : 'update.reload')}</button>
    </div>
  )
}

export default UpdateBanner
