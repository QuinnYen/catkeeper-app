// 群組固定項目：開啟群組時補入漏掉的帳目（Firestore 讀寫；計畫與欄位組裝在 groupRecurring.js）。
// 每個區塊（最多 200 筆）在同一個交易裡：確認規則的 generatedThrough 還是計畫時的值（別人已補過就放棄）、
// 寫入帳目（id 固定）、用 increment 更新群組彙總、推進 generatedThrough。兩人同時開啟、重複開啟都不會重複入帳。
import { collection, doc, getDocs, runTransaction, increment, serverTimestamp, Timestamp } from 'firebase/firestore'
import { planGroupRecurring, buildRecurringEntry } from './groupRecurring.ts'
import { mergeDeltas, toIncrements } from './groupWrites.ts'
import { buildHomeRef } from './expenseHelpers.ts'
import type { Firestore } from 'firebase/firestore'
import type { Group } from '../types/group.ts'
import type { GroupRecurringRule } from '../types/recurring.ts'

export const loadGroupRules = async (db: Firestore, groupId: string): Promise<GroupRecurringRule[]> => {
  const snap = await getDocs(collection(db, 'groups', groupId, 'recurring'))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as GroupRecurringRule)
}

/**
 * 補入固定項目。回傳 { added, capped, skipped }：skipped 是因為取不到匯率而這次沒補的規則數（下次再試）。
 * 外幣規則在這次補入取一次最新匯率（舊日期也用這個匯率，沒有歷史匯率來源），凍結在帳目上；取不到就整條規則不補，不寫入錯誤金額。
 * 中途失敗（網路、權限）會丟出錯誤，已寫完的區塊不會重做，下次從 generatedThrough 繼續。
 */
export const runGroupRecurring = async ({ db, groupId, group, rules, today, fetchRate }: {
  db: Firestore
  groupId: string
  group: Pick<Group, 'members' | 'baseCurrency' | 'homeCurrency'>
  rules: GroupRecurringRule[]
  today: string
  fetchRate: (from: string, to: string) => Promise<number>
}) => {
  const members = group.members || []
  const baseCurrency = group.baseCurrency || 'TWD'
  const rulesById = new Map(rules.map((r) => [r.id, r]))
  const { chunks, capped } = planGroupRecurring({ rules, today })

  const rates = new Map<string, { rate: number; homeRef: { homeCurrency?: string; homeRate?: number } } | null>() // currency → { rate, homeRef } | null（取不到）
  const rateFor = async (currency: string) => {
    if (!rates.has(currency)) {
      try {
        const rate = currency === baseCurrency ? 1 : await fetchRate(currency, baseCurrency)
        if (!(rate > 0)) throw new Error('bad rate')
        const homeRef = await buildHomeRef({ homeCurrency: group.homeCurrency, baseCurrency, currency, fetchRate })
        rates.set(currency, { rate, homeRef })
      } catch {
        rates.set(currency, null)
      }
    }
    return rates.get(currency)
  }

  let added = 0
  const stopped = new Set<string>() // 已被別處補過，或取不到匯率的規則，後面的區塊不用做了
  const skippedRules = new Set<string>()
  for (const chunk of chunks) {
    if (stopped.has(chunk.ruleId)) continue
    const rule = rulesById.get(chunk.ruleId)!
    const fx = await rateFor(rule.currency)
    if (!fx) { stopped.add(chunk.ruleId); skippedRules.add(chunk.ruleId); continue }
    const entries = chunk.dates.map((scheduled) => buildRecurringEntry({ rule, scheduled, members, baseCurrency, rate: fx.rate, homeRef: fx.homeRef }))
    const ruleRef = doc(db, 'groups', groupId, 'recurring', chunk.ruleId)
    const done = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ruleRef)
      if (!snap.exists() || (snap.data().generatedThrough ?? null) !== chunk.expectedThrough) return false
      for (const e of entries) {
        tx.set(doc(db, 'groups', groupId, e.kind === 'income' ? 'incomes' : 'expenses', e.id), {
          ...e.data,
          createdAt: Timestamp.fromDate(e.createdAtDate),
          addedAt: serverTimestamp(),
        })
      }
      tx.update(doc(db, 'groups', groupId), toIncrements(mergeDeltas(entries.map((e) => e.deltas)), increment))
      tx.update(ruleRef, { generatedThrough: chunk.newThrough })
      return true
    })
    if (done) added += entries.length
    else stopped.add(chunk.ruleId)
  }
  return { added, capped, skipped: skippedRules.size }
}
