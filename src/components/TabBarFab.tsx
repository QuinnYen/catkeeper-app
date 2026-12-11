// 底部導覽列中間凸起的圓鈕（含下方文字），所有底部列共用。
// tone：'stamp'（橘，預設）／'success'（綠，確認類動作）。disabled：整顆半透明灰、不可點；busy：轉圈圈並暫停點擊。
// 放在 5 欄格線裡，要指定欄位時用 style 傳 gridColumn。
import { Loader2, type LucideIcon } from 'lucide-react'
import type { CSSProperties } from 'react'

const TONES = {
  stamp: { bg: 'var(--cs-rc-stamp)', fg: 'var(--cs-rc-stamp-text)', text: 'var(--cs-rc-stamp)' },
  success: { bg: 'var(--cs-success)', fg: 'var(--cs-on-brand)', text: 'var(--cs-success)' },
}

const TabBarFab = ({ Icon, label, onClick, tone = 'stamp', disabled = false, busy = false, strokeWidth = 2.4, style }: { Icon: LucideIcon; label: string; onClick?: () => void; tone?: keyof typeof TONES; disabled?: boolean; busy?: boolean; strokeWidth?: number; style?: CSSProperties }) => {
  const c = TONES[tone]
  const off = disabled || busy
  return (
    <button
      type="button"
      onClick={disabled ? undefined : onClick}
      disabled={busy}
      aria-label={label}
      aria-disabled={disabled || undefined}
      style={{ background: 'none', border: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, marginTop: -22, padding: '2px 0', cursor: off ? 'not-allowed' : 'pointer', opacity: disabled ? 0.55 : 1, transition: 'opacity 0.15s', WebkitTapHighlightColor: 'transparent', ...style }}
    >
      <span style={{ width: 48, height: 48, borderRadius: '50%', background: disabled ? 'var(--cs-text-mute)' : c.bg, display: 'grid', placeItems: 'center', boxShadow: '0 3px 10px rgba(0,0,0,0.25)', transition: 'background 0.15s' }}>
        {busy ? <Loader2 size={24} color={c.fg} className="cs-spin" /> : <Icon size={26} color={c.fg} strokeWidth={strokeWidth} />}
      </span>
      <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: 600, color: disabled ? 'var(--cs-text-mute)' : c.text }}>{label}</span>
    </button>
  )
}

export default TabBarFab
