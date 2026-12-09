# Hymns of Grace

The Grace Bible Mission hymn book, Hymns of Grace: 683 hymns in Yorùbá and English, at **https://hymns.gbmfamily.org**, with a free JSON API for other church sites and a console at `/admin/` for corrections.

- First-time setup: [`docs/SETUP.md`](docs/SETUP.md)
- API for other sites: [`docs/API.md`](docs/API.md)

## What's in the site

- Browse by number, section, or the full list; a hymn page per hymn (static HTML, good for Google).
- Search by number, title or any line, in either language. Accents and under-dots are optional.
- Yorùbá / Both / English switch (side by side on wide screens), text size, refrain repeat, share.
- **Service mode**: big words, one stanza at a time, swipe or arrow keys, refrain after every verse, screen kept awake. Link straight to it with `/hymns/<n>/#service`.
- Hymns you open keep working offline (service worker).
- Header and footer are the gbmfamily.org church navigation, so the two sites feel like one.

## Folders

```
hymns-of-grace/
├─ .github/workflows/deploy.yml   Build + deploy to GitHub Pages on every push
├─ admin/                         The console (static; talks to the GitHub API with a key kept in the browser)
├─ data/
│  ├─ hymns.json                  All 683 hymns. The console edits this file.
│  ├─ review.json                 Hymns flagged for proofreading
│  ├─ sections.json               The 24 sections
│  └─ site.json                   Site name, address, church links, socials, copyright line
├─ src/
│  ├─ build.js                    node src/build.js → _site/ (pages, API, sitemap, robots, CNAME)
│  ├─ core/render.js              Shared code: runs in the build, the site and the console preview
│  ├─ sw.js                       Offline support
│  └─ assets/                     CSS, JS, logo and icons
└─ docs/                          SETUP.md, API.md
```

## Build on your own computer (optional)

Needs Node 18 or newer, nothing else.

```
node src/build.js
cd _site && python3 -m http.server 8000
```

Then open http://localhost:8000.

## How edits are saved

The console loads `data/hymns.json` and `data/review.json` from GitHub, keeps your edits in the browser, and on **Publish** writes one commit (blobs → tree → commit → move `main`) through the GitHub Git Data API, rebuilding the files from the latest version first so nothing done elsewhere is lost. The push runs the workflow, which rebuilds the site. The console's browser storage uses the prefix `hogadmin.`, so it never mixes with the GBMSF console (`gbmsf.`).

## Brand

Grace Bible Mission church brand, as on gbmfamily.org: navy `#0d1b2a`, royal blue `#003580`, red `#e84118`, green `#7ab317`; Barlow Condensed for headings, Inter for text, Caveat for accents. Hymn words are set in Literata, a reading typeface that handles Yorùbá letters and tone marks well.
