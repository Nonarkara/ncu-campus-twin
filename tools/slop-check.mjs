#!/usr/bin/env node
// slop-check.mjs — Dr Non Arkara's edition (v2026.12-non.4-ncu). Evidence, not scores.
// Implements Appendix A + §18.9 CDP rendered-font check + §13.3 allowlist + Appendix B --fixture self-test.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectMapGeometry } from './map-geometry.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const flag = n => argv.includes(n);
const optVal = (n, fallback) => {
  const i = argv.indexOf(n);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
};

const FIXTURE = flag('--fixture');
const CAMPUS = flag('--ncu');
const MAP = flag('--map') || CAMPUS;
const WIDE = flag('--wide');
const SHOTS = flag('--shots');
const STRESS = flag('--stress');
const outDir = optVal('--out', './slop-out');
const allowlistPath = optVal('--allowlist', null);
const locale = optVal('--locale', 'en-US');
const appearance = optVal('--appearance', 'light');
const valuedOptions = ['--out', '--allowlist', '--locale', '--appearance'];
let URL_ = argv.find((arg, i) => !arg.startsWith('--') && !valuedOptions.includes(argv[i - 1]));

if (!FIXTURE && !URL_) {
  console.error('usage: node tools/slop-check.mjs <url> [--map|--ncu] [--wide] [--shots] [--stress] [--locale name] [--appearance light|dark] [--allowlist file] [--out dir]');
  console.error('   or: node tools/slop-check.mjs --fixture');
  process.exit(64);
}

async function loadPlaywright() {
  const candidates = [process.env.PW_MODULE, '@playwright/test', 'playwright', 'playwright-core'].filter(Boolean);
  for (const mod of candidates) {
    try {
      const pw = await import(mod);
      if (pw.chromium) return pw;
    } catch { /* try next */ }
  }
  throw new Error('Playwright not found. Install @playwright/test or set PW_MODULE.');
}

const { chromium } = await loadPlaywright();
const exe = process.env.CHROME_PATH || undefined;

let fixtureServer = null;
if (FIXTURE) {
  const html = fs.readFileSync(path.join(__dirname, '__fixtures__/slop-fixture.html'), 'utf8');
  const regressions = fs.readFileSync(path.join(__dirname, '__fixtures__/geometry-regressions.html'), 'utf8');
  fixtureServer = http.createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(_req.url === '/geometry' ? regressions : html);
  });
  await new Promise(resolve => fixtureServer.listen(0, '127.0.0.1', resolve));
  const { port } = fixtureServer.address();
  URL_ = `http://127.0.0.1:${port}/`;
}

let allowlist = [];
const expiredAllowlist = [];
if (allowlistPath && fs.existsSync(allowlistPath)) {
  const raw = JSON.parse(fs.readFileSync(allowlistPath, 'utf8'));
  const today = new Date().toISOString().slice(0, 10);
  for (const entry of raw) {
    if (entry.expires && entry.expires < today) expiredAllowlist.push(entry);
    else allowlist.push(entry);
  }
}

const isAllowed = (pattern, severity, selector) => {
  if (severity === 'S0') return false;
  return allowlist.some(a => a.pattern === pattern && a.selector === selector && a.selector !== '*');
};

const VPS = FIXTURE
  ? [[320, 568], [390, 844], [1440, 900]]
  : [[320, 568], [390, 844], [768, 1024], [1024, 768], [1440, 900]].concat(WIDE ? [[1920, 1080]] : []);

fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ executablePath: exe, headless: true });
const findings = [], advisory = [], net4xx = [], consoleMsgs = [];
const add = (pattern, severity, viewport, selector, evidence, fix) => {
  if (isAllowed(pattern, severity, selector)) {
    advisory.push({ pattern, viewport, selector, evidence: { ...evidence, allowedBy: allowlistPath }, lane: 'R' });
    return;
  }
  findings.push({ pattern, severity, viewport, selector, evidence, lane: 'R', fix });
};
const adv = (pattern, viewport, evidence) => {
  if (isAllowed(pattern, 'ADVISORY', '*')) return;
  advisory.push({ pattern, viewport, evidence, lane: 'R' });
};

