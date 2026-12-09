#!/usr/bin/env node
/*
 * Makes a Hymns of Grace update file (.gbmh) that the console's Updates page installs.
 *
 *   node tools/make-update.js --full --version 1.0.0 --title "The whole hymns site"
 *   node tools/make-update.js --since v1.0.0 --version 1.0.1 --title "Bigger service mode text" --notes notes.md
 *
 * --full            include every tracked file (first install, or a repair). Includes the hymns.
 * --since <ref>     include only files changed since that git ref. Each file carries the blob it was
 *                   based on, so the console can spot edits made on the live site since.
 * --with-content    also ship data/hymns.json and data/review.json in a --since update. Off by default:
 *                   the hymns are edited in the console, so a code update must not touch them. If you
 *                   need it, ask the owner for "Download a copy of the content" and build on that.
 * --requires <ver>  version that must be installed first. Defaults to the --since tag (v1.2.3 -> 1.2.3).
 * --notes <file|text>  plain-words notes shown to the owner before installing (Markdown).
 * --out <file>      default: dist/hymns-of-grace-<version>.gbmh (full: dist/hymns-of-grace-install-<version>.gbmh)
 *
 * Node 18+ and git. No npm packages.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const FORMAT = 'gbm-hymns-update';
const CONTENT = ['data/hymns.json', 'data/review.json', 'data/hymn-of-the-day.json'];

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const root = path.resolve(__dirname, '..');
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });

const version = opt('version');
if (!version || version === true || !/^\d+\.\d+\.\d+$/.test(version)) { console.error('Give --version MAJOR.MINOR.PATCH, e.g. --version 1.1.0'); process.exit(1); }
const full = !!opt('full', false);
const since = opt('since');
if (!full && (!since || since === true)) { console.error('Give --full or --since <git ref>'); process.exit(1); }
const withContent = full || !!opt('with-content', false);
const skip = (p) => p.startsWith('_site/') || p.startsWith('dist/') || p.startsWith('.git/') || p.startsWith('node_modules/') ||
  p === 'site-version.json' || (!withContent && CONTENT.includes(p));

const TEXT = /\.(js|json|md|html|css|svg|txt|yml|yaml|xml|bat|command|sh|gitignore|webmanifest)$|^(CNAME|README|LICENSE|\.gitignore|\.nojekyll)$/i;
const modeOf = (p) => { try { return git('ls-files', '-s', '--', p).split(' ')[0] || '100644'; } catch (e) { return '100644'; } };
function entry(p, base) {
  const buf = fs.readFileSync(path.join(root, p));
  const text = TEXT.test(path.basename(p)) && !buf.includes(0);
  if (text && buf.includes(13)) console.warn('Warning: ' + p + ' has CRLF line endings; the console compares exact bytes.');
  const e = text ? { content: buf.toString('utf8'), encoding: 'utf-8' } : { content: buf.toString('base64'), encoding: 'base64' };
  const m = modeOf(p); if (m === '100755') e.mode = m;
  if (base) e.base = base;
  return e;
}

if (git('status', '--porcelain', '--untracked-files=no').trim()) console.warn('Warning: uncommitted changes. The update is made from the files on disk; commit first so the next --since is right.');

const files = {}; const del = [];
if (full) {
  git('ls-files', '-z').split('\0').filter(Boolean).filter((p) => !skip(p)).forEach((p) => { files[p] = entry(p); });
} else {
  git('diff', '--name-status', '--no-renames', since, '--').trim().split('\n').filter(Boolean).forEach((line) => {
    const [st, p] = line.split('\t');
    if (skip(p)) return;
    if (st === 'D') { del.push(p); return; }
    let base; try { base = execFileSync('git', ['rev-parse', since + ':' + p], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (e) { base = undefined; }
    files[p] = entry(p, base);
  });
}
let notes = opt('notes', '');
if (notes && notes !== true && fs.existsSync(notes)) notes = fs.readFileSync(notes, 'utf8');
let requires = opt('requires');
if ((!requires || requires === true) && !full) { const m = String(since).match(/^v?(\d+\.\d+\.\d+)$/); requires = m ? m[1] : undefined; }

const pkg = {
  format: FORMAT, version, full,
  title: opt('title', full ? 'The whole hymns site' : 'Update ' + version),
  notes: notes === true ? '' : notes,
  created: new Date().toISOString(),
  requires: full ? undefined : (requires === true ? undefined : requires),
  files, delete: del
};
const out = opt('out', path.join(root, 'dist', full ? 'hymns-of-grace-install-' + version + '.gbmh' : 'hymns-of-grace-' + version + '.gbmh'));
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(pkg));
console.log('Wrote ' + path.relative(process.cwd(), out) + ': ' + Object.keys(files).length + ' files, ' + del.length + ' removals' +
  (pkg.requires ? ', requires ' + pkg.requires : '') + (withContent ? '' : ', hymns left out') + ', ' + (fs.statSync(out).size / 1024 / 1024).toFixed(2) + ' MB');
