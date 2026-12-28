// 全站共用的彈窗外殼（shadcn/ui 的 Dialog＝Radix 為底）：遮罩、焦點困住與歸還、Esc、點遮罩關閉。
// 呼叫端只要在「要顯示時才掛載」的位置放 <Modal onClose label style>…</Modal>，內容與樣式（style 是內容框的 inline style，
// 要自己給 position: fixed 與位置）維持原本寫法。
// 手機返回鍵與 Esc 都由內建的 BackClose 處理（見 hooks/useBackClose.ts：多層彈出頁由內往外一層一層關）；Radix 自己的 Esc 在這裡關掉，避免和上面的層級打架。
// backClose=false（確認框）：Esc 交給 Radix，確認框一定在最上層。
// backClose=false：不接手機返回鍵（確認框用：關掉後常接著換頁，多墊的一筆瀏覽記錄會變成殘留）。
// busy：處理中不讓點遮罩關掉（Esc、返回鍵仍會關，與以前一致）。
// 開啟時不自動把焦點移到第一個輸入框（手機會彈出鍵盤），改放在內容框本身，焦點仍被困在彈窗內。
import type { CSSProperties, ReactNode, Ref } from 'react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import BackClose from './BackClose'
import { MODAL_ESC_FLAG } from '../hooks/useBackClose'

interface ModalProps {
  onClose: () => void
  label: string
  style?: CSSProperties
  busy?: boolean
  zIndex?: number
  autoFocusFirst?: boolean
  backClose?: boolean
  contentRef?: Ref<HTMLDivElement>
  children: ReactNode
}

const Modal = ({ onClose, label, style, busy = false, zIndex = 200, autoFocusFirst = false, backClose = true, contentRef, children }: ModalProps) => (
  <DialogPrimitive.Root open onOpenChange={(open) => { if (!open && !busy) onClose() }}>
    {backClose && <BackClose onClose={onClose} />}
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay style={{ position: 'fixed', inset: 0, zIndex, background: 'var(--cs-overlay)' }} />
      <DialogPrimitive.Content
        ref={contentRef}
        onEscapeKeyDown={backClose ? (e) => { e.preventDefault(); (e as unknown as Record<string, unknown>)[MODAL_ESC_FLAG] = true } : undefined}
        aria-describedby={undefined}
        onOpenAutoFocus={autoFocusFirst ? undefined : (e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus() }}
        style={{ zIndex: zIndex + 1, outline: 'none', ...style }}
      >
        <DialogPrimitive.Title className="sr-only">{label}</DialogPrimitive.Title>
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>
)

export default Modal

// 常用內容框樣式：底部抽屜（寬 480 置中）與置中卡片
export const sheetStyle: CSSProperties = {
  position: 'fixed', left: 0, right: 0, bottom: 0, margin: '0 auto', maxWidth: 480,
  maxHeight: '92vh', overflowY: 'auto', background: 'var(--cs-bg)', borderRadius: '16px 16px 0 0',
  padding: '14px 16px calc(env(safe-area-inset-bottom, 0px) + 16px)', boxShadow: '0 -6px 24px rgba(0,0,0,0.3)',
  display: 'flex', flexDirection: 'column', gap: 12,
}
export const centerStyle = (maxWidth: number): CSSProperties => ({
  position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
  width: 'calc(100% - 32px)', maxWidth, boxSizing: 'border-box',
})
