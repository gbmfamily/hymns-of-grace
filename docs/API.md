# Hymns of Grace API

Hymns of Grace (the Grace Bible Mission hymn book, 683 hymns in Yorùbá and English) is published at **https://hymns.gbmfamily.org** as plain static JSON. Any website can read it straight from the visitor's browser. There is no key, no sign-up and no server code.

This document is the reference for the GBMSF site, gbmfamily.org and any other Grace Bible Mission site. It replaces the guessed field names in section 6 of the GBMSF handover: the shapes below are the real files.

## Endpoints

| URL | What it is | Size |
|---|---|---|
| `https://hymns.gbmfamily.org/api/index.json` | Every hymn: number, titles, first lines, section, meter, refrain flag, links | about 310 KB (about 40 KB gzipped) |
| `https://hymns.gbmfamily.org/api/sections.json` | The 24 sections and their number ranges | 5 KB |
| `https://hymns.gbmfamily.org/api/hymns/<n>.json` | One hymn, `n` = 1 to 683, with every stanza in both languages | 2 to 4 KB |
| `https://hymns.gbmfamily.org/api/hymn-of-the-day.json` | The hymn of the day schedule set in the console, and the rule for days not set | small (grows by about 50 bytes per day set) |
| `https://hymns.gbmfamily.org/api/search.json` | Plain lower-case words of every hymn, for full-text search | about 800 KB (about 290 KB gzipped) |
| `https://hymns.gbmfamily.org/api/all.json` | Every hymn file in one: `{ updated, count, hymns: [...] }`, each entry exactly as in `hymns/<n>.json`. For saving the whole book offline in one download | about 1.5 MB (about 450 KB gzipped) |

Human pages, for links:

| Page | URL |
|---|---|
| One hymn | `https://hymns.gbmfamily.org/hymns/<n>/` |
| One hymn, opened straight in service mode | `https://hymns.gbmfamily.org/hymns/<n>/#service` |
| Search results | `https://hymns.gbmfamily.org/search/?q=<words>` |
| A section | `https://hymns.gbmfamily.org/sections/<slug>/` (slug is in `sections.json`) |
| All hymns | `https://hymns.gbmfamily.org/hymns/` |
| Today's hymn of the day (jumps to the hymn page) | `https://hymns.gbmfamily.org/today/` |

These paths are stable. Fields may be **added** later; existing fields will not be renamed or removed.

## `index.json`

```json
{
  "book": "Hymns of Grace",
  "abbreviation": "HOG",
  "languages": ["yo", "en"],
  "publisher": "Grace Bible Mission",
  "site": "https://hymns.gbmfamily.org/",
  "updated": "2026-12-09",
  "count": 683,
  "hymns": [
    {
      "number": 2,
      "title": { "yo": "Ọkan mi, yin Ọba ọrun", "en": "Praise my soul, the King of heaven" },
      "first_line": { "yo": "Ọkan mi, yin Ọba ọrun", "en": "Praise my soul, the King of heaven" },
      "section": "WORSHIP AND PRAISE",
      "meter": "8.7.8.7.4.7",
      "refrain": false,
      "file": "hymns/2.json",
      "url": "https://hymns.gbmfamily.org/hymns/2/"
    }
  ]
}
```

| Field | Type | Notes |
|---|---|---|
| `count` | number | Number of hymns (683). |
| `updated` | string | Date of the last build, `YYYY-MM-DD`. Use it to tell when your cached copy is old. |
| `hymns[].number` | number | 1 to 683, no gaps. |
| `hymns[].title` | `{ yo, en }` | **An object, not a string.** Either side can be `null` (hymns 654, 656, 659, 660, 662, 663 have no English yet; 682 has no Yorùbá). For hymns 666 to 683 the title is the book's bracketed title; otherwise it is the first line. |
| `hymns[].first_line` | `{ yo, en }` | First line of the first stanza. Same as `title` for most hymns. Snake case: `first_line`, not `firstLine`. |
| `hymns[].section` | string | English section name in capitals. The Yorùbá name is in the hymn file and in `sections.json`. |
| `hymns[].meter` | string or null | As printed: `"C M"`, `"8.7.8.7"`, `"12s. 10s"`… |
| `hymns[].refrain` | boolean | `true` if the hymn has a refrain (chorus). |
| `hymns[].file` | string | Path of the hymn file, relative to `/api/`. |
| `hymns[].url` | string | The hymn's page. Link to this. |

## `hymns/<n>.json`

