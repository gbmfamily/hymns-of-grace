/* Hymns of Grace Console.
   A static app: it reads and writes the GitHub repository straight from the browser with a
   fine-grained token kept in this browser's localStorage. One publish = one commit.
   No server, no framework. Needs config.js and render.js (HOG). */
(function () {
  'use strict';
  var CFG = window.HOG_CONFIG, HOG = window.HOG, esc = HOG.esc;
  var P = CFG.prefix || 'hogadmin.';
  var API = CFG.api || 'https://api.github.com';
  var FILES = { hymns: 'data/hymns.json', review: 'data/review.json', sections: 'data/sections.json', sched: 'data/hymn-of-the-day.json' };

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
    draft: { hymns: {}, checked: {}, sched: {}, base: null },  // unpublished edits
    sched: {},             // date -> {hymns, note} as published
    tree: {}, version: null, page: null,
    view: 'list', filter: 'review', q: '', current: null, tab: 'edit'
  };
  function loadDraft() { try { var d = JSON.parse(ls.get('draft') || 'null'); if (d && d.hymns) { S.draft = d; S.draft.sched = d.sched || {}; } } catch (e) { /* ignore */ } }
  var saveTimer;
  function saveDraft() { clearTimeout(saveTimer); saveTimer = setTimeout(function () { ls.set('draft', JSON.stringify(S.draft)); }, 250); }

  var canon = function (h) { return JSON.stringify(h); };
  function hymn(n) { return S.draft.hymns[n] || S.hymns[n - 1]; }
  function isEdited(n) { return !!S.draft.hymns[n] && canon(S.draft.hymns[n]) !== S.orig[n]; }
  function needsReview(n) { return !!S.review[n] && !S.draft.checked[n]; }
  function changes() {
    var edited = Object.keys(S.draft.hymns).map(Number).filter(isEdited).sort(function (a, b) { return a - b; });
    var checked = Object.keys(S.draft.checked).map(Number).filter(function (n) { return S.draft.checked[n] && S.review[n]; }).sort(function (a, b) { return a - b; });
    var sched = schedChanged();
    return { edited: edited, checked: checked, sched: sched, count: edited.length + checked.length + sched.length };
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
        return Promise.all([readFile(map, FILES.hymns), readFile(map, FILES.review), readFile(map, FILES.sections), readFile(map, 'site-version.json'), readFile(map, FILES.sched)]).then(function (r) {
          var ver = { version: '0.0.0', installed: [] }; try { if (r[3]) ver = JSON.parse(r[3]); } catch (e) { /* keep default */ }
          return { head: head, tree: map, version: ver, hymns: r[0] ? JSON.parse(r[0]).hymns : null, review: r[1] ? JSON.parse(r[1]).hymns || {} : {}, sections: r[2] ? JSON.parse(r[2]) : [], sched: r[4] ? JSON.parse(r[4]).days || {} : {} };
        });
      });
    });
  }
  function applyLoaded(d) {
    S.head = d.head; S.tree = d.tree; S.version = d.version;
    S.hymns = (d.hymns || []).slice().sort(function (a, b) { return a.number - b.number; });
    S.orig = {}; S.hymns.forEach(function (h) { S.orig[h.number] = canon(h); });
    S.review = d.review; S.sections = d.sections; S.sched = d.sched || {};
    S.draft.sched = S.draft.sched || {};
    Object.keys(S.draft.sched).forEach(function (k) { if (sameEntry(S.draft.sched[k], S.sched[k])) delete S.draft.sched[k]; });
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
      return gh('GET', '/git/ref/heads/' + encodeURIComponent(S.repo.branch)).catch(function (e) {
        if (e.status !== 409 && e.status !== 404) throw e;
        busy(true, 'Starting the empty repository…');
        return gh('PUT', '/contents/site-version.json', { message: 'Start repository', content: textToB64(JSON.stringify({ version: '0.0.0', installed: [] }, null, 2) + '\n'), branch: S.repo.branch });
      }).then(loadRepo).then(function (d) { loadDraft(); applyLoaded(d); busy(false); if (!d.hymns) viewUpdates(); else render(); });
    }).catch(function (e) {
      busy(false);
      if (e.status === 401) { ls.del('token'); S.token = null; }
      viewConnect(friendly(e));
    });
  }

  /* ── Updates: install code changes from a .gbmh file ── */
  var FORMAT = 'gbm-hymns-update';
  var CONTENT_FILES = [FILES.hymns, FILES.review, FILES.sched];   // owned by the console user, never overwritten by default
  function bytesOf(f) {
    if (f.encoding === 'base64') { var bin = atob(f.content), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
    return new TextEncoder().encode(f.content);
  }
  function blobSha(bytes) {            // same as `git hash-object`
    var head = new TextEncoder().encode('blob ' + bytes.length + '\0');
    var all = new Uint8Array(head.length + bytes.length); all.set(head); all.set(bytes, head.length);
    return crypto.subtle.digest('SHA-1', all).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    });
  }
  function cmpVer(a, b) {
    a = String(a || '0').split('.').map(Number); b = String(b || '0').split('.').map(Number);
    for (var i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0);
    return 0;
  }
  function md(s) {
    var out = [], list = false;
    String(s || '').split(/\n/).forEach(function (line) {
      var t = esc(line).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>');
      if (/^\s*[-*] /.test(line)) { if (!list) { out.push('<ul>'); list = true; } out.push('<li>' + t.replace(/^\s*[-*] /, '') + '</li>'); return; }
      if (list) { out.push('</ul>'); list = false; }
      if (/^#{1,3} /.test(line)) out.push('<h4>' + t.replace(/^#+ /, '') + '</h4>');
      else if (line.trim()) out.push('<p>' + t + '</p>');
    });
    if (list) out.push('</ul>');
    return out.join('');
  }
  var STATUS = {
    'new': ['New', true], same: ['Already up to date', false], update: ['Update', true],
    conflict: ['You changed this since (kept unless you tick it)', false], content: ['Your hymns (kept unless you tick it)', false],
    remove: ['Remove', true]
  };
  var U = null; // the update file being looked at

  function analyse(pkg) {
    var paths = Object.keys(pkg.files);
    return Promise.all(paths.map(function (p) {
      var f = pkg.files[p];
      return blobSha(bytesOf(f)).then(function (sha) {
        var cur = S.tree[p];
        var st = cur === undefined ? 'new' : cur === sha ? 'same' : (f.base && cur !== f.base ? 'conflict' : 'update');
        if (st === 'update' && CONTENT_FILES.indexOf(p) >= 0 && !f.base) st = 'content';
        return { path: p, status: st, pick: STATUS[st][1] };
      });
    })).then(function (rows) {
      (pkg.delete || []).forEach(function (p) { if (S.tree[p] !== undefined) rows.push({ path: p, status: 'remove', pick: true }); });
      rows.sort(function (a, b) { return a.path < b.path ? -1 : 1; });
      return rows;
    });
  }

  function updatesHtml() {
    var v = S.version || { version: '0.0.0', installed: [] };
    var none = cmpVer(v.version, '0.0.0') === 0;
    var drafts = changes().count;
    var h = '<div class="upd"><h1>Updates</h1>' +
      '<p class="muted">' + (none ? 'Nothing installed yet. Choose the install file (<code>hymns-of-grace-install-1.0.0.gbmh</code>) to put the whole site in place.' : 'Installed version <b>' + esc(v.version) + '</b>.') + '</p>' +
      (drafts ? '<p class="alert alert--bad">You have ' + drafts + ' unpublished change' + (drafts > 1 ? 's' : '') + '. Publish or discard them before installing an update.</p>' : '') +
      '<label class="filepick"><input type="file" id="ufile" accept=".gbmh,.json"' + (drafts ? ' disabled' : '') + '><span class="btn btn--navy">' + (none ? 'Choose the install file…' : 'Open an update file…') + '</span><span id="uname" class="muted"></span></label>' +
      '<div id="upkg"></div>';
    if (v.installed && v.installed.length) {
      h += '<h2>History</h2><ul class="hist">' + v.installed.slice().reverse().map(function (i) {
        return '<li><b>' + esc(i.version) + '</b> ' + esc(i.title || '') + '<small>' + esc(new Date(i.installedAt).toLocaleString()) + ' · ' + (i.files || 0) + ' file' + (i.files === 1 ? '' : 's') + '</small></li>';
      }).join('') + '</ul>';
    }
    if (S.hymns.length) h += '<h2>A copy of the hymns</h2><p class="muted">If the developer asks for the live hymns (to prepare a content update or look into a problem), send them this file. It includes unpublished edits.</p><button class="btn btn--ghost" id="ucopy">Download a copy of the content</button>';
    return h + '</div>';
  }
  function bindUpdates(root) {
    var inp = $('#ufile', root);
    if (inp) inp.addEventListener('change', function () {
      var file = inp.files[0]; if (!file) return;
      $('#uname', root).textContent = file.name;
      file.text().then(function (t) {
        var pkg; try { pkg = JSON.parse(t); } catch (e) { throw new Error('This is not an update file (it is not valid JSON).'); }
        if (!pkg || pkg.format !== FORMAT || !pkg.files || typeof pkg.files !== 'object') throw new Error('This is not a Hymns of Grace update file' + (pkg && pkg.format ? ' (it is a “' + pkg.format + '” file, for another site)' : '') + '.');
        busy(true, 'Checking ' + Object.keys(pkg.files).length + ' files…');
        return analyse(pkg).then(function (rows) { busy(false); U = { pkg: pkg, rows: rows }; showPkg(root); });
      }).catch(function (e) { busy(false); $('#upkg', root).innerHTML = '<p class="alert alert--bad">' + esc(e.message) + '</p>'; });
    });
    var cp = $('#ucopy', root);
    if (cp) cp.addEventListener('click', function () {
      var byN = {}; S.hymns.forEach(function (h) { byN[h.number] = hymn(h.number); });
      var review = JSON.parse(JSON.stringify(S.review)); Object.keys(S.draft.checked).forEach(function (n) { if (S.draft.checked[n]) delete review[n]; });
      var files = {};
      files[FILES.hymns] = JSON.stringify({ hymns: S.hymns.map(function (h) { return byN[h.number]; }) }, null, 2) + '\n';
      files[FILES.review] = JSON.stringify({ _about: 'Hymns flagged for proofreading. The console removes a hymn from this list when it is marked as checked.', hymns: review }, null, 2) + '\n';
      files[FILES.sched] = schedFileText(schedDays());
      var pkg = { format: 'gbm-hymns-backup', created: new Date().toISOString(), version: (S.version || {}).version || '0.0.0', files: files, media: [] };
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(pkg)], { type: 'application/json' }));
      a.download = 'hymns-content-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
    });
  }
  function showPkg(root) {
    var pkg = U.pkg, v = S.version || { version: '0.0.0' };
    var installed = cmpVer(v.version, '0.0.0') > 0;
    var older = installed && !pkg.full && cmpVer(pkg.version, v.version) <= 0;
    var needs = pkg.requires && cmpVer(v.version, pkg.requires) < 0 && !pkg.full;
    var box = $('#upkg', root);
    box.innerHTML = '<div class="upkg"><div class="upkg-head"><span class="ver">' + esc(pkg.version) + '</span><div><b>' + esc(pkg.title || 'Update') + '</b><small>' + (pkg.full ? 'Whole site · ' : '') + 'made ' + esc(pkg.created ? new Date(pkg.created).toLocaleString() : '') + '</small></div></div>' +
      (pkg.notes ? '<div class="notes">' + md(pkg.notes) + '</div>' : '') +
      (needs ? '<p class="alert alert--bad">This update needs version ' + esc(pkg.requires) + ' or later first. Install the updates in between, in order.</p>' : '') +
      (older ? '<p class="alert alert--warn">This is not newer than what is installed (' + esc(v.version) + '). You may already have it. Installing again is safe and can repair files.</p>' : '') +
      '<ul class="ufiles">' + U.rows.map(function (r, i) {
        return '<li class="st-' + r.status + '"><label><input type="checkbox" data-ui="' + i + '"' + (r.pick ? ' checked' : '') + (r.status === 'same' ? ' disabled' : '') + '><code>' + esc(r.path) + '</code><span class="ust">' + STATUS[r.status][0] + '</span></label></li>';
      }).join('') + '</ul>' +
      '<div class="row"><button class="btn btn--red" id="ugo"' + (needs ? ' disabled' : '') + '>Install</button><span class="muted" id="ucount"></span></div></div>';
    function count() { var n = U.rows.filter(function (r) { return r.pick; }).length; $('#ucount', box).textContent = n + ' file' + (n === 1 ? '' : 's') + ' will change'; }
    count();
    $$('[data-ui]', box).forEach(function (c) { c.addEventListener('change', function () { U.rows[+c.dataset.ui].pick = c.checked; count(); }); });
    $('#ugo', box).addEventListener('click', install);
  }
  function install() {
    var pkg = U.pkg, picked = U.rows.filter(function (r) { return r.pick; });
    var v = S.version || { version: '0.0.0', installed: [] };
    var nv = { version: cmpVer(pkg.version, v.version) > 0 ? pkg.version : v.version, installed: (v.installed || []).concat([{ version: pkg.version, title: pkg.title || '', installedAt: new Date().toISOString(), files: picked.length }]) };
    var files = picked.filter(function (r) { return r.status !== 'remove'; }).map(function (r) {
      var f = pkg.files[r.path];
      return f.encoding === 'base64' ? { path: r.path, base64: f.content, mode: f.mode } : { path: r.path, content: f.content, mode: f.mode };
    });
    files.push({ path: 'site-version.json', content: JSON.stringify(nv, null, 2) + '\n' });
    var dels = picked.filter(function (r) { return r.status === 'remove'; }).map(function (r) { return r.path; });
    busy(true, 'Installing ' + pkg.version + ' (' + picked.length + ' files)…');
    commitFiles(files, 'Install update ' + pkg.version + ': ' + (pkg.title || ''), dels).then(function () {
      U = null;
      return loadRepo();
    }).then(function (d) {
      loadDraft(); applyLoaded(d); busy(false);
      var root = S.hymns.length && $('#main') ? $('#main') : app;
      var body = '<div class="upd"><h1>Installed ' + esc(nv.version) + '</h1><p>The change is on GitHub. The site rebuilds now.</p><ol class="steps">' +
        (nv.installed.length === 1 ? '<li>On GitHub open the repository → <b>Settings → Pages</b> → Source: <b>GitHub Actions</b> (if not done yet).</li>' : '') +
        '<li>Open <b>Actions</b> and wait for the green tick (about two minutes). If a run failed, open it and click <b>Re-run all jobs</b>.</li>' +
        '<li>Then refresh this page with <b>Ctrl+Shift+R</b> (Mac: <b>Cmd+Shift+R</b>) so the console updates itself too.</li></ol>' +
        '<div class="row"><a class="btn btn--navy" href="https://github.com/' + esc(S.repo.owner + '/' + S.repo.repo) + '/actions" target="_blank" rel="noopener">Open Actions</a><button class="btn btn--red" id="udone">' + (S.hymns.length ? 'Back to the hymns' : 'Done') + '</button></div></div>';
      if (S.hymns.length) { S.page = null; render(); $('#main').innerHTML = body; } else { app.innerHTML = '<div class="connect"><div class="connect-card connect-card--wide">' + LOGO + body + '</div></div>'; }
      $('#udone').addEventListener('click', function () { if (S.hymns.length) render(); else viewUpdates(); });
      void root;
    }).catch(function (e) {
      busy(false);
      var msg = /workflow/i.test(e.message) ? 'GitHub refused because this update changes the build workflow and the key lacks permission. Edit the key on GitHub and set Workflows: Read and write, then try again.' : friendly(e);
      toast('Not installed: ' + msg, 'bad');
    });
  }
  function viewUpdates() {
    if (S.hymns.length) { S.page = 'updates'; S.current = null; render(); return; }
    app.innerHTML = '<div class="connect"><div class="connect-card connect-card--wide">' + LOGO + updatesHtml() +
      '<div class="row"><button class="btn btn--ghost" id="out">Use another key</button></div></div></div>';
    bindUpdates(app);
    $('#out').addEventListener('click', disconnect);
  }

  /* ── Main layout ─────────────────────────────────────── */
  function render() {
    var ch = changes();
    app.innerHTML = '<header class="top">' +
      '<a class="top-brand" href="#" id="home">' + LOGO + '<span>Hymns of Grace <small>Console</small></span></a>' +
      '<div class="top-right">' +
      '<button class="pill pill--ghost' + (S.page === 'schedule' && !S.current ? ' pill--cur' : '') + '" id="hotd">Hymn of the day</button>' +
      '<button class="pill' + (ch.count ? ' pill--on' : '') + '" id="pub" ' + (ch.count ? '' : 'disabled') + '>' + (ch.count ? 'Publish ' + ch.count + ' change' + (ch.count > 1 ? 's' : '') : 'All published') + '</button>' +
      '<details class="menu"><summary aria-label="Menu">⋯</summary><div class="menu-list">' +
      '<a href="' + esc(CFG.siteUrl) + '/" target="_blank" rel="noopener">Open the site</a>' +
      '<a href="https://github.com/' + esc(S.repo.owner + '/' + S.repo.repo) + '/actions" target="_blank" rel="noopener">Build status (Actions)</a>' +
      '<button id="upd">Updates' + (S.version && S.version.version !== '0.0.0' ? ' <small>(' + esc(S.version.version) + ')</small>' : '') + '</button><button id="reload">Reload from GitHub</button><button id="backup">Download hymns.json</button>' +
      (ch.count ? '<button id="discard" class="danger">Discard all unpublished changes</button>' : '') +
      '<button id="out">Disconnect this browser</button></div></details></div></header>' +
      '<div class="shell' + (S.current || S.page ? ' has-current' : '') + '"><aside class="side" id="side"></aside><main class="main" id="main"></main></div>';
    $('#home').addEventListener('click', function (e) { e.preventDefault(); S.current = null; S.page = null; render(); });
    $('#pub').addEventListener('click', publishDialog);
    $('#reload').addEventListener('click', function () { busy(true, 'Reloading…'); loadRepo().then(function (d) { applyLoaded(d); busy(false); render(); toast('Up to date with GitHub.'); }).catch(function (e) { busy(false); toast(friendly(e), 'bad'); }); });
    $('#backup').addEventListener('click', function () {
      var all = S.hymns.map(function (h) { return hymn(h.number); });
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ hymns: all }, null, 2) + '\n'], { type: 'application/json' }));
      a.download = 'hymns-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
    });
    $('#upd').addEventListener('click', viewUpdates);
    $('#hotd').addEventListener('click', function () { S.page = 'schedule'; S.current = null; history.replaceState(null, '', location.pathname); render(); window.scrollTo(0, 0); });
    if ($('#discard')) $('#discard').addEventListener('click', function () {
      if (!confirm('Throw away every unpublished change on this computer?')) return;
      S.draft = { hymns: {}, checked: {}, sched: {}, base: S.head }; saveDraft(); render();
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
  function open(n) { S.page = null; S.current = n; S.tab = 'edit'; location.hash = n; render(); window.scrollTo(0, 0); }

  function renderMain() {
    var main = $('#main');
    if (S.page === 'updates' && !S.current) { main.innerHTML = updatesHtml(); return bindUpdates(main); }
    if (S.page === 'schedule' && !S.current) return scheduleView(main);
    if (!S.current) return dashboard(main);
    editor(main, S.current);
  }

  function dashboard(main) {
    var revList = Object.keys(S.review).map(Number).sort(function (a, b) { return a - b; });
    var left = revList.filter(needsReview), ch = changes();
    main.innerHTML = '<div class="dash"><h1>Welcome</h1><p class="muted">Connected to <b>' + esc(S.repo.owner + '/' + S.repo.repo) + '</b>. ' + S.hymns.length + ' hymns.</p>' +
      '<div class="cards"><div class="card card--red"><span class="big">' + left.length + '</span><span>to proofread</span></div><div class="card card--blue"><span class="big">' + ch.count + '</span><span>unpublished</span></div><a class="card card--link" href="#" id="dash-hotd"><span class="big">' + resolveDay(todayLagos()).number + '</span><span>hymn of the day ›</span></a></div>' +
      (left.length ? '<h2>Hymns to proofread</h2><p class="muted">The extraction flagged these. Open one, compare it with the printed book, fix it, then tick <b>Checked</b>.</p><ul class="revlist">' + left.map(function (n) {
        var h = hymn(n); return '<li><a href="#' + n + '" data-n="' + n + '"><span class="n">' + n + '</span><span><b>' + esc(h.title.yo || h.title.en) + '</b><small>' + esc(S.review[n][0]) + (S.review[n].length > 1 ? ' (+' + (S.review[n].length - 1) + ' more)' : '') + '</small></span></a></li>';
      }).join('') + '</ul>' : '<p class="alert alert--good">Every flagged hymn has been checked.</p>') +
      '<h2>How it works</h2><ol class="steps"><li>Pick a hymn on the left (or type its number).</li><li>Edit. Changes are kept in this browser as you type.</li><li>Press <b>Publish</b> at the top. The site updates about two minutes later.</li></ol></div>';
    $$('a[data-n]', main).forEach(function (a) { a.addEventListener('click', function (e) { e.preventDefault(); open(+a.dataset.n); }); });
    $('#dash-hotd').addEventListener('click', function (e) { e.preventDefault(); $('#hotd').click(); });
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

  /* ── Hymn of the day schedule ───────────────────────── */
  // Published schedule is S.sched ({date: {hymns, note}}). Unpublished changes are S.draft.sched:
  // {date: entry} to set a day, {date: null} to clear it. Publishing applies them on top of the
  // latest file on GitHub, so nothing set elsewhere is lost.
  var WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function addDays(date, k) { return new Date((HOG.dayNumber(date) + k) * 864e5).toISOString().slice(0, 10); }
  function niceDay(date) { var d = new Date(HOG.dayNumber(date) * 864e5); return WD[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); }
  function todayLagos() { return HOG.hotdDate(new Date(), 'Africa/Lagos'); }
  function schedEntry(date) {
    if (S.draft.sched && date in S.draft.sched) return S.draft.sched[date];
    return S.sched[date] || null;
  }
  function schedDays() {
    var all = {}; Object.keys(S.sched).forEach(function (d) { all[d] = S.sched[d]; });
    Object.keys(S.draft.sched || {}).forEach(function (d) { if (S.draft.sched[d]) all[d] = S.draft.sched[d]; else delete all[d]; });
    return all;
  }
  function sameEntry(a, b) { return JSON.stringify(a || null) === JSON.stringify(b || null); }
  function schedChanged() { return Object.keys(S.draft.sched || {}).filter(function (d) { return !sameEntry(S.draft.sched[d], S.sched[d]); }).sort(); }
  function setDay(date, entry) {
    S.draft.sched = S.draft.sched || {};
    if (sameEntry(entry, S.sched[date])) delete S.draft.sched[date]; else S.draft.sched[date] = entry;
    saveDraft();
  }
  function resolveDay(date) {
    return HOG.hotdResolve({ fallback: { epoch: HOG.HOTD_DEFAULT.epoch, step: HOG.HOTD_DEFAULT.step, count: S.hymns.length }, days: schedDays() }, date);
  }
  // "245, 12" / "245 12" / "245;12" / "245+12" -> {list, bad}
  function parseNums(s) {
    var list = [], bad = [];
    String(s || '').split(/[\s,;+\/&]+/).filter(Boolean).forEach(function (t) {
      var n = /^\d+$/.test(t) ? +t : NaN;
      if (n >= 1 && n <= S.hymns.length) { if (list.indexOf(n) < 0) list.push(n); } else bad.push(t);
    });
    return { list: list, bad: bad };
  }
  function hymnLabel(n) { var h = hymn(n); return h ? (h.title.yo || h.title.en || '') : ''; }
  function entryHtml(e) {
    return e.hymns.map(function (n, i) { return '<span class="sc-h' + (i ? ' sc-h--x' : '') + '"><b>' + n + '</b> ' + esc(hymnLabel(n)) + '</span>'; }).join('') + (e.note ? '<span class="sc-note">' + esc(e.note) + '</span>' : '');
  }

  // CSV: date,hymns,note. Hymn numbers separated by spaces (or ; / +). "clear" empties a day.
  function csvCell(v) { v = String(v == null ? '' : v); return /[",\n\r;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function parseCsv(text) {
    text = text.replace(/^﻿/, '');
    var first = text.split(/\r?\n/)[0] || '', delim = (first.split(';').length > first.split(',').length) ? ';' : (first.indexOf('\t') >= 0 && first.indexOf(',') < 0 ? '\t' : ',');
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
      if (c === '"') q = true;
      else if (c === delim) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }
  function downloadTemplate() {
    var from = todayLagos(), days = schedDays(), lines = ['date,hymns,note'], seen = {};
    for (var k = 0; k < 92; k++) { var d = addDays(from, k), e = days[d]; seen[d] = 1; lines.push([d, e ? e.hymns.join(' ') : '', e && e.note ? e.note : ''].map(csvCell).join(',')); }
    Object.keys(days).sort().forEach(function (d) { if (d > from && !seen[d]) lines.push([d, days[d].hymns.join(' '), days[d].note || ''].map(csvCell).join(',')); });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }));
    a.download = 'hymn-of-the-day-' + from + '.csv'; a.click();
  }
  function checkCsv(text) {
    var rows = parseCsv(text), errors = [], items = [], dates = {};
    rows.forEach(function (r, i) {
      var line = i + 1, date = (r[0] || '').trim(), nums = (r[1] || '').trim(), note = (r[2] || '').trim();
      if (!date && !nums && !note) return;
      if (i === 0 && /date/i.test(date)) return;                       // header
      var d = HOG.parseDay(date);
      if (!d) { errors.push('Line ' + line + ': “' + date + '” is not a date. Use 2026-12-25 or 25/12/2026.'); return; }
      if (dates[d]) { errors.push('Line ' + line + ': ' + niceDay(d) + ' is already on line ' + dates[d] + '.'); return; }
      dates[d] = line;
      if (!nums && !note) return;                                         // empty template row
      if (/^(clear|none|-)$/i.test(nums)) { items.push({ line: line, date: d, entry: null }); return; }
      var p = parseNums(nums);
      if (p.bad.length) { errors.push('Line ' + line + ' (' + niceDay(d) + '): ' + p.bad.map(function (b) { return '“' + b + '”'; }).join(', ') + ' is not a hymn number (1 to ' + S.hymns.length + ').'); return; }
      if (!p.list.length) { errors.push('Line ' + line + ' (' + niceDay(d) + '): has a note but no hymn number.'); return; }
      items.push({ line: line, date: d, entry: note ? { hymns: p.list, note: note.slice(0, 200) } : { hymns: p.list } });
    });
    items.forEach(function (it) {
      var cur = schedEntry(it.date);
      it.kind = !it.entry ? (cur ? 'clear' : 'same') : !cur ? 'new' : sameEntry(cur, it.entry) ? 'same' : 'replace';
      it.cur = cur;
    });
    return { errors: errors, items: items };
  }

  var SC = { past: false, edit: null, csv: null };
  function scheduleView(main) {
    var today = todayLagos(), days = schedDays(), t = resolveDay(today), changed = schedChanged();
    var later = Object.keys(days).filter(function (d) { return d >= addDays(today, 21); }).sort();
    var past = Object.keys(days).filter(function (d) { return d < today; }).sort().reverse();
    var edit = SC.edit || { date: addDays(today, 1) }, ee = schedEntry(edit.date);
    var rows = '';
    for (var k = 0; k < 21; k++) rows += dayRow(addDays(today, k), k === 0);
    function dayRow(d, isToday) {
      var e = days[d], r = resolveDay(d), ch = S.draft.sched && d in S.draft.sched && !sameEntry(S.draft.sched[d], S.sched[d]);
      return '<li class="sc-row' + (e ? ' sc-row--set' : '') + (isToday ? ' sc-row--today' : '') + (ch ? ' sc-row--ch' : '') + '">' +
        '<span class="sc-date">' + (isToday ? '<em>Today</em>' : '') + niceDay(d) + '</span>' +
        '<span class="sc-what">' + (e ? entryHtml(e) : '<span class="sc-h sc-h--auto"><b>' + r.number + '</b> ' + esc(hymnLabel(r.number)) + '</span><span class="sc-auto">Automatic</span>') + (ch ? '<span class="sc-unpub">Not yet published</span>' : '') + '</span>' +
        '<span class="sc-act"><button class="btn btn--ghost btn--sm" data-sc-edit="' + d + '">' + (e ? 'Change' : 'Set') + '</button>' + (e ? '<button class="btn btn--ghost btn--sm danger" data-sc-clear="' + d + '" aria-label="Clear ' + niceDay(d) + '">✕</button>' : '') + '</span></li>';
    }
    main.innerHTML = '<div class="dash sc"><h1>Hymn of the day</h1>' +
      '<p class="muted">The hymns site and gbmfamily.org both show the hymn set here, by Nigerian time. Days you leave empty get an automatic hymn, the same on both sites.</p>' +
      '<div class="sc-today"><span class="sc-k">Today · ' + niceDay(today) + '</span><span class="sc-big">' + t.number + '</span><span><b>' + esc(hymnLabel(t.number)) + '</b><small>' + (t.scheduled ? (t.note ? esc(t.note) + ' · ' : '') + 'set by you' + (t.extra.length ? ', also ' + t.extra.join(', ') : '') : 'automatic') + '</small></span></div>' +
      '<section class="box" id="sc-form"><h3>' + (SC.edit ? 'Change a day' : 'Set a day') + '</h3><div class="sc-grid">' +
      '<label class="f"><span>Date</span><input type="date" id="sc-d" value="' + esc(edit.date) + '"></label>' +
      '<label class="f"><span>Hymn number(s) <small>first one is the hymn of the day</small></span><input id="sc-n" inputmode="numeric" placeholder="e.g. 245 or 245, 12" value="' + esc(ee ? ee.hymns.join(', ') : '') + '"></label>' +
      '<label class="f"><span>Note <small>optional, e.g. Christmas Day</small></span><input id="sc-t" maxlength="200" value="' + esc(ee && ee.note || '') + '"></label></div>' +
      '<p class="sc-preview" id="sc-pv"></p><div class="row"><button class="btn btn--red" id="sc-save">Save this day</button>' + (SC.edit ? '<button class="btn btn--ghost" id="sc-cancel">Cancel</button>' : '') + '</div></section>' +
      '<section class="box"><div class="box-head"><h3>Many days at once</h3></div>' +
      '<p class="muted">Download the next three months as a spreadsheet (CSV), fill in the hymn numbers in Excel or Google Sheets, save as CSV and upload it here. You will see every change before anything is saved. Put several hymns in one cell with spaces (245 12). Leave a row empty to skip it, or write <b>clear</b> to empty a day.</p>' +
      '<div class="row"><button class="btn btn--navy" id="sc-dl">Download the spreadsheet</button><label class="btn btn--ghost sc-up">Upload a filled spreadsheet<input type="file" id="sc-file" accept=".csv,text/csv"></label></div><div id="sc-csv"></div></section>' +
      '<h2>Next three weeks</h2><ul class="sc-list">' + rows + '</ul>' +
      (later.length ? '<h2>Later</h2><ul class="sc-list">' + later.map(function (d) { return dayRow(d, false); }).join('') + '</ul>' : '') +
      (past.length ? '<p class="row"><button class="btn btn--ghost btn--sm" id="sc-past">' + (SC.past ? 'Hide' : 'Show') + ' past days (' + past.length + ')</button></p>' + (SC.past ? '<ul class="sc-list sc-list--past">' + past.map(function (d) { return dayRow(d, false); }).join('') + '</ul>' : '') : '') +
      (changed.length ? '<p class="alert alert--good">' + changed.length + ' day' + (changed.length > 1 ? 's' : '') + ' changed here. Press <b>Publish</b> at the top to put ' + (changed.length > 1 ? 'them' : 'it') + ' live on both sites.</p>' : '') +
      '</div>';

    function preview() {
      var d = HOG.parseDay($('#sc-d').value), p = parseNums($('#sc-n').value), out = '';
      if (!d) out = '<span class="bad">Pick a date.</span>';
      else if (p.bad.length) out = '<span class="bad">' + p.bad.map(esc).join(', ') + ' is not a hymn number (1 to ' + S.hymns.length + ').</span>';
      else if (!p.list.length) out = niceDay(d) + ': no hymn chosen' + (schedEntry(d) ? '. Saving will clear this day (it goes back to automatic).' : ' (automatic).');
      else out = niceDay(d) + ': ' + p.list.map(function (n) { return '<b>' + n + '</b> ' + esc(hymnLabel(n)); }).join(' · ') + (schedEntry(d) && !SC.edit ? ' <span class="bad">(replaces what is set for this day)</span>' : '');
      $('#sc-pv').innerHTML = out;
      $('#sc-save').disabled = !d || p.bad.length > 0 || (!p.list.length && !schedEntry(d));
    }
    ['#sc-d', '#sc-n', '#sc-t'].forEach(function (s) { $(s).addEventListener('input', preview); });
    $('#sc-d').addEventListener('change', function () {
      var d = HOG.parseDay($('#sc-d').value), e = d && schedEntry(d);
      if (e) { $('#sc-n').value = e.hymns.join(', '); $('#sc-t').value = e.note || ''; }
      preview();
    });
    preview();
    $('#sc-save').addEventListener('click', function () {
      var d = HOG.parseDay($('#sc-d').value), p = parseNums($('#sc-n').value), note = $('#sc-t').value.trim();
      if (!d || p.bad.length) return;
      setDay(d, p.list.length ? (note ? { hymns: p.list, note: note.slice(0, 200) } : { hymns: p.list }) : null);
      SC.edit = null; toast(p.list.length ? niceDay(d) + ' set. Publish when you are ready.' : niceDay(d) + ' cleared.');
      render();
    });
    if ($('#sc-cancel')) $('#sc-cancel').addEventListener('click', function () { SC.edit = null; render(); });
    $$('[data-sc-edit]', main).forEach(function (b) { b.addEventListener('click', function () { SC.edit = { date: b.dataset.scEdit }; render(); $('#sc-form').scrollIntoView({ behavior: 'smooth' }); $('#sc-n').focus(); }); });
    $$('[data-sc-clear]', main).forEach(function (b) { b.addEventListener('click', function () { setDay(b.dataset.scClear, null); toast(niceDay(b.dataset.scClear) + ' cleared. It will show an automatic hymn.'); render(); }); });
    if ($('#sc-past')) $('#sc-past').addEventListener('click', function () { SC.past = !SC.past; render(); });
    $('#sc-dl').addEventListener('click', downloadTemplate);
    $('#sc-file').addEventListener('change', function (ev) {
      var file = ev.target.files[0]; ev.target.value = '';
      if (!file) return;
      file.text().then(function (text) { SC.csv = checkCsv(text); SC.csv.name = file.name; showCsv(); });
    });
    if (SC.csv) showCsv();
    function showCsv() {
      var c = SC.csv, box = $('#sc-csv'), act = c.items.filter(function (i) { return i.kind !== 'same'; });
      var n = { new: 0, replace: 0, clear: 0, same: 0 }; c.items.forEach(function (i) { n[i.kind]++; });
      var label = { new: 'New', replace: 'Replaces', clear: 'Clears', same: 'No change' };
      box.innerHTML = '<div class="sc-csv"><p><b>' + esc(c.name) + '</b>: ' + n.new + ' new, ' + n.replace + ' replaced, ' + n.clear + ' cleared, ' + n.same + ' unchanged' + (c.errors.length ? ', <span class="bad">' + c.errors.length + ' problem' + (c.errors.length > 1 ? 's' : '') + '</span>' : '') + '.</p>' +
        (c.errors.length ? '<div class="alert alert--bad"><b>These lines need fixing</b><ul>' + c.errors.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') + '</ul></div>' : '') +
        (act.length ? '<ul class="sc-list sc-list--csv">' + act.map(function (i) {
          return '<li class="sc-row sc-k-' + i.kind + '"><span class="sc-date"><em>' + label[i.kind] + '</em>' + niceDay(i.date) + '</span><span class="sc-what">' + (i.entry ? entryHtml(i.entry) : '<span class="sc-auto">Back to automatic</span>') + (i.kind === 'replace' || i.kind === 'clear' ? '<span class="sc-was">Was: ' + i.cur.hymns.join(', ') + (i.cur.note ? ' (' + esc(i.cur.note) + ')' : '') + '</span>' : '') + '</span></li>';
        }).join('') + '</ul>' : '<p class="muted">Nothing to change.</p>') +
        '<div class="row">' + (act.length ? '<button class="btn btn--red" id="sc-apply">' + (c.errors.length ? 'Use the ' + act.length + ' good line' + (act.length > 1 ? 's' : '') + ', skip the problems' : 'Use these ' + act.length + ' change' + (act.length > 1 ? 's' : '')) + '</button>' : '') + '<button class="btn btn--ghost" id="sc-drop">Cancel</button></div></div>';
      if ($('#sc-apply')) $('#sc-apply').addEventListener('click', function () {
        act.forEach(function (i) { setDay(i.date, i.entry); });
        SC.csv = null; toast(act.length + ' day' + (act.length > 1 ? 's' : '') + ' updated. Publish when you are ready.'); render();
      });
      $('#sc-drop').addEventListener('click', function () { SC.csv = null; box.innerHTML = ''; });
    }
  }
  function schedFileText(days) {   // one line per day, so the history on GitHub reads well
    var keys = Object.keys(days).sort();
    return '{\n  "_about": ' + JSON.stringify('Hymn of the day, set in the console. Dates are in Nigerian time (Africa/Lagos). The first number is the hymn of the day; any others are extra hymns for that day. Days not listed get an automatic hymn.') +
      ',\n  "days": {' + (keys.length ? '\n' + keys.map(function (d) { return '    ' + JSON.stringify(d) + ': ' + JSON.stringify(days[d]); }).join(',\n') + '\n  ' : '') + '}\n}\n';
  }

  /* ── Publish ─────────────────────────────────────────── */
  function publishDialog() {
    var ch = changes();
    if (!ch.count) return;
    var msg = (ch.edited.length ? 'Edit hymn' + (ch.edited.length > 1 ? 's ' : ' ') + ch.edited.join(', ') : '') + (ch.edited.length && ch.checked.length ? '; ' : '') + (ch.checked.length ? 'proofread ' + ch.checked.join(', ') : '');
    if (ch.sched.length) msg += (msg ? '; ' : '') + 'hymn of the day for ' + (ch.sched.length > 3 ? ch.sched.length + ' days' : ch.sched.map(niceDay).join(', '));
    msg = msg.charAt(0).toUpperCase() + msg.slice(1);
    var d = document.createElement('div'); d.className = 'modal';
    d.innerHTML = '<div class="modal-card"><h2>Publish</h2>' +
      (ch.edited.length ? '<p><b>Edited:</b> ' + ch.edited.map(function (n) { return n + ' <small>' + esc(hymn(n).title.yo || hymn(n).title.en || '') + '</small>'; }).join(', ') + '</p>' : '') +
      (ch.checked.length ? '<p><b>Marked as checked:</b> ' + ch.checked.join(', ') + '</p>' : '') +
      (ch.sched.length ? '<p><b>Hymn of the day:</b> ' + ch.sched.length + ' day' + (ch.sched.length > 1 ? 's' : '') + ' <small>(' + ch.sched.slice(0, 6).map(niceDay).join(', ') + (ch.sched.length > 6 ? '…' : '') + ')</small></p>' : '') +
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
      if (ch.sched.length) {
        var days = JSON.parse(JSON.stringify(latest.sched || {}));
        ch.sched.forEach(function (d) { if (S.draft.sched[d]) days[d] = S.draft.sched[d]; else delete days[d]; });
        files.push({ path: FILES.sched, content: schedFileText(days) });
      }
      if (ch.checked.length) files.push({ path: FILES.review, content: JSON.stringify({ _about: 'Hymns flagged for proofreading. The console removes a hymn from this list when it is marked as checked.', hymns: review }, null, 2) + '\n' });
      return commitFiles(files, message).then(function () {
        S.draft = { hymns: {}, checked: {}, sched: {}, base: null }; ls.del('draft');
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
