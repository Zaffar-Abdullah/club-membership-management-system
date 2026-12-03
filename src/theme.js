/* theme.js — Light / Dark theme switch.
   - The choice is remembered in this browser (localStorage). If the browser blocks storage, the switch still works
     for the current visit.
   - Without a saved choice the site follows the device setting (prefers-color-scheme).
   - It adds a small toggle button to the login card and to the top bar by itself, so index.html needs no extra markup.
   Load this file in <head> (before the page is drawn) so the saved theme is applied without a flash. */
(function () {
  var KEY = 'cms-theme';
  var root = document.documentElement;

  function saved() { try { var v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : null; } catch (e) { return null; } }
  function store(v) { try { localStorage.setItem(KEY, v); } catch (e) { /* storage blocked: ignore */ } }
  function deviceDark() { return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); }
  function current() { return root.getAttribute('data-theme') || (deviceDark() ? 'dark' : 'light'); }

  function paint() {
    var t = current();
    var buttons = document.querySelectorAll('.theme-toggle');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].textContent = t === 'dark' ? '☀️ Light' : '🌙 Dark';
      buttons[i].setAttribute('aria-label', t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
      buttons[i].setAttribute('aria-pressed', t === 'dark' ? 'true' : 'false');
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#121714' : '#f6f4ee');
  }

  function apply(t) { root.setAttribute('data-theme', t); store(t); paint(); }

  function makeButton() {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn small ghost theme-toggle';
    b.addEventListener('click', function () { apply(current() === 'dark' ? 'light' : 'dark'); });
    return b;
  }

  function mount() {
    var card = document.querySelector('#auth .auth-card');
    if (card) card.insertBefore(makeButton(), card.firstChild);
    var who = document.querySelector('header.top .who');
    if (who) who.insertBefore(makeButton(), who.firstChild);
    paint();
    watchLoginScreen();
  }

  // Safety net: every time the login screen appears again (after Log out), open the "Log in" tab.
  // Without this, someone who registered and then logged out would land on a hidden login form.
  function watchLoginScreen() {
    var auth = document.getElementById('auth');
    if (!auth || !window.MutationObserver) return;
    new MutationObserver(function () {
      if (auth.hidden) return;
      var tab = document.querySelector('[data-auth="login"]');
      if (tab && !tab.classList.contains('on')) tab.click();
    }).observe(auth, { attributes: true, attributeFilter: ['hidden'] });
  }

  var s = saved();
  if (s) root.setAttribute('data-theme', s);          // apply a saved choice immediately

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();

  if (window.matchMedia) {                            // follow the device when the person has not chosen yet
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    var onChange = function () { if (!saved()) paint(); };
    if (mq.addEventListener) mq.addEventListener('change', onChange); else if (mq.addListener) mq.addListener(onChange);
  }
})();