for (const exp of expiredAllowlist) {
  findings.push({
    pattern: exp.pattern,
    severity: 'S1',
    viewport: 0,
    selector: exp.selector || '*',
    evidence: { expired: exp.expires, styleAnchor: exp.styleAnchor },
    lane: 'S',
    fix: 'Renew or remove expired entry in slop-allowlist.json',
  });
}

const PAGE_FN = function (opts) {
  const doc = document.documentElement, vw = doc.clientWidth, vh = innerHeight;
  const F = [], A = [];
  const sel = el => {
    if (!el || el === document.body) return 'body';
    let s = el.tagName.toLowerCase();
    if (el.id) return s + '#' + el.id;
    if (typeof el.className === 'string' && el.className) s += '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.');
    const p = el.parentElement;
    if (p && p !== document.body) {
      const i = [...p.children].indexOf(el) + 1;
      s = p.tagName.toLowerCase() + '>' + s + ':nth-child(' + i + ')';
    }
    return s;
  };
  const clipAnc = el => {
    let p = el.parentElement;
    while (p && p !== document.body && p !== doc) {
      const s = getComputedStyle(p);
      if (/(hidden|clip|auto|scroll)/.test(s.overflowX)) return p;
      p = p.parentElement;
    }
    return null;
  };
  const opaque = el => {
    const s = getComputedStyle(el);
    const bg = s.backgroundColor;
    const m = bg.match(/rgba?\(([^)]+)\)/);
    const a = m && m[1].split(',')[3] !== undefined ? parseFloat(m[1].split(',')[3]) : (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent' ? 1 : 0);
    return a >= 0.5 || /^(IMG|CANVAS|VIDEO|SVG)$/.test(el.tagName) || (el.textContent || '').trim().length > 0;
  };
  const hit = (el, x, y) => el.contains(document.elementFromPoint(x, y));

  // SP-01 offenders + SP-12 text spill
  const overflowX = doc.scrollWidth - vw;
  if (overflowX > 2) {
    const off = [];
    for (const el of document.querySelectorAll('body *')) {
      const b = el.getBoundingClientRect();
      if (b.width > 0 && (b.right > vw + 1 || b.left < -1)) {
        const c = clipAnc(el);
        if (!c || getComputedStyle(el).position === 'fixed') {
          off.push({ sel: sel(el), left: Math.round(b.left), right: Math.round(b.right), pos: getComputedStyle(el).position });
        }
      }
    }
    F.push({ pattern: 'SP-01', severity: 'S0', selector: 'html', evidence: { overflowX, offenders: off.slice(0, 15) }, fix: 'RB-01: fix offender at source; body clip is guard only' });
  }
  for (const el of document.querySelectorAll('p,h1,h2,h3,li,td,button,a,span')) {
    if (!el.textContent.trim() || el.children.length) continue;
    const s = getComputedStyle(el);
    if (s.overflow === 'hidden' || s.textOverflow === 'ellipsis') continue;
    const r = document.createRange(); r.selectNodeContents(el);
    const u = r.getClientRects(); if (!u.length) continue;
    let L = 1e9, R = -1e9, B = -1e9;
    for (const q of u) { L = Math.min(L, q.left); R = Math.max(R, q.right); B = Math.max(B, q.bottom); }
    const b = el.getBoundingClientRect();
    const pl = parseFloat(s.paddingLeft), pr = parseFloat(s.paddingRight), pb = parseFloat(s.paddingBottom);
    if (b.width > 0 && (R > b.right - pr + 2 || L < b.left + pl - 2 || B > b.bottom - pb + 2)) {
      F.push({ pattern: 'SP-12', severity: opts.stress ? 'S2' : 'S1', selector: sel(el), evidence: { spillRight: Math.round(R - (b.right - pr)), spillBottom: Math.round(B - (b.bottom - pb)) }, fix: 'overflow-wrap:anywhere; grapheme-safe clamp (TH-07); never fixed height' });
    }
  }

  // SP-04/13 occlusion + AX-02 effective tap
  const controls = [...document.querySelectorAll('a,button,[role="button"],input,select,textarea')];
  for (const el of controls) {
    if (el.matches(':disabled, [aria-disabled="true"]') || el.closest('[inert], [aria-hidden="true"]')) continue;
    const b = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    if (b.width <= 0 || b.height <= 0 || style.visibility !== 'visible') continue;
    let left = Math.max(0, b.left), right = Math.min(vw, b.right);
    let top = Math.max(0, b.top), bottom = Math.min(vh, b.bottom);
    if (bottom <= top || right <= left) continue;
    if ((b.right > vw + 2 || b.left < -2) && !clipAnc(el)) {
      F.push({ pattern: 'SP-01', severity: 'S0', selector: sel(el),
        evidence: { left: Math.round(b.left), right: Math.round(b.right), viewportWidth: vw },
        fix: 'Fit the actual control in the viewport.' });
    }
    for (let anc = el.parentElement; anc && anc !== document.body && anc !== doc; anc = anc.parentElement) {
      const styles = getComputedStyle(anc);
      const rect = anc.getBoundingClientRect();
      if (/(hidden|clip|auto|scroll)/.test(styles.overflowX)) {
        left = Math.max(left, rect.left);
        right = Math.min(right, rect.right);
      }
      if (/(hidden|clip|auto|scroll)/.test(styles.overflowY)) {
        top = Math.max(top, rect.top);
        bottom = Math.min(bottom, rect.bottom);
      }
    }
    if (bottom <= top || right <= left) continue;
    const cx = (left + right) / 2, cy = (top + bottom) / 2;
    const points = [[cx, cy], ...[0.25, 0.75].flatMap(x =>
      [0.25, 0.75].map(y => [left + x * (right - left), top + y * (bottom - top)]))];
    if (!points.some(([x, y]) => hit(el, x, y))) {
      F.push({ pattern: 'SP-13', severity: 'S0', selector: sel(el), evidence: { centre: [Math.round(cx), Math.round(cy)], top: sel(document.elementFromPoint(cx, cy)) }, fix: 'Give the visible control a reachable pointer target.' });
      continue;
    }
    if (el.matches('button[data-compact]') && b.height > 48 && b.height > 1.6 * (parseFloat(style.lineHeight) || parseFloat(style.fontSize))) {
      F.push({ pattern: 'MSH-02', severity: 'S1', selector: sel(el), evidence: { height: Math.round(b.height) }, fix: 'Fit the visible box to its content and touch target.' });
    }
    // Inline prose sources share the line height of the surrounding text (WCAG 2.5.8).
    if (style.display === 'inline' && el.matches('p > a, small > a') &&
        [...el.parentNode.childNodes].some(node => node !== el && node.nodeName !== 'A' && /[\p{L}\p{N}]/u.test(node.textContent))) continue;
    const probes = [[cx - 21, cy], [cx + 21, cy], [cx, cy - 21], [cx, cy + 21]];
    const hitOk = probes.every(([x, y]) => x < 0 || y < 0 || x > vw || y > vh || hit(el, x, y));
    if ((b.width < 24 || b.height < 24) && !hitOk) {
      F.push({ pattern: 'AX-02', severity: 'S1', selector: sel(el), evidence: { w: Math.round(b.width), h: Math.round(b.height), hit44: hitOk }, fix: 'extend hit area invisibly (O16); >=44 primary touch' });
    } else if (b.width < 24 || b.height < 24) {
      A.push({ pattern: 'AX-02', evidence: { sel: sel(el), w: Math.round(b.width), h: Math.round(b.height), hit44: hitOk, note: 'small visual, hit>=44 — auditor judges (O16)' } });
    }
  }

  // CH-01 / MP-02 chrome union
  const fixed = [...document.querySelectorAll('*')].filter(el => { const p = getComputedStyle(el).position; return p === 'fixed' || p === 'sticky'; });
  let topStack = 0, botStack = 0;
  for (const el of fixed) {
    const b = el.getBoundingClientRect();
    if (b.width < vw * 0.6 || b.height <= 0) continue;
    if (b.top <= 2 && b.bottom < vh * 0.6) topStack = Math.max(topStack, b.bottom);
    if (b.bottom >= vh - 2 && b.top > vh * 0.4) botStack = Math.max(botStack, vh - b.top);
  }
  const chromePct = Math.round((topStack + botStack) / vh * 100);
  if (opts.map) {
    if (topStack > 56) F.push({ pattern: 'MP-02', severity: 'S1', selector: 'header/fixed', evidence: { topStack: Math.round(topStack), rule: '<=56' }, fix: 'RB-06 merge bands; symbols over prose' });
    if (botStack > 56) F.push({ pattern: 'MP-02', severity: 'S1', selector: 'footer/fixed', evidence: { bottomStack: Math.round(botStack), rule: '<=56' }, fix: 'RB-06; consent band counts (O20)' });
  } else if ((vw < 768 && (chromePct > 18 || topStack > 80 || botStack > 80)) || (vw >= 768 && chromePct > 12)) {
    F.push({ pattern: 'CH-01', severity: 'S1', selector: 'fixed/sticky', evidence: { chromePct, topStack: Math.round(topStack), bottomStack: Math.round(botStack) }, fix: 'RB-06 chrome diet' });
  }

  // LG-01 logo boxing
  const logos = [...document.querySelectorAll('img,svg')].filter(el =>
    /logo|brand|wordmark/i.test((el.getAttribute('alt') || '') + (el.getAttribute('src') || '') + el.id + (typeof el.className === 'string' ? el.className : ''))
    || el.closest('header a[href="/"]')
  );
  for (const lg of logos) {
    let p = lg;
    while (p && p !== document.body && !/^(SECTION|MAIN)$/.test(p.tagName)) {
      const s = getComputedStyle(p);
      const bw = parseFloat(s.borderTopWidth) + parseFloat(s.borderLeftWidth);
      const bg = s.backgroundColor;
      const hasBg = bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent';
      if (bw > 0 || s.outlineStyle !== 'none' || s.boxShadow !== 'none' || (hasBg && parseFloat(s.borderRadius) > 0)) {
        F.push({ pattern: 'LG-01', severity: 'S1', selector: sel(p), evidence: { border: bw, shadow: s.boxShadow !== 'none', bg: hasBg, radius: s.borderRadius }, fix: 'RB-07: logo directly on surface; strip chip/box/shadow' });
        break;
      }
      p = p.parentElement;
    }
  }

  // MSH-03 void occupancy
  {
    const rows = [];
    for (let iy = 0; iy < 32; iy++) {
      let occ = 0;
      for (let ix = 0; ix < 48; ix++) {
        const st = document.elementsFromPoint((ix + 0.5) * vw / 48, (iy + 0.5) * vh / 32);
        const d = st.find(opaque);
        if (d && d !== document.body && d !== doc) occ++;
      }
      rows.push(occ >= 48 * 0.6);
    }
    let run = 0, max = 0;
    for (const o of rows) { run = o ? 0 : run + 1; max = Math.max(max, run); }
    const voidPct = Math.round(max / 32 * 100);
    if (voidPct > 33) F.push({ pattern: 'MSH-03', severity: 'S1', selector: 'first-screen', evidence: { voidPct, rule: '<=33' }, fix: 'RB-03: shrink first expansion; named job or remove void' });
  }

  // TH-01/02/03 + font/box/shadow/pill census
  const TH = /[\u0E00-\u0E7F]/;
  const BANNED_FONTS = new Set(['inter', 'poppins', 'montserrat', 'roboto', 'open sans', 'lato', 'dm sans', 'space grotesk', 'geist', 'plus jakarta sans', 'manrope', 'nunito', 'outfit', 'sora', 'syne', 'clash display', 'satoshi', 'cabinet grotesk']);
  const fonts = {}, radii = {}, shadows = new Set(), sizes = new Set();
  let boxes = 0, pills = 0, upper = 0, thaiNodes = 0;
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walk.nextNode())) {
    const t = n.textContent; if (!t.trim()) continue;
    const el = n.parentElement; if (!el) continue;
    const s = getComputedStyle(el);
    const fs = parseFloat(s.fontSize), lh = parseFloat(s.lineHeight) || fs * 1.2;
    const f = s.fontFamily.split(',')[0].replace(/["']/g, '').trim();
    fonts[f] = (fonts[f] || 0) + 1;
    sizes.add(Math.round(fs));
    if (s.textTransform === 'uppercase') upper++;
    if (TH.test(t)) {
      const langOk = el.closest('[lang="th"],[lang^="th-"]') || /^th/i.test(doc.lang);
      if (!langOk) F.push({ pattern: 'TH-01', severity: 'S1', selector: sel(el), evidence: { text: t.slice(0, 30) }, fix: 'lang=th on block' });
      if (lh / fs < 1.3) F.push({ pattern: 'TH-02', severity: 'S1', selector: sel(el), evidence: { ratio: +(lh / fs).toFixed(2) }, fix: 'Thai line-height >=1.5 body / >=1.3 heading' });
      else if (lh / fs < 1.5 && !/^(H1|H2|H3|H4)$/.test(el.tagName)) F.push({ pattern: 'TH-02', severity: 'S1', selector: sel(el), evidence: { ratio: +(lh / fs).toFixed(2), role: 'body' }, fix: 'Thai body >=1.5' });
      if (s.letterSpacing !== '0px' && s.letterSpacing !== 'normal') F.push({ pattern: 'TH-03', severity: 'S1', selector: sel(el), evidence: { letterSpacing: s.letterSpacing }, fix: 'no tracking on Thai' });
      if (s.fontStyle === 'italic') F.push({ pattern: 'TH-03', severity: 'S1', selector: sel(el), evidence: { italic: true }, fix: 'no synthetic italic on Thai' });
      thaiNodes++;
    }
  }
  const fontKeys = Object.keys(fonts);
  if (fontKeys.some(f => BANNED_FONTS.has(f.toLowerCase()))) {
    A.push({ pattern: 'ST-05', evidence: { bannedFonts: fontKeys.filter(f => BANNED_FONTS.has(f.toLowerCase())), note: 'NG-05 banned primary face detected' } });
  }
  for (const el of document.querySelectorAll('body *')) {
    const s = getComputedStyle(el); const b = el.getBoundingClientRect();
    if (b.width <= 0) continue;
    if (s.borderRadius !== '0px') radii[s.borderRadius] = (radii[s.borderRadius] || 0) + 1;
    if (s.boxShadow !== 'none') shadows.add(s.boxShadow);
    const isBox = parseFloat(s.borderTopWidth) > 0 || s.boxShadow !== 'none' || (s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent');
    if (isBox && b.top < vh && !el.closest('table,[role="grid"],.leaflet-container,.maplibregl-map') && !/^(TD|TH|TR|LI|SPAN|B|SMALL|A|BUTTON)$/.test(el.tagName)) boxes++;
    if (parseFloat(s.borderRadius) >= b.height / 2 && b.height > 0 && b.width > b.height) pills++;
  }
  if (shadows.size > 3) F.push({ pattern: 'ST-04', severity: 'S1', selector: 'page', evidence: { distinctShadows: shadows.size, rule: '<=3' }, fix: 'shadow = elevation; <=3' });
  if (boxes > 15) F.push({ pattern: 'MSH-02', severity: 'S1', selector: 'first-screen', evidence: { boxes, rule: '<=15', note: 'O17 definition applied' }, fix: 'subtract chrome; data cells excluded' });
  if (pills > 5) F.push({ pattern: 'ST-04', severity: 'S1', selector: 'page', evidence: { pills, rule: '<=5' }, fix: '<=5 pills' });
  A.push({ pattern: 'CENSUS', evidence: { fonts: fontKeys, radii: Object.keys(radii).length, shadows: shadows.size, boxes, pills, typeSizes: sizes.size, uppercase: upper, thaiNodes } });

  // FM-01 input zoom
  if (vw <= 430) {
    for (const el of document.querySelectorAll('input,select,textarea')) {
      const b = el.getBoundingClientRect();
      if (b.width <= 0 || b.height <= 0) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 16) F.push({ pattern: 'FM-01', severity: 'S1', selector: sel(el), evidence: { fontSize: fs }, fix: '>=16px on focusable fields; never maximum-scale=1' });
    }
  }

  // SP-03 dup 3-gram (skip ancestor/descendant pairs so a wrapper isn't compared against its own child)
  const secEls = [...document.querySelectorAll('section,main>div')];
  const secs = secEls.map(s => (s.innerText || '').replace(/\s+/g, ' ').trim().toLowerCase());
  const grams = t => { const g = new Set(); for (let i = 0; i < t.length - 2; i++) g.add(t.slice(i, i + 3)); return g; };
  const substantial = t => { const w = t.split(/\s+/).filter(Boolean).length; const cjk = /[\u0E00-\u0E7F\u4E00-\u9FFF]/.test(t); return cjk ? t.length >= 350 : (w >= 180 || t.length >= 100); };
  for (let i = 0; i < secs.length; i++) for (let j = i + 1; j < secs.length; j++) {
    if (!secs[i] || !secs[j] || secEls[i].contains(secEls[j]) || secEls[j].contains(secEls[i])) continue;
    const a = grams(secs[i]), b = grams(secs[j]);
    let inter = 0; for (const g of a) if (b.has(g)) inter++;
    const cont = inter / Math.max(1, Math.min(a.size, b.size));
    if (cont > 0.8) {
      const sev = cont > 0.9 && substantial(secs[i]) && substantial(secs[j]) ? 'S0' : 'S1';
      F.push({ pattern: 'SP-03', severity: sev, selector: 'sections[' + i + ',' + j + ']', evidence: { containment: +cont.toFixed(2), substantial: substantial(secs[i]) && substantial(secs[j]) }, fix: 'dedupe; every section answers a unique question' });
    }
  }

  // SP-14 scroll sweep
  const prev = doc.style.scrollBehavior; doc.style.scrollBehavior = 'auto';
  const max = Math.max(0, doc.scrollHeight - vh);
  let last = -1, stall = 0, ok = true;
  if (max > 4) {
    for (let i = 0; i < 20; i++) {
      scrollTo(0, Math.round(i * max / 19));
      const y = scrollY;
      if (y < last - 2) ok = false;
      if (Math.abs(y - last) < 2 && y < max - 2) stall++;
      last = y;
    }
    scrollTo(0, 0);
  }
  doc.style.scrollBehavior = prev;
  if (max > 4 && (!ok || stall > 2 || last < max - 2)) {
    F.push({ pattern: 'SP-14', severity: 'S0', selector: 'html', evidence: { monotonic: ok, stall, reachedBottom: last >= max - 2 }, fix: 'no scroll-jacking; cooperative map gestures; snap proximity' });
  }

  // meta / motion / page height
  if (!document.querySelector('meta[name="viewport"]')) F.push({ pattern: 'AX-06', severity: 'S1', selector: 'head', evidence: { viewportMeta: false }, fix: 'add viewport meta' });
  if (/user-scalable=no|maximum-scale=1/.test(document.querySelector('meta[name="viewport"]')?.content || '')) F.push({ pattern: 'AX-06', severity: 'S1', selector: 'meta[viewport]', evidence: { content: document.querySelector('meta[name="viewport"]').content }, fix: 'allow zoom' });
  let rm = false;
  for (const ss of document.styleSheets) {
    try { rm ||= [...ss.cssRules].some(r => (r.cssText || '').includes('prefers-reduced-motion')); } catch { /* cross-origin sheet */ }
  }
  if (!rm) F.push({ pattern: 'MO-07', severity: 'S1', selector: 'styles', evidence: { reducedMotion: false }, fix: 'prefers-reduced-motion path' });

  const ratio = +(doc.scrollHeight / vh).toFixed(1);
  if (!opts.map && (vw === 1440 || vw === 390)) {
    if (ratio > 20) F.push({ pattern: 'SP-02', severity: 'S0', selector: 'html', evidence: { viewportHeights: ratio }, fix: 'RB-08 compaction without deletion' });
    else if (ratio > 10) F.push({ pattern: 'SP-02', severity: 'S1', selector: 'html', evidence: { viewportHeights: ratio }, fix: 'RB-08; MSH-05 scroll honesty' });
  }

  return { findings: F, advisory: A, meta: { vw, vh, overflowX, pageHeight: doc.scrollHeight, viewportHeights: ratio, topStack: Math.round(topStack), bottomStack: Math.round(botStack), lang: doc.lang } };
};

// §18.9 CDP rendered-font verification
async function inspectRenderedFonts(page) {
  try {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
    const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: 'h1,h2,h3,p,button,a,dt,dd' });
    const families = new Set();
    for (const nodeId of nodeIds.slice(0, 15)) {
      try {
        const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
        for (const f of fonts) families.add(f.familyName);
      } catch { /* ignore detached */ }
    }
    await cdp.detach();
    return [...families];
  } catch {
    return [];
  }
}

