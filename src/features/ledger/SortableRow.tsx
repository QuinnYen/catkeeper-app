// 類別設定與帳戶排序共用的拖曳列（dnd-kit）。
import type { ReactNode } from 'react'
import { useSortable } from '@dnd-kit/sortable'

// 可拖曳排序的一列：只有把手（handleProps）能拖，列本身照常可點。只允許上下移動
const SortableRow = ({ id, children }: { id: string; children: (args: { handleRef: (el: HTMLElement | null) => void; handleProps: Record<string, unknown> }) => ReactNode }) => {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id })
  return (
    <div
      ref={setNodeRef}
      style={{
        borderTop: '0.5px solid var(--cs-border)',
        transform: transform ? `translate3d(0, ${Math.round(transform.y)}px, 0)` : undefined,
        transition,
        position: 'relative',
        zIndex: isDragging ? 10 : 'auto',
        background: isDragging ? 'var(--cs-card)' : undefined,
        boxShadow: isDragging ? '0 4px 14px rgba(0,0,0,0.25)' : undefined,
      }}
    >
      {children({ handleRef: setActivatorNodeRef, handleProps: { ...attributes, ...listeners } })}
    </div>
  )
}

export default SortableRow
