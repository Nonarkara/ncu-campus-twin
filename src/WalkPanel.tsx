import { useEffect, useRef, useState } from 'react';
import { Marker, LngLatBounds, type Map as CityMap, type GeoJSONSource } from 'maplibre-gl';
import type { WalkDestination, WalkResult, Point } from './taoyuanWalk';
import type { FeatureCollection, LineString } from 'geojson';

const limits = [15, 30, 60];
const colors = ['#b71f57', '#099197', '#428455'];
const labels: Record<string, string> = { transit:'交通', food:'餐飲', health:'醫療', education:'教育',
  school:'學校', park:'公園', parks:'公園', civic:'公共服務', retail:'商店', library:'圖書館' };

export function WalkPanel({ map, en }: { map: CityMap; en: boolean }) {
  const toggle = useRef<HTMLButtonElement>(null);
  const chosen = useRef<HTMLButtonElement>(null);
  const worker = useRef<Worker | null>(null);
  const seq = useRef(0);
  const [origin, setOrigin] = useState<Point>(() => map.getCenter().toArray());
  const [result, setResult] = useState<WalkResult>();
  const [limit, setLimit] = useState(60);
  const [kind, setKind] = useState('');
  const [selected, setSelected] = useState<string>();
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<WalkDestination[]>([]);
  const [error, setError] = useState(false);
  const [date, setDate] = useState('');
  const [estimates, setEstimates] = useState(false);
  const [panel, setPanel] = useState(false);
  const t = (a: string, b: string) => en ? a : b;
  const name = (p: WalkDestination) => en && p.name_en ? p.name_en : p.name;
  useEffect(() => {
    const instance = new Worker(new URL('./walk.worker.ts', import.meta.url), { type: 'module' });
    worker.current = instance;
    instance.onmessage = ({ data }) => {
      if (data.id !== seq.current) return;
      if (data.error) { setError(true); return; }
      if (data.matches) { setMatches(data.matches); return; }
      setResult(data.result);
      setDate(data.date ?? '');
      setError(false);
    };
    instance.onerror = () => setError(true);
    const tap = (e: { lngLat: { toArray(): Point } }) => {
      setOrigin(e.lngLat.toArray());
      setSelected(undefined);
      setQuery('');
      setMatches([]);
      setPanel(false);
    };
    map.on('click', tap);
    return () => {
      map.off('click', tap);
      instance.terminate();
      worker.current = null;
    };
  }, [map]);
  useEffect(() => {
    if (!selected) setResult(undefined);
    setError(false);
    worker.current?.postMessage({ id: ++seq.current, origin, target: selected });
  }, [origin, selected]);
  const reachable = result?.reachable.filter(p => (estimates || p.node !== undefined || p.entrance !== undefined) && (!kind || p.kind === kind)) ?? [];
  const shown = reachable.filter(p => p.minutes <= limit);
  const destination = shown.find(p => p.id === selected);
  useEffect(() => {
    if (destination) {
      const button = toggle.current?.offsetWidth ? toggle.current : chosen.current;
      button?.focus({ preventScroll: true });
      if (button === chosen.current) button?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [destination]);
  useEffect(() => {
    const source = map.getSource('diagram') as GeoJSONSource;
    const lines: FeatureCollection<LineString> = { type: 'FeatureCollection', features: [] };
    if (result) {
      for (const edge of result.segments) {
        if (limits[edge.band] > limit) continue;
        lines.features.push({ type: 'Feature', properties: { band: edge.band + 1 },
          geometry: { type: 'LineString', coordinates: [edge.from, edge.to] } });
      }
      if (selected && result.route.length >= 2) {
        lines.features.push({ type: 'Feature', properties: { band: 4 },
          geometry: { type: 'LineString', coordinates: result.route } });
        const bounds = new LngLatBounds();
        result.route.forEach(point => bounds.extend(point));
        map.fitBounds(bounds, { padding: 45, maxZoom: 17, duration: 0 });
      }
    }
    source.setData(lines);
    if (!result?.origin) return;
    const marker = document.createElement('span');
    marker.className = 'city-origin';
    const pin = new Marker({ element: marker }).setLngLat(result.origin.point).addTo(map);
    return () => { pin.remove(); };
  }, [map, result, selected, limit]);
  return <section className="walk-panel" data-open={panel}>
    <div className="walk-limits" role="group" aria-label={t('Walking time', '步行時間')}>
      {limits.map((m,i) => <button key={m} aria-pressed={m === limit} onClick={() => {
        setLimit(m); setSelected(undefined);
      }}><i style={{background:colors[i]}}/>{m} {t('min','分')} <b>{reachable.filter(p => p.minutes <= m).length}</b></button>)}
    </div>
    <button ref={toggle} className="walk-toggle" aria-expanded={panel} onClick={() => setPanel(!panel)}>
      {panel ? t('Map','地圖') : t('Destinations','目的地')} · {shown.length}
    </button>
    <div className="walk-details">
      <label className="walk-estimate">
        <input type="checkbox" checked={estimates} onChange={e => { setEstimates(e.target.checked); setSelected(undefined); }}/>
        {t('Include estimated access ≤30 m','包含30公尺內的推估入口')}
      </label>
      <form onSubmit={e => {
        e.preventDefault();
        if (query.trim() && result) worker.current?.postMessage({ id: ++seq.current, origin, search: query });
      }}>
        <input type="search" value={query} onChange={e => {setQuery(e.target.value); setMatches([])}}
          aria-label={t('Search origin','搜尋起點')} placeholder={t('Search origin','搜尋起點')}/>
        <button>{t('Find','搜尋')}</button>
      </form>
      {matches.map(p => <button key={p.id} onClick={() => {
        setOrigin(p.coord); setSelected(undefined); setMatches([]); setQuery('');
        map.jumpTo({ center:p.coord, zoom:15 }); setPanel(false);
      }}>{name(p)}</button>)}
      <select aria-label={t('Destination category','目的地類別')} value={kind} onChange={e => {
        setKind(e.target.value); setSelected(undefined);
      }}>
        <option value="">{t('All destinations','所有目的地')}</option>
        {Object.keys(result?.counts ?? {}).sort().map(k => <option key={k} value={k}>{en ? k : labels[k] ?? k}</option>)}
      </select>
      {destination && <button onClick={() => setSelected(undefined)}>{t('Clear route','清除路線')}</button>}
      {!shown.length && result && <small>{t('No connected destinations in this range','此範圍無已連接的目的地')}</small>}
      <div className="walk-list">
        {shown.map(p => <button key={p.id} ref={selected === p.id ? chosen : undefined} aria-pressed={selected === p.id}
          onClick={() => {setSelected(p.id);setPanel(false)}}>
          <span>{name(p)}{p.snap.gap > 0 && ' · ' + t('Est.','推估') + ' ' + Math.round(p.snap.gap) + ' m'}</span><span>{Math.ceil(p.minutes)} {t('min','分')} · {Math.round(p.distance)} m</span>
        </button>)}
      </div>
    </div>
    <small role="status">{error ? t('Network unavailable','步行路網無法載入') : !result ?
      t('Loading network…','讀取步行路網中…') : !result.origin ? t('Choose a mapped path within 30 m','請選擇30公尺內的步道') :
      t('Tap to start · Offset ','點選起點 · 偏移 ') + Math.round(result.origin.gap) + ' m'}
      {destination && ' · ' + name(destination) + ' · ' + Math.ceil(destination.minutes) + t(' min','分')}
      {destination && destination.snap.gap > 0 && ' · ' + t('Estimated access','推估入口') + ' ' + Math.round(destination.snap.gap) + ' m'}
      {estimates && !destination && ' · ' + t('Estimated access','推估入口')}
      {' · 1.25 m/s · OSM '}{date}</small>
  </section>;
}
