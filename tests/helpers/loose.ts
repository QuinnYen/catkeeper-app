// 測試用：把「成功／失敗」這類聯合型別的回傳值，轉成可以直接讀任一成員屬性的型別。
// 沒有的屬性讀到 undefined（跟執行期行為一致），不用在每個斷言前先收斂型別。執行期是原值，不做任何事。
type AllKeys<T> = T extends unknown ? keyof T : never
export type Loose<T, U = T> = T extends unknown ? T & Partial<Record<Exclude<AllKeys<U>, keyof T>, undefined>> : never
export const loose = <T>(value: T): Loose<T> => value as Loose<T>
