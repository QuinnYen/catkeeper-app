// 設定的「類別」內頁：支出類別與收入類別（每個帳本各一份），用「支出／收入」切換。新增、改名、選圖示、拖曳排序（每列最右邊的把手，
// 用 dnd-kit，和付款方式頁同一套；把手聚焦後按空白鍵、方向鍵也能排）、刪除。
// 刪除的類別，舊帳目顯示為「其他」；每種至少保留一個。沒有編輯過的帳本用預設清單，第一次編輯才寫入。
import { useState, type CSSProperties, type ReactNode } from 'react'
import { Menu, Pencil, Trash2, Check } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { useLedger } from './LedgerContext'
import { applyCategoryChange } from './data'
import { CATEGORY_NAME_MAX } from './categories'
import { categoryIconKey, DEFAULT_ICON } from './iconKeys'
import IconPicker from './IconPicker'
import type { DragEndEvent } from '@dnd-kit/core'
import type { CategoryDoc } from '../../types/ledger'
import type { CategoryChange } from './categories'
import { DndContext, MouseSensor, TouchSensor, KeyboardSensor, useSensor, useSensors, closestCenter } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy, sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { confirmDialog } from '../../utils/dialogs'

const iconBtn = (disabled: boolean): CSSProperties => ({ background: 'none', border: 'none', padding: 6, display: 'flex', color: 'var(--cs-text-sub)', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.3 : 1 })
const inputStyle: CSSProperties = { flex: 1, minWidth: 0, border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '8px 10px', fontSize: 14, color: 'var(--cs-text)', background: 'var(--cs-bg)', outline: 'none' }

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

