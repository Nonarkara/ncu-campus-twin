import { useEffect, useRef, useState } from 'react';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { setWorkerUrl, Map as CityMap, ScaleControl, NavigationControl, Marker, type StyleSpecification } from 'maplibre-gl';
import { diagram } from './cityDiagram';
import { isCampusLayersSnapshot } from './shared/snapshots';
import type { GeoJSONSource } from 'maplibre-gl';
import type { Position } from 'geojson';
import './taoyuan.css';

setWorkerUrl(workerUrl);

const places: [string, string, [number, number], number][] = [
  ['Taoyuan', '桃園市', [121.27, 24.96], 10],
  ['Zhongli', '中壢', [121.225, 24.956], 13],
  ['NCU', '中央大學', [121.194, 24.968], 15],
  ['Airport', '桃園機場', [121.232, 25.077], 13],
  ['Daxi', '大溪', [121.287, 24.884], 13],
];
const layers = [['Map', '地圖'], ['Aerial', '航照'], ['3D', '立體'],
  ['Figure', '圖底'], ['Green', '綠地'], ['Syntax', '空間句法'], ['Lynch', '城市意象'], ['Paths', '步道']];
const bands = ['#b71f57', '#099197', '#428455'];

function cityStyle(en: boolean): StyleSpecification {
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      diagram: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      ground: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
      aerial: { type: 'raster', tileSize: 256, maxzoom: 19,
        tiles: ['https://wmts.nlsc.gov.tw/wmts/PHOTO2/default/GoogleMapsCompatible/{z}/{y}/{x}'] },
    },
    layers: [
      { id: 'paper', type: 'background', paint: { 'background-color': '#ecebe3' } },
      { id: 'land', type: 'fill', source: 'ground', 'source-layer': 'landcover',
        paint: { 'fill-color': '#c4d8b8' } },
      { id: 'water', type: 'fill', source: 'ground', 'source-layer': 'water',
        paint: { 'fill-color': '#87bdcb' } },
      { id: 'photo', type: 'raster', source: 'aerial', layout: { visibility: 'none' } },
      { id: 'streets', type: 'line', source: 'ground', 'source-layer': 'transportation',
        paint: { 'line-color': '#fff', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.4, 16, 4] } },
      { id: 'blocks', type: 'fill', source: 'ground', 'source-layer': 'building', minzoom: 13,
        paint: { 'fill-color': '#c8c5bc' } },
      { id: 'height', type: 'fill-extrusion', source: 'ground', 'source-layer': 'building', minzoom: 13,
        layout: { visibility: 'none' }, filter: ['>', ['get', 'render_height'], 0],
        paint: { 'fill-extrusion-color': '#789690', 'fill-extrusion-height': ['get', 'render_height'],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0] } },
      { id: 'parks', type: 'fill', source: 'ground', 'source-layer': 'park',
        paint: { 'fill-color': '#428455', 'fill-opacity': 0.85 } },
      { id: 'districts', type: 'fill', source: 'ground', 'source-layer': 'landuse',
        filter: ['in', ['get', 'class'], ['literal', ['residential','industrial','commercial','education']]],
        paint: { 'fill-color': ['match', ['get', 'class'], 'industrial', '#d9c1ac',
          'commercial', '#e9d5a9', 'education', '#96d1aa', '#cbd9d6'] } },
      { id: 'paths', type: 'line', source: 'ground', 'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['primary','secondary','trunk','tertiary','minor','path']]],
        paint: { 'line-color': '#112f2c', 'line-width': 2.5 } },
      { id: 'edges', type: 'line', source: 'ground', 'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['rail','motorway']]],
        paint: { 'line-color': '#099197', 'line-width': 3, 'line-dasharray': [3, 1] } },
      { id: 'nodes', type: 'circle', source: 'ground', 'source-layer': 'poi',
        filter: ['in', ['get', 'class'], ['literal', ['railway','bus','bus_station','station']]],
        paint: { 'circle-radius': 5, 'circle-color': '#b71f57', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } },
      { id: 'landmarks', type: 'symbol', source: 'ground', 'source-layer': 'poi',
        filter: ['all', ['has','name'], ['in', ['get', 'class'], ['literal', ['museum','attraction','university','library','monument']]]],
        layout: { 'text-field': ['get','name'], 'text-font': ['Noto Sans Regular'], 'text-size': 13 },
        paint: { 'text-color': '#8c1942', 'text-halo-color': '#fff', 'text-halo-width': 2 } },
      { id: 'network-base', type: 'line', source: 'diagram',
        filter: ['==', ['get','band'], 0], paint: { 'line-width': 2, 'line-color': '#727c79' } },
      { id: 'depth', filter: ['>', ['get','band'], 0], type: 'line', source: 'diagram', layout: { 'line-cap': 'round' },
        paint: { 'line-width': 4, 'line-color': ['match',['get','band'],1,bands[0],2,bands[1],bands[2]] } },
      { id: 'names', type: 'symbol', source: 'ground', 'source-layer': 'place',
        layout: { 'text-field': ['coalesce', ['get', en ? 'name:en' : 'name:zh'], ['get', 'name']],
          'text-font': ['Noto Sans Regular'], 'text-size': 14 },
        paint: { 'text-color': '#203b3a', 'text-halo-color': '#fff', 'text-halo-width': 2 } },
    ],
  };
}

