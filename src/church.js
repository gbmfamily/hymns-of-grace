/* Shared church details: address, email, phone, year founded and social media links.
   They are edited in ONE place, the church site's console (gbmfamily.org/admin/ → Site settings), and read from
   gbmfamily.org/api/site.json at every build. data/church.json is a reserve copy for when that site cannot be reached.
   This file is the same in the hymns and Daily Grace repositories.
   NO_CHURCH_SITE=1 uses the reserve; CHURCH_API=<address> reads another copy (for testing). */
'use strict';
const { execFileSync } = require('child_process');
const NETWORKS = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['youtube', 'YouTube'], ['twitter', 'Twitter / X'], ['tiktok', 'TikTok'], ['whatsapp', 'WhatsApp']];
const text = (v) => typeof v === 'string' ? v.trim() : '';
const good = (o) => !!o && typeof o === 'object' && /^https:\/\/.+#organization$/.test(o.id) && !!text(o.name) &&
  typeof o.address === 'string' && /^([^\s@]+@[^\s@]+\.[^\s@]+)?$/.test(text(o.email)) && !!o.social && typeof o.social === 'object';

function live(url) {
  const get = 'const u=process.argv[1];(async()=>{for(let i=0;i<3;i++){try{const r=await fetch(u,{signal:AbortSignal.timeout(10000)});if(!r.ok)throw new Error(r.status);process.stdout.write(await r.text());return}catch(e){await new Promise(d=>setTimeout(d,1500))}}process.exitCode=1})()';
  try { const o = JSON.parse(execFileSync(process.execPath, ['-e', get, url], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); return good(o) ? o : null; } catch (e) { return null; }
}

/* Adds the church's details to site (data/site.json) and returns the church as search engines know it. */
module.exports = function church(site, reserve, logo) {
  const now = process.env.NO_CHURCH_SITE ? null : live(process.env.CHURCH_API || site.churchUrl + '/api/site.json'), o = now || reserve;
  if (!good(o)) throw new Error('data/church.json is not usable');
  ['address', 'email', 'phone', 'founded'].forEach((k) => { site[k] = text(o[k]); });
  site.social = NETWORKS.map(([k, name]) => ({ name, url: text(o.social[k]) })).filter((s) => /^https?:\/\//.test(s.url));
  console.log('Church details: from ' + (now ? 'gbmfamily.org' : 'the reserve copy (data/church.json)'));
  const ld = { '@type': 'Organization', '@id': o.id, name: o.name, url: site.churchUrl + '/', logo };
  if (site.email) ld.email = site.email;
  if (site.phone) ld.telephone = site.phone;
  if (site.social.length) ld.sameAs = site.social.map((s) => s.url);
  return ld;
};
