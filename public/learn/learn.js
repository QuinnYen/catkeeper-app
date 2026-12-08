/* /learn/ 的導覽行為：
   1) 說明首頁是根頁，子頁之間切換不累積瀏覽紀錄，按返回一律回到說明首頁。
   2) 預設語言的首頁，第一次進來時依瀏覽器語言導向有對應版本的語言（手動切換過就記住、不再自動導）。
   沒有這支腳本時，所有連結仍然是一般連結，照常可以瀏覽。 */
(function () {
  var root = document.documentElement;
  var HOME = root.getAttribute('data-home') || '/learn/';
  var KEY = 'learn-from-home';
  var LANG_KEY = 'learn-lang';
  var path = location.pathname.replace(/\/index\.html$/, '/');
  var isHome = path === HOME || path === HOME.replace(/\/$/, '');

  // 依瀏覽器語言導向：只在預設語言的首頁（html 有 data-autolang）、沒手動選過語言、不是爬蟲或效能檢測時。
  // 候選語言取自 <link rel="alternate" hreflang>，新增語言版本不用改這裡；偏好清單依序比對，先遇到目前這一頁的語言就留下
  function autoLang() {
    if (!root.hasAttribute('data-autolang')) return;
    if (/bot|crawl|spider|slurp|lighthouse|headless|preview/i.test(navigator.userAgent)) return;
    try { if (localStorage.getItem(LANG_KEY)) return; } catch (e) { /* 讀不到就當作沒選過 */ }
    var prim = function (t) { return String(t).toLowerCase().split('-')[0]; };
    var prefs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
    var alts = document.querySelectorAll('link[rel="alternate"][hreflang]');
    for (var i = 0; i < prefs.length; i++) {
      var p = prim(prefs[i]);
      if (p === prim(root.lang)) return;
      for (var j = 0; j < alts.length; j++) {
        var h = alts[j].getAttribute('hreflang');
        if (h !== 'x-default' && prim(h) === p) { location.replace(new URL(alts[j].href).pathname); return; }
      }
    }
  }
  autoLang();

  function fromHome() {
    try { return sessionStorage.getItem(KEY) === '1'; } catch (e) { return false; }
  }
  function mark(v) {
    try { v ? sessionStorage.setItem(KEY, '1') : sessionStorage.removeItem(KEY); } catch (e) { /* 存不了就當作直接開啟 */ }
  }

  // 在首頁（根頁）時，清掉「從首頁進入」的標記，等使用者點進子頁再設定
  if (isHome) mark(false);

  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || (a.target && a.target !== '_self')) return;
    var u = new URL(a.href, location.href);
    if (u.origin !== location.origin || u.pathname.indexOf('/learn') !== 0) return;
    // 語言切換連結：記住選擇（之後不再自動導向），照一般連結前進
    if (a.hasAttribute('data-lang')) {
      try { localStorage.setItem(LANG_KEY, a.getAttribute('data-lang')); } catch (e) { /* 存不了就算了 */ }
      return;
    }
    var toHome = u.pathname === HOME || u.pathname === HOME.replace(/\/$/, '');
    if (u.pathname === path && !u.hash) return;

    if (isHome) {
      // 首頁 → 子頁：正常前進，記下「這一層是從首頁進來的」
      if (!toHome) mark(true);
      return;
    }
    if (toHome) {
      // 子頁 → 首頁：是從首頁進來的就直接返回，不再多推一筆紀錄
      if (fromHome()) { e.preventDefault(); history.back(); }
      return;
    }
    // 子頁 → 子頁：取代目前這一筆紀錄，返回時不會停在上一個子頁
    e.preventDefault();
    location.replace(u.href);
  });

  // 目錄抽屜：按 Esc 關閉，焦點回到開關（頂端列的選單按鈕會顯示焦點框）
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var m = document.getElementById('menu');
    if (m && m.checked) { m.checked = false; m.focus(); }
  });
})();