export default function Taoyuan({ en }: { en: boolean }) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<CityMap | null>(null);
  const [mode, setMode] = useState(0);
  const [visibleBands, setVisibleBands] = useState<number[]>([]);
  const [message, setMessage] = useState('');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    let city: CityMap;
    try {
      city = new CityMap({ container: container.current!, style: cityStyle(en),
        center: places[0][2], zoom: 10, minZoom: 9, maxZoom: 19, attributionControl: false });
    } catch {
      setError(true);
      return;
    }
    map.current = city;
    const size = new ResizeObserver(() => city.resize());
    size.observe(container.current!);
    city.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    city.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left');
    const pin = document.createElement('button');
    pin.className = 'campus-pin';
    pin.textContent = places[2][en ? 0 : 1];
    pin.onclick = () => city.jumpTo({ center: places[2][2], zoom: 15 });
    new Marker({ element: pin }).setLngLat(places[2][2]).addTo(city);
    city.on('error', () => setError(true));
    city.on('load', () => setReady(true));
    return () => { size.disconnect(); city.remove(); map.current = null; };
  }, [en]);
  useEffect(() => {
    const city = map.current;
    if (!city || !ready) return;
    const network = mode === 5 || mode === 7;
    const figure = mode === 3;
    const lynch = mode === 6;
    setMessage('');
    city.setPaintProperty('paper', 'background-color', figure ? '#f6faf6' : '#ecebe3');
    city.setPaintProperty('blocks', 'fill-color', figure ? '#112f2c' : '#c8c5bc');
    city.setPaintProperty('land', 'fill-color', mode === 4 ? '#96d1aa' : '#c4d8b8');
    for (const [id, show] of [['photo', mode === 1], ['streets', !figure && mode !== 1 && !lynch],
      ['blocks', mode === 0 || figure], ['height', mode === 2], ['land', !figure && mode !== 1],
      ['water', !figure && mode !== 1], ['names', !figure], ['parks', mode === 4],
      ['districts', lynch], ['paths', lynch], ['edges', lynch], ['nodes', lynch],
      ['landmarks', lynch], ['network-base', mode === 7], ['depth', network]] as const) {
      city.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none');
    }
    const pitch = mode === 2 ? 52 : 0;
    if (city.getPitch() !== pitch) city.jumpTo({ pitch });
    city.setMinZoom(figure ? 13 : 9);
    if (figure && city.getZoom() < 14) city.jumpTo({ zoom: 14 });
    if (!network) return;
    const walk = mode === 7;
    if (walk && (!city.getBounds().contains(places[2][2]) || city.getZoom() < 14)) city.jumpTo({ center: places[2][2], zoom: 15 });
    else if (city.getZoom() < 14) city.jumpTo({ zoom: 14 });
    const source = city.getSource('diagram') as GeoJSONSource;
    const controller = new AbortController();
    let campus: Position[][] = [];
    source.setData({ type: 'FeatureCollection', features: [] });
    setVisibleBands([]);
    if (walk) setMessage(en ? 'Loading paths…' : '讀取步道中…');
    let origin = walk ? places[2][2] : city.getCenter().toArray();
    const marker = document.createElement('span');
    marker.className = 'city-origin';
    const pin = new Marker({ element: marker });
    const draw = () => {
      if (walk && !campus.length) return;
      const paths = walk ? campus : city.querySourceFeatures('ground', { sourceLayer: 'transportation' })
        .filter(f => !['rail','motorway','ferry','aerialway'].includes(f.properties.class))
        .flatMap(f => f.geometry.type === 'LineString' ? [f.geometry.coordinates] :
          f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : []);
      const result = diagram(paths, origin, walk);
      setVisibleBands([...new Set(result.lines.features.map(f => f.properties!.band))]);
      if (walk) {
        for (const coordinates of campus) {
          result.lines.features.push({ type: 'Feature', properties: { band: 0 },
            geometry: { type: 'LineString', coordinates } });
        }
      }
      source.setData(result.lines);
      if (result.start) {
        pin.setLngLat(result.start).addTo(city);
        setMessage(en ? 'Start offset ' + Math.round(result.gap) + ' m · Tap to move' : '起點偏移 ' + Math.round(result.gap) + ' 公尺 · 點選移動');
      } else {
        pin.remove();
        setMessage(en ? 'Choose a mapped path within 120 m' : '請選擇120公尺內的已繪路徑');
      }
    };
    const select = (event: { lngLat: { toArray(): [number,number] } }) => {
      origin = event.lngLat.toArray();
      draw();
    };
    city.on('click', select);
    if (walk) {
      fetch('/data/campus-layers.json', { signal: controller.signal }).then(r => r.json()).then(data => {
        if (!isCampusLayersSnapshot(data)) throw Error('Invalid paths');
        campus = data.paths.features.map(f => f.geometry.coordinates);
        draw();
      }).catch(() => { if (!controller.signal.aborted) setMessage(en ? 'Paths unavailable' : '步道無法載入'); });
    } else {
      city.on('moveend', draw);
      city.once('idle', draw);
      draw();
    }
    return () => {
      controller.abort();
      city.off('click', select);
      city.off('moveend', draw);
      city.off('idle', draw);
      pin.remove();
    };
  }, [mode, ready, en]);
  return <main className="city-view" data-analysis={mode >= 3}>
    <header>
      <a href={'/?view=2&lens=twin&lang=' + (en ? 'en' : 'zh-Hant')}>{en ? '← Campus' : '← 校園'}</a>
      <select aria-label={en ? 'Go to' : '前往'} defaultValue="0" onChange={event => {
        const place = places[Number(event.target.value)];
        map.current?.jumpTo({ center: place[2], zoom: place[3] });
      }}>{places.map((place, index) => <option key={place[0]} value={index}>{place[en ? 0 : 1]}</option>)}</select>
      <div role="group" aria-label={en ? 'Map layer' : '圖層'}>
        {layers.map((label, index) => <button key={label[0]} disabled={!ready} aria-pressed={mode === index}
          onClick={() => setMode(index)}>{label[en ? 0 : 1]}</button>)}
      </div>
    </header>
    <div className="city-canvas" ref={container} />
    <footer>
      {error && <span role="status">{en ? 'Some map data unavailable' : '部分地圖資料無法載入'} </span>}
      {mode === 3 && (en ? 'Building footprints · ' : '建物輪廓 · ')}
      {mode === 4 && (en ? 'Land cover · Dark green parks · ' : '地表覆蓋 · 深綠為公園 · ')}
      {mode === 6 && (en ? 'Routes · Dashed rail and highways · Transit nodes · Land use · Named landmarks · ' : '路網 · 虛線鐵道與高速公路 · 轉運節點 · 土地使用 · 地標 · ')}
      {(mode === 5 || mode === 7) && <>
        <span>{mode === 7 ? (en ? 'NCU · 15 min model · Partial paths · 25 Nov 2026 · 1.25 m/s' : '校園15分鐘步行模型 · 路網不完整 · 2026/11/25 · 1.25公尺/秒') :
          (en ? 'Visible street graph · Segment steps' : '可見街道 · 路段深度')}</span>
        <span className="city-bands">{bands.map((color, index) => visibleBands.includes(index + 1) && <span key={color}>
          <i style={{ background: color }}/>{mode === 7 ? ['0–5','5–10','10–15'][index] : ['1–3','4–6','7–12'][index]}
        </span>)}{mode === 7 && visibleBands.length ? (en ? 'min' : '分') : ''}</span>
        {' '}<span role="status">{message || (en ? 'Tap a new origin' : '點選新起點')} · </span>
      </>}
      {mode === 2 && (en ? 'Estimated heights · Zoom to buildings · ' : '估計高度 · 放大查看建物 · ')}
      {mode === 1 && 'NLSC · '}
      <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a> · OpenFreeMap
    </footer>
  </main>;
}
