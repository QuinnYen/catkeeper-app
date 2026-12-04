// 品牌 logo 的網址：index.html 的開機畫面、App 的載入畫面與登入頁共用同一個網址（public/cat-logo.webp，index.html 有 preload），
// React 接手時才不會空白或換圖。改圖時 index.html 裡兩處的 ?v= 一起改。
// firebase.json 對 /cat-logo.webp 設了一年的 immutable 快取：換圖卻沒換 ?v=，使用者會一直看到舊圖。
export const CAT_LOGO = '/cat-logo.webp?v=1'
