// Find lens: the official NCU directory, by category, every entry linked to the page it came from.
import { useEffect, useMemo, useRef, useState } from 'react';
import { destinationFor } from './shared/campus-links';
import { directoryEntries, type Directory } from './shared/directory';

type L = 'en' | 'zh';
const CAT: Record<string, [string, string]> = {
  safety: ['Safety', '安全'], academic: ['Academic', '學術單位'], admin: ['Offices', '行政單位'],
  research: ['Research', '研究中心'], housing: ['Housing', '住宿'], facility: ['Facilities', '設施'],
};
// Category synonyms only (typing 'dorm' or '宿舍' opens Housing). Item words (圖書館, 系, 中心) must match an entry's own name.
const WORDS: Record<string, string> = {
  safety: 'safety security emergency 安全 緊急', academic: 'academic 學術單位', admin: 'office offices admin 行政單位',
  research: 'research 研究中心', housing: 'housing dorm dorms dormitory residence 住宿 宿舍', facility: 'facility facilities 設施',
};
const ORDER = ['safety', 'academic', 'admin', 'research', 'housing', 'facility'];
const UNIT: Record<string, [string, string]> = { seats: ['seats', '席'], beds: ['beds', '床'], spaces: ['spaces', '格'] };

export function FindLens({ dir, status, onRetry, onFocusBuilding, hasFootprint, onOpenDestination, l }: {
  dir: Directory | null;
  status: 'loading' | 'error' | 'retrying';
  onRetry: () => void;
  onOpenDestination: (id: string) => void;
  hasFootprint: (id: string) => boolean;
  onFocusBuilding: (id: string, trigger: HTMLButtonElement) => void;
  l: L;
}) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string | null>(null);
  const retryActivated = useRef(false);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!dir || !retryActivated.current) return;
    retryActivated.current = false;
    if (document.activeElement === document.body) search.current?.focus();
  }, [dir]);
  const cats = useMemo(() => (dir ? ORDER.map(k => dir.categories.find(c => c.key === k)).filter(Boolean) as Directory['categories'] : []), [dir]);
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    return cats.filter(c => !cat || c.key === cat).map(c => ({ ...c, entries: directoryEntries(c).filter(({ entry: e }) =>
      !s || `${e.zh ?? ''} ${e.en ?? ''} ${e.building ?? ''}`.toLowerCase().includes(s)
      || (WORDS[c.key] ?? '').split(' ').some(w => w === s || (s.length >= 3 && w.startsWith(s)))) })).filter(c => c.entries.length);
  }, [cats, q, cat]);
  if (!dir && status === 'loading') return <p className="note" role="status">{l === 'en' ? 'Loading directory…' : '讀取名錄中…'}</p>;
  if (!dir) return (
    <div className="feed-notice">
      <p role="status">{status === 'retrying'
        ? (l === 'en' ? 'Retrying directory…' : '正在重新讀取名錄…')
        : (l === 'en' ? 'Directory unavailable.' : '名錄暫時無法載入。')}</p>
      <button aria-disabled={status === 'retrying'} onClick={() => {
        if (status === 'retrying') return;
        retryActivated.current = true;
        onRetry();
      }}>{l === 'en' ? 'Retry' : '重試'}</button>
    </div>
  );
  const total = cats.reduce((s, c) => s + c.entries.length, 0);
  const withCap = cats.flatMap(c => c.entries).filter(e => e.capacity && !e.capacity.stale).length;
  const open = !!q.trim() || !!cat;

  return (
    <>
      <input ref={search} type="search" className="search find" value={q} onChange={e => setQ(e.target.value)}
        placeholder={l === 'en' ? 'Department, office, dorm…' : '系所、處室、宿舍…'} aria-label={l === 'en' ? 'Search directory' : '搜尋名錄'} />
      <div className="chips" role="group">
        {cats.map(c => (
          <button key={c.key} aria-pressed={cat === c.key} onClick={() => setCat(cat === c.key ? null : c.key)}>
            {CAT[c.key]?.[l === 'en' ? 0 : 1] ?? c.key} <small>{c.entries.length}</small>
          </button>
        ))}
      </div>
      {hits.map(c => (
        <details key={c.key} className="cat" open={open || c.key === 'safety'}>
          <summary className="h">{CAT[c.key]?.[l === 'en' ? 0 : 1] ?? c.key} <small>{c.entries.length}</small></summary>
          <ul className="dir">
            {c.entries.map(({ key, entry: e }) => {
              const tels = e.tels ?? [];
              const name = l === 'en' ? e.en ?? e.zh : e.zh ?? e.en;
              const destination = destinationFor(e);
              const alt = l === 'en' ? (e.en ? e.zh : null) : e.en;
              return (
                <li key={key}>
                  <a href={e.url} target="_blank" rel="noopener noreferrer">{name}</a>
                  {alt && <span className="alt" lang={l === 'en' ? 'zh-Hant' : 'en'}>{alt}</span>}
                  <span className="meta">
                    {e.capacity && <a className="cap" href={e.capacity.source} target="_blank" rel="noopener noreferrer">
                      {e.capacity.value.toLocaleString('en-US')} {UNIT[e.capacity.unit]?.[l === 'en' ? 0 : 1] ?? e.capacity.unit}
                      {e.capacity.stale && (l === 'en' ? ` (${e.capacity.stale}, stale)` : <span lang="zh-Hant">（{e.capacity.stale} 年，過時）</span>)}</a>}
                    {tels.length === 1 && <a href={tels[0].href}>{l === 'en' ? (e.phone ?? '').replace(/分機\s*/g, 'ext. ') : e.phone}</a>}
                    {tels.length > 1 && tels.map(t => <a key={t.href} href={t.href}>{l === 'en' ? t.label.replace(/分機\s*/g, 'ext. ') : t.label}</a>)}
                    {!tels.length && e.phone && <span>{l === 'en' ? e.phone.replace(/分機\s*/g, 'ext. ') : e.phone}</span>}
                    {destination && <button onClick={() => onOpenDestination(destination.id)} aria-label={l === 'en' ? `Open destination for ${name}` : `開啟${name}目的地`}>
                      {l === 'en' ? 'Destination' : '目的地'} ›
                    </button>}
                    {e.osm && hasFootprint(e.osm) && <button onClick={event => onFocusBuilding(e.osm!, event.currentTarget)}>{l === 'en' ? 'Map' : '地圖'} ›</button>}
                  </span>
                </li>
              );
            })}
          </ul>
        </details>
      ))}
      {hits.length === 0 && <p className="note" role="status">{total > 0
        ? (l === 'en' ? `No entry matches “${q}”.` : `沒有符合「${q}」的項目。`)
        : (l === 'en' ? 'No directory entries published.' : '目前未發布名錄項目。')}</p>}
      <p className="meta directory-source">
        {l === 'en' ? `${total} entries · ${withCap} with published capacity · ${dir.meta.source}`
          : `${total} 筆名錄・${withCap} 筆有公開容量・中大官方網頁`} · <span className="nb">{dir.meta.asOf}</span>
      </p>
      <p className="note">{l === 'en'
        ? '“Map” appears only where the official building name matches a mapped footprint. Dorm bed counts and current car parking are not published.'
        : '僅在官方建物名稱與地圖輪廓相符時顯示「地圖」。宿舍床位與現行汽車格數未公開。'}</p>
    </>
  );
}
