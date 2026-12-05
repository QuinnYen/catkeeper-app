// 短暫提示（toast）的外觀：固定在畫面頂部（避開手機瀏海），不擋操作。訊息為空時不顯示。
// 狀態與計時見 hooks/useToast.js。
const Toast = ({ message }) => {
  if (!message) return null
  return (
    <div role="status" style={{ position: 'fixed', left: 16, right: 16, top: 'calc(env(safe-area-inset-top, 0px) + 72px)', zIndex: 300, margin: '0 auto', maxWidth: 360, background: 'var(--cs-text)', color: 'var(--cs-bg)', borderRadius: 6, padding: '10px 14px', fontSize: 13, lineHeight: 1.5, textAlign: 'center' }}>
      {message}
    </div>
  )
}

export default Toast
