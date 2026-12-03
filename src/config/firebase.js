import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider, getToken } from 'firebase/app-check';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import { getAuth, connectAuthEmulator } from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);

// App Check：有設定 reCAPTCHA Enterprise（Fraud Defense）site key 才啟用；本機開發用 debug token（主控台會印出，需到 Firebase 註冊）
const appCheckSiteKey = import.meta.env.VITE_APPCHECK_SITE_KEY;
let appCheck = null;
if (appCheckSiteKey) {
  if (import.meta.env.DEV) self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  appCheck = initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey), isTokenAutoRefreshEnabled: true });
}
// 取得 App Check token（給 parseReceipt 等強制驗證的雲端函式）；沒設定 site key 或取不到時回傳 null，原因印在 console 方便排查
export const getAppCheckToken = async () => {
  if (!appCheck) {
    console.warn('[AppCheck] not initialized: VITE_APPCHECK_SITE_KEY missing at build time');
    return null;
  }
  try {
    return (await getToken(appCheck)).token;
  } catch (e) {
    console.warn('[AppCheck] getToken failed', e?.code || e?.message || e);
    return null;
  }
};
export const db = getFirestore(app);
export const storage = getStorage(app);
export const auth = getAuth(app);

// 本機開發連 Firebase Emulator（先跑 npm run emulators），不碰正式資料
if (import.meta.env.DEV) {
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
}
