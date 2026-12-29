#!/usr/bin/env node
/* Hymns of Grace: build the static site and the public JSON API.
   Usage: node src/build.js [outDir]   (default _site)
   Node 18+. No npm packages. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.resolve(ROOT, process.argv[2] || '_site');
const HOG = require('./core/render.js');
const { esc, fold } = HOG;
const { changed, newest } = require('./lastmod.js');

const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const site = readJson('data/site.json');
const hymns = readJson('data/hymns.json').hymns.slice().sort((a, b) => a.number - b.number);
const sectionsRaw = readJson('data/sections.json');
const BASE = site.siteUrl.replace(/\/$/, '');
const TODAY = new Date().toISOString().slice(0, 10);

/* Hymn of the day schedule (data/hymn-of-the-day.json, written by the console). Optional. */
function loadSchedule() {
  const f = path.join(ROOT, 'data/hymn-of-the-day.json');
  const days = {};
  let raw = {};
  if (fs.existsSync(f)) raw = JSON.parse(fs.readFileSync(f, 'utf8')).days || {};
  Object.keys(raw).sort().forEach((d) => {
    const e = raw[d] || {}, date = HOG.parseDay(d);
    const list = (Array.isArray(e.hymns) ? e.hymns : []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= hymns.length);
    if (!date || !list.length) { console.warn('Hymn of the day: skipped ' + JSON.stringify(d) + ' (bad date or no valid hymn).'); return; }
    days[date] = Object.assign({ hymns: list }, e.note && String(e.note).trim() ? { note: String(e.note).trim().slice(0, 200) } : {});
  });
  return { timezone: 'Africa/Lagos', updated: TODAY, fallback: Object.assign({}, HOG.HOTD_DEFAULT, { count: hymns.length }), days };
}

/* ---------- helpers ---------- */
function write(rel, content) {
  const p = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
}
function copyDir(from, to) {
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory()) copyDir(a, b); else fs.copyFileSync(a, b);
  }
}
const json = (v) => JSON.stringify(v, null, 2) + '\n';

/* Sections with slugs, and each hymn's section entry. */
const sections = sectionsRaw.map((s) => Object.assign({}, s, {
  slug: HOG.sectionSlug(s), name: HOG.titleCase(s.en), nameYo: HOG.titleCase(s.yo)
}));
function sectionOf(h) {
  return sections.find((s) => h.number >= s.first && h.number <= s.last) ||
    sections.find((s) => h.section && s.en === h.section.en) || null;
}

/* Cache-busting version from the assets. */
const ASSET_FILES = ['src/assets/css/site.css', 'src/assets/js/site.js', 'src/core/render.js'];
const V = crypto.createHash('md5').update(ASSET_FILES.map((f) => fs.readFileSync(path.join(ROOT, f))).join('')).digest('hex').slice(0, 8);

/* ---------- layout ---------- */
/* The church as search engines know it: the same @id as on gbmfamily.org, so the three sites read as one family. */
const { ld: CHURCH, record: CHURCH_RECORD } = require('./church.js')(site, readJson('data/church.json'), BASE + '/assets/img/logo-240.jpg'); // also fills in the address, email, phone, social links and main menu

const ICON = {
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/></svg>',
  list: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18v12H3zM8 20h8M12 16v4"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>',
  church: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v6M9 5h6M5 22V12l7-4 7 4v10M9 22v-5a3 3 0 0 1 6 0v5"/></svg>',
  grid: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  lang: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
  phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M12 7v7m-3-3 3 3 3-3M10 18h4"/></svg>',
  offline: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 19h16"/></svg>'
};

function head(p) {
  const url = BASE + p.path;
  const title = p.title ? p.title + ' · ' + site.name : site.name + ' · ' + site.church;
  const desc = p.description || site.description;
  const ogTitle = p.ogTitle || p.title || site.name;
  const img = p.image || { url: BASE + '/assets/img/share.png', type: 'image/png', alt: site.name + ': hymns in Yorùbá and English' };
  return `<!DOCTYPE html>
<html lang="${p.lang || 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<meta name="robots" content="${p.noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large, max-snippet:-1'}">
<meta name="theme-color" content="#0d1b2a">
<meta property="og:type" content="${p.ogType || 'website'}">
<meta property="og:site_name" content="${esc(site.name)}">
<meta property="og:locale" content="en_NG">
<meta property="og:locale:alternate" content="yo_NG">
<meta property="og:title" content="${esc(ogTitle)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(img.url)}">
<meta property="og:image:secure_url" content="${esc(img.url)}">
<meta property="og:image:type" content="${img.type}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(img.alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(ogTitle)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(img.url)}">
<meta name="twitter:image:alt" content="${esc(img.alt)}">
<link rel="icon" href="/assets/img/favicon-32.png" sizes="32x32">
<link rel="icon" href="/assets/img/favicon-48.png" sizes="48x48">
<link rel="apple-touch-icon" href="/assets/img/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Hymns">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="application-name" content="Hymns of Grace">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&family=Inter:wght@400;500;600;700&family=Literata:ital,opsz,wght@0,7..72,400;0,7..72,500;1,7..72,400&family=Caveat:wght@600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/css/site.css?v=${V}">
<script>try{var d=document.documentElement,l=localStorage;d.dataset.lang=l.getItem('hog.lang')||'both';d.dataset.lead=l.getItem('hog.lead')||'yo';d.style.setProperty('--lyric-scale',l.getItem('hog.size')||'1')}catch(e){document.documentElement.dataset.lang='both';document.documentElement.dataset.lead='yo'}</script>
${p.jsonld ? `<script type="application/ld+json">${JSON.stringify(p.jsonld).replace(/</g, '\\u003c')}</script>` : ''}
${p.extraHead || ''}
</head>`;
}