const Section = ({ kind }: { kind: CategoryDoc['kind'] }) => {
  const { uid, ledger, categories, categoryDocs, catName, showToast } = useLedger()
  const { t } = useI18n()
  const list = categories[kind]
  const [editing, setEditing] = useState<{ key: string; name: string } | null>(null) // { key, name }
  const [newName, setNewName] = useState('')
  const [newIcon, setNewIcon] = useState<string | null>(null) // 新增類別選的圖示；null 是用預設（通用圖示）
  const [busy, setBusy] = useState(false)

  const run = async (change: { type: string; [k: string]: unknown }) => {
    setBusy(true)
    try {
      const r = await applyCategoryChange(uid, ledger.id, categoryDocs, { ...change, kind } as CategoryChange, catName)
      if ('error' in r) showToast(t(`ledger.cat.err.${r.error}`, { max: CATEGORY_NAME_MAX }))
      return !('error' in r)
    } catch (e) {
      console.error('Failed to change category', e)
      showToast(t('ledger.edit.failed'))
      return false
    } finally {
      setBusy(false)
    }
  }

  const add = async () => { if (await run({ type: 'add', name: newName, icon: newIcon })) { setNewName(''); setNewIcon(null) } }
  const pickIcon = (key: string, icon: string) => run({ type: 'icon', key, icon })
  const rename = async () => { if (await run({ type: 'rename', key: editing!.key, name: editing!.name })) setEditing(null) }
  const remove = async (c: { key: string }) => {
    if (await confirmDialog(t('ledger.cat.deleteConfirm', { name: catName(kind, c.key) }), { danger: true })) run({ type: 'delete', key: c.key })
  }

  // 滑鼠移動一小段就開始拖；觸控只有把手（touch-action: none）能拖，不影響捲動
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    run({ type: 'reorder', key: active.id as string, to: list.findIndex((c) => c.key === over.id) })
  }

  return (
    <div style={{ background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: '12px 14px' }}>
      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--cs-text)', marginBottom: 6 }}>{t(kind === 'income' ? 'ledger.cat.income' : 'ledger.cat.expense')}</div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={list.map((c) => c.key)} strategy={verticalListSortingStrategy}>
      {list.map((c) => (
        <SortableRow key={c.key} id={c.key}>
        {({ handleRef, handleProps }) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 2, minHeight: 44 }}>
          <span style={{ marginRight: 8, display: 'flex' }}><IconPicker value={categoryIconKey(categories, kind, c.key)} onChange={(icon) => pickIcon(c.key, icon)} disabled={busy} /></span>
          {editing?.key === c.key ? (
            <>
              <input
                value={editing.name} onChange={(e) => setEditing({ ...editing!, name: e.target.value })} maxLength={CATEGORY_NAME_MAX} autoFocus
                aria-label={t('ledger.cat.name')} style={inputStyle}
                onKeyDown={(e) => { if (e.key === 'Enter') rename() }}
              />
              <button onClick={rename} disabled={busy} aria-label={t('common.save')} style={iconBtn(busy)}><Check size={18} /></button>
            </>
          ) : (
            <>
              <span style={{ flex: 1, minWidth: 0, fontSize: 14, color: 'var(--cs-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{catName(kind, c.key)}</span>
              <button onClick={() => setEditing({ key: c.key, name: catName(kind, c.key) })} disabled={busy} aria-label={t('ledger.cat.rename', { name: catName(kind, c.key) })} style={iconBtn(busy)}><Pencil size={16} /></button>
              <button onClick={() => remove(c)} disabled={busy || list.length <= 1} aria-label={t('ledger.cat.delete', { name: catName(kind, c.key) })} style={{ ...iconBtn(busy || list.length <= 1), color: 'var(--cs-danger)' }}><Trash2 size={16} /></button>
              {/* 排序把手：和垃圾桶隔開一個圖示以上的寬度，才不會拖的時候誤按到刪除 */}
              <button
                ref={handleRef} {...handleProps} disabled={busy} aria-label={t('ledger.cat.drag', { name: catName(kind, c.key) })}
                style={{ ...iconBtn(busy), marginLeft: 24, cursor: busy ? 'not-allowed' : 'grab', touchAction: 'none' }}
              ><Menu size={18} /></button>
            </>
          )}
        </div>
        )}
        </SortableRow>
      ))}
      </SortableContext>
      </DndContext>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, borderTop: '0.5px solid var(--cs-border)', paddingTop: 10, marginTop: 2 }}>
        <IconPicker value={newIcon ?? DEFAULT_ICON} onChange={setNewIcon} disabled={busy} />
        <input
          value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={CATEGORY_NAME_MAX} placeholder={t('ledger.cat.newPlaceholder')}
          aria-label={t(kind === 'income' ? 'ledger.cat.newIncome' : 'ledger.cat.newExpense')} style={inputStyle}
          onKeyDown={(e) => { if (e.key === 'Enter') add() }}
        />
        <button onClick={add} disabled={busy || !newName.trim()} style={{ padding: '8px 14px', borderRadius: 6, border: '1px solid var(--cs-border)', background: 'transparent', color: 'var(--cs-text)', fontSize: 14, cursor: busy || !newName.trim() ? 'not-allowed' : 'pointer', opacity: !newName.trim() ? 0.5 : 1 }}>
          {t('ledger.cat.add')}
        </button>
      </div>
    </div>
  )
}

const LedgerCategorySettings = () => {
  const { t } = useI18n()
  const [kind, setKind] = useState<CategoryDoc['kind']>('expense')
  return (
    <>
      <div role="tablist" style={{ display: 'flex', background: 'var(--cs-card)', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: 3, gap: 3 }}>
        {(['expense', 'income'] as const).map((k) => (
          <button
            key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)}
            style={{ flex: 1, padding: '8px 0', borderRadius: 4, border: 'none', fontSize: 14, fontWeight: kind === k ? 600 : 400, cursor: 'pointer', background: kind === k ? 'var(--cs-rc-stamp)' : 'transparent', color: kind === k ? 'var(--cs-rc-stamp-text)' : 'var(--cs-text-sub)' }}
          >
            {t(`kind.${k}`)}
          </button>
        ))}
      </div>
      <div style={{ fontSize: 11.5, color: 'var(--cs-text-mute)', lineHeight: 1.7 }}>{t('ledger.cat.hint')}</div>
      <Section key={kind} kind={kind} />
    </>
  )
}

export default LedgerCategorySettings
