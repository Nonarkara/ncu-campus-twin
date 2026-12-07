#!/usr/bin/env node
// Local news corpus archiver: pulls NCU & Taoyuan open RSS feeds, deduplicates into
// var/news/ncu-taoyuan-news.jsonl for offline analysis, and optionally syncs to Cloudflare KV `news_db`.
import { putKv } from './put-kv.mjs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NEWS_FEEDS, mergeNewsCorpus, parseGoogleNewsRss, readNewsItems, toJsonl } from '../src/shared/news.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const KV_ID = '2ce57fb11c484cc0b302fc6e36b1ba22';
const DB_DIR = join(ROOT, 'var/news');
const DB_FILE = join(DB_DIR, 'ncu-taoyuan-news.jsonl');

await mkdir(DB_DIR, { recursive: true });
const nowIso = new Date().toISOString();
const existing = [];
try {
  const txt = await readFile(DB_FILE, 'utf8');
  for (const line of txt.split('\n')) {
    if (!line.trim()) continue;
    try { existing.push(JSON.parse(line)); } catch { /* recover other rows */ }
  }
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const previous = readNewsItems(existing, Date.parse(nowIso), true);

async function fetchFeed(url, attempts = 2) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'ncu-campus-twin/0.6-cli' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.text();
    } catch (e) {
      lastErr = e;
      if (i + 1 < attempts) await new Promise(res => setTimeout(res, 5000));
    }
  }
  throw lastErr;
}

const incoming = [];
for (const f of NEWS_FEEDS) {
  let xml;
  try {
    xml = await fetchFeed(f.url);
  } catch (e) {
    console.error(nowIso, `news-relay feed error (${f.defaultScope}/${f.lang}):`, e?.cause?.code || e?.message || String(e));
    continue;
  }
  incoming.push(...parseGoogleNewsRss(xml, f.defaultScope, f.lang, nowIso, 30));
}

if (!incoming.length) {
  console.error(nowIso, 'news-relay: no valid RSS articles; keeping the previous snapshot.');
  process.exit(1);
}

const rows = mergeNewsCorpus(previous, incoming, Infinity);
const added = rows.length - previous.length;
await writeFile(DB_FILE, toJsonl(rows));

// Push the bounded corpus to the same KV format the Worker writes.
const store = { version: 2, updatedAt: nowIso, items: rows.slice(0, 300) };
const tmpJson = join(DB_DIR, 'news_db.json');
await writeFile(tmpJson, JSON.stringify(store));
putKv(ROOT, KV_ID, 'news_db', ['--path', tmpJson]);
console.log(`${nowIso} archived ${rows.length} total articles (+${added} new) -> var/news/ncu-taoyuan-news.jsonl & KV news_db (${store.items.length})`);
