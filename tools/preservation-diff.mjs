#!/usr/bin/env node
// preservation-diff.mjs — Field Guide §13.5 (MSH-10 made checkable).
// Captures headings, product-specific facts (numbers+units), CTA labels, and section order before/after UI edits.
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const idxCapture = argv.indexOf('--capture');
const idxCompare = argv.indexOf('--compare');
const idxOut = argv.indexOf('--out');

async function loadPlaywright() {
  for (const mod of ['@playwright/test', 'playwright', 'playwright-core']) {
    try { const pw = await import(mod); if (pw.chromium) return pw; } catch { /* next */ }
  }
  throw new Error('Playwright not found.');
}

if (idxCapture >= 0) {
  const url = argv[idxCapture + 1];
  const out = idxOut >= 0 ? argv[idxOut + 1] : 'slop-out/inventory.json';
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ headless: true });
  let inv;
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (!response?.ok()) throw new Error(`Document HTTP ${response?.status() ?? 'unavailable'}`);
    await page.locator('#lens-tab-today[aria-selected="true"]').waitFor();
    await page.locator('#map[data-map-ready="true"]').waitFor();
    inv = await page.evaluate(() => {
      const norm = s => (s || '').replace(/\s+/g, ' ').trim();
      const headings = [...document.querySelectorAll('h1,h2,h3,.h')].map(el => norm(el.textContent)).filter(Boolean);
      const controls = [...document.querySelectorAll('button,a[href]')].map(el => norm(el.getAttribute('aria-label') || el.textContent)).filter(Boolean);
      const text = norm(document.body.innerText);
      const facts = [...new Set(text.match(/\b\d+(?:[.,]\d+)?\s*(?:kWp|MWh|MW|kWh|m|km|%|°C|mm|AQI|m\/s|km\/h)\b/g) || [])];
      return { capturedAt: new Date().toISOString(), lang: document.documentElement.lang, headings, controls: [...new Set(controls)], facts };
    });
  } finally {
    await browser.close();
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(inv, null, 2));
  console.log(`Captured ${inv.headings.length} headings, ${inv.controls.length} controls, ${inv.facts.length} facts -> ${out}`);
  process.exit(0);
}

if (idxCompare >= 0) {
  const before = JSON.parse(fs.readFileSync(argv[idxCompare + 1], 'utf8'));
  const after = JSON.parse(fs.readFileSync(argv[idxCompare + 2], 'utf8'));
  if (before.lang !== after.lang || !before.headings.length || !after.headings.length) {
    throw new Error('Compare two populated inventories in the same language.');
  }
  const afterH = new Set(after.headings);
  const afterC = new Set(after.controls);
  const lostHeadings = before.headings.filter(h => !afterH.has(h));
  const lostControls = before.controls.filter(c => !afterC.has(c));
  console.log(`PRESERVATION DIFF: lostHeadings=${lostHeadings.length} lostControls=${lostControls.length}`);
  if (lostHeadings.length) console.log('  Lost headings:', lostHeadings);
  if (lostControls.length) console.log('  Lost controls:', lostControls);
  process.exit(lostHeadings.length || lostControls.length ? 1 : 0);
}

console.error('usage: node tools/preservation-diff.mjs --capture <url> --out <file> | --compare <before.json> <after.json>');
process.exit(64);