function header(active) {
  // The church menu, the same on all three sites. It comes from the church site (src/church.js)
  const here = (l) => l.url === site.siteUrl + '/';
  const links = (g) => `<ul${g.id ? ` class="gm-drop" id="${g.id}"` : ''}>${g.links.map((l) => `<li><a href="${here(l) ? '/' : esc(l.url)}"${here(l) ? ' aria-current="true"' : ''}>${esc(l.label)}</a></li>`).join('')}</ul>`;
  const groups = site.menu.map((g, i) => `<li class="gm-group"><button type="button" class="gm-btn${g.links.some(here) ? ' is-on' : ''}" aria-expanded="false" aria-controls="gm-${i + 1}">${esc(g.label)}<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1 3l4 4 4-4"/></svg></button>${links({ ...g, id: `gm-${i + 1}` })}</li>`).join('');
  const visit = `<a href="${esc(site.visitUs.url)}" class="gm-cta">${esc(site.visitUs.label)}</a>`;
  const sub = [
    ['home', '/', 'Hymns of Grace'],
    ['browse', '/hymns/', 'All hymns'],
    ['sections', '/sections/', 'Sections'],
    ['search', '/search/', 'Search']
  ];
  return `<a class="skip" href="#main">Skip to the hymns</a>
<header class="navbar" role="banner">
  <div class="nav-container">
    <a href="${esc(site.churchUrl)}/" class="nav-brand" aria-label="Grace Bible Mission home">
      <img src="/assets/img/logo-240.jpg" alt="" width="52" height="52">
      <span>Grace Bible Mission</span>
    </a>
    <nav class="gm" aria-label="Grace Bible Mission"><ul class="gm-list">${groups}<li>${visit}</li></ul></nav>
    <button type="button" class="gm-toggle" aria-label="Menu" aria-expanded="false" aria-controls="gm-sheet"><span></span><span></span><span></span></button>
  </div>
  <div class="gm-sheet" id="gm-sheet" hidden>
    ${site.menu.map((g) => `<p>${esc(g.label)}</p>${links(g)}`).join('')}${visit}
  </div>
</header>
<nav class="subbar" aria-label="Hymns of Grace">
  <div class="subbar-in">
    <a href="/" aria-label="Hymns of Grace home" class="subbar-brand${active === 'home' ? ' is-on' : ''}">${ICON.book}<span class="sb-full">Hymns of Grace</span><span class="sb-short" aria-hidden="true">Hymns</span></a>
    <div class="subbar-links">
      ${sub.slice(1).map(([k, u, l]) => `<a href="${u}" aria-label="${l}"${active === k ? ' class="is-on" aria-current="page"' : ''}>${ICON[k === 'search' ? 'search' : k === 'browse' ? 'list' : 'grid']}<span>${l}</span></a>`).join('')}
    </div>
    <button type="button" class="sb-btn" data-settings-open aria-label="Language settings" title="Language">${ICON.lang}<span class="sb-lead" data-lead-label>YO</span></button>
    <a href="/app/" class="sb-btn sb-app" data-install aria-label="Get the app" title="Get the app">${ICON.phone}</a>
    <form class="jump" action="/hymns/" role="search" data-jump>
      <label for="jump-n" class="sr">Go to hymn number</label>
      <input id="jump-n" name="n" inputmode="numeric" pattern="[0-9]*" maxlength="3" placeholder="No." autocomplete="off">
      <button type="submit" aria-label="Go">${ICON.arrow}</button>
    </form>
  </div>
</nav>`;
}

function footer() {
  const soc = site.social.map((s) => `<a href="${esc(s.url)}" class="social-pill" target="_blank" rel="noopener">${esc(s.name)}</a>`).join('');
  return `<footer class="site-footer">
  <div class="container">
    <div class="footer-church">
      <a href="${esc(site.churchUrl)}/" class="footer-back">${ICON.church}<span><small>Part of the Grace Bible Mission family</small>Visit gbmfamily.org</span>${ICON.arrow}</a>
    </div>
    <div class="footer-grid">
      <div class="footer-brand">
        <img src="/assets/img/logo-240.jpg" alt="Grace Bible Mission logo" width="64" height="64" loading="lazy">
        <h3>Grace Bible Mission</h3>
        <p class="footer-motto">${esc(site.motto)}</p>
        <p class="footer-verse">${esc(site.verse)}</p>
      </div>
      <div class="footer-links">
        <h4>Hymns of Grace</h4>
        <ul>
          <li><a href="/hymns/">All hymns</a></li>
          <li><a href="/sections/">Sections</a></li>
          <li><a href="/search/">Search</a></li>
          <li><a href="/developers/">Hymns on your website</a></li>
          <li><a href="/app/">Get the app</a></li>
          <li><a href="/copyright/">Copyright</a></li>
        </ul>
      </div>
      <div class="footer-links">
        <h4>Quick Links</h4>
        <ul data-church-links>
          ${site.churchLinks.map((l) => `<li><a href="${esc(l.url)}">${esc(l.footer)}</a></li>`).join('')}
          <li data-own><a href="${esc(site.dailyGraceUrl)}/">Daily Grace devotional</a></li>
        </ul>
      </div>
      <div class="footer-contact">
        <h4>Connect</h4>
        <p>${esc(site.address)}</p>
        ${site.email ? `<p><a href="mailto:${esc(site.email)}">${esc(site.email)}</a></p>` : ''}${site.phone ? `
        <p><a href="tel:${esc(site.phone)}">${esc(site.phone)}</a></p>` : ''}
        <div class="social-links-row">${soc}</div>
      </div>
    </div>
    <p class="footer-takedown">Do you hold the copyright to a hymn or translation here and want it removed? <a href="/copyright/">Tell us</a> and we will take it down.</p>
    <div class="footer-bottom">
      <p>${esc(site.copyright)}</p>
      <p>Founded ${esc(site.founded)} · Osogbo, Osun State, Nigeria</p>
    </div>
  </div>
</footer>`;
}

function page(p) {
  return `${head(p)}
<body class="${p.bodyClass || ''}">
${header(p.active)}
<main id="main">
${p.body}
</main>
${footer()}
<div class="settings" data-settings hidden role="dialog" aria-modal="true" aria-labelledby="set-h">
  <div class="settings-card">
    <h2 id="set-h">Your language</h2>
    <p>Which language do you sing in most? It comes first everywhere. When both languages show, they are the same size, so two people can follow on one screen.</p>
    <div class="seg seg--big" role="group" aria-label="Lead language"><button type="button" data-lead="yo" lang="yo">Yorùbá</button><button type="button" data-lead="en">English</button></div>
    <label class="set-check"><input type="checkbox" data-lead-only> Show only my language at first (you can still switch on any hymn)</label>
    <button type="button" class="btn btn-primary" data-settings-close>Done</button>
  </div>
</div>
<script src="/assets/js/render.js?v=${V}" defer></script>
<script src="/assets/js/site.js?v=${V}" defer></script>
</body>
</html>
`;
}

