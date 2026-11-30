// useGoRoot 會用 history.go 退回記錄起點再換頁，那一下 popstate 不是使用者按返回，BackGuard 要略過。
let until = 0
export const suppressBackGuard = (ms = 1000) => { until = Date.now() + ms }
export const isBackGuardSuppressed = () => Date.now() < until
