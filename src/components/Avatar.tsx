import { useState } from 'react'
import type { CSSProperties, ImgHTMLAttributes } from 'react'

const getInitial = (name: string | null | undefined) => {
  if (!name) return '?'
  const trimmed = name.trim()
  if (!trimmed) return '?'
  return Array.from(trimmed)[0].toUpperCase()
}

interface AvatarProps extends Omit<ImgHTMLAttributes<HTMLElement>, 'src' | 'style'> {
  src?: string | null
  name?: string | null
  size?: number
  style?: CSSProperties
}

const Avatar = ({ src, name, size = 38, style, ...rest }: AvatarProps) => {
  const [failed, setFailed] = useState(false)
  const showFallback = !src || failed

  const baseStyle: CSSProperties = {
    width: size,
    height: size,
    borderRadius: '50%',
    objectFit: 'cover',
    background: 'var(--cs-avatar-bg)',
    flexShrink: 0,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: '#fff',
    fontWeight: 600,
    fontSize: Math.max(12, size * 0.42),
    overflow: 'hidden',
    ...style,
  }

  if (showFallback) {
    return (
      <div style={baseStyle} aria-label={name || 'avatar'} {...rest}>
        {getInitial(name)}
      </div>
    )
  }

  return (
    <img
      src={src}
      alt={name || 'avatar'}
      referrerPolicy="no-referrer"
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      style={baseStyle}
      {...rest}
    />
  )
}

export default Avatar
