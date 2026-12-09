/* Hymns of Grace: share images (1200×630 JPEG) for every hymn, for WhatsApp, Facebook, X and others.
   Uses headless Chrome over the DevTools protocol with Node's built-in WebSocket (Node 22+). No npm packages.
   Images are cached in .cache/share/ by a hash of what is drawn, so only changed hymns are redrawn.
   Without Chrome it does nothing, and pages fall back to the general share image. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const os = require('os');

const TEMPLATE_VERSION = '2';
const CANDIDATES = [process.env.CHROME, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].filter(Boolean);

function findChrome() { return CANDIDATES.find((p) => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } }); }

function card(h, esc, logo) {
  const yo = h.title.yo || '', en = h.title.en || '';
  const main = yo || en, sub = yo ? en : '';
  const size = main.length > 42 ? 58 : main.length > 28 ? 68 : 80;
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700;800&family=Inter:wght@500;600;700&family=Literata:ital,opsz,wght@0,7..72,500;1,7..72,400&display=block" rel="stylesheet">
<style>
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:1200px;height:630px;overflow:hidden}
body{position:relative;background:radial-gradient(120% 110% at 85% 0%,#0a4aa8 0%,#003580 38%,#0d1b2a 85%);color:#fff;font-family:Inter,sans-serif}
svg.w{position:absolute;inset:0;width:100%;height:100%}
svg.w path{fill:none;stroke-width:2}
.bar{position:absolute;left:0;right:0;bottom:0;height:14px;background:linear-gradient(90deg,#e84118 0 60%,#0043a8 60% 85%,#7ab317 85% 100%)}
.in{position:absolute;left:80px;right:80px;top:64px;bottom:70px;display:flex;flex-direction:column}
.top{display:flex;align-items:center;gap:18px;font-family:'Barlow Condensed',sans-serif;font-weight:800;font-size:30px;letter-spacing:.12em;text-transform:uppercase;color:#ff8a66}
.top img{width:64px;height:64px;border-radius:50%;border:3px solid #e84118;background:#fff;object-fit:cover}
.num{margin-top:26px;font-family:'Barlow Condensed',sans-serif;font-weight:800;font-size:150px;line-height:.82;color:#e84118}
.num small{font-size:44px;letter-spacing:.1em;color:rgba(255,255,255,.6);margin-left:14px;vertical-align:top}
h1{margin-top:22px;font-family:Literata,Georgia,serif;font-weight:500;font-size:${size}px;line-height:1.12;max-height:${Math.round(size * 1.12 * 2) + 4}px;overflow:hidden}
p{margin-top:14px;font-family:Literata,Georgia,serif;font-style:italic;font-size:34px;color:rgba(255,255,255,.75);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.foot{margin-top:auto;display:flex;justify-content:space-between;font-weight:600;font-size:26px;color:rgba(255,255,255,.7)}
.foot b{color:#fff}
</style></head><body>
<svg class="w" viewBox="0 0 1200 630" preserveAspectRatio="none"><path d="M0 330 C 300 230 600 430 900 330 S 1200 250 1300 300" stroke="rgba(255,255,255,.07)"/><path d="M0 390 C 300 290 600 490 900 390 S 1200 310 1300 360" stroke="rgba(232,65,24,.28)"/><path d="M0 450 C 300 350 600 550 900 450 S 1200 370 1300 420" stroke="rgba(122,179,23,.2)"/></svg>
<div class="in">
<div class="top"><img src="${logo}" alt=""> Hymns of Grace</div>
<div class="num">${h.number}<small>Hymn</small></div>
<h1>${esc(main)}</h1>
${sub ? `<p>${esc(sub)}</p>` : ''}
<div class="foot"><span><b>Grace Bible Mission</b> · Yorùbá &amp; English</span><span>hymns.gbmfamily.org</span></div>
</div><div class="bar"></div></body></html>`;
}

async function generate({ hymns, root, outDir, esc }) {
  const chrome = findChrome();
  if (!chrome) { console.log('Share images: Chrome not found, using the general share image.'); return {}; }
  if (typeof WebSocket === 'undefined') { console.log('Share images: needs Node 22+ (WebSocket), skipped.'); return {}; }
  const cacheDir = path.join(root, '.cache', 'share');
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.mkdirSync(outDir, { recursive: true });
  const logo = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(root, 'src/assets/img/logo-240.jpg')).toString('base64');
  const jobs = hymns.map((h) => {
    const key = crypto.createHash('md5').update(TEMPLATE_VERSION + '|' + h.number + '|' + (h.title.yo || '') + '|' + (h.title.en || '')).digest('hex').slice(0, 16);
    return { h, cached: path.join(cacheDir, h.number + '-' + key + '.jpg') };
  });
  const todo = jobs.filter((j) => !fs.existsSync(j.cached));
  const done = {};
  if (todo.length) {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'hog-chrome-'));
    const proc = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    try {
      const wsUrl = await new Promise((res, rej) => {
        let buf = ''; const t = setTimeout(() => rej(new Error('Chrome did not start')), 20000);
        proc.stderr.on('data', (d) => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) { clearTimeout(t); res(m[1]); } });
        proc.on('exit', () => rej(new Error('Chrome exited')));
      });
      const ws = new WebSocket(wsUrl);
      await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
      let id = 0; const waits = {}; const events = [];
      ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && waits[d.id]) { waits[d.id](d); delete waits[d.id]; } else if (d.method) events.forEach((f) => f(d)); };
      const send = (method, params, sessionId) => new Promise((res, rej) => { const i = ++id; waits[i] = (d) => d.error ? rej(new Error(method + ': ' + d.error.message)) : res(d.result); ws.send(JSON.stringify({ id: i, method, params: params || {}, sessionId })); });
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      await send('Page.enable', {}, sessionId);
      await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false }, sessionId);
      const loaded = () => new Promise((res) => { const t = setTimeout(res, 8000); const f = (d) => { if (d.method === 'Page.loadEventFired' && d.sessionId === sessionId) { clearTimeout(t); events.splice(events.indexOf(f), 1); res(); } }; events.push(f); });
      for (const j of todo) {
        const wait = loaded();
        await send('Page.navigate', { url: 'data:text/html;base64,' + Buffer.from(card(j.h, esc, logo)).toString('base64') }, sessionId);
        await wait;
        await send('Runtime.evaluate', { expression: 'document.fonts.ready.then(()=>new Promise(r=>setTimeout(r,20)))', awaitPromise: true }, sessionId);
        const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82, clip: { x: 0, y: 0, width: 1200, height: 630, scale: 1 } }, sessionId);
        fs.writeFileSync(j.cached, Buffer.from(shot.data, 'base64'));
      }
      ws.close();
    } catch (e) {
      console.log('Share images: ' + e.message + '. Pages without an image use the general share image.');
    } finally {
      proc.kill();
      try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* ignore */ }
    }
  }
  for (const j of jobs) {
    if (fs.existsSync(j.cached)) { fs.copyFileSync(j.cached, path.join(outDir, j.h.number + '.jpg')); done[j.h.number] = true; }
  }
  // drop stale cache files
  const keep = new Set(jobs.map((j) => path.basename(j.cached)));
  fs.readdirSync(cacheDir).forEach((f) => { if (!keep.has(f)) fs.unlinkSync(path.join(cacheDir, f)); });
  console.log('Share images: ' + Object.keys(done).length + ' ready (' + todo.length + ' drawn now).');
  return done;
}

module.exports = { generate, card };
