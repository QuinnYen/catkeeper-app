/* /learn/ 的導覽行為：說明首頁是根頁，子頁之間切換不累積瀏覽紀錄，按返回一律回到說明首頁。
   沒有這支腳本時，所有連結仍然是一般連結，照常可以瀏覽。 */
(function () {
  var HOME = '/learn/';
  var KEY = 'learn-from-home';
  var path = location.pathname.replace(/\/index\.html$/, '/');
  var isHome = path === HOME || path === '/learn';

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
    var toHome = u.pathname === HOME || u.pathname === '/learn';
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

  // 目錄抽屜：按 Esc 關閉
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var m = document.getElementById('menu');
    if (m && m.checked) { m.checked = false; }
  });
})();
