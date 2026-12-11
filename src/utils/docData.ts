import type { DocOrData } from '../types/group.ts'

// Firestore 文件快照（有 data()）或一般物件，統一取出資料
export const docData = <T>(d: DocOrData<T>): T =>
  typeof (d as { data?: unknown }).data === 'function' ? (d as { data(): T }).data() : (d as T)