const crumbs = (items) => `<nav class="crumbs" aria-label="Breadcrumb"><a href="${esc(site.churchUrl)}/">GBM</a>${items.map(([u, l]) => u ? `<a href="${u}">${esc(l)}</a>` : `<span aria-current="page">${esc(l)}</span>`).join('')}</nav>`;
const breadcrumbLd = (items) => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: items.map(([u, l], i) => ({ '@type': 'ListItem', position: i + 1, name: l, item: BASE + u }))
});

const WAVES = `<svg class="waves" viewBox="0 0 1440 320" preserveAspectRatio="none" aria-hidden="true">
<path d="M0 160 C 240 80 480 240 720 160 S 1200 80 1440 160"/><path d="M0 200 C 240 120 480 280 720 200 S 1200 120 1440 200"/>
<path d="M0 120 C 240 40 480 200 720 120 S 1200 40 1440 120"/><path d="M0 240 C 240 160 480 320 720 240 S 1200 160 1440 240"/>
<path d="M0 80 C 240 0 480 160 720 80 S 1200 0 1440 80"/></svg>`;

function hymnRow(h) {
  return `<li><a class="hrow" href="${HOG.hymnUrl(h.number)}"><span class="hnum">${h.number}</span><span class="htitles"><span class="hyo" lang="yo">${esc(h.title.yo || '—')}</span><span class="hen">${esc(h.title.en || '')}</span></span>${h.meter ? `<span class="hmeter">${esc(h.meter)}</span>` : ''}</a></li>`;
}

/* ---------- pages ---------- */
function homePage() {
  const cards = sections.map((s, i) => `<li><a class="sec-card" href="/sections/${s.slug}/" style="--i:${i}">
    <span class="sec-range">${s.first}–${s.last}</span>
    <span class="sec-name">${esc(s.name)}</span>
    <span class="sec-yo" lang="yo">${esc(s.nameYo)}</span>
    <span class="sec-count">${s.count} hymns</span></a></li>`).join('');
  return page({
    path: '/', active: 'home', bodyClass: 'home',
    jsonld: [{
      '@context': 'https://schema.org', '@type': 'WebSite', name: site.name, url: BASE + '/',
      alternateName: ['GBM Hymns', 'Grace Bible Mission hymn book'], inLanguage: ['yo', 'en'], publisher: CHURCH,
      potentialAction: { '@type': 'SearchAction', target: BASE + '/search/?q={q}', 'query-input': 'required name=q' }
    }],
    body: `<section class="hero">
  <div class="hero-bg" aria-hidden="true"></div>${WAVES}
  <div class="container hero-content">
    <div class="hero-eyebrow"><span>Grace Bible Mission</span></div>
    <h1>Hymns of <em>Grace</em></h1>
    <p class="hero-sub"><span class="accent-text">Yorùbá &amp; English</span> ${hymns.length} hymns, side by side. Find one by number, title or a line you remember.</p>
    <form class="bigsearch" action="/search/" role="search" data-search-form>
      <label for="q" class="sr">Search hymns</label>
      ${ICON.search}
      <input id="q" name="q" type="search" placeholder="Number, title or words" autocomplete="off" data-search-input enterkeyhint="search">
      <button type="submit" class="btn btn-primary">Search</button>
    </form>
    <div class="search-results search-results--hero" data-search-results hidden></div>
    <div class="leadpick" data-leadpick hidden><span>I sing mostly in</span><button type="button" data-lead="yo" lang="yo">Yorùbá</button><button type="button" data-lead="en">English</button></div>
    <div class="numpad" aria-label="Quick numbers">
      ${[1, 50, 100, 200, 300, 400, 500, 600].map((n) => `<a href="/hymns/${n}/">${n}</a>`).join('')}
      <a href="/hymns/" class="numpad-all">All ${ICON.arrow}</a>
    </div>
  </div>
</section>
<section class="band band--paper">
  <div class="container">
    <div class="home-split">
      <div class="today" data-today hidden>
        <span class="eyebrow">Hymn of the day</span>
        <p class="today-note" data-today-note hidden></p>
        <a class="today-card" href="#" data-today-link><span class="today-num" data-today-num></span><span class="today-yo" lang="yo" data-today-yo></span><span class="today-en" data-today-en></span><span class="today-go">Sing it ${ICON.arrow}</span></a>
        <div class="today-extra" data-today-extra hidden><span>Also today</span><ul></ul></div>
      </div>
      <div class="recent" data-recent hidden>
        <span class="eyebrow">Recently opened</span>
        <ul class="recent-list" data-recent-list></ul>
      </div>
    </div>
  </div>
</section>
<section class="band">
  <div class="container">
    <div class="section-head"><span class="eyebrow">Browse the book</span><h2>${sections.length} sections</h2></div>
    <ul class="sec-grid">${cards}</ul>
  </div>
</section>
<section class="band band--navy cta">
  <div class="container cta-in">
    <div>
      <span class="eyebrow">In church</span>
      <h2>Service mode</h2>
      <p>Open any hymn and tap <strong>Service mode</strong>: big words, one verse at a time, refrain after every verse, and the screen stays awake.</p>
    </div>
    <div class="cta-btns"><a class="btn btn-primary" href="/hymns/1/#service">Try it with hymn 1 ${ICON.arrow}</a><a class="btn btn-outline" href="/app/">${ICON.phone} Get the app</a></div>
  </div>
</section>`
  });
}