```json
{
  "number": 155,
  "title": { "yo": "FUN ‘rugbin l’owurọ, irugbin inu ‘re", "en": "Sowing in the morning, sowing seeds of kindness" },
  "first_line": { "yo": "FUN ‘rugbin l’owurọ, irugbin inu ‘re", "en": "Sowing in the morning, sowing seeds of kindness" },
  "section": { "yo": "IHINRERE ATI IRAPADA", "en": "THE GOSPEL AND REDEMPTION" },
  "meter": "12.1.12.11",
  "author": null,
  "scripture": null,
  "note": { "yo": "Ikore (pẹlu egbe)", "en": "Harvest (with refrain)" },
  "stanzas": [
    { "type": "verse", "number": 1, "yo": ["FUN ‘rugbin l’owurọ, irugbin inu ‘re", "…"], "en": ["Sowing in the morning, sowing seeds of kindness,", "…"] },
    { "type": "refrain", "yo": ["Ru iti wọle, ru iti wọle", "…"], "en": ["Bringing in the sheaves,", "…"] },
    { "type": "verse", "number": 2, "yo": ["…"], "en": ["…"] }
  ],
  "url": "https://hymns.gbmfamily.org/hymns/155/"
}
```

| Field | Type | Notes |
|---|---|---|
| `section` | `{ yo, en }` | An object here (a plain English string in `index.json`). |
| `author` | string or null | Filled for about 107 hymns. |
| `scripture` | `{ yo, en }` or null | The verse printed above the hymn. |
| `note` | `{ yo, en }` or null | Occasion or remark, e.g. "Harvest (with refrain)". |
| `stanzas` | array | In the order the book prints them. |
| `stanzas[].type` | `"verse"` or `"refrain"` | There is no `verses` or `chorus` field: the refrain is a stanza with `type: "refrain"`. |
| `stanzas[].number` | number | Verses only. A refrain has no `number`. |
| `stanzas[].yo`, `.en` | array of strings, or null | **Arrays of lines**, not one string with `\n`. `null` when that language is missing for the stanza. |

