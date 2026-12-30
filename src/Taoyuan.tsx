import { Motion } from './Motion';
import { version } from '../package.json';
import { useEffect, useRef, useState } from 'react';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { setWorkerUrl, Map as CityMap, ScaleControl, NavigationControl, Marker, type StyleSpecification } from 'maplibre-gl';
import { diagram } from './cityDiagram';
import { WalkPanel } from './WalkPanel';
import type { GeoJSONSource } from 'maplibre-gl';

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
  ['Footprints', '圖底'], ['Parks', '綠地'], ['Street depth', '空間句法'], ['City image', '城市意象'], ['Walk', '步行'], ['Motion', '動態']];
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
        paint: { 'line-width': ['match',['get','band'],4,7,3], 'line-color': ['match',['get','band'],1,bands[0],2,bands[1],4,'#112f2c',bands[2]] } },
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
  const layerBar = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState(0);
  const [visibleBands, setVisibleBands] = useState<number[]>([]);
  const [message, setMessage] = useState('');
  const [locationChange, setLocationChange] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    const bar = layerBar.current!;
    const reveal = () => {
      const button = bar.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
      if (button === bar.lastElementChild && button) {
        const buttons = Array.from(bar.querySelectorAll('button'));
        const first = buttons.find(item => button.offsetLeft + button.offsetWidth - item.offsetLeft <= bar.clientWidth);
        if (first) {
          bar.style.paddingRight = Math.max(0, bar.clientWidth - (button.offsetLeft + button.offsetWidth - first.offsetLeft)) + 'px';
          bar.scrollLeft = first.offsetLeft - buttons[0].offsetLeft;
          return;
        }
      }
      bar.style.paddingRight = '';
      button?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    };
    const resize = new ResizeObserver(reveal);
    resize.observe(bar);
    reveal();
    return () => resize.disconnect();
  }, [mode]);
  useEffect(() => {
    document.documentElement.lang = en ? 'en' : 'zh-Hant';
    let city: CityMap;
    try {
      city = new CityMap({ container: container.current!, style: cityStyle(en),
        center: places[0][2], zoom: 10, minZoom: 9, maxZoom: 19, attributionControl: false,
        locale: en ? undefined : { 'NavigationControl.ZoomIn': '放大', 'NavigationControl.ZoomOut': '縮小',
          'ScaleControl.Meters': '公尺', 'ScaleControl.Kilometers': '公里' } });
    } catch {
      setError(true);
      return;
    }
    map.current = city;
    const canvas = city.getCanvas();
    canvas.setAttribute('aria-label', en ? 'Taoyuan map' : '桃園地圖');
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
    const canvas = city.getCanvas();
    const network = mode === 5 || mode === 7;
    canvas.setAttribute('aria-label', network
      ? (en ? 'Taoyuan map. Arrows pan, plus and minus zoom, Enter sets the origin at the center.'
        : '桃園地圖。方向鍵移動，加減鍵縮放，按 Enter 設定地圖中心為起點。')
      : (en ? 'Taoyuan map' : '桃園地圖'));
    const figure = mode === 3;
    const lynch = mode === 6;
    setMessage('');
    city.setPaintProperty('paper', 'background-color', figure ? '#f6faf6' : '#ecebe3');
    city.setPaintProperty('blocks', 'fill-color', figure ? '#112f2c' : '#c8c5bc');
    city.setPaintProperty('land', 'fill-color', mode === 4 ? '#96d1aa' : '#c4d8b8');
    for (const [id, show] of [['photo', mode === 1], ['streets', !figure && mode !== 1 && !lynch],
      ['blocks', mode === 0 || mode === 8 || figure], ['height', mode === 2], ['land', !figure && mode !== 1],
      ['water', !figure && mode !== 1], ['names', !figure], ['parks', mode === 4],
      ['districts', lynch], ['paths', lynch], ['edges', lynch], ['nodes', lynch],
      ['landmarks', lynch], ['network-base', false], ['depth', network]] as const) {
      city.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none');
    }
    const pitch = mode === 2 ? 52 : 0;
    if (city.getPitch() !== pitch) city.jumpTo({ pitch });
    city.setMinZoom(figure ? 13 : 9);
    if (figure && city.getZoom() < 14) city.jumpTo({ zoom: 14 });
    if (!network) return;
    const source = city.getSource('diagram') as GeoJSONSource;
    if (mode === 7) { city.setMinZoom(12); return; }
    if (city.getZoom() < 14) city.jumpTo({ zoom: 14 });
    source.setData({ type: 'FeatureCollection', features: [] });
    setVisibleBands([]);
    let origin = city.getCenter().toArray();
    const marker = document.createElement('span');
    marker.className = 'city-origin';
    const pin = new Marker({ element: marker });
    const draw = () => {
      const paths = city.querySourceFeatures('ground', { sourceLayer: 'transportation' })
        .filter(f => !['rail','motorway','ferry','aerialway'].includes(f.properties.class))
        .flatMap(f => f.geometry.type === 'LineString' ? [f.geometry.coordinates] :
          f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : []);
      const result = diagram(paths, origin, false);
      setVisibleBands([...new Set(result.lines.features.map(f => f.properties!.band))]);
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
    const keyboard = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.repeat) return;
      event.preventDefault();
      origin = city.getCenter().toArray();
      draw();
    };
    canvas.addEventListener('keydown', keyboard);
    city.on('click', select);
    city.on('moveend', draw);
    city.once('idle', draw);
    draw();
    return () => {
      canvas.removeEventListener('keydown', keyboard);
      city.off('click', select);
      city.off('moveend', draw);
      city.off('idle', draw);
      pin.remove();
    };
  }, [mode, ready, en]);
  return <main className="city-view" data-analysis={mode >= 3} data-walking={mode === 7}>
    <header>
      <h1 className="city-title">{en ? 'Taoyuan' : '桃園市'}</h1>
      <a href={'/?view=2&lens=twin&lang=' + (en ? 'en' : 'zh-Hant')}>{en ? '← Campus' : '← 校園'}</a>
      <small className="release-version">v{version}</small>
      <select disabled={!ready} aria-label={en ? 'Go to' : '前往'} defaultValue="0" onChange={event => {
        const place = places[Number(event.target.value)];
        map.current?.jumpTo({ center: place[2], zoom: place[3] });
        setLocationChange(current => current + 1);
      }}>{places.map((place, index) => <option key={place[0]} value={index}>{place[en ? 0 : 1]}</option>)}</select>
      <div ref={layerBar} className="city-layers" role="toolbar" aria-label={en ? 'Map layer' : '圖層'}
        onKeyDown={event => {
          const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
          if (!keys.includes(event.key)) return;
          event.preventDefault();
          const last = layers.length - 1;
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? last :
            (mode + (event.key === 'ArrowRight' ? 1 : last)) % layers.length;
          event.currentTarget.querySelectorAll('button')[next].focus();
          setMode(next);
        }}>
        {layers.map((label, index) => <button key={label[0]} disabled={!ready} aria-pressed={mode === index}
          tabIndex={mode === index ? 0 : -1} onFocus={event =>
            event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })}
          onClick={() => setMode(index)}>{label[en ? 0 : 1]}</button>)}
      </div>
    </header>
    <div className="city-canvas" ref={container} />
    {mode === 7 && ready && map.current && <WalkPanel key={locationChange} map={map.current} en={en} />}
    <footer>
      {mode === 8 && ready && map.current && <Motion map={map.current} en={en} city />}
      {!ready && !error && <span role="status">{en ? 'Loading map…' : '載入地圖中…'} </span>}
      {error && <span role="status">{en ? 'Some map data unavailable' : '部分地圖資料無法載入'} </span>}
      {mode === 3 && (en ? 'Building footprints · ' : '建物輪廓 · ')}
      {mode === 4 && (en ? 'Land cover · Dark green parks · ' : '地表覆蓋 · 深綠為公園 · ')}
      {mode === 6 && (en ? 'Routes · Dashed rail and highways · Transit nodes · Land use · Named landmarks · ' : '路網 · 虛線鐵道與高速公路 · 轉運節點 · 土地使用 · 地標 · ')}
      {mode === 5 && <>
        <span>{en ? 'Visible street graph · Segment steps' : '可見街道 · 路段深度'}</span>
        <span className="city-bands">{bands.map((color, index) => visibleBands.includes(index + 1) && <span key={color}>
          <i style={{ background: color }}/>{['1–3','4–6','7–12'][index]}
        </span>)}</span>
        {' '}<span role="status">{message || (en ? 'Tap a new origin' : '點選新起點')} · </span>
      </>}
      {mode === 2 && (en ? 'Estimated heights · Zoom to buildings · ' : '估計高度 · 放大查看建物 · ')}
      {mode === 1 && 'NLSC · '}
      <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a> · OpenFreeMap
    </footer>
  </main>;
}
