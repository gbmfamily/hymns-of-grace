/* Hymns of Grace: small front-end behaviours. No libraries. Needs render.js (HOG). */
(function () {
  'use strict';
  var HOG = window.HOG, $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = HOG.esc, fold = HOG.fold;
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('hog.' + k); return v == null ? d : v; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('hog.' + k, v); } catch (e) { /* private mode */ } }
  };

  /* ── Go to number ─────────────────────────────────── */
  var MAX = 683;
  $$('[data-jump]').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var n = parseInt(f.n.value, 10);
      if (n >= 1 && n <= MAX) location.href = '/hymns/' + n + '/';
      else { f.n.value = ''; f.n.placeholder = '1–' + MAX; f.n.focus(); }
    });
  });

  /* ── Data ─────────────────────────────────────────── */
  var cache = {};
  function getJson(url) {
    if (!cache[url]) cache[url] = fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    return cache[url];
  }
  var index = function () { return getJson('/api/index.json').then(function (j) { MAX = j.count || MAX; return j.hymns; }); };
  var words = function () { return getJson('/api/search.json').then(function (j) { var m = {}; j.hymns.forEach(function (r) { m[r[0]] = r[1]; }); return m; }); };

  /* ── Search ───────────────────────────────────────── */
  function search(q, list, body, limit) {
    var f = fold(q);
    if (!f) return [];
    if (/^\d+$/.test(f)) {
      var exact = list.filter(function (h) { return String(h.number) === f; });
      var starts = list.filter(function (h) { return String(h.number) !== f && String(h.number).indexOf(f) === 0; });
      return exact.concat(starts).slice(0, limit).map(function (h) { return { h: h }; });
    }
    var toks = f.split(' ');
    var out = [];
    list.forEach(function (h) {
      var t = fold([h.title.yo, h.title.en, h.first_line && h.first_line.yo, h.first_line && h.first_line.en].join(' '));
      var b = body ? body[h.number] || '' : '';
      var all = t + ' ' + b;
      if (!toks.every(function (k) { return all.indexOf(k) >= 0; })) return;
      var score = 0;
      if (toks.every(function (k) { return t.indexOf(k) >= 0; })) score += 100;
      if (t.indexOf(f) >= 0) score += 60;
      if (t.indexOf(f) === 0) score += 40; else if ((' ' + t).indexOf(' ' + f) >= 0) score += 10;
      if (b.indexOf(f) >= 0) score += 25;
      var snip = null;
      if (score < 100 && b) {
        var at = b.indexOf(f) >= 0 ? b.indexOf(f) : b.indexOf(toks[0]);
        if (at >= 0) {
          var s = Math.max(0, b.lastIndexOf(' ', Math.max(0, at - 40)));
          var raw = b.slice(s, at + f.length + 60);
          raw = raw.slice(0, raw.lastIndexOf(' ') > 0 ? raw.lastIndexOf(' ') : raw.length);
          snip = (s > 0 ? '… ' : '') + esc(raw).replace(new RegExp('(' + toks.map(function (k) { return k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')', 'g'), '<mark>$1</mark>') + ' …';
        }
      }
      out.push({ h: h, score: score - h.number / 10000, snip: snip });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out.slice(0, limit);
  }
  function resultHtml(r) {
    var h = r.h;
    return '<a class="sr-item" href="' + (h.url ? h.url.replace(/^https?:\/\/[^/]+/, '') : '/hymns/' + h.number + '/') + '"><span class="hnum">' + h.number + '</span><span class="sr-text"><b lang="yo">' + esc(h.title.yo || h.title.en) + '</b><small>' + esc(h.title.en || '') + '</small>' + (r.snip ? '<span class="sr-snip">' + r.snip + '</span>' : '') + '</span></a>';
  }

  $$('[data-search-input]').forEach(function (input) {
    var form = input.closest('form'), full = input.hasAttribute('data-search-full');
    var box = full ? $('[data-search-results]') : form.parentNode.querySelector('[data-search-results]');
    if (!box) return;
    var limit = full ? 60 : 8, active = -1, timer, last = '';
    function run() {
      var q = input.value.trim();
      if (q === last) return; last = q;
      if (full) history.replaceState(null, '', q ? '?q=' + encodeURIComponent(q) : location.pathname);
      if (!q) { box.innerHTML = ''; box.hidden = !full; return; }
      index().then(function (list) {
        var needBody = !/^\d+$/.test(q) && fold(q).length >= 3;
        var show = function (body) {
          if (input.value.trim() !== q) return;
          var res = search(q, list, body, limit);
          active = -1;
          box.hidden = false;
          box.innerHTML = res.length ? res.map(resultHtml).join('') + (!full && res.length === limit ? '<a class="sr-more" href="/search/?q=' + encodeURIComponent(q) + '">See all results →</a>' : '')
            : (needBody && !body ? '<p class="sr-empty">Searching the words…</p>' : '<p class="sr-empty">No hymn found for “' + esc(q) + '”. Try fewer words or another spelling.</p>');
        };
        show(null);
        if (needBody) words().then(show).catch(function () {});
      }).catch(function () { box.hidden = false; box.innerHTML = '<p class="sr-empty">Search is not available offline yet. Try a hymn number.</p>'; });
    }
    input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(run, 120); });
    input.addEventListener('keydown', function (e) {
      var items = $$('.sr-item', box);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!items.length) return; e.preventDefault();
        active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items.forEach(function (a, i) { a.classList.toggle('is-active', i === active); });
        items[active].scrollIntoView({ block: 'nearest' });
      }
    });
    form.addEventListener('submit', function (e) {
      var q = input.value.trim(), items = $$('.sr-item', box);
      if (/^\d{1,3}$/.test(q) && +q >= 1 && +q <= MAX) { e.preventDefault(); location.href = '/hymns/' + (+q) + '/'; return; }
      if (active >= 0 && items[active]) { e.preventDefault(); location.href = items[active].href; return; }
      if (full) { e.preventDefault(); last = ''; run(); }
    });
    if (!full) document.addEventListener('click', function (e) { if (!form.contains(e.target) && !box.contains(e.target)) box.hidden = true; });
    if (full) { var q0 = new URLSearchParams(location.search).get('q'); if (q0) { input.value = q0; run(); } }
  });

  /* ── Filter on All hymns ──────────────────────────── */
  var flt = $('[data-filter]');
  if (flt) flt.addEventListener('input', function () {
    var f = fold(flt.value), any = false;
    $$('.sec-block').forEach(function (sec) {
      var shown = 0;
      $$('.hlist li', sec).forEach(function (li) {
        var n = li.querySelector('.hnum').textContent, ok = !f || (/^\d+$/.test(f) ? n.indexOf(f) === 0 : fold(li.textContent).indexOf(f) >= 0);
        li.hidden = !ok; if (ok) shown++;
      });
      sec.hidden = !shown; if (shown) any = true;
    });
    $('[data-filter-empty]').hidden = any;
  });

  /* ── Home: hymn for today, recently opened ────────── */
  var schedule = function () {
    return getJson('/api/hymn-of-the-day.json').then(function (j) { return HOG.hotdResolve(j, HOG.hotdDate(new Date(), j.timezone)); });
  };
  var today = $('[data-today]');
  if (today) Promise.all([schedule(), index()]).then(function (r) {
    var t = r[0], byN = {}; r[1].forEach(function (x) { byN[x.number] = x; });
    var h = byN[t.number]; if (!h) return;
    $('[data-today-link]').href = '/hymns/' + h.number + '/';
    $('[data-today-num]').textContent = h.number;
    $('[data-today-yo]').textContent = h.title.yo || h.title.en;
    $('[data-today-en]').textContent = h.title.yo ? h.title.en : '';
    if (t.note) { $('[data-today-note]').textContent = t.note; $('[data-today-note]').hidden = false; }
    var ex = t.extra.filter(function (n) { return byN[n]; });
    if (ex.length) {
      $('[data-today-extra] ul').innerHTML = ex.map(function (n) { return '<li><a href="/hymns/' + n + '/"><span class="hnum">' + n + '</span><span lang="yo">' + esc(byN[n].title.yo || byN[n].title.en) + '</span></a></li>'; }).join('');
      $('[data-today-extra]').hidden = false;
    }
    today.hidden = false;
  }).catch(function () {});
  var go = $('[data-today-go]');
  if (go) schedule().then(function (t) { location.replace('/hymns/' + t.number + '/'); }).catch(function () { go.textContent = 'Could not load today\'s hymn. Check your connection.'; });
  var recentBox = $('[data-recent]');
  var recent = []; try { recent = JSON.parse(store.get('recent', '[]')); } catch (e) { recent = []; }
  if (recentBox && recent.length) {
    $('[data-recent-list]').innerHTML = recent.slice(0, 6).map(function (r) { return '<li><a href="/hymns/' + r.n + '/"><span class="hnum">' + r.n + '</span><span lang="yo">' + esc(r.t) + '</span></a></li>'; }).join('');
    recentBox.hidden = false;
  }

  /* ── Hymn page ────────────────────────────────────── */
  function initHymn() {
    var dataEl = $('#hymn-data');
    if (!dataEl) return;
    var hymn = JSON.parse(dataEl.textContent);
    var root = document.documentElement;
    recent = recent.filter(function (r) { return r.n !== hymn.number; });
    recent.unshift({ n: hymn.number, t: HOG.title(hymn, 'yo') });
    store.set('recent', JSON.stringify(recent.slice(0, 12)));

    var setLang = function (l) {
      root.dataset.lang = l; store.set('lang', l);
      $$('[data-set-lang]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.setLang === l); });
    };
    setLang(root.dataset.lang || 'both');
    $$('[data-set-lang]').forEach(function (b) { b.addEventListener('click', function () { setLang(b.dataset.setLang); }); });

    var size = parseFloat(store.get('size', '1')) || 1;
    $$('[data-size]').forEach(function (b) {
      b.addEventListener('click', function () {
        size = Math.min(1.8, Math.max(.8, Math.round((size + .1 * b.dataset.size) * 10) / 10));
        root.style.setProperty('--lyric-scale', size); store.set('size', size);
      });
    });

    var stz = $('[data-stanzas]'), rbtn = $('[data-refrain]');
    var repeat = store.get('repeat', '0') === '1';
    var drawStanzas = function () {
      stz.innerHTML = HOG.stanzasHtml(hymn, { repeatRefrain: repeat });
      if (rbtn) rbtn.setAttribute('aria-pressed', repeat);
    };
    if (rbtn) {
      if (repeat) drawStanzas();
      rbtn.addEventListener('click', function () { repeat = !repeat; store.set('repeat', repeat ? '1' : '0'); drawStanzas(); });
    }

    var shareBtn = $('[data-share]');
    if (shareBtn) shareBtn.addEventListener('click', function () {
      var t = hymn.number + '. ' + HOG.title(hymn, 'yo');
      if (navigator.share) navigator.share({ title: t, url: location.href }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(location.href).then(function () { shareBtn.textContent = '✓'; setTimeout(function () { shareBtn.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>'; }, 1500); });
    });

    /* Sunday School lessons (Daily Grace) that call for this hymn: the next one first, else the latest. Stays hidden when there is none or offline. */
    var les = $('[data-lessons]');
    if (les) getJson(les.dataset.lessons).then(function (j) {
      var now = HOG.hotdDate(), all = (j.hymns && j.hymns[hymn.number] || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      var next = all.filter(function (l) { return l.date >= now; }), show = next.length ? next.slice(0, 2) : all.slice(-1);
      if (!show.length) return;
      les.innerHTML = '<h2>In Sunday School</h2>' + show.map(function (l) {
        var p = l.date.split('-').map(Number), d = new Date(Date.UTC(p[0], p[1] - 1, p[2])).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
        return '<a href="' + esc(l.url) + '"><small>Daily Grace lesson, ' + d + '</small><span class="les-en">' + esc(l.en || l.yo) + '</span>' + (l.en && l.yo ? '<span class="les-yo" lang="yo">' + esc(l.yo) + '</span>' : '') + '</a>';
      }).join('');
      les.hidden = false;
    }).catch(function () { /* offline: no link */ });

    document.addEventListener('keydown', function (e) {
      if (e.target.closest('input, textarea') || !sv.hidden || e.metaKey || e.ctrlKey || e.altKey) return;
      var a = e.key === 'ArrowLeft' ? $('.hn-prev') : e.key === 'ArrowRight' ? $('.hn-next') : null;
      if (a) location.href = a.href;
    });

    /* Service mode */
    var sv = $('[data-service-view]'), stage = $('[data-sv-stage]'), dots = $('[data-sv-dots]');
    var svLang = root.dataset.lang || 'both', svRepeat = true, svScale = parseFloat(store.get('svsize', '1')) || 1, cur = 0, slides = [], lock = null;
    var LANG_NAMES = { both: 'Both', yo: 'Yorùbá', en: 'English' };
    var lines = function (a) { return (a || []).map(function (l) { return '<span class="ln">' + esc(l) + '</span>'; }).join(''); };
    function build() {
      slides = HOG.slides(hymn, svRepeat);
      stage.innerHTML = slides.map(function (s, i) {
        var lab = s.type === 'refrain' ? 'Ẹgbẹ · Refrain' : 'Verse ' + s.number;
        return '<div class="sv-slide' + (s.type === 'refrain' ? ' is-refrain' : '') + '" data-i="' + i + '"><div class="sv-label">' + lab + '</div><div class="sv-text">' +
          (s.yo ? '<div class="sv-yo" lang="yo">' + lines(s.yo) + '</div>' : '') + (s.en ? '<div class="sv-en" lang="en">' + lines(s.en) + '</div>' : '') + '</div></div>';
      }).join('');
      dots.innerHTML = slides.map(function (s, i) { return '<button type="button" aria-label="' + (s.type === 'refrain' ? 'Refrain' : 'Verse ' + s.number) + '" class="' + (s.type === 'refrain' ? 'is-refrain' : '') + '" data-go="' + i + '"></button>'; }).join('');
      go(Math.min(cur, slides.length - 1));
    }
    function go(i) {
      cur = Math.max(0, Math.min(slides.length - 1, i));
      $$('.sv-slide', stage).forEach(function (el, j) { el.classList.toggle('is-left', j < cur); el.classList.toggle('is-right', j > cur); el.setAttribute('aria-hidden', j !== cur); });
      $$('button', dots).forEach(function (b, j) { b.classList.toggle('is-on', j === cur); });
    }
    function applySv() {
      sv.dataset.lang = svLang; sv.style.setProperty('--sv-scale', svScale);
      $('[data-sv-lang]').textContent = LANG_NAMES[svLang];
      var r = $('[data-sv-refrain]'); if (r) r.setAttribute('aria-pressed', svRepeat);
    }
    function wake() { if ('wakeLock' in navigator) navigator.wakeLock.request('screen').then(function (l) { lock = l; }).catch(function () {}); }
    function open() {
      svLang = root.dataset.lang || 'both'; $('[data-sv-title]').textContent = HOG.title(hymn, svLang === 'both' ? (root.dataset.lead || 'yo') : svLang);
      sv.hidden = false; document.body.style.overflow = 'hidden'; cur = 0; applySv(); build(); wake();
      if (sv.requestFullscreen && matchMedia('(pointer: coarse)').matches) sv.requestFullscreen().catch(function () {});
      history.pushState({ sv: 1 }, '');
    }
    function close(fromPop) {
      if (sv.hidden) return;
      sv.hidden = true; document.body.style.overflow = '';
      if (lock) { lock.release().catch(function () {}); lock = null; }
      if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
      if (!fromPop && history.state && history.state.sv) history.back();
    }
    $('[data-service]').addEventListener('click', open);
    $('[data-sv-close]').addEventListener('click', function () { close(); });
    window.addEventListener('popstate', function () { close(true); });
    $('[data-sv-prev]').addEventListener('click', function () { go(cur - 1); });
    $('[data-sv-next]').addEventListener('click', function () { go(cur + 1); });
    dots.addEventListener('click', function (e) { var b = e.target.closest('[data-go]'); if (b) go(+b.dataset.go); });
    $('[data-sv-lang]').addEventListener('click', function () { svLang = { both: 'yo', yo: 'en', en: 'both' }[svLang]; applySv(); });
    $$('[data-sv-size]').forEach(function (b) { b.addEventListener('click', function () { svScale = Math.min(2, Math.max(.6, Math.round((svScale + .1 * b.dataset.svSize) * 10) / 10)); store.set('svsize', svScale); applySv(); }); });
    var r = $('[data-sv-refrain]'); if (r) r.addEventListener('click', function () { svRepeat = !svRepeat; applySv(); build(); });
    document.addEventListener('keydown', function (e) {
      if (sv.hidden) return;
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].indexOf(e.key) >= 0) { e.preventDefault(); go(cur + 1); }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp'].indexOf(e.key) >= 0) { e.preventDefault(); go(cur - 1); }
      else if (e.key === 'Escape') close();
    });
    var x0 = null, y0 = null;
    stage.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    stage.addEventListener('touchend', function (e) {
      if (x0 == null) return;
      var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) go(cur + (dx < 0 ? 1 : -1));
      x0 = null;
    });
    stage.addEventListener('click', function (e) { if (e.target.closest('a,button')) return; var w = stage.clientWidth; go(cur + (e.clientX > w / 3 ? 1 : -1)); });
    if (location.hash === '#service') open();
    document.addEventListener('visibilitychange', function () { if (!sv.hidden && document.visibilityState === 'visible') wake(); });
  }
  initHymn();

  /* ── Language: which one leads ────────────────────── */
  var docEl = document.documentElement;
  function leadLabel() { $$('[data-lead-label]').forEach(function (e) { e.textContent = (docEl.dataset.lead || 'yo').toUpperCase(); }); }
  function setLead(l, only) {
    docEl.dataset.lead = l; store.set('lead', l);
    if (only != null) { var v = only ? l : 'both'; docEl.dataset.lang = v; store.set('lang', v); $$('[data-set-lang]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.setLang === v); }); }
    $$('[data-lead]').forEach(function (b) { if (b.tagName === 'BUTTON') b.setAttribute('aria-pressed', b.dataset.lead === l); });
    leadLabel();
  }
  leadLabel();
  var setBox = $('[data-settings]');
  function openSettings() {
    if (!setBox) return;
    setBox.hidden = false;
    $$('[data-lead]', setBox).forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.lead === (docEl.dataset.lead || 'yo')); });
    var only = $('[data-lead-only]', setBox); if (only) only.checked = docEl.dataset.lang !== 'both';
    var first = $('[aria-pressed="true"]', setBox); if (first) first.focus();
  }
  function closeSettings() { if (setBox) setBox.hidden = true; }
  $$('[data-settings-open]').forEach(function (b) { b.addEventListener('click', openSettings); });
  if (setBox) {
    setBox.addEventListener('click', function (e) {
      var b = e.target.closest('[data-lead]');
      if (b) setLead(b.dataset.lead, $('[data-lead-only]', setBox).checked);
      if (e.target === setBox || e.target.closest('[data-settings-close]')) closeSettings();
    });
    $('[data-lead-only]', setBox).addEventListener('change', function (e) { setLead(docEl.dataset.lead || 'yo', e.target.checked); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !setBox.hidden) closeSettings(); });
  }
  var pick = $('[data-leadpick]');
  if (pick && !store.get('lead', null)) {
    pick.hidden = false;
    pick.addEventListener('click', function (e) { var b = e.target.closest('[data-lead]'); if (!b) return; setLead(b.dataset.lead); pick.innerHTML = '<span>✓ ' + (b.dataset.lead === 'yo' ? 'Yorùbá' : 'English') + ' first. Change it any time with the globe button.</span>'; });
  }

  /* ── App: install, iPhone steps, save everything offline ── */
  var deferred = null, standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  var ua = navigator.userAgent, isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), isAndroid = /Android/.test(ua);
  var you = $('.app-card[data-os="' + (isIOS ? 'ios' : isAndroid ? 'android' : 'desktop') + '"]');
  if (you) { you.classList.add('is-you'); you.parentNode.insertBefore(you, you.parentNode.firstChild); }
  if (standalone) { $$('[data-installed]').forEach(function (e) { e.hidden = false; }); $$('[data-install]').forEach(function (e) { e.hidden = true; }); }
  /* The Install button is always shown (not only when the browser offers its own prompt). Browsers often hold the
     prompt back: after "Not now" once, in a link opened inside WhatsApp, Facebook or another app, or in browsers
     that never offer it. Then the button explains the steps for this exact browser instead of doing nothing. */
  var inApp = /; wv\)|FBAN|FBAV|Instagram|Line\/|Twitter|MicroMessenger|GSA\//.test(ua);
  var samsung = /SamsungBrowser/.test(ua), firefox = /Firefox|FxiOS/.test(ua), edge = /Edg\//.test(ua), opera = /OPR\/|Opera/.test(ua);
  var macSafari = !isIOS && /Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg\//.test(ua);
  function howTo() {
    if (isIOS) return /CriOS|FxiOS|EdgiOS/.test(ua) || inApp
      ? 'Tap the <b>Share</b> button ⬆︎, then <b>Add to Home Screen</b>, then <b>Add</b>. If you don’t see it, open <b>hymns.gbmfamily.org</b> in <b>Safari</b> and do it there.'
      : 'Tap the <b>Share</b> button ⬆︎ at the bottom of Safari, scroll down, tap <b>Add to Home Screen</b>, then <b>Add</b>.';
    if (inApp) return 'This page is open inside another app, which can’t install apps. Tap the menu <b>⋮</b> and choose <b>Open in Chrome</b> (or <b>Open in browser</b>), then tap <b>Install the app</b> again there.';
    if (isAndroid && samsung) return 'Tap the menu <b>≡</b> at the bottom, then <b>Add page to</b> → <b>Home screen</b>.';
    if (isAndroid && firefox) return 'Tap the menu <b>⋮</b>, then <b>Add app to Home screen</b> (or <b>Install</b>).';
    if (isAndroid) return 'Tap the menu <b>⋮</b> at the top right, then <b>Install and create shortcut</b> (older Chrome: <b>Add to Home screen</b> or <b>Install app</b>), then <b>Install</b>. It sits just above <b>Desktop site</b>. If it is missing, the app is probably already on this phone, look for the <b>Hymns</b> icon with your apps. If you opened this link from WhatsApp or another app, first tap <b>⋮</b> → <b>Open in Chrome</b>.';
    if (macSafari) return 'In Safari, open the <b>File</b> menu and choose <b>Add to Dock</b>.';
    if (firefox) return 'Firefox on a computer can’t install web apps. Open <b>hymns.gbmfamily.org</b> in <b>Chrome</b> or <b>Edge</b> and press <b>Install the app</b> there.';
    if (edge) return 'Click the <b>App available</b> icon at the right of the address bar, or the menu <b>…</b> → <b>Apps</b> → <b>Install this site as an app</b>. If it is already installed, it is in your Start menu or Applications.';
    if (opera) return 'Click the install icon in the address bar if you see one. Otherwise open the site in <b>Chrome</b> or <b>Edge</b> to install it.';
    return 'Click the install icon (a screen with a down arrow) at the right of the address bar, or the menu <b>⋮</b> → <b>Cast, save and share</b> → <b>Install page as app</b>. If it is already installed, open it from your apps.';
  }
  function installed() {
    $$('[data-installed]').forEach(function (e) { e.hidden = false; });
    $$('[data-install-btn]').forEach(function (b) { b.hidden = true; });
    $$('[data-install-help]').forEach(function (h) { h.hidden = true; });
  }
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; });
  if (!standalone) $$('[data-install-btn]').forEach(function (b) { b.hidden = false; });
  $$('[data-install-btn]').forEach(function (b) {
    b.addEventListener('click', function () {
      var help = $('[data-install-help]');
      if (deferred) {
        var d = deferred; deferred = null;
        d.prompt();
        d.userChoice.then(function (c) {
          if (c && c.outcome === 'accepted') installed();
          else if (help) { help.innerHTML = 'Install was cancelled. To try again: ' + howTo(); help.hidden = false; }
        }).catch(function () {});
        return;
      }
      if (help) { help.innerHTML = howTo(); help.hidden = false; help.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    });
  });
  window.addEventListener('appinstalled', installed);
  // Chrome hides its install option (menu and prompt) once the app is on the phone. Say so, so nobody hunts for it.
  if (!standalone && navigator.getInstalledRelatedApps) navigator.getInstalledRelatedApps().then(function (apps) {
    if (!apps || !apps.length) return;
    installed();
    $$('[data-installed]').forEach(function (e) { e.textContent = '✓ The app is already installed on this device. Look for the Hymns icon with your apps.'; });
  }).catch(function () {});

  var saveBtn = $('[data-save-all]');
  if (saveBtn) {
    /* Save every hymn for offline use. Phones on a slow or patchy connection used to stall here: ~690 separate
       downloads with no time limit, so one stuck request (or the screen going off) left it hanging. Now it is one
       download of /api/all.json, split into the per-hymn files on the device. If that fails it falls back to the
       separate files, with a time limit on each, and a retry only fetches what is still missing. */
    var TOTAL = +saveBtn.dataset.total || 683, BYTES = +saveBtn.dataset.bytes || 3e6;
    var prog = $('[data-save-progress]'), bar = $('[data-save-bar]'), txt = $('[data-save-text]');
    var show = function (pct, msg) { prog.hidden = false; bar.style.width = Math.max(0, Math.min(100, Math.round(pct))) + '%'; txt.textContent = msg; };
    var hymnUrl = function (n) { return '/api/hymns/' + n + '.json'; };
    var PAGES = ['/', '/hymns/', '/search/', '/offline-hymn/', '/api/index.json', '/api/sections.json', '/api/search.json'];
    function getUrl(u, ms) {
      var ctl = 'AbortController' in window ? new AbortController() : null;
      var t = ctl ? setTimeout(function () { ctl.abort(); }, ms) : 0;
      return fetch(u, { cache: 'no-cache', signal: ctl ? ctl.signal : undefined })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r; })
        .finally(function () { clearTimeout(t); });
    }
    function savedCount(cache) {
      return cache.keys().then(function (ks) { return ks.filter(function (k) { return /\/api\/hymns\/\d+\.json$/.test(new URL(k.url).pathname); }).length; });
    }
    // One file with every hymn, read with a progress bar, then written to the device hymn by hymn.
    function viaBundle(cache) {
      show(2, 'Downloading the hymns…');
      return getUrl('/api/all.json', 180000).then(function (r) {
        if (!r.body || !r.body.getReader || !window.TextDecoder) return r.json();
        var rd = r.body.getReader(), dec = new TextDecoder(), got = 0, text = '';
        return (function pump() {
          return rd.read().then(function (c) {
            if (c.done) { text += dec.decode(); return JSON.parse(text); }
            got += c.value.length; text += dec.decode(c.value, { stream: true });
            show(got / BYTES * 70, 'Downloading the hymns… ' + Math.min(99, Math.round(got / BYTES * 100)) + '%');
            return pump();
          });
        })();
      }).then(function (all) {
        var list = all.hymns || [], i = 0;
        if (!list.length) throw new Error('empty');
        function batch() {
          var part = list.slice(i, i + 40);
          if (!part.length) return Promise.resolve(list.length);
          return Promise.all(part.map(function (h) {
            return cache.put(hymnUrl(h.number), new Response(JSON.stringify(h, null, 2) + '\n', { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
          })).then(function () { i += part.length; show(70 + i / list.length * 25, 'Saving on this device… ' + i + ' of ' + list.length); return batch(); });
        }
        return batch();
      });
    }
    // Fallback: the separate files, four at a time, 25 s each, skipping hymns already saved.
    function viaFiles(cache, list) {
      return cache.keys().then(function (ks) {
        var have = {}; ks.forEach(function (k) { have[new URL(k.url).pathname] = 1; });
        var urls = list.map(function (h) { return hymnUrl(h.number); }).filter(function (u) { return !have[u]; });
        var i = 0, done = 0, failed = 0, total = urls.length;
        function worker() {
          if (i >= urls.length) return Promise.resolve();
          var u = urls[i++];
          return getUrl(u, 25000).then(function (r) { return cache.put(u, r); }).catch(function () { failed++; })
            .then(function () { done++; show(done / Math.max(1, total) * 95, 'Saving… ' + done + ' of ' + total); return worker(); });
        }
        return Promise.all([worker(), worker(), worker(), worker()]).then(function () { return failed; });
      });
    }
    function savePages(cache) {
      return Promise.all(PAGES.map(function (u) { return getUrl(u, 60000).then(function (r) { return cache.put(u, r); }).catch(function () {}); }));
    }
    function finish(cache) {
      return savedCount(cache).then(function (n) {
        saveBtn.disabled = false;
        if (n >= TOTAL) {
          store.set('savedAll', new Date().toISOString());
          show(100, '✓ All ' + TOTAL + ' hymns are saved on this device. They open even without internet.');
          saveBtn.textContent = 'Save again (refresh)';
        } else {
          show(n / TOTAL * 100, n + ' of ' + TOTAL + ' hymns are saved. The connection dropped: tap the button to finish the rest.');
          saveBtn.textContent = 'Finish saving';
        }
      });
    }
    if (!('caches' in window)) { saveBtn.disabled = true; saveBtn.textContent = 'This browser cannot save for offline'; }
    else if (!window.isSecureContext) { saveBtn.disabled = true; saveBtn.textContent = 'Open hymns.gbmfamily.org (https) to save'; }
    saveBtn.addEventListener('click', function () {
      saveBtn.disabled = true;
      // Ask the phone not to clear the saved hymns when space runs low (Chrome on Android grants this to installed apps).
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
      caches.open('hog-runtime').then(function (cache) {
        return viaBundle(cache)
          .catch(function () { show(0, 'Trying another way…'); return index().then(function (list) { return viaFiles(cache, list); }); })
          .then(function () { show(97, 'Saving the search and the hymn list…'); return savePages(cache); })
          .then(function () { return finish(cache); });
      }).catch(function () {
        show(0, 'Could not save right now. Check the connection (or free some storage on the phone) and try again.');
        saveBtn.disabled = false;
      });
    });
    // On opening the page, say what is really on this device, not just that a save was started once.
    if ('caches' in window) caches.open('hog-runtime').then(function (cache) {
      return savedCount(cache).then(function (n) {
        var when = store.get('savedAll', null);
        if (n >= TOTAL) { saveBtn.textContent = 'Save again (refresh)'; show(100, '✓ All ' + TOTAL + ' hymns are saved on this device' + (when ? ' (since ' + new Date(when).toLocaleDateString() + ').' : '.')); }
        else if (n > 0) { saveBtn.textContent = 'Finish saving'; show(n / TOTAL * 100, n + ' of ' + TOTAL + ' hymns are saved on this device. Tap to save the rest.'); }
      });
    }).catch(function () {});
  }

  /* ── Offline shell: a saved hymn that was never opened ── */
  var shell = $('[data-offline-shell]');
  if (shell) {
    var m = location.pathname.match(/^\/hymns\/(\d+)\/?$/), n = m ? +m[1] : 0;
    var I = function (d) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>'; };
    var fail = function () { shell.innerHTML = '<section class="page-hero"><div class="container"><h1>Not saved yet</h1><p>This hymn is not on this device. Connect to the internet to open it, or save every hymn from <a href="/app/" style="color:#fff">Get the app</a>.</p></div></section>'; };
    if (!n) fail();
    else fetch('/api/hymns/' + n + '.json').then(function (r) { if (!r.ok) throw new Error(); return r.json(); }).then(function (h) {
      document.title = h.number + '. ' + HOG.title(h, 'yo') + ' · Hymns of Grace';
      var refrain = h.stanzas.some(function (s) { return s.type === 'refrain'; });
      shell.innerHTML = '<article class="hymn" data-hymn="' + h.number + '"><header class="hymn-hero"><div class="container hymn-hero-in"><div class="hymn-head"><span class="hymn-no">' + h.number + '</span><div class="hymn-titles"><h1>' +
        (h.title.yo ? '<span class="ht ht-yo" lang="yo">' + esc(h.title.yo) + '</span>' : '') + (h.title.en ? '<span class="ht ht-en" lang="en">' + esc(h.title.en) + '</span>' : '') + '</h1></div></div><div class="chips-row"><span class="chip">Saved copy</span></div></div></header>' +
        '<div class="tools"><div class="container tools-in"><div class="seg" role="group" aria-label="Language"><button type="button" data-set-lang="yo" lang="yo">Yorùbá</button><button type="button" data-set-lang="both">Both</button><button type="button" data-set-lang="en">English</button></div>' +
        '<div class="tools-right"><button type="button" class="tbtn" data-size="-1" aria-label="Smaller text">A−</button><button type="button" class="tbtn" data-size="1" aria-label="Larger text">A+</button>' + (refrain ? '<button type="button" class="tbtn tbtn--toggle" data-refrain aria-pressed="false">↻ <span>Refrain</span></button>' : '') +
        '<button type="button" class="tbtn tbtn--share" data-share aria-label="Share">⇪</button><button type="button" class="btn btn-primary btn-service" data-service>' + I('M3 4h18v12H3zM8 20h8M12 16v4') + '<span>Service mode</span></button></div></div></div>' +
        '<div class="container hymn-body"><div class="stanzas" data-stanzas>' + HOG.stanzasHtml(h) + '</div>' + (h.author ? '<p class="author">Words: ' + esc(h.author) + '</p>' : '') + '</div>' +
        '<nav class="hymn-nav">' + (n > 1 ? '<a href="/hymns/' + (n - 1) + '/" class="hn-prev">' + I('m15 18-6-6 6-6') + '<span><small>' + (n - 1) + '</small></span></a>' : '<span></span>') + '<a href="/hymns/" class="hn-all" aria-label="All hymns">' + I('M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01') + '</a>' +
        (n < MAX ? '<a href="/hymns/' + (n + 1) + '/" class="hn-next"><span><small>' + (n + 1) + '</small></span>' + I('m9 18 6-6-6-6') + '</a>' : '<span></span>') + '</nav>' +
        '<script type="application/json" id="hymn-data">' + JSON.stringify({ number: h.number, title: h.title, stanzas: h.stanzas }).replace(/</g, '\\u003c') + '<\/script></article>' +
        '<div class="service" data-service-view hidden role="dialog" aria-modal="true" aria-label="Service mode"><div class="sv-top"><span class="sv-no">' + h.number + '</span><span class="sv-title" data-sv-title></span><div class="sv-ctl"><button type="button" data-sv-lang>Both</button><button type="button" data-sv-size="-1">A−</button><button type="button" data-sv-size="1">A+</button>' +
        (refrain ? '<button type="button" data-sv-refrain aria-pressed="true">↻ <span>Refrain</span></button>' : '') + '<button type="button" data-sv-close aria-label="Close service mode">✕</button></div></div><div class="sv-stage" data-sv-stage></div><div class="sv-bottom"><button type="button" data-sv-prev aria-label="Previous verse">' + I('m15 18-6-6 6-6') + '</button><span class="sv-dots" data-sv-dots></span><button type="button" data-sv-next aria-label="Next verse">' + I('m9 18 6-6-6-6') + '</button></div></div>';
      initHymn();
    }).catch(fail);
  }

  /* ── Offline ──────────────────────────────────────── */
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(function () {});
})();