Most books print the refrain once, after verse 1. To sing it after every verse, repeat the first refrain after each verse that is not already followed by one (that is what the site's "Refrain" button and service mode do).

Text is UTF-8, Unicode NFC, with proper Yorùbá letters (ẹ, ọ, ṣ) and the tone marks the book prints. Some vowels carry a separate combining accent (ẹ̀, ọ́), so use a font with Yorùbá support (Inter, Literata, Noto Sans and most system fonts are fine).

## `sections.json`

```json
[
  { "yo": "ISIN ATI IYIN", "en": "WORSHIP AND PRAISE", "first": 1, "last": 46, "count": 46,
    "slug": "worship-and-praise", "url": "https://hymns.gbmfamily.org/sections/worship-and-praise/" }
]
```

## `search.json`

```json
{ "updated": "2026-12-09", "hymns": [[1, "fi iyin fun jesu olurapada wa …"], [2, "…"]] }
```

Each entry is `[number, words]`. The words are every line of both languages, lower case, without accents, under-dots or punctuation. Fold the visitor's query the same way (see `fold` below) and check `words.indexOf(query) >= 0`. Only load this file when someone searches words; titles alone are in `index.json`.

## `hymn-of-the-day.json`

The hymns site is the only place the hymn of the day is decided. gbmfamily.org (and anyone else) must read this file and use the rule below, so every site shows the same hymn on the same day.

```json
{
  "timezone": "Africa/Lagos",
  "updated": "2026-12-09",
  "fallback": { "epoch": "2000-01-01", "step": 269, "count": 683 },
  "days": {
    "2026-12-25": { "hymns": [93, 94], "note": "Christmas Day" },
    "2026-12-26": { "hymns": [95] }
  }
}
```

| Field | Meaning |
|---|---|
| `timezone` | Dates are calendar dates in this time zone (Nigeria). |
| `days` | Days set in the console, keyed `YYYY-MM-DD`. `hymns[0]` is the hymn of the day; any further numbers are extra hymns for that day. `note` is optional (a short label such as "Christmas Day"). Past days stay in the file. |
| `fallback` | The rule for days that are not in `days`. Always read `epoch`, `step` and `count` from the file; never copy them into your code. |

**How to work out today's hymn**

1. `today` = the current date in `timezone`, as `YYYY-MM-DD`. In JavaScript: `new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' })`.
2. If `days[today]` exists, the hymn of the day is `days[today].hymns[0]`.
3. Otherwise: `d` = whole days from `fallback.epoch` to `today` (calendar dates, no time of day), and the hymn is `(d × step) mod count + 1`. With 683 hymns this visits every hymn exactly once every 683 days.
4. Load `/api/hymns/<number>.json` for the titles and `url`.

```js
function hymnOfTheDay(s, now) {
  var today = (now || new Date()).toLocaleDateString('en-CA', { timeZone: s.timezone });
  var day = s.days[today];
  if (day && day.hymns.length) return { date: today, number: day.hymns[0], extra: day.hymns.slice(1), note: day.note || null };
  var ms = function (t) { var p = t.split('-'); return Date.UTC(+p[0], p[1] - 1, +p[2]); };
  var d = Math.round((ms(today) - ms(s.fallback.epoch)) / 864e5), c = s.fallback.count;
  return { date: today, number: ((d * s.fallback.step) % c + c) % c + 1, extra: [], note: null };
}
fetch('https://hymns.gbmfamily.org/api/hymn-of-the-day.json')
  .then(function (r) { return r.json(); })
  .then(function (s) { var t = hymnOfTheDay(s); return fetch('https://hymns.gbmfamily.org/api/hymns/' + t.number + '.json'); })
  .then(function (r) { return r.json(); })
  .then(function (h) { /* show h.number, h.title.yo, h.title.en, link to h.url */ });
```

The same function is `HOG.hotdResolve(schedule, HOG.hotdDate())` in `/assets/js/render.js`. If the file cannot be loaded, hide the hymn of the day rather than picking one yourself, so the sites never disagree.

## CORS

GitHub Pages answers every request with `Access-Control-Allow-Origin: *`, so `fetch()` from any website works with no extra setup. Check once after launch:

```
curl -sI https://hymns.gbmfamily.org/api/index.json | grep -i access-control
```

If the hymns site ever moves to another host, that header must be kept. If your own site adds a Content Security Policy, include `connect-src https://hymns.gbmfamily.org`.

## Caching

GitHub Pages sends `Cache-Control: max-age=600` (10 minutes) and an `ETag`. On top of that, keep your own copy in the browser:

| File | Keep for | Why |
|---|---|---|
| `index.json` | 1 day | Titles change rarely. Compare `updated` to see if it changed. |
| `hymns/<n>.json` | 30 days | Words change only when a proofreading fix is published. |
| `search.json` | 7 days | Large; load only when someone searches words. |

Serve the cached copy at once; when it is stale, refresh it in the background (stale-while-revalidate). Time out after 8 seconds. If a request fails and you have a copy, show it; if you have none, show a short message and a link to the hymn's page. Never let a hymn failure break the page.

## Rules for other church sites

- **Store numbers, not words.** Your content keeps hymn numbers (e.g. `"hymns": [12, 245]` on a service date). Fetch the words when a visitor opens them.
- **Link back.** Always show "Open on Hymns of Grace" pointing at the hymn's `url`. Search engines then index the hymns once, on hymns.gbmfamily.org.
- **Don't hot-loop.** One request per hymn per visitor is plenty; cache as above.

## Embed example (drop-in for `site.js`)

This is the GBMSF handover's section 6.4 module, corrected to the real shapes. It works on any site.

```js
/* Hymns from hymns.gbmfamily.org: fetched live, cached in this browser, never stored on this site. */
var Hymns = (function () {
  var BASE = 'https://hymns.gbmfamily.org/api';
  var DAY = 864e5, TTL_INDEX = DAY, TTL_HYMN = 30 * DAY, KEY = 'gbm-hymns:';

  function cacheGet(k) { try { return JSON.parse(localStorage.getItem(KEY + k) || 'null'); } catch (e) { return null; } }
  function cacheSet(k, v) { try { localStorage.setItem(KEY + k, JSON.stringify({ t: Date.now(), v: v })); } catch (e) { /* full or private */ } }
  function fetchJson(url) {
    var ctl = 'AbortController' in window ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 8000);
    return fetch(url, { signal: ctl && ctl.signal, mode: 'cors' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .finally(function () { clearTimeout(timer); });
  }
  /* Fresh cache: use it. Stale cache: use it and refresh in the background. No cache: wait for the network. */
  function cached(k, url, ttl, shape) {
    var c = cacheGet(k);
    var live = function () { return fetchJson(url).then(shape).then(function (v) { cacheSet(k, v); return v; }); };
    if (c && Date.now() - c.t < ttl) return Promise.resolve(c.v);
    if (c) { live().catch(function () {}); return Promise.resolve(Object.assign({ _stale: true }, c.v)); }
    return live();
  }

  /* index.json -> small list for searching */
  function shapeIndex(j) {
    return { updated: j.updated, list: j.hymns.map(function (h) {
      return {
        n: h.number,
        yo: h.title.yo || '', en: h.title.en || '',
        first: [h.first_line.yo, h.first_line.en].filter(Boolean).join(' '),
        url: h.url
      };
    }) };
  }
  /* hymns/<n>.json -> as published (stanzas with type, number, yo[], en[]) */
  function shapeHymn(j) { return j; }

  /* Repeat the refrain after every verse, as it is sung. */
  function sung(h) {
    var refrain = h.stanzas.find(function (s) { return s.type === 'refrain'; }), out = [];
    h.stanzas.forEach(function (s, i) {
      out.push(s);
      var next = h.stanzas[i + 1];
      if (refrain && s.type === 'verse' && !(next && next.type === 'refrain')) out.push(refrain);
    });
    return out;
  }

  var fold = function (s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/[’'‘`´]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  };

  return {
    index: function () { return cached('index', BASE + '/index.json', TTL_INDEX, shapeIndex); },
    hymn: function (n) { return cached('h' + n, BASE + '/hymns/' + encodeURIComponent(n) + '.json', TTL_HYMN, shapeHymn); },
    sung: sung, fold: fold,
    search: function (q) {
      var f = fold(q);
      return this.index().then(function (ix) {
        if (/^\d+$/.test(f)) return ix.list.filter(function (h) { return String(h.n).indexOf(f) === 0; });
        return ix.list.filter(function (h) { return fold(h.yo + ' ' + h.en + ' ' + h.first).indexOf(f) >= 0; }).slice(0, 30);
      });
    }
  };
})();

