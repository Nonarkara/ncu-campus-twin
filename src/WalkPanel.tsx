import { useEffect, useRef, useState } from 'react';
import { Marker, LngLatBounds, type Map as CityMap, type GeoJSONSource } from 'maplibre-gl';
import type { WalkDestination, WalkResult, Point } from './taoyuanWalk';
import type { FeatureCollection, LineString } from 'geojson';

const limits = [15, 30, 60];
const colors = ['#b71f57', '#099197', '#428455'];
const labels: Record<string, string> = { trailhead:'步道口', trail_junction:'步道交會點', artwork:'公共藝術', transit:'交通', food:'餐飲', health:'醫療', education:'教育',
  bus_stop:'公車站', bicycle_rental:'單車租借', convenience:'便利商店', supermarket:'超市', pharmacy:'藥局',
  clinic:'診所', government:'政府機關', attraction:'景點', place_of_worship:'宗教場所', information:'資訊站',
  post_office:'郵局', police:'警察機關', community_centre:'社區中心', station:'車站', platform:'月台',
  named_place:'地點', yes:'入口', main:'主入口', museum:'博物館', viewpoint:'觀景點', hotel:'旅館',
  hospital:'醫院', college:'學院', university:'大學', playground:'遊樂場', townhall:'公所', garden:'花園',
  bus_station:'公車站', marketplace:'市場', sports_centre:'運動中心', stadium:'體育場', gallery:'藝廊',
  department_store:'百貨公司', mall:'商場', school:'學校', park:'公園', parks:'公園', civic:'公共服務', retail:'商店', library:'圖書館' };

