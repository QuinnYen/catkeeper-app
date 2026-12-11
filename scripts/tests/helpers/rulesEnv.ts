// rules 測試用：@firebase/rules-unit-testing 的 context.firestore() 型別是舊版（compat）Firestore，
// 但測試都用新版（modular）的 doc／setDoc／getDoc，兩者執行期是同一個物件。這裡把型別換成 modular，不必在每個呼叫處轉型。
import type { Firestore } from 'firebase/firestore'
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing'

export interface ModularContext { firestore(): Firestore }
export type ModularEnv = Omit<RulesTestEnvironment, 'authenticatedContext' | 'unauthenticatedContext' | 'withSecurityRulesDisabled'> & {
  authenticatedContext(uid: string, claims?: Record<string, unknown>): ModularContext
  unauthenticatedContext(): ModularContext
  withSecurityRulesDisabled(callback: (ctx: ModularContext) => Promise<void>): Promise<void>
}
export const asModular = (env: RulesTestEnvironment) => env as unknown as ModularEnv