/* Buttons like <button class="hymn" data-hymn="245">Hymn 245</button> open the words in #hymn-pop. */
document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-hymn]'); if (!b) return;
  var n = b.getAttribute('data-hymn'), box = document.getElementById('hymn-pop'), lang = 'en'; // or 'yo'
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  box.hidden = false; box.textContent = 'Loading hymn ' + n + '…';
  Hymns.hymn(n).then(function (h) {
    var other = lang === 'en' ? 'yo' : 'en';
    box.innerHTML = '<h3>' + h.number + '. ' + esc(h.title[lang] || h.title[other]) + '</h3>' +
      Hymns.sung(h).map(function (s) {
        var lines = s[lang] || s[other] || [];
        return '<p' + (s.type === 'refrain' ? ' class="chorus"' : '') + '>' +
          (s.type === 'verse' ? '<b>' + s.number + '</b> ' : '<i>Refrain</i><br>') + lines.map(esc).join('<br>') + '</p>';
      }).join('') +
      (h._stale ? '<p class="muted">Saved copy</p>' : '') +
      '<p><a href="' + esc(h.url) + '" target="_blank" rel="noopener">Open on Hymns of Grace</a></p>';
  }).catch(function () {
    box.innerHTML = 'Couldn\'t load hymn ' + esc(n) + ' right now. <a href="https://hymns.gbmfamily.org/hymns/' + encodeURIComponent(n) + '/" target="_blank" rel="noopener">Open it on Hymns of Grace</a>';
  });
});
```

### What changed from the handover's guess

| Handover guessed | Real file |
|---|---|
| `title` is a string | `title` is `{ yo, en }` |
| `firstLine` or `first_line` string | `first_line` is `{ yo, en }` |
| `verses` array of strings or `{ text }` | `stanzas` array of `{ type, number, yo: [lines], en: [lines] }` |
| separate `chorus` field | a stanza with `type: "refrain"` |
| `n` / `id` | `number` only |
| page URL built by hand | `url` is in every hymn and index entry |

## Smallest possible example

```html
<div id="hymn"></div>
<script>
fetch('https://hymns.gbmfamily.org/api/hymns/245.json')
  .then(function (r) { return r.json(); })
  .then(function (h) {
    document.getElementById('hymn').innerHTML =
      '<h3>' + h.number + '. ' + (h.title.en || h.title.yo) + '</h3>' +
      h.stanzas.map(function (s) { return '<p>' + (s.en || s.yo).join('<br>') + '</p>'; }).join('') +
      '<p><a href="' + h.url + '">Open on Hymns of Grace</a></p>';
  });
</script>
```

(For real use, escape the text before putting it in `innerHTML`, as the module above does.)

## Other machine-readable files

- `/llms.txt`: a short plain-text guide to the site and this API for AI assistants.
- `/sitemap.xml` and `/robots.txt`.
- `/assets/share/<n>.jpg`: the 1200×630 share picture for hymn n (used in link previews).
