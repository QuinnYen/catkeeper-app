// 必填欄位標題旁邊的紅色星號（純視覺提示；輸入欄本身用 aria-required 告知輔助工具）
const RequiredMark = () => <span aria-hidden="true" style={{ color: 'var(--cs-danger)', marginLeft: 3 }}>*</span>

export default RequiredMark