/* ── Main menu (same code on the church, hymns and Daily Grace sites) ── */
(function () {
  'use strict';
  function start() {
    var btns = Array.prototype.slice.call(document.querySelectorAll('.gm-btn'));
    var toggle = document.querySelector('.gm-toggle'), sheet = document.querySelector('.gm-sheet');
    function set(b, on) { b.setAttribute('aria-expanded', on ? 'true' : 'false'); }
    function isOpen(b) { return b.getAttribute('aria-expanded') === 'true'; }
    function only(b) { btns.forEach(function (x) { set(x, x === b); }); }
    function setSheet(on) { if (toggle && sheet) { set(toggle, on); sheet.hidden = !on; } }

    btns.forEach(function (b) {
      var group = b.parentNode, timer, byHover = false;
      // A mouse opens a group by pointing at it; touch and keyboard use the button.
      group.addEventListener('pointerenter', function (e) {
        if (e.pointerType !== 'mouse') return;
        clearTimeout(timer); if (!isOpen(b)) { byHover = true; only(b); }
      });
      group.addEventListener('pointerleave', function (e) {
        if (e.pointerType === 'mouse') timer = setTimeout(function () { set(b, false); }, 180);
      });
      b.addEventListener('click', function () {
        // The click that follows pointing must not close what pointing just opened.
        if (byHover && isOpen(b)) { byHover = false; return; }
        byHover = false; only(isOpen(b) ? null : b);
      });
      group.addEventListener('focusout', function (e) { if (e.relatedTarget && !group.contains(e.relatedTarget)) set(b, false); });
    });

    if (toggle && sheet) {
      toggle.addEventListener('click', function () { setSheet(!isOpen(toggle)); });
      sheet.addEventListener('click', function (e) { if (e.target.closest('a')) setSheet(false); });
    }
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.gm-group')) only(null);
      if (!e.target.closest('.gm-sheet, .gm-toggle')) setSheet(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      btns.forEach(function (b) { if (isOpen(b)) { set(b, false); if (b.parentNode.contains(document.activeElement)) b.focus(); } });
      if (toggle && isOpen(toggle)) { setSheet(false); toggle.focus(); }
    });
  }
  window.gmStart = start; // used below when the menu is redrawn
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

/* ── The main menu follows the church site (same code on the hymns and Daily Grace sites) ──
   Pages are built with the menu; this looks at gbmfamily.org/api/site.json and redraws it when the
   church has changed it since. If that cannot be read, the built menu simply stays. */
(function () {
  'use strict';
  function clean(l) { return { label: String(l.label).trim(), footer: String(l.footer || l.label).trim(), url: l.url.replace(/^(https:\/\/[^/?#]+)$/, '$1/') }; }
  function ok(l) { return !!l && typeof l.label === 'string' && !!l.label.trim() && /^https:\/\/[^\s"<>]+$/.test(l.url); }
  function el(tag, props, kids) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) { if (k === 'text') n.textContent = props[k]; else n.setAttribute(k, props[k]); });
    (kids || []).forEach(function (c) { n.appendChild(c); });
    return n;
  }
  function follow(o) {
    if (!o || !Array.isArray(o.menu) || !o.menu.length || !ok(o.visit) || !o.menu.every(function (g) { return g && typeof g.label === 'string' && g.label.trim() && Array.isArray(g.links) && g.links.length && g.links.every(ok); })) return;
    var list = document.querySelector('.gm-list'), sheet = document.querySelector('.gm-sheet'), toggle = document.querySelector('.gm-toggle');
    if (!list || !sheet || !toggle) return;
    var mine = list.querySelector('[aria-current]'), home = mine ? mine.getAttribute('href') : '/', ours = location.origin + '/';
    var menu = o.menu.map(function (g) { return { label: g.label.trim(), links: g.links.map(clean) }; }), visit = clean(o.visit);
    var church = [].concat.apply([], menu.map(function (g) { return g.links; })).filter(function (l) { return l.url.indexOf('https://gbmfamily.org/') === 0; });

    var foot = document.querySelector('[data-church-links]');
    if (foot) {
      var old = Array.prototype.slice.call(foot.querySelectorAll('li:not([data-own])')), said = old.map(function (li) { return li.textContent.trim() + ' ' + li.firstChild.href; }).join('|');
      if (said !== church.map(function (l) { return l.footer + ' ' + l.url; }).join('|')) {
        church.forEach(function (l) { foot.insertBefore(el('li', {}, [el('a', { href: l.url, text: l.footer })]), old[0] || foot.firstChild); });
        old.forEach(function (li) { foot.removeChild(li); });
      }
    }

    var cta = list.querySelector('.gm-cta');
    var built = Array.prototype.map.call(list.querySelectorAll('.gm-group'), function (g) {
      return g.querySelector('.gm-btn').textContent.trim() + ':' + Array.prototype.map.call(g.querySelectorAll('a'), function (a) { return a.textContent.trim() + ' ' + (a.hasAttribute('aria-current') ? ours : a.href); }).join(',');
    }).join('|') + '|' + (cta ? cta.textContent.trim() + ' ' + cta.href : '');
    var now = menu.map(function (g) { return g.label + ':' + g.links.map(function (l) { return l.label + ' ' + l.url; }).join(','); }).join('|') + '|' + visit.label + ' ' + visit.url;
    // Never change a menu under someone's finger: the next page will have it
    if (built === now || document.querySelector('.gm [aria-expanded="true"], .gm-toggle[aria-expanded="true"]') || list.contains(document.activeElement)) return;

    var arrow = list.querySelector('.gm-btn svg');
    function links(g) { return g.links.map(function (l) { var a = l.url === ours ? { href: home, 'aria-current': 'true' } : { href: l.url }; a.text = l.label; return el('li', {}, [el('a', a)]); }); }
    function visitUs() { return el('a', { href: visit.url, 'class': 'gm-cta', text: visit.label }); }
    list.textContent = ''; sheet.textContent = '';
    menu.forEach(function (g, i) {
      var on = g.links.some(function (l) { return l.url === ours; }), b = el('button', { type: 'button', 'class': 'gm-btn' + (on ? ' is-on' : ''), 'aria-expanded': 'false', 'aria-controls': 'gm-' + (i + 1), text: g.label });
      if (arrow) b.appendChild(arrow.cloneNode(true));
      list.appendChild(el('li', { 'class': 'gm-group' }, [b, el('ul', { 'class': 'gm-drop', id: 'gm-' + (i + 1) }, links(g))]));
      sheet.appendChild(el('p', { text: g.label })); sheet.appendChild(el('ul', {}, links(g)));
    });
    list.appendChild(el('li', {}, [visitUs()])); sheet.appendChild(visitUs());
    toggle.parentNode.replaceChild(toggle.cloneNode(true), toggle); // a fresh button, so it is wired once
    window.gmStart();
  }
  function look() { if (window.fetch) fetch('https://gbmfamily.org/api/site.json').then(function (r) { return r.ok ? r.json() : null; }).then(follow).catch(function () {}); }
  if (document.readyState === 'complete') look(); else window.addEventListener('load', look);
})();