for (const [width, height] of VPS) {
  const page = await browser.newPage({ viewport: { width, height }, locale, colorScheme: appearance, hasTouch: width < 900, isMobile: width < 900 && MAP, reducedMotion: 'reduce' });
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) consoleMsgs.push(`[${width}] ${m.text().slice(0, 200)}`); });
  page.on('response', r => {
    if (r.status() >= 400) {
      const u = r.url();
      const same = new URL(u).host === new URL(URL_).host;
      const tile = /tile|tiles|basemaps|mapbox|maptiler|openstreetmap|arcgis|wmts/i.test(u);
      net4xx.push({ url: u, status: r.status(), width });
      add('SP-17', same ? 'S1' : 'S2', width, u, { status: r.status(), sameSite: same, tile }, same ? 'fix asset path' : 'third-party/tile: degrade silently (MP-06)');
    }
  });
  page.on('pageerror', error => add('SP-17', 'S1', width, 'application',
    { message: error.message }, 'Repair the runtime error before evaluating layout.'));
  try {
    const response = await page.goto(URL_, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (!response?.ok()) throw new Error(`Document HTTP ${response?.status() ?? 'unavailable'}`);
    if (CAMPUS) {
      await page.locator('#lens-tab-today[aria-selected="true"]').waitFor({ timeout: 8000 });
      await page.locator('#map[data-map-ready="true"]').waitFor({ timeout: 14000 });
    }
    if (!MAP && !FIXTURE && !await page.locator('body').innerText({ timeout: 4000 }).then(value => value.trim())) {
      throw new Error('Empty document');
    }
    await page.evaluate(() => Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 1500))]));
  } catch (error) {
    add('SP-17', 'S1', width, 'document', { message: error.message }, 'Resolve navigation or application readiness before auditing.');
    await page.close();
    continue;
  }
  if (STRESS) {
    await page.evaluate(() => {
      const S = ' Donaudampfschifffahrtsgesellschaftskapitän สถานีตรวจวัดระดับน้ำลุ่มน้ำเจ้าพระยาตอนล่างบริเวณปากคลองประปา 智慧城市数据平台综合监测预警系统';
      document.querySelectorAll('h1,h2,h3,p,button,a,td,li,span').forEach(el => { if (!el.children.length && el.textContent.trim()) el.textContent += S; });
    });
  }
  const r = await page.evaluate(PAGE_FN, { map: MAP, stress: STRESS });
  if (MAP) {
    const map = await page.evaluate(inspectMapGeometry, { requireReady: CAMPUS, requireShare: [390, 1024, 1440].includes(width) });
    for (const finding of map.findings) add(finding.pattern, finding.severity, width, finding.selector, finding.evidence, finding.fix);
    if (map.ready) adv('MP-01', width, { firstScreenPct: +(map.share * 100).toFixed(2), status: map.findings.some(f => f.pattern === 'MP-01') ? 'below-budget' : 'measured' });
  }
  const renderedFonts = await inspectRenderedFonts(page);
  if (renderedFonts.length) adv('RENDERED-FONTS', width, { renderedFonts });
  for (const f of r.findings) add(f.pattern, f.severity, width, f.selector, f.evidence, f.fix);
  for (const a of r.advisory) adv(a.pattern, width, a.evidence);
  if (SHOTS) {
    await page.screenshot({ path: path.join(outDir, `first-${width}.png`) });
    await page.screenshot({ path: path.join(outDir, `full-${width}.png`), fullPage: true });
  }
  await page.close();
}

