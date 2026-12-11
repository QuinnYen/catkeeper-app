// 短暫提示（toast）的外觀：固定在畫面底部、底部導覽列上方（位置同 UpdateBanner、BackGuard 的提示），不擋操作。訊息為空時不顯示。
// 狀態與計時見 hooks/useToast.ts。
const Toast = ({ message }: { message: string }) => {
  if (!message) return null
  return (
    <div role="status" style={{ position: 'fixed', left: 'calc(var(--sidenav-w, 0px) + 16px)', right: 16, bottom: 'calc(var(--tabbar-h) + 16px + env(safe-area-inset-bottom, 0px))', zIndex: 300, margin: '0 auto', maxWidth: 360, background: 'var(--cs-text)', color: 'var(--cs-bg)', borderRadius: 6, padding: '10px 14px', fontSize: 13, lineHeight: 1.5, textAlign: 'center', boxShadow: '0 4px 16px rgba(0,0,0,0.25)' }}>
      {message}
    </div>
  )
}

export default Toast