function allHymnsPage() {
  const groups = sections.map((s) => `<section class="sec-block" id="${s.slug}">
    <div class="sec-block-head"><h2><a href="/sections/${s.slug}/">${esc(s.name)}</a></h2><span lang="yo">${esc(s.nameYo)}</span><span class="sec-range">${s.first}–${s.last}</span></div>
    <ul class="hlist">${hymns.filter((h) => h.number >= s.first && h.number <= s.last).map(hymnRow).join('')}</ul></section>`).join('');
  return page({
    path: '/hymns/', active: 'browse', title: `All ${hymns.length} hymns, Yorùbá and English`,
    description: `All ${hymns.length} hymns of Hymns of Grace, in Yorùbá and English, by number and section.`,
    jsonld: breadcrumbLd([['/', site.name], ['/hymns/', 'All hymns']]),
    body: `<section class="page-hero">${WAVES}<div class="container">${crumbs([['/', 'Hymns'], [null, 'All hymns']])}<h1>All hymns</h1><p>${hymns.length} hymns in ${sections.length} sections. Type to filter.</p>
    <div class="filter"><label for="flt" class="sr">Filter hymns</label>${ICON.search}<input id="flt" type="search" placeholder="Filter by number or title" data-filter autocomplete="off"></div>
    <nav class="chips" aria-label="Jump to section">${sections.map((s) => `<a href="#${s.slug}">${s.first}</a>`).join('')}</nav></div></section>
<div class="container listwrap">${groups}<p class="empty" data-filter-empty hidden>No hymn matches. Try <a href="/search/">searching the words</a>.</p></div>`
  });
}

function sectionsIndexPage() {
  return page({
    path: '/sections/', active: 'sections', title: 'Hymns by section',
    description: `The ${sections.length} sections of Hymns of Grace, from ${sections[0].name} to ${sections[sections.length - 1].name}: pick one to see its hymns in Yorùbá and English.`,
    jsonld: breadcrumbLd([['/', site.name], ['/sections/', 'Sections']]),
    body: `<section class="page-hero">${WAVES}<div class="container">${crumbs([['/', 'Hymns'], [null, 'Sections']])}<h1>Sections</h1><p>The book in ${sections.length} parts.</p></div></section>
<div class="container listwrap"><ul class="sec-grid">${sections.map((s, i) => `<li><a class="sec-card" href="/sections/${s.slug}/" style="--i:${i}"><span class="sec-range">${s.first}–${s.last}</span><span class="sec-name">${esc(s.name)}</span><span class="sec-yo" lang="yo">${esc(s.nameYo)}</span><span class="sec-count">${s.count} hymns</span></a></li>`).join('')}</ul></div>`
  });
}

function sectionPage(s, i) {
  const list = hymns.filter((h) => h.number >= s.first && h.number <= s.last);
  const prev = sections[i - 1], next = sections[i + 1];
  return page({
    path: `/sections/${s.slug}/`, active: 'sections', title: `${s.name}: hymns ${s.first} to ${s.last}`,
    description: `${s.name} (${s.nameYo}): hymns ${s.first} to ${s.last} of Hymns of Grace, in Yorùbá and English.`,
    jsonld: [breadcrumbLd([['/', site.name], ['/sections/', 'Sections'], [`/sections/${s.slug}/`, s.name]]), {
      '@context': 'https://schema.org', '@type': 'ItemList', name: s.name + ' · ' + site.name, numberOfItems: list.length,
      itemListElement: list.map((h, k) => ({ '@type': 'ListItem', position: k + 1, url: BASE + HOG.hymnUrl(h.number), name: h.number + '. ' + (h.title.yo || h.title.en) }))
    }],
    body: `<section class="page-hero">${WAVES}<div class="container">${crumbs([['/', 'Hymns'], ['/sections/', 'Sections'], [null, s.name]])}
<span class="eyebrow eyebrow--light">Hymns ${s.first}–${s.last}</span><h1>${esc(s.name)}</h1><p class="page-hero-yo" lang="yo">${esc(s.nameYo)}</p></div></section>
<div class="container listwrap"><ul class="hlist">${list.map(hymnRow).join('')}</ul>
<nav class="pager">${prev ? `<a href="/sections/${prev.slug}/" class="pager-prev">${ICON.prev}<span><small>Previous section</small>${esc(prev.name)}</span></a>` : '<span></span>'}${next ? `<a href="/sections/${next.slug}/" class="pager-next"><span><small>Next section</small>${esc(next.name)}</span>${ICON.next}</a>` : ''}</nav></div>`
  });
}

function hymnDesc(h, s) {
  const st = h.stanzas[0] || {};
  const two = (a) => (a || []).slice(0, 2).map((l) => l.replace(/[\s,;:.!?]+$/, '')).join(' / ');
  const yo = two(st.yo), en = two(st.en);
  const words = [yo, en].filter(Boolean).join(' · ');
  const d = `Hymn ${h.number}${s ? ', ' + s.name : ''}, in Yorùbá and English. ${words}`;
  return d.length > 200 ? d.slice(0, 197).replace(/\s+\S*$/, '') + '…' : d;
}
const shareV = (h) => crypto.createHash('md5').update((h.title.yo || '') + '|' + (h.title.en || '')).digest('hex').slice(0, 6);