if (FIXTURE) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(new URL('/geometry', URL_).href);
  const gate = await page.evaluate(inspectMapGeometry, { requireReady: true, requireShare: true });
  const probe = await page.evaluate(PAGE_FN, { map: true, stress: false });
  const required = [
    ['blank map', !gate.ready && gate.findings.some(f => f.pattern === 'MP-01')],
    ['hidden horizontal overflow', probe.findings.some(f => f.pattern === 'SP-01' && f.selector.includes('#edge'))],
    ['covered partially visible control', probe.findings.some(f => f.pattern === 'SP-13' && f.selector.includes('#covered'))],
    ['offscreen control', !probe.findings.some(f => f.pattern === 'SP-13' && f.selector.includes('#offscreen'))],
    ['oversized compact control', probe.findings.some(f => f.pattern === 'MSH-02' && f.selector.includes('#oversized'))],
    ['inline prose source', !probe.findings.some(f => f.pattern === 'AX-02' && f.selector.includes('#inline-source'))],
    ['standalone small link', probe.findings.some(f => f.pattern === 'AX-02' && f.selector.includes('#standalone-link'))],
  ];
  await page.evaluate(() => {
    document.querySelector('#map').dataset.mapReady = 'true';
    document.querySelector('#map').append(document.createElement('canvas'));
  });
  const painted = await page.evaluate(inspectMapGeometry, { requireReady: true, requireShare: true });
  required.push(['ready map', painted.ready && !painted.findings.some(f => f.pattern === 'MP-01')]);
  required.push(['scale and attribution collision', painted.findings.some(f => f.pattern === 'MP-03')]);
  await page.locator('#map canvas').evaluate(el => { el.style.visibility = 'hidden'; });
  const hidden = await page.evaluate(inspectMapGeometry, { requireReady: true, requireShare: true });
  required.push(['hidden canvas', !hidden.ready && hidden.findings.some(f => f.pattern === 'MP-01')]);
  await page.close();
  for (const [scenario, pass] of required) console.log(`GEOMETRY ${pass ? 'PASS' : 'FAIL'} ${scenario}`);
  if (required.some(([, pass]) => !pass)) process.exitCode = 1;
}

