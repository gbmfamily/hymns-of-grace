/* What this site shares with the church site: address, email, phone, year founded, social media links and the main menu.
   All of it is edited in ONE place, the church site (contact and social: gbmfamily.org/admin/ → Site settings; menu: its
   _data/menu.json), and read from gbmfamily.org/api/site.json at every build. If that site cannot be reached, the build uses
   what this site last published (/api/church.json), and failing that the reserve copy, data/church.json.
   .github/workflows/church-watch.yml runs "node src/church.js --check" to see if a rebuild is needed.
   This file is the same in the hymns and Daily Grace repositories.
   NO_CHURCH_SITE=1 uses the reserve; CHURCH_API=<address> reads another copy (for testing). */
'use strict';
const { execFileSync } = require('child_process');
const NETWORKS = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['youtube', 'YouTube'], ['twitter', 'Twitter / X'], ['tiktok', 'TikTok'], ['whatsapp', 'WhatsApp']];
const text = (v) => typeof v === 'string' ? v.trim() : '';
const good = (o) => !!o && typeof o === 'object' && /^https:\/\/.+#organization$/.test(o.id) && !!text(o.name) &&
  typeof o.address === 'string' && /^([^\s@]+@[^\s@]+\.[^\s@]+)?$/.test(text(o.email)) && !!o.social && typeof o.social === 'object';
const goodLink = (l) => !!l && !!text(l.label) && /^https:\/\/[^\s"<>]+$/.test(l.url);
const goodMenu = (o) => !!o && Array.isArray(o.menu) && o.menu.length > 0 && goodLink(o.visit) &&
  o.menu.every((g) => g && text(g.label) && Array.isArray(g.links) && g.links.length > 0 && g.links.every(goodLink));

function fetchJson(url) {
  const get = 'const u=process.argv[1];(async()=>{for(let i=0;i<3;i++){try{const r=await fetch(u,{signal:AbortSignal.timeout(10000)});if(r.status===404)break;if(!r.ok)throw new Error(r.status);process.stdout.write(await r.text());return}catch(e){await new Promise(d=>setTimeout(d,1500))}}process.exitCode=1})()';
  // The number at the end asks for a fresh copy, not one saved along the way
  try { return JSON.parse(execFileSync(process.execPath, ['-e', get, url + '?t=' + Date.now()], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch (e) { return null; }
}
const live = (site) => { const o = fetchJson(process.env.CHURCH_API || site.churchUrl + '/api/site.json'); return good(o) ? o : null; };
const published = (site) => { const o = fetchJson(site.siteUrl + '/api/church.json'); return o && good(o.church) ? o : null; };

/* Adds the church's details and menu to site (data/site.json). Returns the church as search engines know it, and the text of
   api/church.json, which records what this build used. */
module.exports = function church(site, reserve, logo) {
  if (!good(reserve) || !goodMenu(reserve)) throw new Error('data/church.json is not usable');
  let from = 'gbmfamily.org', o = process.env.NO_CHURCH_SITE ? null : live(site);
  if (!o && !process.env.NO_CHURCH_SITE) { const p = published(site); if (p && p.live) { o = p.church; from = 'the copy this site last published'; } }
  const isLive = !!o;
  if (!o) { o = reserve; from = 'the reserve copy (data/church.json)'; }
  ['address', 'email', 'phone', 'founded'].forEach((k) => { site[k] = text(o[k]); });
  site.social = NETWORKS.map(([k, name]) => ({ name, url: text(o.social[k]) })).filter((s) => /^https?:\/\//.test(s.url));
  const m = goodMenu(o) ? o : reserve;
  // A site's front page may be written with or without its last slash
  const link = (l) => ({ label: text(l.label), footer: text(l.footer) || text(l.label), url: l.url.replace(/^(https:\/\/[^/?#]+)$/, '$1/') });
  site.menu = m.menu.map((g) => ({ label: text(g.label), links: g.links.map(link) }));
  site.visitUs = link(m.visit);
  // The church's own pages, for a footer
  site.churchLinks = site.menu.flatMap((g) => g.links).filter((l) => l.url.startsWith(site.churchUrl + '/'));
  console.log('Church details: from ' + from + '; menu: from ' + (m === o ? from : 'the reserve copy (data/church.json)'));
  const ld = { '@type': 'Organization', '@id': o.id, name: o.name, url: site.churchUrl + '/', logo };
  if (site.email) ld.email = site.email;
  if (site.phone) ld.telephone = site.phone;
  if (site.social.length) ld.sameAs = site.social.map((s) => s.url);
  return { ld, record: JSON.stringify({ live: isLive, church: o }) + '\n' };
};

/* node src/church.js --check → "changed" when gbmfamily.org says something this site has not published yet (or it last used the reserve copy), else "same". */
if (require.main === module && process.argv.includes('--check')) {
  const site = require('../data/site.json'), now = live(site), was = published(site);
  console.log(now && (!was || !was.live || JSON.stringify(now) !== JSON.stringify(was.church)) ? 'changed' : 'same');
}