function hymnPage(h, i) {
  const s = sectionOf(h);
  const prev = hymns[i - 1], next = hymns[i + 1];
  const yo = h.title.yo || '', en = h.title.en || '';
  const main = yo || en, sub = yo ? en : '';
  const firstLines = (h.stanzas[0] && (h.stanzas[0].yo || h.stanzas[0].en) || []).slice(0, 2).join(' / ');
  const hasRefrain = h.stanzas.some((st) => st.type === 'refrain');
  const meta = [
    h.meter ? `<span class="chip">${esc(h.meter)}</span>` : '',
    s ? `<a class="chip chip--link" href="/sections/${s.slug}/">${esc(s.name)}</a>` : '',
    hasRefrain ? '<span class="chip chip--green">With refrain</span>' : ''
  ].join('');
  const sc = h.scripture ? `<div class="scripture">${h.scripture.yo ? `<p lang="yo" class="sc-yo">${esc(h.scripture.yo)}</p>` : ''}${h.scripture.en ? `<p lang="en" class="sc-en">${esc(h.scripture.en)}</p>` : ''}</div>` : '';
  const note = h.note ? `<p class="hnote"><span lang="yo" class="sc-yo">${esc(h.note.yo || '')}</span>${h.note.yo && h.note.en ? ' · ' : ''}<span class="sc-en">${esc(h.note.en || '')}</span></p>` : '';
  const lyrics = h.stanzas.map((st) => (st.yo || []).concat(st.en || []).join('\n')).join('\n\n');
  const data = { number: h.number, title: h.title, stanzas: h.stanzas };
  return page({
    path: HOG.hymnUrl(h.number), active: 'hymn', bodyClass: 'hymn-page', ogType: 'article',
    title: `${h.number}. ${main}${sub ? ' (' + sub + ')' : ''}`,
    ogTitle: `Hymn ${h.number}: ${main}${sub ? ' · ' + sub : ''}`,
    description: hymnDesc(h, s),
    image: SHARE[h.number] ? { url: `${BASE}/assets/share/${h.number}.jpg?v=${shareV(h)}`, type: 'image/jpeg', alt: `Hymn ${h.number}: ${main}${sub ? ' / ' + sub : ''}. Hymns of Grace, Grace Bible Mission` } : null,
    jsonld: [breadcrumbLd([['/', site.name], s ? [`/sections/${s.slug}/`, s.name] : ['/hymns/', 'All hymns'], [HOG.hymnUrl(h.number), `${h.number}. ${main}`]]), {
      '@context': 'https://schema.org', '@type': 'MusicComposition', name: main, alternateName: sub || undefined,
      url: BASE + HOG.hymnUrl(h.number), position: h.number, inLanguage: ['yo', 'en'],
      lyricist: h.author ? { '@type': 'Person', name: h.author } : undefined,
      isPartOf: { '@type': 'Book', name: site.name, url: BASE + '/', publisher: CHURCH },
      lyrics: { '@type': 'CreativeWork', text: lyrics }
    }],
    extraHead: `<link rel="alternate" type="application/json" href="/api/hymns/${h.number}.json">${prev ? `<link rel="prev" href="${HOG.hymnUrl(prev.number)}">` : ''}${next ? `<link rel="next" href="${HOG.hymnUrl(next.number)}">` : ''}`,
    body: `<article class="hymn" data-hymn="${h.number}">
<header class="hymn-hero">${WAVES}
  <div class="container hymn-hero-in">
    ${crumbs([['/', 'Hymns'], s ? [`/sections/${s.slug}/`, s.name] : ['/hymns/', 'All hymns'], [null, String(h.number)]])}
    <div class="hymn-head">
      <span class="hymn-no" aria-label="Hymn number ${h.number}">${h.number}</span>
      <div class="hymn-titles">
        <h1>${yo ? `<span class="ht ht-yo" lang="yo">${esc(yo)}</span>` : ''}${en ? `<span class="ht ht-en" lang="en">${esc(en)}</span>` : ''}</h1>
      </div>
    </div>
    <div class="chips-row">${meta}</div>
  </div>
</header>
<div class="tools" data-tools>
  <div class="container tools-in">
    <div class="seg" role="group" aria-label="Language">
      <button type="button" data-set-lang="yo" lang="yo">Yorùbá</button>
      <button type="button" data-set-lang="both">Both</button>
      <button type="button" data-set-lang="en">English</button>
    </div>
    <div class="tools-right">
      <button type="button" class="tbtn" data-size="-1" aria-label="Smaller text">A−</button>
      <button type="button" class="tbtn" data-size="1" aria-label="Larger text">A+</button>
      ${hasRefrain ? '<button type="button" class="tbtn tbtn--toggle" data-refrain aria-pressed="false" title="Repeat the refrain after every verse">↻ <span>Refrain</span></button>' : ''}
      <button type="button" class="tbtn tbtn--share" data-share aria-label="Share">${ICON.share}</button>
      <button type="button" class="btn btn-primary btn-service" data-service>${ICON.play}<span>Service mode</span></button>
    </div>
  </div>
</div>
<div class="container hymn-body">
  ${sc}${note}
  <div class="stanzas" data-stanzas>${HOG.stanzasHtml(h)}</div>
  ${h.author ? `<p class="author">Words: ${esc(h.author)}</p>` : ''}
  <aside class="lessons" data-lessons="${esc(site.dailyGraceUrl)}/api/hymn-lessons.json" hidden></aside>
  <p class="hymn-foot"><a href="/api/hymns/${h.number}.json">JSON</a> · <a href="/developers/">Use this hymn on your site</a> · <a href="/copyright/">Copyright</a></p>
</div>
<nav class="hymn-nav" aria-label="Previous and next hymn">
  ${prev ? `<a href="${HOG.hymnUrl(prev.number)}" class="hn-prev" rel="prev">${ICON.prev}<span><small>${prev.number}</small><span class="hn-t">${esc(prev.title.yo || prev.title.en)}</span></span></a>` : '<span></span>'}
  <a href="/hymns/" class="hn-all" aria-label="All hymns">${ICON.list}</a>
  ${next ? `<a href="${HOG.hymnUrl(next.number)}" class="hn-next" rel="next"><span><small>${next.number}</small><span class="hn-t">${esc(next.title.yo || next.title.en)}</span></span>${ICON.next}</a>` : '<span></span>'}
</nav>
<script type="application/json" id="hymn-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
</article>
<div class="service" data-service-view hidden role="dialog" aria-modal="true" aria-label="Service mode">
  <div class="sv-top"><span class="sv-no">${h.number}</span><span class="sv-title" data-sv-title></span>
    <div class="sv-ctl">
      <button type="button" data-sv-lang aria-label="Change language">Both</button>
      <button type="button" data-sv-size="-1" aria-label="Smaller">A−</button><button type="button" data-sv-size="1" aria-label="Larger">A+</button>
      ${hasRefrain ? '<button type="button" data-sv-refrain aria-pressed="true" aria-label="Repeat refrain">↻ <span>Refrain</span></button>' : ''}
      <button type="button" data-sv-close aria-label="Close service mode">✕</button>
    </div></div>
  <div class="sv-stage" data-sv-stage></div>
  <div class="sv-bottom"><button type="button" data-sv-prev aria-label="Previous verse">${ICON.prev}</button><span class="sv-dots" data-sv-dots></span><button type="button" data-sv-next aria-label="Next verse">${ICON.next}</button></div>
</div>`
  });
}