export function WalkPanel({ map, en }: { map: CityMap; en: boolean }) {
  const toggle = useRef<HTMLButtonElement>(null);
  const chosen = useRef<HTMLButtonElement>(null);
  const worker = useRef<Worker | null>(null);
  const seq = useRef(0);
  const [origin, setOrigin] = useState<Point | WalkDestination>(() => map.getCenter().toArray());
  const [result, setResult] = useState<WalkResult>();
  const [limit, setLimit] = useState(60);
  const [kind, setKind] = useState('');
  const [selected, setSelected] = useState<string>();
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState(false);
  const [routeId, setRouteId] = useState<string>();
  const [matches, setMatches] = useState<WalkDestination[]>([]);
  const [error, setError] = useState(false);
  const [date, setDate] = useState('');
  const [estimates, setEstimates] = useState(false);
  const [panel, setPanel] = useState(false);
  const t = (a: string, b: string) => en ? a : b;
  const name = (p: WalkDestination) => en && p.name_en ? p.name_en : p.name;
  useEffect(() => {
    const container = map.getContainer();
    const narrow = matchMedia('(max-width: 760px)');
    const update = () => { container.inert = panel && narrow.matches; };
    update();
    narrow.addEventListener('change', update);
    return () => { narrow.removeEventListener('change', update); container.inert = false; };
  }, [panel, map]);
  useEffect(() => {
    const instance = new Worker(new URL('./walk.worker.ts', import.meta.url), { type: 'module' });
    worker.current = instance;
    instance.onmessage = ({ data }) => {
      if (data.id !== seq.current) return;
      if (data.error) {
        setError(true);
        setRouteId(undefined);
        return;
      }
      if (data.matches) { setMatches(data.matches); setSearched(true); return; }
      setRouteId(data.target);
      setResult(data.result);
      setDate(data.date ?? '');
      setError(false);
    };
    instance.onerror = () => { setError(true); setRouteId(undefined); };
    const tap = (e: { lngLat: { toArray(): Point } }) => {
      setOrigin(e.lngLat.toArray());
      setSelected(undefined);
      setQuery('');
      setMatches([]);
      setSearched(false);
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
  const eligible = result?.reachable.filter(p => estimates || p.node !== undefined || p.entrance !== undefined) ?? [];
  const reachable = eligible.filter(p => !kind || p.kind === kind);
  const shown = reachable.filter(p => p.minutes <= limit);
  const destination = !error && result?.status === 'ok' ? shown.find(p => p.id === selected && routeId === selected) : undefined;
  const connected = result?.reachable.filter(p => p.node !== undefined || p.entrance !== undefined) ?? [];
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
      if (destination && result.route.length >= 2) {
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
    const end = document.createElement('span');
    end.className = 'city-origin city-destination';
    const endpoint = destination && result.destination ?
      new Marker({ element: end }).setLngLat(result.destination.point).addTo(map) : null;
    return () => { pin.remove(); endpoint?.remove(); };
  }, [map, result, destination, limit]);
  const category = (k: string) => en ? k.replaceAll('_', ' ') : labels[k] ?? k;
  return <section className="walk-panel" data-open={panel}>
    <div className="walk-limits" role="group" aria-label={t('Walking time', '步行時間')}>
      {limits.map((m,i) => <button key={m} aria-pressed={m === limit} onClick={() => {
        setLimit(m); setSelected(undefined);
      }}><i style={{background:colors[i]}}/>{m} {t('min','分')} <b>{result?.origin && !error ? reachable.filter(p => p.minutes <= m).length : '–'}</b></button>)}
    </div>
    {result?.origin && !error && <button className="walk-suggest" aria-pressed={estimates}
      onClick={() => { setEstimates(!estimates); setSelected(undefined); setKind(''); }}>
      {estimates ? t('Including estimates · Direct only','含推估 · 僅直接連接') :
        t('Direct connections · Show estimates','直接連接 · 顯示推估')}
      {' · '}{(estimates ? connected : result.reachable).filter(p => p.minutes <= limit).length}
    </button>}
    <button ref={toggle} className="walk-toggle" aria-expanded={panel} onClick={() => setPanel(!panel)}>
      {panel ? t('Map','地圖') : t('Destinations','目的地')} · {result?.origin && !error ? shown.length : '–'}
    </button>
    <div className="walk-details">
      <label className="walk-estimate">
        <input type="checkbox" checked={estimates} onChange={e => { setEstimates(e.target.checked); setSelected(undefined); setKind(''); }}/>
        {t('Include estimated access ≤30 m','包含30公尺內的推估入口')}
      </label>
      <form onSubmit={e => {
        e.preventDefault();
        if (query.trim() && result && !selected) worker.current?.postMessage({ id: ++seq.current, origin, search: query });
      }}>
        <input type="search" value={query} onChange={e => {setQuery(e.target.value); setMatches([]); setSearched(false); if (selected) setSelected(undefined)}}
          aria-label={t('Search origin','搜尋起點')} placeholder={t('Search origin','搜尋起點')}/>
        <button>{t('Find','搜尋')}</button>
      </form>
      {searched && !matches.length && <small role="status">{t('No matching place','查無符合地點')}</small>}
      {matches.map(p => <button key={p.id} onClick={() => {
        setOrigin(p); setSelected(undefined); setMatches([]); setSearched(false); setQuery('');
        map.jumpTo({ center:p.coord, zoom:15 }); setPanel(false);
      }}>{name(p)} · {category(p.kind)} · {p.coord.map(x => x.toFixed(4)).join(", ")}</button>)}
      <select aria-label={t('Destination category','目的地類別')} value={kind} onChange={e => {
        setKind(e.target.value); setSelected(undefined);
      }}>
        <option value="">{t('All destinations','所有目的地')}</option>
        {[...new Set(eligible.map(p => p.kind))].sort().map(k => <option key={k} value={k}>{category(k)}</option>)}
      </select>
      {destination && <button onClick={() => setSelected(undefined)}>{t('Clear route','清除路線')}</button>}
      {!shown.length && result?.origin && !error && <small>{t('No connected destinations in this range','此範圍無已連接的目的地')}</small>}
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
      {selected && routeId === selected && !destination && !error && ' · ' + t('Route unavailable','無法計算路線')}
      {selected && routeId !== selected && !destination && !error && ' · ' + t('Planning route…','計算路線中…')}
      {destination && ' · ' + name(destination) + ' · ' + Math.ceil(destination.minutes) + t(' min','分')}
      {destination?.id === 'node/6330208309' && ' · ' + t('Check lighthouse grounds access and hours','請確認燈塔園區入口與開放時間')}
      {destination?.id === 'way/188179187' && ' · ' + t('Check market hours','請確認夜市營業時間')}
      {destination && destination.snap.gap > 0 && ' · ' + t('Estimated access','推估入口') + ' ' + Math.round(destination.snap.gap) + ' m'}
      {estimates && !destination && ' · ' + t('Estimated access','推估入口')}
      {' · 1.25 m/s · OSM '}{date}</small>
  </section>;
}
