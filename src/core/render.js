/* Hymns of Grace: shared engine.
   Runs in Node (the build) and in the browser (the site's service mode and the console's preview).
   No dependencies. Attaches itself to globalThis.HOG. */
(function (root) {
  'use strict';

  var LANGS = { yo: 'Yorùbá', en: 'English' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* Lower case, no accents or under-dots, no punctuation: "Ọkan mi, yin Ọba" -> "okan mi yin oba". */
  function fold(s) {
    return String(s == null ? '' : s)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[’'‘`´]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function slug(s) { return fold(s).replace(/ /g, '-') || 'section'; }

  function sectionSlug(sec) {
    var en = sec && (sec.en || sec);
    return slug(en);
  }

  /* "WORSHIP AND PRAISE" -> "Worship and Praise" */
  var SMALL = { and: 1, of: 1, the: 1, to: 1, in: 1, a: 1, ati: 1 };
  function titleCase(s) {
    return String(s || '').toLowerCase().split(/(\s+|\/)/).map(function (w, i) {
      if (!w.trim() || w === '/') return w;
      if (i > 0 && SMALL[w]) return w;
      return w.charAt(0).toUpperCase() + w.slice(1);
    }).join('').replace(/’s\b/gi, '’s');
  }

  function hymnUrl(n) { return '/hymns/' + n + '/'; }

  function title(h, lang) {
    var t = h.title || {};
    if (lang === 'en') return t.en || t.yo || '';
    return t.yo || t.en || '';
  }

  function linesHtml(lines) {
    return lines.map(function (l) { return '<span class="ln">' + esc(l) + '</span>'; }).join('');
  }

  function stanzaLabel(st) {
    return st.type === 'refrain' ? 'Refrain' : String(st.number || '');
  }

  /* One stanza, both languages. CSS decides which language shows (body[data-lang]). */
  function stanzaHtml(st, opts) {
    opts = opts || {};
    var isRef = st.type === 'refrain';
    var cls = 'st' + (isRef ? ' st--refrain' : '') + (opts.repeat ? ' st--repeat' : '') +
      (!st.yo ? ' no-yo' : '') + (!st.en ? ' no-en' : '');
    var badge = isRef
      ? '<span class="st-badge st-badge--refrain" aria-hidden="true">↻</span>'
      : '<span class="st-badge" aria-label="Verse ' + esc(st.number) + '">' + esc(st.number) + '</span>';
    var yo = st.yo ? '<div class="st-yo" lang="yo">' + linesHtml(st.yo) + '</div>'
      : '<div class="st-yo st-missing" lang="en">Yorùbá text not available</div>';
    var en = st.en ? '<div class="st-en" lang="en">' + linesHtml(st.en) + '</div>'
      : '<div class="st-en st-missing" lang="en">English text not available</div>';
    var tag = isRef ? '<div class="st-tag"><span lang="yo">Ẹgbẹ</span><span lang="en">Refrain</span></div>' : '';
    return '<section class="' + cls + '"' + (isRef ? ' aria-label="Refrain"' : '') + '>' + badge + '<div class="st-body">' + tag + yo + en + '</div></section>';
  }

  function stanzasHtml(h, opts) {
    opts = opts || {};
    var out = [], refrain = null;
    (h.stanzas || []).forEach(function (st) { if (!refrain && st.type === 'refrain') refrain = st; });
    var verses = (h.stanzas || []);
    verses.forEach(function (st, i) {
      out.push(stanzaHtml(st));
      if (opts.repeatRefrain && refrain && st.type === 'verse') {
        var next = verses[i + 1];
        var printedRight = next && next.type === 'refrain';
        if (!printedRight) out.push(stanzaHtml(refrain, { repeat: true }));
      }
    });
    return out.join('');
  }

  /* Slides for service mode: one stanza per slide, refrain repeated after each verse when asked. */
  function slides(h, repeatRefrain) {
    var list = h.stanzas || [], refrain = null, out = [];
    list.forEach(function (st) { if (!refrain && st.type === 'refrain') refrain = st; });
    list.forEach(function (st, i) {
      out.push(st);
      if (repeatRefrain && refrain && st.type === 'verse') {
        var next = list[i + 1];
        if (!(next && next.type === 'refrain')) out.push(Object.assign({ _repeat: true }, refrain));
      }
    });
    return out;
  }

  /* Plain checks, shown in the console while editing. Same ideas as the extraction report. */
  function check(h) {
    var issues = [];
    var st = h.stanzas || [];
    if (!st.length) issues.push('No stanzas.');
    if (!(h.title && (h.title.yo || h.title.en))) issues.push('No title.');
    var hasYo = st.some(function (s) { return s.yo && s.yo.length; });
    var hasEn = st.some(function (s) { return s.en && s.en.length; });
    if (st.length && !hasYo) issues.push('No Yorùbá text.');
    if (st.length && !hasEn) issues.push('No English text.');
    var nums = st.filter(function (s) { return s.type === 'verse'; }).map(function (s) { return s.number; });
    var ok = nums.every(function (n, i) { return n === i + 1; });
    if (!ok) issues.push('Verse numbers are not 1, 2, 3… in order: ' + nums.join(', ') + '.');
    st.forEach(function (s) {
      var name = s.type === 'refrain' ? 'Refrain' : 'Verse ' + s.number;
      if (hasYo && !(s.yo && s.yo.length)) issues.push(name + ': Yorùbá missing.');
      if (hasEn && !(s.en && s.en.length)) issues.push(name + ': English missing.');
      if (s.yo && s.en && s.yo.length && s.en.length) {
        var a = s.yo.length, b = s.en.length;
        if (Math.max(a, b) >= Math.min(a, b) * 1.5 && Math.abs(a - b) >= 2)
          issues.push(name + ': line counts differ a lot (Yorùbá ' + a + ', English ' + b + ').');
      }
      (s.yo || []).forEach(function (l) {
        if (/[åæøþðßqvcz]/i.test(l.replace(/\b(Kristi|Krist)\b/g, '')) && /[åæøþð]/i.test(l))
          issues.push(name + ': unusual letter in Yorùbá: “' + l + '”.');
      });
      (s.yo || []).concat(s.en || []).forEach(function (l) {
        if (/^(f|p|mf|mp|ff|pp|cr|di|dim|cres)\.?\s/.test(l)) issues.push(name + ': line may start with a music marking: “' + l + '”.');
        if (!l.trim()) issues.push(name + ': empty line.');
      });
    });
    return issues;
  }

  /* Text used for full-text search: number, both titles, every line. */
  function searchText(h) {
    var parts = [];
    (h.stanzas || []).forEach(function (s) { parts = parts.concat(s.yo || [], s.en || []); });
    return fold(parts.join(' '));
  }

  var HOG = {
    LANGS: LANGS, esc: esc, fold: fold, slug: slug, sectionSlug: sectionSlug, titleCase: titleCase,
    hymnUrl: hymnUrl, title: title, stanzaHtml: stanzaHtml, stanzasHtml: stanzasHtml,
    slides: slides, stanzaLabel: stanzaLabel, check: check, searchText: searchText
  };
  root.HOG = HOG;
  if (typeof module !== 'undefined' && module.exports) module.exports = HOG;
})(typeof globalThis !== 'undefined' ? globalThis : this);