function searchPage() {
  return page({
    path: '/search/', active: 'search', title: 'Search', noindex: true,
    description: 'Search Hymns of Grace by number, title or any line, in Yorùbá or English. Accents and under-dots are optional.',
    body: `<section class="page-hero">${WAVES}<div class="container">${crumbs([['/', 'Hymns'], [null, 'Search']])}<h1>Search</h1>
<form class="bigsearch" action="/search/" role="search" data-search-form>
  <label for="q" class="sr">Search hymns</label>${ICON.search}
  <input id="q" name="q" type="search" placeholder="Number, title or words" autocomplete="off" data-search-input data-search-full autofocus enterkeyhint="search">
  <button type="submit" class="btn btn-primary">Search</button>
</form>
<p class="hint">Accents and dots are optional: <em>oluwa</em> finds <em lang="yo">Olúwa</em> and <em lang="yo">Oluwa</em>.</p></div></section>
<div class="container listwrap"><div class="search-results search-results--page" data-search-results></div>
<noscript><p>Search needs JavaScript. You can <a href="/hymns/">browse all hymns</a> instead.</p></noscript></div>`
  });
}

function developersPage() {
  const code = `&lt;div id="hymn"&gt;&lt;/div&gt;
&lt;script&gt;
fetch('${BASE}/api/hymns/245.json')
  .then(r =&gt; r.json())
  .then(h =&gt; {
    document.getElementById('hymn').innerHTML =
      '&lt;h3&gt;' + h.number + '. ' + h.title.en + '&lt;/h3&gt;' +
      h.stanzas.map(s =&gt; '&lt;p&gt;' + (s.en || s.yo).join('&lt;br&gt;') + '&lt;/p&gt;').join('');
  });
&lt;/script&gt;`;
  return page({
    path: '/developers/', title: 'Hymns on your website',
    description: 'Hymns of Grace as free static JSON: an index, sections and one file per hymn. CORS is open, so any church website can show a hymn.',
    body: `<section class="page-hero">${WAVES}<div class="container">${crumbs([['/', 'Hymns'], [null, 'Developers']])}<h1>Hymns on your website</h1><p>Every hymn is also plain JSON that any Grace Bible Mission website can read in the browser.</p></div></section>
<div class="container prose">
<h2>Endpoints</h2>
<table><thead><tr><th>URL</th><th>What it is</th></tr></thead><tbody>
<tr><td><a href="/api/index.json"><code>/api/index.json</code></a></td><td>Every hymn: number, titles, first lines, section, meter, links.</td></tr>
<tr><td><a href="/api/sections.json"><code>/api/sections.json</code></a></td><td>The ${sections.length} sections and their hymn ranges.</td></tr>
<tr><td><a href="/api/hymns/1.json"><code>/api/hymns/&lt;n&gt;.json</code></a></td><td>One hymn, 1 to ${hymns.length}, with every stanza in Yorùbá and English.</td></tr>
<tr><td><a href="/api/search.json"><code>/api/search.json</code></a></td><td>Plain-text words of every hymn, for full-text search.</td></tr>
<tr><td><a href="/api/all.json"><code>/api/all.json</code></a></td><td>Every hymn file in one download (about 450 KB), for saving the whole book offline.</td></tr>
</tbody></table>
<p>Requests from any website are allowed (the server sends <code>Access-Control-Allow-Origin: *</code>). Please link back to the hymn's page, for example <code>${BASE}/hymns/245/</code>, and cache what you fetch.</p>
<h2>Example</h2>
<pre><code>${code}</code></pre>
</div>`
  });
}

function copyrightPage() {
  const mail = site.copyrightEmail || site.email;
  const subject = encodeURIComponent('Hymns of Grace: copyright request');
  const body = encodeURIComponent('Hymn number(s):\nYour name:\nWhat you hold the rights to (words, translation, or both):\nHow we can reach you:\n');
  return page({
    path: '/copyright/', title: 'Copyright and takedown requests',
    description: 'How to ask Grace Bible Mission to remove a hymn or translation from Hymns of Grace if you hold its copyright.',
    body: `<section class="page-hero">${WAVES}<div class="container">${crumbs([['/', 'Hymns'], [null, 'Copyright']])}<h1>Copyright</h1><p>Hymns of Grace is shared freely so that churches can sing together.</p></div></section>
<div class="container prose">
<p>Hymns of Grace is the hymn book of ${esc(site.church)}. Many of its hymns are old and in the public domain. Some words or translations may still belong to their authors, translators or publishers.</p>
<h2>If you hold the copyright</h2>
<p>If you own the rights to a hymn or a translation on this site and would like it removed, please tell us. We will take it down promptly, without argument, and reply to let you know.</p>
<p>Please include:</p>
<ul class="plain-list"><li>the hymn number or numbers (shown on each hymn page)</li><li>what you hold the rights to: the words, the translation, or both</li><li>your name and how we can reach you</li></ul>
${mail ? `<p><a class="btn btn-primary" href="mailto:${esc(mail)}?subject=${subject}&amp;body=${body}">Email ${esc(mail)}</a></p>` : ''}
<p>You can also reach the church through <a href="${esc(site.visitUs.url)}">gbmfamily.org</a>.</p>
<h2>Using these hymns</h2>
<p>Churches may show these hymns in services and link to them. Other websites can show them through our <a href="/developers/">free hymn feed</a>, as long as they link back to the hymn's page here, so a removal on this site also reaches them.</p>
</div>`
  });
}

let ALL_JSON = null;
const allJson = () => ALL_JSON || (ALL_JSON = JSON.stringify({ updated: TODAY, count: hymns.length, hymns: hymns.map(apiHymn) }) + '\n');

