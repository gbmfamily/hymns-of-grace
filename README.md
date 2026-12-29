# Hymns of Grace

The Grace Bible Mission hymn book, Hymns of Grace: 683 hymns in Yorùbá and English, at **https://hymns.gbmfamily.org**, with a free JSON API for other church sites and a console at `/admin/` for corrections.

- First-time setup: [`docs/SETUP.md`](docs/SETUP.md)
- Installing updates (owner): [`docs/UPDATES.md`](docs/UPDATES.md)
- API for other sites: [`docs/API.md`](docs/API.md)

## What's in the site

- Browse by number, section, or the full list; a hymn page per hymn (static HTML, good for Google).
- Search by number, title or any line, in either language. Accents and under-dots are optional.
- Yorùbá / Both / English switch (side by side on wide screens), text size, refrain repeat, share.
- **Service mode**: big words, one stanza at a time, swipe or arrow keys, refrain after every verse, screen kept awake. Link straight to it with `/hymns/<n>/#service`.
- Installable as an app (phones and computers): manifest, icons, `/app/` page with install steps. Hymns you open keep working offline, and "Save all hymns" keeps the whole book on the device.
- Language setting: both languages still show, the chosen one leads and is the default view.
- Search engines and AI: titles, descriptions, canonical links, sitemap, structured data, `/llms.txt`.
- Hymn of the day: set in the console (one day, or many at once from a spreadsheet), published as `/api/hymn-of-the-day.json` so gbmfamily.org shows the same hymn. `/today/` jumps to it.
- Share previews (WhatsApp, Facebook, X): every hymn has its own picture card in `/assets/share/`.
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
│  ├─ hymn-of-the-day.json        Hymn of the day schedule (written by the console; may be missing)
│  ├─ church.json                 Reserve copy of the church's details and menu (see below)
│  └─ site.json                   Site name, motto, copyright line
├─ src/
│  ├─ build.js                    node src/build.js → _site/ (pages, API, sitemap, robots, CNAME)
│  ├─ core/render.js              Shared code: runs in the build, the site and the console preview
│  ├─ sw.js                       Offline support
│  └─ assets/                     CSS, JS, logo and icons
├─ tools/make-update.js           Makes .gbmh update files from git (developer side)
├─ site-version.json              Installed version and history (written by the console; not in this source)
└─ docs/                          SETUP.md, UPDATES.md, API.md
```

## Build on your own computer (optional)

Needs Node 18 or newer, nothing else.

```
node src/build.js
cd _site && python3 -m http.server 8000
```

Then open http://localhost:8000.

The share pictures are drawn with headless Chrome or Chromium (found automatically, or set `CHROME=/path/to/chrome`). The first build draws all 683 and takes about 4 to 5 minutes; after that they are kept in `.cache/share` and only changed hymns are redrawn. To skip them for a quick local build: `NO_SHARE_IMAGES=1 node src/build.js`.

## Making an update (developer)

Nobody pushes to the live repository. Every change ships as an update file that Joshua installs from the console.

1. Get the latest source: unzip `hymns-of-grace-<latest>.zip` from the project files. It includes the git history and the `v<latest>` tag. If a copy ever lacks history: `git init`, commit everything, `git tag v<latest>`.
2. Make and test the change, run `node src/build.js` and look at `_site/`, then `git commit`.
3. `node tools/make-update.js --since v1.0.0 --version 1.0.1 --title "Short title the owner understands" --notes notes.md`
   - `--requires` defaults to the `--since` version, so updates install in order.
   - The hymns (`data/hymns.json`, `data/review.json`) are left out unless you pass `--with-content`. They belong to the console. For a content change, ask Joshua for **Updates → Download a copy of the content** first and build on that copy.
   - Patch for fixes (1.0.1), minor for features (1.1.0).
4. `git tag v1.0.1` straight away, and refresh the source zip in the project files (with `.git`), so the next update has the right base.
5. Send `dist/hymns-of-grace-1.0.1.gbmh` with the notes.

Format: one JSON object, `format: "gbm-hymns-update"`, extension `.gbmh`, so it can never be confused with GBMSF (`.gbmsf`) or gbmfamily.org (`.gbm`) files. The console installs the ticked files plus `site-version.json` as one commit, and marks a file **You changed this since** when the repository's copy differs from the `base` blob the update was made from.

## How edits are saved

The console loads `data/hymns.json` and `data/review.json` from GitHub, keeps your edits in the browser, and on **Publish** writes one commit (blobs → tree → commit → move `main`) through the GitHub Git Data API, rebuilding the files from the latest version first so nothing done elsewhere is lost. The push runs the workflow, which rebuilds the site. The console's browser storage uses the prefix `hogadmin.`, so it never mixes with the GBMSF console (`gbmsf.`).

## Brand

Grace Bible Mission church brand, as on gbmfamily.org: navy `#0d1b2a`, royal blue `#003580`, red `#e84118`, green `#7ab317`; Barlow Condensed for headings, Inter for text, Caveat for accents. Hymn words are set in Literata, a reading typeface that handles Yorùbá letters and tone marks well.

## Search engines

Dates in `sitemap.xml` come from the git history (`src/lastmod.js`), so they move only when a hymn's words change. The workflow needs `fetch-depth: 0` for that.

## Church details come from gbmfamily.org

The church's address, email, phone, year founded, social media links and the main menu are **not** kept here. They are changed once, on the church site: contact and social in its console (gbmfamily.org/admin/ → Site settings), the menu in `_data/menu.json` of gbmfamily/gbm-website. `src/church.js` reads them from `https://gbmfamily.org/api/site.json` at every build. The menu is also checked by every page as it opens (end of `src/assets/js/site.js`), so a menu change shows at once, about 10 minutes after the church site publishes at most. For the rest, `.github/workflows/church-watch.yml` compares gbmfamily.org with what this site last published (`/api/church.json`) every hour and starts a build when they differ; GitHub may run timed jobs late or skip them, so **Actions → Build and deploy → Run workflow** brings a change at once. If gbmfamily.org cannot be reached, a build uses what this site last published, then the reserve copy `data/church.json`; refresh that one when things change for good. GitHub pauses timed runs after 60 days without a commit; the Actions tab turns them on again. `src/church.js` is the same file in the Daily Grace repository: change both.
