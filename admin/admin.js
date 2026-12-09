/* Hymns of Grace Console.
   A static app: it reads and writes the GitHub repository straight from the browser with a
   fine-grained token kept in this browser's localStorage. One publish = one commit.
   No server, no framework. Needs config.js and render.js (HOG). */
(function () {
  'use strict';
  var CFG = window.HOG_CONFIG, HOG = window.HOG, esc = HOG.esc;
  var P = CFG.prefix || 'hogadmin.';
  var API = CFG.api || 'https://api.github.com';
  var FILES = { hymns: 'data/hymns.json', review: 'data/review.json', sections: 'data/sections.json' };

  /* ── Storage ─────────────────────────────────────────── */
  var ls = {
    get: function (k) { try { return localStorage.getItem(P + k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(P + k, v); } catch (e) { toast('This browser could not save the draft (storage full or private mode).', 'bad'); } },
    del: function (k) { try { localStorage.removeItem(P + k); } catch (e) { /* ignore */ } }
  };
  function repoCfg() {
    var o = {}; try { o = JSON.parse(ls.get('repo') || '{}'); } catch (e) { o = {}; }
    return { owner: o.owner || CFG.owner, repo: o.repo || CFG.repo, branch: o.branch || CFG.branch };
  }

  /* ── State ───────────────────────────────────────────── */
  var S = {
    token: ls.get('token'), repo: repoCfg(), user: null,
    head: null,            // commit sha the data was loaded from
    orig: {},              // n -> canonical JSON string of the hymn as published
    hymns: [],             // published hymns (array, by number)
    review: {},            // n -> [issues] as published
    sections: [],
    draft: { hymns: {}, checked: {}, base: null },  // unpublished edits
    view: 'list', filter: 'review', q: '', current: null, tab: 'edit'
  };
  function loadDraft() { try { var d = JSON.parse(ls.get('draft') || 'null'); if (d && d.hymns) S.draft = d; } catch (e) { /* ignore */ } }
  var saveTimer;
  function saveDraft() { clearTimeout(saveTimer); saveTimer = setTimeout(function () { ls.set('draft', JSON.stringify(S.draft)); }, 250); }

  var canon = function (h) { return JSON.stringify(h); };
  function hymn(n) { return S.draft.hymns[n] || S.hymns[n - 1]; }
  function isEdited(n) { return !!S.draft.hymns[n] && canon(S.draft.hymns[n]) !== S.orig[n]; }
  function needsReview(n) { return !!S.review[n] && !S.draft.checked[n]; }
  function changes() {
    var edited = Object.keys(S.draft.hymns).map(Number).filter(isEdited).sort(function (a, b) { return a - b; });
    var checked = Object.keys(S.draft.checked).map(Number).filter(function (n) { return S.draft.checked[n] && S.review[n]; }).sort(function (a, b) { return a - b; });
    return { edited: edited, checked: checked, count: edited.length + checked.length };
  }

  /* ── GitHub ──────────────────────────────────────────── */
  function gh(method, path, body) {
    var url = path.indexOf('http') === 0 ? path : API + '/repos/' + S.repo.owner + '/' + S.repo.repo + path;
    return fetch(url, {
      method: method,
      headers: { Authorization: 'Bearer ' + S.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      if (r.status === 204) return null;
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(j.message || ('GitHub said ' + r.status)); e.status = r.status; throw e; }
        return j;
      });
    });
  }
  function b64ToText(b64) {
    var bin = atob(b64.replace(/\n/g, '')), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }
  function bufToB64(buf) {
    var bytes = new Uint8Array(buf), s = '', CH = 0x8000;
    for (var i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(s);
  }
  function textToB64(t) { return bufToB64(new TextEncoder().encode(t)); }
  function friendly(e) {
    if (e.status === 401) return 'GitHub did not accept the key. It may be mistyped or expired. Make a new one and paste it again.';
    if (e.status === 403) return 'The key is not allowed to do this. Check it has Contents: Read and write (and Workflows: Read and write for installing).';
    if (e.status === 404) return 'Repository ' + S.repo.owner + '/' + S.repo.repo + ' was not found. Check the name, and that the key has this repository selected.';
    if (e.status === 409) return 'The repository is empty.';
    if (e.status === 422) return 'GitHub refused the change: ' + e.message;
    if (e.message === 'Failed to fetch') return 'Could not reach GitHub. Check the internet connection.';
    return e.message || String(e);
  }

  function readFile(treeMap, path) {
    var sha = treeMap[path];
    if (!sha) return Promise.resolve(null);
    return gh('GET', '/git/blobs/' + sha).then(function (b) { return b64ToText(b.content); });
  }
  function loadRepo() {
    return gh('GET', '/git/ref/heads/' + encodeURIComponent(S.repo.branch)).then(function (ref) {
      var head = ref.object.sha;
      return gh('GET', '/git/commits/' + head).then(function (c) {
        return gh('GET', '/git/trees/' + c.tree.sha + '?recursive=1');
      }).then(function (tree) {
        var map = {}; tree.tree.forEach(function (t) { if (t.type === 'blob') map[t.path] = t.sha; });
        if (!map[FILES.hymns]) { var e = new Error('no-data'); e.code = 'nodata'; throw e; }
        return Promise.all([readFile(map, FILES.hymns), readFile(map, FILES.review), readFile(map, FILES.sections)]).then(function (r) {
          return { head: head, hymns: JSON.parse(r[0]).hymns, review: r[1] ? JSON.parse(r[1]).hymns || {} : {}, sections: r[2] ? JSON.parse(r[2]) : [] };
        });
      });
    });
  }
  function applyLoaded(d) {
    S.head = d.head;
    S.hymns = d.hymns.slice().sort(function (a, b) { return a.number - b.number; });
    S.orig = {}; S.hymns.forEach(function (h) { S.orig[h.number] = canon(h); });
    S.review = d.review; S.sections = d.sections;
    // Drop draft entries that now match what is published.
    Object.keys(S.draft.hymns).forEach(function (n) { if (canon(S.draft.hymns[n]) === S.orig[n]) delete S.draft.hymns[n]; });
    Object.keys(S.draft.checked).forEach(function (n) { if (!S.review[n]) delete S.draft.checked[n]; });
    saveDraft();
  }

  /* Commit files in one go: blobs -> tree -> commit -> move the branch. */
  function commitFiles(files, message, deletions) {
    return gh('GET', '/git/ref/heads/' + encodeURIComponent(S.repo.branch)).then(function (ref) {
      var parent = ref.object.sha;
      return gh('GET', '/git/commits/' + parent).then(function (pc) {
        var entries = [];
        var chain = Promise.resolve();
        files.forEach(function (f) {
          chain = chain.then(function () {
            if (f.base64) return gh('POST', '/git/blobs', { content: f.base64, encoding: 'base64' }).then(function (b) { entries.push({ path: f.path, mode: f.mode || '100644', type: 'blob', sha: b.sha }); });
            if (f.content.length > 400000) return gh('POST', '/git/blobs', { content: f.content, encoding: 'utf-8' }).then(function (b) { entries.push({ path: f.path, mode: '100644', type: 'blob', sha: b.sha }); });
            entries.push({ path: f.path, mode: f.mode || '100644', type: 'blob', content: f.content });
          });
        });
        return chain.then(function () {
          (deletions || []).forEach(function (p) { entries.push({ path: p, mode: '100644', type: 'blob', sha: null }); });
          return gh('POST', '/git/trees', { base_tree: pc.tree.sha, tree: entries });
        }).then(function (tree) {
          return gh('POST', '/git/commits', { message: message, tree: tree.sha, parents: [parent] });
        }).then(function (commit) {
          return gh('PATCH', '/git/refs/heads/' + encodeURIComponent(S.repo.branch), { sha: commit.sha }).then(function () { return commit.sha; });
        });
      });
    });
  }

  /* ── UI helpers ─────────────────────────────────────── */
  var app = document.getElementById('app');
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function toast(msg, kind) {
    var t = document.createElement('div'); t.className = 'toast' + (kind ? ' toast--' + kind : ''); t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.classList.add('out'); }, 3800); setTimeout(function () { t.remove(); }, 4300);
  }
  function busy(on, msg) {
    var b = $('#busy');
    if (!on) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('div'); b.id = 'busy'; document.body.appendChild(b); }
    b.innerHTML = '<div class="busy-card"><span class="spin"></span><p>' + esc(msg || 'Working…') + '</p></div>';
  }
  var LOGO = '<img src="' + (document.querySelector('link[rel=icon]').getAttribute('href').replace('favicon-32.png', 'logo-240.jpg')) + '" alt="" class="brand-logo">';

  /* ── Connect screen ─────────────────────────────────── */
  function viewConnect(err) {
    var r = S.repo;
    app.innerHTML = '<div class="connect"><div class="connect-card">' + LOGO +
      '<h1>Hymns of Grace <span>Console</span></h1><p class="muted">Correct and edit the hymns on ' + esc(CFG.siteUrl.replace(/^https?:\/\//, '')) + '. Changes go live about two minutes after you publish.</p>' +
      (err ? '<p class="alert alert--bad">' + esc(err) + '</p>' : '') +
      '<form id="cf"><label>GitHub key<input id="tok" type="password" autocomplete="off" placeholder="github_pat_…" required></label>' +
      '<p class="help">A fine-grained personal access token for <b>' + esc(r.owner + '/' + r.repo) + '</b> with <b>Contents: Read and write</b>. It is kept only in this browser. <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Make a key</a></p>' +
      '<details><summary>Repository settings</summary><div class="grid3">' +
      '<label>Owner<input id="ro" value="' + esc(r.owner) + '"></label><label>Repository<input id="rr" value="' + esc(r.repo) + '"></label><label>Branch<input id="rb" value="' + esc(r.branch) + '"></label></div></details>' +
      '<button class="btn btn--red btn--wide" type="submit">Connect</button></form></div>' +
      '<p class="connect-foot"><a href="' + esc(CFG.siteUrl) + '/">Open the hymns site</a> · <a href="https://gbmfamily.org/">gbmfamily.org</a></p></div>';
    $('#cf').addEventListener('submit', function (e) {
      e.preventDefault();
      S.token = $('#tok').value.trim();
      var nr = { owner: $('#ro').value.trim(), repo: $('#rr').value.trim(), branch: $('#rb').value.trim() || 'main' };
      if (nr.owner !== CFG.owner || nr.repo !== CFG.repo || nr.branch !== CFG.branch) ls.set('repo', JSON.stringify(nr)); else ls.del('repo');
      S.repo = nr;
      connect(true);
    });
  }

  function connect(fresh) {
    busy(true, 'Connecting to GitHub…');
    gh('GET', '').then(function (repo) {
      if (!repo.permissions || !repo.permissions.push) { var e = new Error('This key can read the repository but not change it. Give it Contents: Read and write.'); throw e; }
      if (fresh) ls.set('token', S.token);
      busy(true, 'Loading the hymns…');
      return loadRepo().then(function (d) { loadDraft(); applyLoaded(d); busy(false); render(); });
    }).catch(function (e) {
      busy(false);
      if (e.status === 409 || e.status === 404 && /ref/i.test(e.message) || e.code === 'nodata' || /Git Repository is empty/i.test(e.message)) { if (fresh) ls.set('token', S.token); return viewInstall(e.code === 'nodata' ? 'nodata' : 'empty'); }
      if (e.status === 401) { ls.del('token'); S.token = null; }
      viewConnect(friendly(e));
    });
  }

  /* ── Install / update site files from a folder ──────── */
  var TEXT_EXT = /\.(js|css|html?|json|md|ya?ml|txt|svg|xml|webmanifest|bat|command|sh)$|(^|\/)(CNAME|\.gitignore|\.nojekyll|LICENSE)$/i;
  function viewInstall(why) {
    var empty = why === 'empty';
    app.innerHTML = '<div class="connect"><div class="connect-card connect-card--wide">' + LOGO +
      '<h1>' + (why === 'update' ? 'Update site files' : 'Install the hymns site') + '</h1>' +
      (why === 'update' ? '<p class="muted">Choose the unzipped folder of a newer release. Every file in it is committed in one go.</p>'
        : '<p class="muted">' + (empty ? 'The repository <b>' + esc(S.repo.owner + '/' + S.repo.repo) + '</b> is empty.' : 'The repository has no hymn data yet.') + ' Choose the unzipped <b>hymns-of-grace</b> folder and the console will put every file in it.</p>') +
      '<ol class="steps"><li>Unzip <code>hymns-of-grace.zip</code> on this computer.</li><li>Click <b>Choose folder</b> and pick the <code>hymns-of-grace</code> folder (the one with <code>admin</code>, <code>data</code> and <code>src</code> inside).</li><li>Click <b>Install</b>. This needs a key with <b>Workflows: Read and write</b> too, because it adds the deploy workflow.</li></ol>' +
      '<label class="filepick"><input type="file" id="dir" webkitdirectory directory multiple><span class="btn btn--navy">Choose folder</span><span id="dirinfo" class="muted">No folder chosen</span></label>' +
      (why === 'update' ? '<label class="check"><input type="checkbox" id="keepdata" checked> Keep the hymns as they are now (skip the <code>data</code> folder)</label>' : '') +
      '<div class="row"><button class="btn btn--red" id="go" disabled>Install</button>' + (why === 'update' ? '<button class="btn btn--ghost" id="back">Back</button>' : '<button class="btn btn--ghost" id="out">Use another key</button>') + '</div></div></div>';
    var picked = [];
    $('#dir').addEventListener('change', function (e) {
      picked = Array.prototype.slice.call(e.target.files).map(function (f) {
        var p = (f.webkitRelativePath || f.name).split('/'); p.shift(); return { file: f, path: p.join('/') };
      }).filter(function (x) { return x.path && !/(^|\/)(\.git|_site|node_modules)\//.test(x.path) && !/(^|\/)(\.DS_Store|Thumbs\.db)$/.test(x.path); });
      var ok = picked.some(function (x) { return x.path === 'src/build.js'; }) && picked.some(function (x) { return x.path === FILES.hymns; });
      $('#dirinfo').textContent = picked.length + ' files' + (ok ? '' : ': this does not look like the hymns-of-grace folder');
      $('#go').disabled = !ok;
    });
    if ($('#back')) $('#back').addEventListener('click', render);
    if ($('#out')) $('#out').addEventListener('click', disconnect);
    $('#go').addEventListener('click', function () {
      var keep = $('#keepdata') && $('#keepdata').checked;
      var list = picked.filter(function (x) { return !(keep && x.path.indexOf('data/') === 0); });
      busy(true, 'Reading ' + list.length + ' files…');
      Promise.all(list.map(function (x) {
        return x.file.arrayBuffer().then(function (buf) {
          var exec = /\.(sh|command)$/.test(x.path) ? '100755' : '100644';
          if (TEXT_EXT.test(x.path)) return { path: x.path, content: new TextDecoder('utf-8').decode(buf), mode: exec };
          return { path: x.path, base64: bufToB64(buf), mode: exec };
        });
      })).then(function (files) {
        var first = empty ? (busy(true, 'Starting the repository…'), gh('PUT', '/contents/.hog-init', { message: 'Start repository', content: textToB64('init\n'), branch: S.repo.branch })) : Promise.resolve();
        return first.then(function () {
          busy(true, 'Uploading ' + files.length + ' files… this can take a minute.');
          return commitFiles(files, why === 'update' ? 'Update site files' : 'Install Hymns of Grace site', empty ? ['.hog-init'] : []);
        });
      }).then(function () {
        busy(false);
        app.innerHTML = '<div class="connect"><div class="connect-card connect-card--wide">' + LOGO + '<h1>Done</h1><p>The files are in <b>' + esc(S.repo.owner + '/' + S.repo.repo) + '</b>.</p>' +
          (why === 'update' ? '' : '<ol class="steps"><li>On GitHub open the repository → <b>Settings → Pages</b> → Source: <b>GitHub Actions</b>.</li><li>Open the <b>Actions</b> tab and wait for the green tick (about two minutes). If the first run started before Pages was on, click <b>Re-run all jobs</b>.</li><li>Then follow the custom domain steps in <code>docs/SETUP.md</code>.</li></ol>') +
          '<div class="row"><a class="btn btn--navy" href="https://github.com/' + esc(S.repo.owner + '/' + S.repo.repo) + '/actions" target="_blank" rel="noopener">Open Actions</a><button class="btn btn--red" id="cont">Continue to the console</button></div></div></div>';
        $('#cont').addEventListener('click', function () { connect(false); });
      }).catch(function (e) { busy(false); toast(friendly(e), 'bad'); });
    });
  }

  /* ── Main layout ─────────────────────────────────────── */
  function render() {
    var ch = changes();
    app.innerHTML = '<header class="top">' +
      '<a class="top-brand" href="#" id="home">' + LOGO + '<span>Hymns of Grace <small>Console</small></span></a>' +
      '<div class="top-right">' +
      '<button class="pill' + (ch.count ? ' pill--on' : '') + '" id="pub" ' + (ch.count ? '' : 'disabled') + '>' + (ch.count ? 'Publish ' + ch.count + ' change' + (ch.count > 1 ? 's' : '') : 'All published') + '</button>' +
      '<details class="menu"><summary aria-label="Menu">⋯</summary><div class="menu-list">' +
      '<a href="' + esc(CFG.siteUrl) + '/" target="_blank" rel="noopener">Open the site</a>' +
      '<a href="https://github.com/' + esc(S.repo.owner + '/' + S.repo.repo) + '/actions" target="_blank" rel="noopener">Build status (Actions)</a>' +
      '<button id="reload">Reload from GitHub</button><button id="backup">Download hymns.json</button><button id="upd">Update site files…</button>' +
      (ch.count ? '<button id="discard" class="danger">Discard all unpublished changes</button>' : '') +
      '<button id="out">Disconnect this browser</button></div></details></div></header>' +
      '<div class="shell' + (S.current ? ' has-current' : '') + '"><aside class="side" id="side"></aside><main class="main" id="main"></main></div>';
    $('#home').addEventListener('click', function (e) { e.preventDefault(); S.current = null; render(); });
    $('#pub').addEventListener('click', publishDialog);
    $('#reload').addEventListener('click', function () { busy(true, 'Reloading…'); loadRepo().then(function (d) { applyLoaded(d); busy(false); render(); toast('Up to date with GitHub.'); }).catch(function (e) { busy(false); toast(friendly(e), 'bad'); }); });
    $('#backup').addEventListener('click', function () {
      var all = S.hymns.map(function (h) { return hymn(h.number); });
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ hymns: all }, null, 2) + '\n'], { type: 'application/json' }));
      a.download = 'hymns-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
    });
    $('#upd').addEventListener('click', function () { viewInstall('update'); });
    if ($('#discard')) $('#discard').addEventListener('click', function () {
      if (!confirm('Throw away every unpublished change on this computer?')) return;
      S.draft = { hymns: {}, checked: {}, base: S.head }; saveDraft(); render();
    });
    $('#out').addEventListener('click', disconnect);
    renderSide(); renderMain();
  }
  function disconnect() { ls.del('token'); S.token = null; viewConnect(); }

  function renderSide() {
    var side = $('#side'), revN = Object.keys(S.review).filter(function (n) { return needsReview(+n); }).length, ed = changes().edited.length;
    side.innerHTML = '<div class="side-head"><div class="tabs">' +
      '<button data-f="review" class="' + (S.filter === 'review' ? 'on' : '') + '">Proofread <b>' + revN + '</b></button>' +
      '<button data-f="edited" class="' + (S.filter === 'edited' ? 'on' : '') + '">Edited <b>' + ed + '</b></button>' +
      '<button data-f="all" class="' + (S.filter === 'all' ? 'on' : '') + '">All <b>' + S.hymns.length + '</b></button></div>' +
      '<input id="sq" type="search" placeholder="Number or title" value="' + esc(S.q) + '" autocomplete="off"></div><ul class="hl" id="hl"></ul>';
    $$('[data-f]', side).forEach(function (b) { b.addEventListener('click', function () { S.filter = b.dataset.f; renderSide(); }); });
    $('#sq').addEventListener('input', function (e) { S.q = e.target.value; fillList(); });
    fillList();
  }
  function fillList() {
    var f = HOG.fold(S.q);
    var list = S.hymns.map(function (h) { return hymn(h.number); }).filter(function (h) {
      if (S.filter === 'review' && !needsReview(h.number) && !(S.review[h.number] && S.draft.checked[h.number])) return false;
      if (S.filter === 'edited' && !isEdited(h.number)) return false;
      if (!f) return true;
      if (/^\d+$/.test(f)) return String(h.number).indexOf(f) === 0;
      return HOG.fold((h.title.yo || '') + ' ' + (h.title.en || '')).indexOf(f) >= 0;
    });
    var ul = $('#hl');
    ul.innerHTML = list.slice(0, 300).map(function (h) {
      var n = h.number, flags = (needsReview(n) ? '<i class="dot dot--red" title="Needs proofreading"></i>' : S.review[n] ? '<i class="dot dot--green" title="Checked, not yet published"></i>' : '') + (isEdited(n) ? '<i class="dot dot--blue" title="Edited, not yet published"></i>' : '');
      return '<li><a href="#' + n + '" data-n="' + n + '" class="' + (S.current === n ? 'on' : '') + '"><span class="n">' + n + '</span><span class="t"><b>' + esc(h.title.yo || '(no Yorùbá title)') + '</b><small>' + esc(h.title.en || '(no English title)') + '</small></span>' + flags + '</a></li>';
    }).join('') + (list.length > 300 ? '<li class="more">Type to narrow ' + list.length + ' hymns…</li>' : '') + (!list.length ? '<li class="more">' + (S.filter === 'review' ? 'Nothing left to proofread. 🎉' : S.filter === 'edited' ? 'No unpublished edits.' : 'No hymn matches.') + '</li>' : '');
    $$('a[data-n]', ul).forEach(function (a) { a.addEventListener('click', function (e) { e.preventDefault(); open(+a.dataset.n); }); });
  }
  function open(n) { S.current = n; S.tab = 'edit'; location.hash = n; render(); window.scrollTo(0, 0); }

  function renderMain() {
    var main = $('#main');
    if (!S.current) return dashboard(main);
    editor(main, S.current);
  }

  function dashboard(main) {
    var revList = Object.keys(S.review).map(Number).sort(function (a, b) { return a - b; });
    var left = revList.filter(needsReview), ch = changes();
    main.innerHTML = '<div class="dash"><h1>Welcome</h1><p class="muted">Connected to <b>' + esc(S.repo.owner + '/' + S.repo.repo) + '</b>. ' + S.hymns.length + ' hymns.</p>' +
      '<div class="cards"><div class="card card--red"><span class="big">' + left.length + '</span><span>to proofread</span></div><div class="card card--blue"><span class="big">' + ch.count + '</span><span>unpublished</span></div><div class="card"><span class="big">' + S.hymns.length + '</span><span>hymns</span></div></div>' +
      (left.length ? '<h2>Hymns to proofread</h2><p class="muted">The extraction flagged these. Open one, compare it with the printed book, fix it, then tick <b>Checked</b>.</p><ul class="revlist">' + left.map(function (n) {
        var h = hymn(n); return '<li><a href="#' + n + '" data-n="' + n + '"><span class="n">' + n + '</span><span><b>' + esc(h.title.yo || h.title.en) + '</b><small>' + esc(S.review[n][0]) + (S.review[n].length > 1 ? ' (+' + (S.review[n].length - 1) + ' more)' : '') + '</small></span></a></li>';
      }).join('') + '</ul>' : '<p class="alert alert--good">Every flagged hymn has been checked.</p>') +
      '<h2>How it works</h2><ol class="steps"><li>Pick a hymn on the left (or type its number).</li><li>Edit. Changes are kept in this browser as you type.</li><li>Press <b>Publish</b> at the top. The site updates about two minutes later.</li></ol></div>';
    $$('a[data-n]', main).forEach(function (a) { a.addEventListener('click', function (e) { e.preventDefault(); open(+a.dataset.n); }); });
  }

  /* ── Editor ──────────────────────────────────────────── */
  var YO_KEYS = ['ẹ', 'ọ', 'ṣ', 'Ẹ', 'Ọ', 'Ṣ', 'à', 'á', 'è', 'é', 'ì', 'í', 'ò', 'ó', 'ù', 'ú', 'ń', '̀', '́', '’'];
  var lastField = null;
  function editor(main, n) {
    var h = JSON.parse(JSON.stringify(hymn(n)));
    var issues = S.review[n] || [];
    var pub = S.hymns[n - 1];
    var sec = S.sections.find(function (s) { return n >= s.first && n <= s.last; });
    var prevN = n > 1 ? n - 1 : null, nextN = n < S.hymns.length ? n + 1 : null;
    function field(label, path, val, opts) {
      opts = opts || {};
      return '<label class="f' + (opts.cls ? ' ' + opts.cls : '') + '"><span>' + label + '</span><input data-p="' + path + '" value="' + esc(val == null ? '' : val) + '"' + (opts.lang ? ' lang="' + opts.lang + '"' : '') + ' placeholder="' + esc(opts.ph || '') + '"></label>';
    }
    function pair(label, key, ph) {
      var v = h[key] || {};
      return '<div class="pair"><span class="pair-l">' + label + '</span>' + field('Yorùbá', key + '.yo', v.yo, { lang: 'yo', ph: ph }) + field('English', key + '.en', v.en, { lang: 'en', ph: ph }) + '</div>';
    }
    function stanzaCard(st, i) {
      var isRef = st.type === 'refrain';
      return '<div class="stz' + (isRef ? ' stz--ref' : '') + '" data-i="' + i + '"><div class="stz-head">' +
        '<select data-sp="type"><option value="verse"' + (!isRef ? ' selected' : '') + '>Verse</option><option value="refrain"' + (isRef ? ' selected' : '') + '>Refrain</option></select>' +
        (isRef ? '' : '<input data-sp="number" type="number" min="1" value="' + esc(st.number) + '" class="num" aria-label="Verse number">') +
        '<span class="grow"></span><button data-act="up" title="Move up" aria-label="Move up">↑</button><button data-act="down" title="Move down" aria-label="Move down">↓</button><button data-act="dup" title="Duplicate" aria-label="Duplicate">⧉</button><button data-act="del" title="Delete" aria-label="Delete" class="danger">✕</button></div>' +
        '<div class="stz-cols"><label><span>Yorùbá <small>one line per line, empty if none</small></span><textarea data-sp="yo" lang="yo" rows="' + Math.max(4, (st.yo || []).length + 1) + '">' + esc((st.yo || []).join('\n')) + '</textarea></label>' +
        '<label><span>English <small>one line per line, empty if none</small></span><textarea data-sp="en" lang="en" rows="' + Math.max(4, (st.en || []).length + 1) + '">' + esc((st.en || []).join('\n')) + '</textarea></label></div></div>';
    }
    main.innerHTML = '<div class="ed">' +
      '<div class="ed-head"><button class="back" id="back" aria-label="Back to list">←</button><span class="ed-no">' + n + '</span><div class="ed-titles"><b lang="yo">' + esc(h.title.yo || '') + '</b><small>' + esc(h.title.en || '') + '</small></div>' +
      '<div class="ed-nav">' + (prevN ? '<button data-go="' + prevN + '" aria-label="Previous hymn">‹</button>' : '') + (nextN ? '<button data-go="' + nextN + '" aria-label="Next hymn">›</button>' : '') + '<a class="btn btn--ghost btn--sm" target="_blank" rel="noopener" href="' + esc(CFG.siteUrl) + '/hymns/' + n + '/">Live page ↗</a></div></div>' +
      (issues.length ? '<div class="review' + (S.draft.checked[n] ? ' review--done' : '') + '"><b>Flagged for proofreading</b><ul>' + issues.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul><label class="check"><input type="checkbox" id="chk"' + (S.draft.checked[n] ? ' checked' : '') + '> Checked against the book (removes it from the list when published)</label></div>' : '') +
      '<div class="live" id="live"></div>' +
      '<div class="ed-tabs"><button data-tab="edit" class="' + (S.tab === 'edit' ? 'on' : '') + '">Edit</button><button data-tab="preview" class="' + (S.tab === 'preview' ? 'on' : '') + '">Preview</button>' + (isEdited(n) ? '<button id="revert" class="danger-link">Undo my changes to this hymn</button>' : '') + '</div>' +
      '<div id="edit"' + (S.tab === 'edit' ? '' : ' hidden') + '>' +
      '<section class="box"><h3>Titles and details</h3>' + pair('Title', 'title') + pair('First line', 'first_line') +
      '<div class="grid3">' + field('Meter', 'meter', h.meter, { ph: 'e.g. C M or 8.7.8.7' }) + field('Words by', 'author', h.author, { ph: 'Author, if known' }) + '<label class="f"><span>Section</span><input value="' + esc(sec ? HOG.titleCase(sec.en) : (h.section && h.section.en) || '') + '" disabled></label></div>' +
      pair('Scripture', 'scripture') + pair('Note', 'note', 'e.g. Harvest (with refrain)') + '</section>' +
      '<section class="box"><div class="box-head"><h3>Stanzas</h3><button class="btn btn--ghost btn--sm" id="renum">Renumber verses 1, 2, 3…</button></div><div id="stz">' + (h.stanzas || []).map(stanzaCard).join('') + '</div>' +
      '<div class="row"><button class="btn btn--navy btn--sm" id="addv">+ Verse</button><button class="btn btn--green btn--sm" id="addr">+ Refrain</button></div></section></div>' +
      '<div id="preview"' + (S.tab === 'preview' ? '' : ' hidden') + '><div class="pv-lang"><button data-pl="both" class="on">Both</button><button data-pl="yo">Yorùbá</button><button data-pl="en">English</button></div><iframe id="pvf" title="Preview"></iframe></div>' +
      '<div class="yokeys" id="yokeys" aria-label="Yorùbá letters"' + (S.tab === 'edit' ? '' : ' hidden') + '>' + YO_KEYS.map(function (k) { return '<button type="button" data-k="' + k + '" title="' + (k === '̀' ? 'Low tone mark (after a letter)' : k === '́' ? 'High tone mark (after a letter)' : k) + '">' + (k.length === 1 && /[̀́]/.test(k) ? '◌' + k : k) + '</button>'; }).join('') + '</div></div>';

    function commit() {
      // Normalise text to NFC so typed tone marks combine the same way as the book.
      var clean = function (s) { return String(s).normalize('NFC'); };
      $$('[data-p]', main).forEach(function (inp) {
        var p = inp.dataset.p.split('.'), v = clean(inp.value).trim();
        if (p.length === 1) h[p[0]] = v || null;
        else { if (!h[p[0]] || typeof h[p[0]] !== 'object') h[p[0]] = { yo: null, en: null }; h[p[0]][p[1]] = v || null; if (!h[p[0]].yo && !h[p[0]].en) h[p[0]] = (p[0] === 'title' || p[0] === 'first_line') ? { yo: null, en: null } : null; }
      });
      h.title = h.title || { yo: null, en: null }; h.first_line = h.first_line || { yo: null, en: null };
      h.stanzas = $$('.stz', main).map(function (el) {
        var type = $('[data-sp=type]', el).value;
        var lines = function (k) { var a = clean($('[data-sp=' + k + ']', el).value).split('\n').map(function (l) { return l.replace(/\s+$/, ''); }).filter(function (l) { return l.trim(); }); return a.length ? a : null; };
        var st = { type: type };
        if (type === 'verse') st.number = parseInt(($('[data-sp=number]', el) || {}).value, 10) || null;
        st.yo = lines('yo'); st.en = lines('en');
        return st;
      });
      // Keep key order the same as the published files.
      var ordered = {}; ['number', 'title', 'first_line', 'section', 'meter', 'author', 'scripture', 'note', 'stanzas'].forEach(function (k) { if (k in h) ordered[k] = h[k]; });
      Object.keys(h).forEach(function (k) { if (!(k in ordered)) ordered[k] = h[k]; });
      ordered.number = n;
      if (canon(ordered) === S.orig[n]) delete S.draft.hymns[n]; else S.draft.hymns[n] = ordered;
      S.draft.base = S.draft.base || S.head;
      saveDraft(); live(); updateTop();
    }
    function live() {
      var cur = hymn(n), iss = HOG.check(cur);
      $('#live').innerHTML = iss.length ? '<details' + (issues.length ? '' : ' open') + '><summary>Automatic checks: ' + iss.length + ' to look at</summary><ul>' + iss.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></details>' : '<p class="ok">✓ Automatic checks pass</p>';
      if (S.tab === 'preview') preview();
    }
    var pvLang = 'both';
    function preview() {
      var cur = hymn(n), src = $('script[src*="render.js"]').getAttribute('src');
      var css = /core\/render\.js/.test(src) ? src.replace(/core\/render\.js.*/, 'assets/css/site.css') : src.replace(/js\/render\.js.*/, 'css/site.css');
      var doc = '<!DOCTYPE html><html data-lang="' + pvLang + '"><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700;800&family=Inter:wght@400;600&family=Literata:ital,opsz,wght@0,7..72,400;1,7..72,400&display=swap" rel="stylesheet"><link rel="stylesheet" href="' + new URL(css, location.href).href + '"><style>body{background:var(--paper);padding:16px}.st{animation:none}</style></head><body class="hymn-page"><div class="hymn-head" style="margin:0 0 16px"><span class="hymn-no" style="font-size:3rem">' + n + '</span><div><div style="font-family:var(--font-lyric);font-size:1.4rem">' + esc(cur.title.yo || '') + '</div><div style="color:#5a6a7a;font-style:italic;font-family:var(--font-lyric)">' + esc(cur.title.en || '') + '</div></div></div><div class="stanzas">' + HOG.stanzasHtml(cur) + '</div>' + (cur.author ? '<p class="author">Words: ' + esc(cur.author) + '</p>' : '') + '</body></html>';
      $('#pvf').srcdoc = doc;
    }
    function rebuildStanzas(list) { $('#stz').innerHTML = list.map(stanzaCard).join(''); commit(); }
    function currentStanzas() { commit(); return hymn(n).stanzas.slice(); }

    main.addEventListener('input', function (e) { if (e.target.matches('[data-p], [data-sp]')) commit(); });
    main.addEventListener('change', function (e) {
      if (e.target.matches('[data-sp=type]')) { var l = currentStanzas(); rebuildStanzas(l.map(function (s) { if (s.type === 'verse' && !s.number) s.number = l.filter(function (x) { return x.type === 'verse'; }).length; return s; })); }
    });
    main.addEventListener('focusin', function (e) { if (e.target.matches('input[lang], textarea')) lastField = e.target; });
    main.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (b) {
        var i = +b.closest('.stz').dataset.i, l = currentStanzas();
        if (b.dataset.act === 'up' && i > 0) l.splice(i - 1, 0, l.splice(i, 1)[0]);
        if (b.dataset.act === 'down' && i < l.length - 1) l.splice(i + 1, 0, l.splice(i, 1)[0]);
        if (b.dataset.act === 'dup') l.splice(i + 1, 0, JSON.parse(JSON.stringify(l[i])));
        if (b.dataset.act === 'del') { if (!confirm('Delete this stanza?')) return; l.splice(i, 1); }
        rebuildStanzas(l);
      }
      var k = e.target.closest('[data-k]');
      if (k && lastField) {
        var f = lastField, s = f.selectionStart, en = f.selectionEnd, ch = k.dataset.k;
        f.value = f.value.slice(0, s) + ch + f.value.slice(en); f.focus(); f.selectionStart = f.selectionEnd = s + ch.length; commit();
      }
      var g = e.target.closest('[data-go]'); if (g) open(+g.dataset.go);
      var t = e.target.closest('[data-tab]');
      if (t) { S.tab = t.dataset.tab; $$('[data-tab]', main).forEach(function (x) { x.classList.toggle('on', x === t); }); $('#edit').hidden = S.tab !== 'edit'; $('#preview').hidden = S.tab !== 'preview'; $('#yokeys').hidden = S.tab !== 'edit'; if (S.tab === 'preview') preview(); }
      var pl = e.target.closest('[data-pl]');
      if (pl) { pvLang = pl.dataset.pl; $$('[data-pl]', main).forEach(function (x) { x.classList.toggle('on', x === pl); }); preview(); }
    });
    $('#back').addEventListener('click', function () { S.current = null; history.replaceState(null, '', location.pathname); render(); });
    $('#addv').addEventListener('click', function () { var l = currentStanzas(); l.push({ type: 'verse', number: l.filter(function (s) { return s.type === 'verse'; }).length + 1, yo: null, en: null }); rebuildStanzas(l); var last = $$('.stz', main).pop(); last.scrollIntoView({ behavior: 'smooth', block: 'center' }); $('textarea', last).focus(); });
    $('#addr').addEventListener('click', function () { var l = currentStanzas(); var at = l.findIndex(function (s) { return s.type === 'verse'; }); l.splice(at >= 0 ? at + 1 : l.length, 0, { type: 'refrain', yo: null, en: null }); rebuildStanzas(l); });
    $('#renum').addEventListener('click', function () { var c = 0; rebuildStanzas(currentStanzas().map(function (s) { if (s.type === 'verse') s.number = ++c; return s; })); toast('Verses renumbered.'); });
    if ($('#chk')) $('#chk').addEventListener('change', function (e) { if (e.target.checked) S.draft.checked[n] = true; else delete S.draft.checked[n]; saveDraft(); $('.review').classList.toggle('review--done', e.target.checked); updateTop(); fillList(); });
    if ($('#revert')) $('#revert').addEventListener('click', function () { if (!confirm('Undo your unpublished changes to hymn ' + n + '?')) return; delete S.draft.hymns[n]; saveDraft(); render(); });
    live();
    void pub;
  }

  function updateTop() {
    var ch = changes(), b = $('#pub');
    if (!b) return;
    b.disabled = !ch.count; b.classList.toggle('pill--on', !!ch.count);
    b.textContent = ch.count ? 'Publish ' + ch.count + ' change' + (ch.count > 1 ? 's' : '') : 'All published';
    var side = $('#side'); if (side) { var tabs = $$('.tabs b', side); if (tabs[0]) tabs[0].textContent = Object.keys(S.review).filter(function (x) { return needsReview(+x); }).length; if (tabs[1]) tabs[1].textContent = ch.edited.length; }
  }

  /* ── Publish ─────────────────────────────────────────── */
  function publishDialog() {
    var ch = changes();
    if (!ch.count) return;
    var msg = (ch.edited.length ? 'Edit hymn' + (ch.edited.length > 1 ? 's ' : ' ') + ch.edited.join(', ') : '') + (ch.edited.length && ch.checked.length ? '; ' : '') + (ch.checked.length ? 'proofread ' + ch.checked.join(', ') : '');
    msg = msg.charAt(0).toUpperCase() + msg.slice(1);
    var d = document.createElement('div'); d.className = 'modal';
    d.innerHTML = '<div class="modal-card"><h2>Publish</h2>' +
      (ch.edited.length ? '<p><b>Edited:</b> ' + ch.edited.map(function (n) { return n + ' <small>' + esc(hymn(n).title.yo || hymn(n).title.en || '') + '</small>'; }).join(', ') + '</p>' : '') +
      (ch.checked.length ? '<p><b>Marked as checked:</b> ' + ch.checked.join(', ') + '</p>' : '') +
      '<label class="f"><span>Note for the history (optional)</span><input id="pm" value="' + esc(msg) + '"></label>' +
      '<p class="muted">The site rebuilds after publishing and is live in about two minutes.</p>' +
      '<div class="row"><button class="btn btn--red" id="pgo">Publish now</button><button class="btn btn--ghost" id="pno">Cancel</button></div></div>';
    document.body.appendChild(d);
    $('#pno', d).addEventListener('click', function () { d.remove(); });
    $('#pgo', d).addEventListener('click', function () {
      var m = $('#pm', d).value.trim() || msg; d.remove(); publish(m);
    });
  }
  function publish(message) {
    busy(true, 'Publishing…');
    // Always rebuild the files from the latest version on GitHub, so edits made elsewhere are kept.
    loadRepo().then(function (latest) {
      var byN = {}; latest.hymns.forEach(function (h) { byN[h.number] = h; });
      var ch = changes();
      ch.edited.forEach(function (n) { byN[n] = S.draft.hymns[n]; });
      var hymns = Object.keys(byN).map(Number).sort(function (a, b) { return a - b; }).map(function (n) { return byN[n]; });
      var review = JSON.parse(JSON.stringify(latest.review));
      ch.checked.forEach(function (n) { delete review[n]; });
      var files = [];
      if (ch.edited.length) files.push({ path: FILES.hymns, content: JSON.stringify({ hymns: hymns }, null, 2) + '\n' });
      if (ch.checked.length) files.push({ path: FILES.review, content: JSON.stringify({ _about: 'Hymns flagged for proofreading. The console removes a hymn from this list when it is marked as checked.', hymns: review }, null, 2) + '\n' });
      return commitFiles(files, message).then(function () {
        S.draft = { hymns: {}, checked: {}, base: null }; ls.del('draft');
        return loadRepo();
      });
    }).then(function (d) {
      applyLoaded(d); busy(false); render();
      toast('Published. The site will update in about two minutes.', 'good');
    }).catch(function (e) { busy(false); toast('Not published: ' + friendly(e) + ' Your changes are still saved here.', 'bad'); });
  }

  /* ── Start ───────────────────────────────────────────── */
  window.addEventListener('beforeunload', function (e) { clearTimeout(saveTimer); if (S.token && changes().count) ls.set('draft', JSON.stringify(S.draft)); });
  var h0 = parseInt(location.hash.slice(1), 10); if (h0) S.current = h0;
  window.addEventListener('hashchange', function () { var n = parseInt(location.hash.slice(1), 10); if (S.hymns.length && n >= 1 && n <= S.hymns.length && n !== S.current) open(n); });
  if (S.token) connect(false); else viewConnect();
})();
