// 把產生好的檔案交給使用者：一般瀏覽器直接下載；LINE 內建瀏覽器無法下載 blob，改由雲端函式存檔並複製 5 分鐘有效的下載連結。
// 匯出 CSV 用（設定 → 帳號）。
import { useApp } from '../../context/AppContext'
import { useI18n } from '../../i18n/I18nProvider'
import { uploadLedgerCsv, canExportViaFunction } from '../../utils/ledgerApi'
import { alertDialog } from '../../utils/dialogs'

const useDeliverFile = (ledgerId: string) => {
  const { liffInstance } = useApp()
  const { t } = useI18n()
  return async ({ content, filename, mime }: { content: string; filename: string; mime: string; format?: string }) => {
    if (liffInstance?.isInClient?.() && canExportViaFunction()) {
      const url = await uploadLedgerCsv(ledgerId, content, filename)
      try {
        await navigator.clipboard.writeText(url)
        void alertDialog(t('group.exportLinkCopied'))
      } catch {
        window.prompt(t('group.exportLinkManual'), url)
      }
      return
    }
    const blobUrl = URL.createObjectURL(new Blob([content], { type: mime }))
    const a = document.createElement('a')
    a.href = blobUrl
    a.download = filename
    document.body.appendChild(a) // 部分瀏覽器要掛在頁面上才認 download 檔名
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000)
  }
}

export default useDeliverFile