function appPage() {
  return page({
    path: '/app/', title: 'Get the app',
    description: 'Put Hymns of Grace on your phone like an app: it opens full screen from your home screen and works without internet. Free, no app store needed.',
    body: `<section class="page-hero">${WAVES}<div class="container">${crumbs([['/', 'Hymns'], [null, 'Get the app']])}<h1>Hymns on your phone</h1><p>Open Hymns of Grace from your home screen like any app. It works without internet once saved. Free, and no app store needed.</p>
<div class="app-cta"><button type="button" class="btn btn-primary btn-lg" data-install-btn hidden>${ICON.phone} Install the app</button><p class="app-help" data-install-help hidden role="status"></p><p class="app-done" data-installed hidden>✓ The app is installed on this device.</p></div></div></section>
<div class="container prose app">
<div class="app-grid">
  <section class="app-card" data-os="android"><h2>Android</h2><ol><li>Open <b>hymns.gbmfamily.org</b> in <b>Chrome</b>.</li><li>Tap <b>Install the app</b> above, or the menu <b>⋮</b> → <b>Install and create shortcut</b> (older Chrome: <b>Install app</b> or <b>Add to Home screen</b>).</li><li>Tap <b>Install</b>. The Hymns icon appears with your apps.</li></ol></section>
  <section class="app-card" data-os="ios"><h2>iPhone and iPad</h2><ol><li>Open <b>hymns.gbmfamily.org</b> in <b>Safari</b>.</li><li>Tap the <b>Share</b> button <span class="ios-share" aria-hidden="true">⬆︎</span> at the bottom (or top on iPad).</li><li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li></ol></section>
  <section class="app-card" data-os="desktop"><h2>Computer</h2><ol><li>Open the site in <b>Chrome</b> or <b>Edge</b>.</li><li>Click the install icon at the right of the address bar, or <b>Install the app</b> above.</li></ol></section>
</div>
<section class="offline-box">
  <h2>${ICON.offline} Every hymn without internet</h2>
  <p>Hymns you open are kept on this device by themselves. To keep <b>all ${hymns.length}</b> ready for a service with no network, save them once (about 1.5 MB, one download). Keep this page open until it says done.</p>
  <button type="button" class="btn btn-primary" data-save-all data-total="${hymns.length}" data-bytes="${Buffer.byteLength(allJson())}">Save all hymns on this device</button>
  <div class="progress" data-save-progress hidden><div class="progress-bar"><span data-save-bar></span></div><p data-save-text></p></div>
</section>
</div>`
  });
}

/* Served by the service worker for any hymn that was saved as data but never opened. */
function offlineShellPage() {
  return page({
    path: '/offline-hymn/', title: 'Hymn', noindex: true, bodyClass: 'hymn-page',
    body: `<div data-offline-shell><section class="page-hero">${WAVES}<div class="container"><h1>Loading…</h1><p>Opening the saved copy of this hymn.</p></div></section></div>`
  });
}

function todayPage() {
  return page({
    path: '/today/', title: 'Hymn of the day', noindex: true,
    description: 'Opens today\'s hymn of the day.',
    body: `<section class="page-hero">${WAVES}<div class="container"><span class="eyebrow">Hymn of the day</span><h1 data-today-go>Finding today's hymn…</h1><p><a href="/">Go to the home page</a></p></div></section>`
  });
}

function llmsTxt() {
  const lines = [
    '# Hymns of Grace', '',
    `> The hymn book of ${site.church} (Nigeria): ${hymns.length} hymns, each in Yorùbá and English side by side, published at ${BASE}/ with one page per hymn and a free JSON API.`, '',
    `Each hymn page (${BASE}/hymns/<number>/) has the number, both titles, meter, section, scripture and every stanza in both languages. Hymns are cited by number, e.g. "Hymns of Grace 245" or "GBM hymn 245".`, '',
    '## Key pages', '',
    `- [All hymns](${BASE}/hymns/): every hymn by number and section`,
    `- [Sections](${BASE}/sections/): the ${sections.length} parts of the book`,
    `- [JSON API](${BASE}/developers/): /api/index.json, /api/hymns/<n>.json, /api/sections.json, /api/hymn-of-the-day.json`,
    `- [Hymn of the day](${BASE}/today/): opens today's hymn (schedule set by the church)`,
    `- [Copyright](${BASE}/copyright/): takedown requests`,
    `- [Grace Bible Mission](${site.churchUrl}/): the church`,
    `- [Daily Grace](${site.dailyGraceUrl}/): the church's daily devotional and Sunday School lessons, in English and Yorùbá`, '',
    '## Sections', '',
    ...sections.map((x) => `- [${x.name} (${x.nameYo})](${BASE}/sections/${x.slug}/): hymns ${x.first} to ${x.last}`), '',
    '## Hymns', '',
    ...hymns.map((h) => `- [${h.number}. ${h.title.yo || h.title.en}${h.title.yo && h.title.en ? ' / ' + h.title.en : ''}](${BASE}${HOG.hymnUrl(h.number)})`), ''
  ];
  return lines.join('\n');
}

function notFoundPage() {
  return page({
    path: '/404.html', title: 'Not found', noindex: true,
    body: `<section class="page-hero">${WAVES}<div class="container"><h1>Page not found</h1><p>That page isn't here. Try a hymn number.</p>
<form class="bigsearch" action="/search/" role="search"><label for="q" class="sr">Search hymns</label>${ICON.search}<input id="q" name="q" type="search" placeholder="Number, title or words" autocomplete="off"><button type="submit" class="btn btn-primary">Search</button></form></div></section>
<script>(function(){var m=location.pathname.match(/^\\/(?:hymns?\\/)?(\\d{1,3})\\/?$/);if(m)location.replace('/hymns/'+(+m[1])+'/');})();</script>`
  });
}

/* ---------- API ---------- */
function apiHymn(h) {
  return Object.assign({}, h, { url: BASE + HOG.hymnUrl(h.number) });
}
function apiIndex() {
  return {
    book: 'Hymns of Grace', abbreviation: 'HOG', languages: ['yo', 'en'],
    publisher: site.church, site: BASE + '/', updated: TODAY, count: hymns.length,
    hymns: hymns.map((h) => ({
      number: h.number, title: h.title, first_line: h.first_line,
      section: h.section ? h.section.en : null, meter: h.meter || null,
      refrain: h.stanzas.some((s) => s.type === 'refrain'),
      file: 'hymns/' + h.number + '.json', url: BASE + HOG.hymnUrl(h.number)
    }))
  };
}

