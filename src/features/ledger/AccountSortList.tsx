// 帳戶頁按「排序」後的清單：拖右邊的把手調整順序，放開就寫入（order 欄位）。只排使用中的帳戶。
// dnd-kit 體積不小，由 AccountsPanel 按需載入。
import { Menu } from 'lucide-react'
import { DndContext, MouseSensor, TouchSensor, KeyboardSensor, useSensor, useSensors, closestCenter, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, verticalListSortingStrategy, sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { useI18n } from '../../i18n/I18nProvider'
import { useLedger } from './LedgerContext'
import { saveAccountOrder } from './data'
import SortableRow from './SortableRow'
import LedgerIcon from './LedgerIcon'
import { accountIconKey } from './iconKeys'
import type { Account } from '../../types/ledger'
import { Card } from '@/components/ui/card'
import { IconButton } from '@/components/ui/icon-button'

const AccountSortList = ({ accounts }: { accounts: Account[] }) => {
  const { uid, ledger, showToast } = useLedger()
  const { t } = useI18n()
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const ids = accounts.map((a) => a.id)

  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    try {
      await saveAccountOrder(uid, ledger.id, arrayMove(ids, ids.indexOf(active.id as string), ids.indexOf(over.id as string)))
    } catch (e) {
      console.error('Failed to reorder accounts', e)
      showToast(t('ledger.edit.failed'))
    }
  }

  return (
    <Card className="block flex-row gap-0 py-0" style={{ overflow: 'hidden' }}>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          {accounts.map((a) => (
            <SortableRow key={a.id} id={a.id}>
              {({ handleRef, handleProps }) => (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 8px 12px 14px', color: 'var(--cs-text)' }}>
                  <span aria-hidden="true" style={{ width: 34, height: 34, borderRadius: '50%', display: 'grid', placeItems: 'center', flexShrink: 0, background: 'var(--cs-soft)', color: 'var(--cs-text-sub)' }}><LedgerIcon name={accountIconKey(a)} size={18} /></span>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</span>
                  <IconButton ref={handleRef} {...handleProps} aria-label={t('ledger.account.drag', { name: a.name })} className="cursor-grab touch-none"><Menu size={18} /></IconButton>
                </div>
              )}
            </SortableRow>
          ))}
        </SortableContext>
      </DndContext>
    </Card>
  )
}

export default AccountSortList
