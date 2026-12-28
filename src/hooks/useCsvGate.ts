import { useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import usePlan from './usePlan'
import { canExportCsv } from '../utils/planAccess'
import { ROUTES } from '../routes'
import { confirmDialog, alertDialog } from '../utils/dialogs'

// 匯出 CSV 是付費功能（paid 以上）。回傳一個函式：可以匯出就回傳 true；不行就詢問是否前往贊助頁（訪客沒有帳號可升級，只提示）並回傳 false。
// 前端只負責提示，LINE 內建瀏覽器走的雲端函式 exportCsv 另外在伺服器端擋。
const useCsvGate = () => {
  const { user } = useApp()
  const { t } = useI18n()
  const navigate = useNavigate()
  const role = usePlan(user?.uid, !!user && !user.guest)
  return async () => {
    if (canExportCsv(role)) return true
    if (user?.guest) await alertDialog(t('support.csvGuest'))
    else if (await confirmDialog(t('support.csvOnly'))) navigate(ROUTES.support)
    return false
  }
}

export default useCsvGate
