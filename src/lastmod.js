/* The day each record in a data file last really changed, from the git history: for sitemap.xml.
   Google ignores dates that move on every publish, so these only move when the words do.
   changed('data/2027/days.json', (json) => ({ '2027-01-01': {...}, ... })) → { '2027-01-01': '2026-12-28', ... }
   Without the full history (a shallow copy, or a zip) it returns {} and the sitemap simply has no dates. */
'use strict';
const path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const git = (...a) => execFileSync('git', ['-C', ROOT, ...a], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
const MAX = 60;                                            // versions of one file to look back through
exports.changed = function (file, pick) {
  try {
    if (git('rev-parse', '--is-shallow-repository').trim() !== 'false') return {};
    const commits = git('log', '--format=%H %cs', '-n', String(MAX), '--', file).trim().split('\n').filter(Boolean).map((l) => l.split(' '));
    const read = (h) => { const o = pick(JSON.parse(git('show', h + ':' + file))), r = {}; Object.keys(o).forEach((k) => { r[k] = JSON.stringify(o[k]); }); return r; };
    if (!commits.length) return {};
    const now = read(commits[0][0]), out = {}; let open = Object.keys(now);
    open.forEach((k) => { out[k] = commits[0][1]; });
    for (let i = 1; i < commits.length && open.length; i++) {
      let old; try { old = read(commits[i][0]); } catch (e) { break; }
      open = open.filter((k) => old[k] === now[k]);
      open.forEach((k) => { out[k] = commits[i][1]; });
    }
    return out;
  } catch (e) { return {}; }
};
exports.newest = (list) => list.filter(Boolean).sort().pop() || '';
