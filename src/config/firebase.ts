import { initializeApp } from 'firebase/app';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, terminate, clearIndexedDbPersistence, connectFirestoreEmulator } from 'firebase/firestore';
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence, connectAuthEmulator } from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);

// App Check：有設定 reCAPTCHA Enterprise（Fraud Defense）site key 才啟用；本機開發用 debug token（主控台會印出，需到 Firebase 註冊）。
// 只有收據辨識（parseReceipt）用得到 token，所以第一次要 token 時才動態載入並初始化：
// 開機就初始化會下載約 357 KiB 的 reCAPTCHA 腳本、執行近 1 秒，卡住登入頁（PageSpeed 的 TBT 與未使用 JS 主因）
const appCheckSiteKey = import.meta.env.VITE_APPCHECK_SITE_KEY;
type AppCheckModule = typeof import('firebase/app-check');
type AppCheckLoaded = { appCheck: ReturnType<AppCheckModule['initializeAppCheck']>; getToken: AppCheckModule['getToken'] };
let appCheckReady: Promise<AppCheckLoaded> | null = null;
const loadAppCheck = () => {
  if (!appCheckReady) {
    appCheckReady = import('firebase/app-check')
      .then(({ initializeAppCheck, ReCaptchaEnterpriseProvider, getToken }) => {
        if (import.meta.env.DEV) (self as typeof self & { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
        const appCheck = initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey as string), isTokenAutoRefreshEnabled: true });
        return { appCheck, getToken };
      })
      .catch((e) => { appCheckReady = null; throw e; }); // 載入失敗（斷線等）下次可以重試
  }
  return appCheckReady;
};
// 取得 App Check token（給 parseReceipt 等強制驗證的雲端函式）；沒設定 site key 或取不到時回傳 null，原因印在 console 方便排查
export const getAppCheckToken = async () => {
  if (!appCheckSiteKey) {
    console.warn('[AppCheck] not initialized: VITE_APPCHECK_SITE_KEY missing at build time');
    return null;
  }
  try {
    const { appCheck, getToken } = await loadAppCheck();
    return (await getToken(appCheck)).token;
  } catch (e) {
    const err = e as { code?: string; message?: string } | undefined;
    console.warn('[AppCheck] getToken failed', err?.code || err?.message || e);
    return null;
  }
};
// 本機快取落地到 IndexedDB（P19 離線使用）：離線時重新整理仍有資料，離線寫入會排隊、連線後自動送出。
// 持久快取本身帶記憶體層，切分頁（頁面卸載再掛上）時先用快取立即顯示，不會跳「載入中」。
// persistentMultipleTabManager：多個分頁共用同一份快取。瀏覽器不支援 IndexedDB（部分無痕模式）時 SDK 會自動退回記憶體快取。
// 資料會留在裝置上，所以登出時一定要呼叫 wipeLocalCache() 清掉（共用裝置）
export const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });

// 清除本機的 Firestore 快取（登出用）。規定要先 terminate，之後 db 就不能再用，所以清完重新載入頁面（登出本來就回登入頁）。
// 清除失敗（例如別的分頁還開著）不擋登出：照樣重新載入
export const wipeLocalCache = async () => {
  try {
    await terminate(db)
    await clearIndexedDbPersistence(db)
  } catch (e) {
    console.warn('[Firestore] clear local cache failed', e)
  }
  window.location.reload()
}
export const storage = getStorage(app);
// 不用 getAuth()：它預設附帶彈窗／重新導向解析器，啟動時就會載入 auth/iframe.js（約 93 KiB，再串 getProjectConfig，關鍵路徑超過 2 秒）。
// 本專案登入都是自己的 OAuth 加 custom token（沒有 signInWithPopup／Redirect），用不到它。
// 持久化清單與 getAuth 的預設相同，既有使用者的登入狀態不受影響
export const auth = initializeAuth(app, {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence],
});

// 本機開發連 Firebase Emulator（先跑 npm run emulators），不碰正式資料
if (import.meta.env.DEV) {
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
}