/* ---------- run ---------- */
let SHARE = {};
async function main() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  if (!process.env.NO_SHARE_IMAGES) SHARE = await require('./share-images.js').generate({ hymns, root: ROOT, outDir: path.join(OUT, 'assets/share'), esc });

  copyDir(path.join(ROOT, 'src/assets'), path.join(OUT, 'assets'));
  fs.copyFileSync(path.join(ROOT, 'src/core/render.js'), path.join(OUT, 'assets/js/render.js'));

  write('index.html', homePage());
  write('hymns/index.html', allHymnsPage());
  write('sections/index.html', sectionsIndexPage());
  sections.forEach((s, i) => write(`sections/${s.slug}/index.html`, sectionPage(s, i)));
  hymns.forEach((h, i) => write(`hymns/${h.number}/index.html`, hymnPage(h, i)));
  write('app/index.html', appPage());
  write('offline-hymn/index.html', offlineShellPage());
  write('llms.txt', llmsTxt());
  write('search/index.html', searchPage());
  write('developers/index.html', developersPage());
  write('copyright/index.html', copyrightPage());
  write('today/index.html', todayPage());
  write('404.html', notFoundPage());

  // API
  write('api/church.json', CHURCH_RECORD); // what this build took from the church site: .github/workflows/church-watch.yml compares it
  write('api/index.json', json(apiIndex()));
  write('api/sections.json', json(sections.map((s) => ({ yo: s.yo, en: s.en, first: s.first, last: s.last, count: s.count, slug: s.slug, url: BASE + '/sections/' + s.slug + '/' }))));
  hymns.forEach((h) => write(`api/hymns/${h.number}.json`, json(apiHymn(h))));
  // Every hymn in one file, so "Save all" on a phone is one download instead of ~690 small ones.
  write('api/all.json', allJson());
  write('api/hymn-of-the-day.json', json(loadSchedule()));
  write('api/search.json', JSON.stringify({ updated: TODAY, hymns: hymns.map((h) => [h.number, HOG.searchText(h)]) }) + '\n');

  // Console (served at /admin/), pointing at the built copies of the shared files
  copyDir(path.join(ROOT, 'admin'), path.join(OUT, 'admin'));
  const ai = path.join(OUT, 'admin/index.html');
  fs.writeFileSync(ai, fs.readFileSync(ai, 'utf8').replace(/\.\.\/src\/core\/render\.js/g, '../assets/js/render.js').replace(/\.\.\/src\/assets\//g, '../assets/'));

  // Service worker, manifest, robots, sitemap, CNAME
  write('sw.js', fs.readFileSync(path.join(ROOT, 'src/sw.js'), 'utf8').replace('__VERSION__', V));
  write('site.webmanifest', json({
    id: '/', name: site.name, short_name: 'Hymns', lang: 'en', dir: 'ltr', start_url: '/?source=app', scope: '/', display: 'standalone',
    orientation: 'any', background_color: '#0d1b2a', theme_color: '#0d1b2a', description: site.description, categories: ['books', 'music', 'lifestyle'],
    icons: [
      { src: '/assets/img/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/assets/img/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/assets/img/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ],
    // Lets the page ask Chrome on Android whether this app is already installed on the phone.
    related_applications: [{ platform: 'webapp', url: BASE + '/site.webmanifest' }],
    shortcuts: [
      { name: 'Search hymns', short_name: 'Search', url: '/search/', icons: [{ src: '/assets/img/icon-192.png', sizes: '192x192' }] },
      { name: 'All hymns', short_name: 'All', url: '/hymns/', icons: [{ src: '/assets/img/icon-192.png', sizes: '192x192' }] }
    ]
  }));
  const allowAnswer = ['Googlebot', 'Bingbot', 'Applebot', 'OAI-SearchBot', 'ChatGPT-User', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'DuckAssistBot', 'MistralAI-User'];
  const blockTrain = ['GPTBot', 'ClaudeBot', 'CCBot', 'Google-Extended', 'Applebot-Extended', 'Meta-ExternalAgent', 'Bytespider', 'cohere-ai', 'cohere-training-data-crawler', 'Amazonbot', 'Diffbot', 'omgili', 'Timpibot'];
  write('robots.txt', `# Hymns of Grace\n# Content-Signal: search=yes, ai-input=yes, ai-train=no\n\n${allowAnswer.map((b) => `User-agent: ${b}\nAllow: /\nDisallow: /admin/\n`).join('\n')}\n${blockTrain.map((b) => `User-agent: ${b}\nDisallow: /\n`).join('\n')}\nUser-agent: *\nContent-Signal: search=yes, ai-input=yes, ai-train=no\nAllow: /\nDisallow: /admin/\n\nSitemap: ${BASE}/sitemap.xml\n# Summary for AI assistants: ${BASE}/llms.txt\n`);
  const urls = ['/', '/hymns/', '/sections/', '/app/', '/developers/', '/copyright/']
    .concat(sections.map((s) => `/sections/${s.slug}/`))
    .concat(hymns.map((h) => HOG.hymnUrl(h.number)));
  // Each page with the day its words last changed (src/lastmod.js). Pages of fixed text carry no date.
  const byN = changed('data/hymns.json', (j) => Object.fromEntries(j.hymns.map((h) => [h.number, h])));
  const all = newest(Object.values(byN)), mod = { '/hymns/': all, '/sections/': all, '/': all };
  hymns.forEach((h) => { mod[HOG.hymnUrl(h.number)] = byN[h.number]; });
  sections.forEach((s) => { mod[`/sections/${s.slug}/`] = newest(hymns.filter((h) => h.number >= s.first && h.number <= s.last).map((h) => byN[h.number])); });
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${BASE}${u}</loc>${mod[u] ? `<lastmod>${mod[u]}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`);
  write('CNAME', BASE.replace(/^https?:\/\//, '') + '\n');
  write('.nojekyll', '');

  console.log(`Built ${hymns.length} hymns, ${sections.length} sections → ${path.relative(ROOT, OUT) || OUT} (assets v${V})`);
}

main().catch((e) => { console.error(e); process.exit(1); });
