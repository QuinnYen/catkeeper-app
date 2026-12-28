// Modal 的實際畫面（Radix Dialog，體積較大）。由 Modal.tsx 在第一次要顯示彈窗時才下載，不佔首次載入。
import { Dialog as DialogPrimitive } from 'radix-ui'
import BackClose from './BackClose'
import { MODAL_ESC_FLAG } from '../hooks/useBackClose'
import type { ModalProps } from './Modal'

const ModalView = ({ onClose, label, style, busy = false, zIndex = 200, autoFocusFirst = false, backClose = true, contentRef, children }: ModalProps) => (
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

export default ModalView
