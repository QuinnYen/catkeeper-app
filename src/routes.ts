// 全站網址的唯一來源：跳轉用 ROUTES（常數或組網址的函式），App.tsx 的路由表用 ROUTE_PATTERNS（含 :參數）。
// 新增或改網址只改這個檔案；新增路由還要同步 firebase.json 的 no-cache 規則（scripts/tests/utils/hostingHeaders.test.ts 會檢查）。
// 這裡的值不放 UI 文字；功能區的「根頁」與子頁的返回規則在 utils/backRules.ts（也用這裡的常數）。
// 注意：LedgerShell、FxShell 內部的巢狀路由用相對路徑（index、trips、settings…），對應的完整網址就是下面的 ledger*、fx*。

export const ROUTES = {
  // 入口與各功能的根頁
  home: '/home',
  split: '/split',
  ledger: '/ledger',
  savings: '/savings',
  fx: '/fx',

  // 記帳
  ledgerStats: '/ledger/stats',
  ledgerSearch: '/ledger/search',
  ledgerInvoices: '/ledger/invoices',
  ledgerAccounts: '/ledger/accounts',
  ledgerAccount: (accountId: string) => `/ledger/accounts/${accountId}`,
  ledgerTrips: '/ledger/accounts?tab=trips',
  ledgerTrip: (tripId: string) => `/ledger/accounts/trips/${tripId}`,
  ledgerSettings: '/ledger/settings',
  ledgerSettingsItem: (item: string) => `/ledger/settings/${item}`,

  // 匯率
  fxTrips: '/fx/trips',
  fxTrip: (tripId: string) => `/fx/trips/${tripId}`,
  fxSettings: '/fx/settings',
  fxCurrencies: '/fx/currencies',
  fxTrash: '/fx/trash',

  // 目標
  savingsGoal: (goalId: string) => `/savings/${goalId}`,

  // 分帳：建立群組、收付款方式，以及群組內頁
  create: '/create',
  paymentMethods: '/payment-methods',
  spendMethods: '/spend-methods',
  group: (id: string) => `/group/${id}`,
  groupAdd: (id: string) => `/group/${id}/add`,
  groupSettle: (id: string) => `/group/${id}/settle`,
  groupStats: (id: string) => `/group/${id}/stats`,
  groupTransfer: (id: string) => `/group/${id}/transfer`,
  groupEdit: (id: string) => `/group/${id}/edit`,
  groupMembers: (id: string) => `/group/${id}/members`,
  // kind：'expense' | 'income'
  groupEntry: (id: string, kind: 'expense' | 'income', entryId: string) => `/group/${id}/${kind}/${entryId}`,
  groupEntryEdit: (id: string, kind: 'expense' | 'income', entryId: string) => `/group/${id}/${kind}/${entryId}/edit`,

  // 帳號
  settings: '/settings',
  support: '/support',
  adminInvites: '/admin/invites',
  merge: '/merge',
  link: '/link',
  authCallback: '/auth/callback',
}

// App.tsx 的路由表（react-router 的 path，含 :參數 與 /* ）
export const ROUTE_PATTERNS = {
  root: '/',
  home: ROUTES.home,
  split: ROUTES.split,
  ledger: `${ROUTES.ledger}/*`,
  fx: `${ROUTES.fx}/*`,
  create: ROUTES.create,
  settings: ROUTES.settings,
  support: ROUTES.support,
  adminInvites: ROUTES.adminInvites,
  merge: ROUTES.merge,
  paymentMethods: ROUTES.paymentMethods,
  spendMethods: ROUTES.spendMethods,
  savings: ROUTES.savings,
  savingsGoal: ROUTES.savingsGoal(':goalId'),
  group: ROUTES.group(':id'),
  groupAdd: ROUTES.groupAdd(':id'),
  groupSettle: ROUTES.groupSettle(':id'),
  groupStats: ROUTES.groupStats(':id'),
  groupTransfer: ROUTES.groupTransfer(':id'),
  expense: ROUTES.groupEntry(':id', 'expense', ':expenseId'),
  expenseEdit: ROUTES.groupEntryEdit(':id', 'expense', ':expenseId'),
  income: ROUTES.groupEntry(':id', 'income', ':expenseId'),
  incomeEdit: ROUTES.groupEntryEdit(':id', 'income', ':expenseId'),
  groupEdit: ROUTES.groupEdit(':id'),
  groupMembers: ROUTES.groupMembers(':id'),
  link: ROUTES.link,
  authCallback: ROUTES.authCallback,
}