await browser.close();
if (fixtureServer) fixtureServer.close();

if (FIXTURE) {
  const seen = new Set([...findings.map(f => f.pattern), ...advisory.map(a => a.pattern)]);
  const expected = ['SP-01', 'CH-01', 'LG-01', 'TH-02', 'AX-02', 'FM-01', 'MSH-03', 'SP-03', 'MO-07', 'ST-05'];
  const missing = expected.filter(id => !seen.has(id));
  console.log(`FIXTURE CHECK: detected=${[...seen].sort().join(', ')}`);
  if (missing.length) {
    console.error(`FIXTURE FAILED: missed ${missing.join(', ')}`);
    process.exit(1);
  }
  console.log('FIXTURE PASSED: all 10 Appendix B faults detected.');
  process.exit(process.exitCode ?? 0);
}

const packet = {
  url: URL_,
  widths: VPS,
  locale,
  appearance,
  findings,
  advisory,
  net4xx,
  console: consoleMsgs,
  meta: { map: MAP, wide: WIDE, stress: STRESS, version: '2026.12-non.4-ncu', edition: 'Dr Non Arkara' },
};
fs.writeFileSync(path.join(outDir, 'findings.json'), JSON.stringify(packet, null, 2));
const s0 = findings.filter(f => f.severity === 'S0').length;
const s1 = findings.filter(f => f.severity === 'S1').length;
for (const f of findings) console.log(`${f.severity} ${f.pattern} @${f.viewport} ${f.selector} ${JSON.stringify(f.evidence)}`);
for (const a of advisory) console.log(`ADVISORY ${a.pattern} @${a.viewport} ${JSON.stringify(a.evidence)}`);
console.log(`SUMMARY S0=${s0} S1=${s1} advisory=${advisory.length} out=${outDir}`);
process.exit(s0 ? 2 : s1 ? 1 : 0);
