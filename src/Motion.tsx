import { useEffect, useState } from 'react';
import type { Map as MapLibre } from 'maplibre-gl';
import { fetchFeed } from './shared/fetch-feed';
import { readRoadRows, LOCAL_LIVE_MAX_AGE_MS, type Flow, type Live } from './shared/live';

type Point = [number, number];
type Wind = { location: Point; speed: number; bearing: number; time: number };
const campus: Point = [121.1916, 24.9684];
const sites: Point[] = [campus, [121.27, 24.96], [121.232, 25.077], [121.287, 24.884], [121.225, 24.956]];
const interchange: Point = [121.203, 24.96];
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit' });

async function windSamples(city: boolean, signal: AbortSignal): Promise<Wind[]> {
  const points = city ? sites : [campus];
  const query = new URLSearchParams({
    latitude: points.map(p => p[1]).join(','), longitude: points.map(p => p[0]).join(','),
    current: 'wind_speed_10m,wind_direction_10m', wind_speed_unit: 'ms', timeformat: 'unixtime',
  });
  const data = await fetchFeed<unknown>('https://api.open-meteo.com/v1/forecast?' + query, signal);
  const rows = Array.isArray(data) ? data : [data];
  if (rows.length !== points.length) return [];
  return rows.flatMap((row, i) => {
    const { wind_speed_10m: speed, wind_direction_10m: bearing, time } = row?.current ?? {};
    if (row?.current_units?.wind_speed_10m !== 'm/s' || !Number.isFinite(speed) || speed < 0 ||
        !Number.isFinite(bearing) || bearing < 0 || bearing > 360 || !Number.isSafeInteger(time)) return [];
    return [{ location: points[i], speed, bearing, time: time * 1000 }];
  });
}

export function Motion({ map, en, city = false, live }: {
  map: MapLibre; en: boolean; city?: boolean; live?: Live | null;
}) {
  const [detail, setDetail] = useState(map.getZoom() >= 14);
  useEffect(() => {
    const update = () => setDetail(map.getZoom() >= 14);
    map.on('zoom', update);
    return () => { map.off('zoom', update); };
  }, [map]);
  const [wind, setWind] = useState<Wind[]>([]);
  const [traffic, setTraffic] = useState<Flow[]>([]);
  const [now, setNow] = useState(Date.now);
  const [playing, setPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [visible, setVisible] = useState(!document.hidden);
  useEffect(() => {
    const change = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', change);
    return () => document.removeEventListener('visibilitychange', change);
  }, []);
  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    const { signal } = controller;
    const refresh = () => {
      windSamples(city, signal).then(values => { if (!signal.aborted) setWind(values); }).catch(() => {});
      if (city) fetchFeed<Live>('/api/live', signal).then(data => {
        if (!signal.aborted) setTraffic(readRoadRows(data.road.data, Date.now()));
      }).catch(() => {});
    };
    refresh();
    setNow(Date.now());
    const poll = setInterval(refresh, 300000);
    const tick = setInterval(() => setNow(Date.now()), 30000);
    return () => { controller.abort(); clearInterval(poll); clearInterval(tick); };
  }, [city, visible]);

  const fresh = (time: number) => time <= Date.now() && now - time < LOCAL_LIVE_MAX_AGE_MS;
  const samples = wind.filter(w => fresh(w.time));
  const roads = (city ? traffic : live?.road.data ?? []).filter(r => fresh(Date.parse(r.at)));
  const docks = (live?.docks.data ?? []).filter(d => d.coord && fresh(Date.parse(d.at)));

  useEffect(() => {
    if (!visible) return;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:absolute;inset:0;pointer-events:none;width:100%;height:100%';
    const context = canvas.getContext('2d');
    if (!context) return;
    const ctx = context;
    map.getContainer().appendChild(canvas);
    let width = 0, height = 0;
    const offsets = new Map<Wind, Point>();
    function avoidLabels() {
      offsets.clear();
      if (city && map.getLayer('names')) {
        const positions: Point[] = [[0, 0], [0, -36], [0, 36], [-42, 0], [42, 0], [-36, -36], [36, -36], [-36, 36], [36, 36], [0, -60], [0, 60]];
        const used: Point[] = [];
        for (const w of samples) {
          const origin = map.project(w.location);
          for (const [dx, dy] of positions) {
            const x = origin.x + dx, y = origin.y + dy;
            if (x < 22 || y < 22 || x > width - 22 || y > height - 22) continue;
            if (used.some(([u, v]) => Math.hypot(u - x, v - y) < 44)) continue;
            if (map.queryRenderedFeatures([[x - 18, y - 18], [x + 18, y + 18]], { layers: ['names'] }).length) continue;
            offsets.set(w, [dx, dy]);
            used.push([x, y]);
            break;
          }
        }
      }
      draw();
    }
    function draw() {
      ctx.clearRect(0, 0, width, height);
      const seconds = playing ? performance.now() / 1000 : 0;
      ctx.lineCap = 'round';
      const diameter = city ? 40 : Math.min(width, height) * .8;
      for (const w of samples) {
        if (!w.speed || (city && !offsets.has(w))) continue;
        const p = city ? map.project(w.location) : { x: width / 2, y: height / 2 };
        // Meteorological bearings point toward the source. Project a short downwind vector.
        const angle = w.bearing * Math.PI / 180;
        const origin = map.project(w.location);
        const q = map.project([w.location[0] - .001 * Math.sin(angle) / Math.cos(w.location[1] * Math.PI / 180),
          w.location[1] - .001 * Math.cos(angle)]);
        ctx.save();
        const [dx, dy] = offsets.get(w) ?? [0, 0];
        if (dx || dy) {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + dx, p.y + dy);
          ctx.strokeStyle = '#126181';
          ctx.lineWidth = .8;
          ctx.stroke();
        }
        ctx.translate(p.x + dx, p.y + dy);
        ctx.rotate(Math.atan2(q.y - origin.y, q.x - origin.x));
        ctx.beginPath();
        const lines = city ? 3 : 9;
        for (let i = 0; i < lines; i++) {
          const y = diameter * ((i + .5) / lines - .5);
          const span = Math.sqrt(diameter ** 2 - 4 * y ** 2);
          const phase = (i * .618 + seconds * Math.min(w.speed, 20) * .055) % 1;
          const x = (phase - .5) * (span - 19);
          ctx.moveTo(x - 10, y); ctx.lineTo(x + 8, y);
          ctx.lineTo(x + 4, y - 3); ctx.moveTo(x + 8, y); ctx.lineTo(x + 4, y + 3);
        }
        ctx.strokeStyle = '#fffbe8'; ctx.lineWidth = 3.5; ctx.stroke();
        ctx.strokeStyle = '#126181'; ctx.lineWidth = 1.7; ctx.stroke();
        ctx.restore();
      }
      function gauge(point: Point, value: string, fraction: number, color: string) {
        const p = map.project(point);
        ctx.beginPath(); ctx.arc(p.x, p.y, 14, 0, Math.PI * 2);
        ctx.fillStyle = '#142023'; ctx.fill();
        ctx.beginPath(); ctx.arc(p.x, p.y, 12, -Math.PI / 2, Math.PI * (2 * fraction - .5));
        ctx.lineWidth = 2.5; ctx.strokeStyle = color; ctx.stroke();
        ctx.font = '600 11px Jost, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fffbe8'; ctx.fillText(value, p.x, p.y);
      }
      if (map.getZoom() >= 14) {
        for (const r of roads) if (r.speed !== null) gauge([r.lon, r.lat], String(r.speed), 1, '#fdbc68');
        for (const d of docks) if (d.coord && d.capacity) gauge(d.coord, String(d.bikes), d.bikes / d.capacity, '#53daba');
      }
    }
    function resize() {
      width = canvas.clientWidth; height = canvas.clientHeight;
      const scale = Math.min(2, devicePixelRatio);
      canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      draw();
    }
    resize();
    avoidLabels();
    map.on('idle', avoidLabels);
    map.on('resize', resize); map.on('move', draw);
    const frames = playing && samples.some(w => w.speed) ? setInterval(draw, 80) : undefined;
    return () => { clearInterval(frames); map.off('idle', avoidLabels); map.off('resize', resize); map.off('move', draw); canvas.remove(); };
  }, [map, playing, visible, wind, traffic, live, now, city]);

  const speeds = samples.map(w => w.speed);
  const minimum = Math.min(...speeds);
  const maximum = Math.max(...speeds);
  return <div className="motion-key" lang={en ? 'en' : 'zh-Hant'}>
    <button onClick={() => setPlaying(p => !p)}>{playing ? (en ? 'Pause wind' : '暫停風場') : (en ? 'Play wind' : '播放風場')}</button>
    <span>{en ? 'Open-Meteo · wind model' : 'Open-Meteo · 模擬風'} {samples.length ?
      <b>{minimum.toFixed(1)}{maximum > minimum && '–' + maximum.toFixed(1)} m/s · {clock.format(Math.min(...samples.map(w => w.time)))} TPE</b>
      : (en ? 'unavailable' : '暫無資料')}</span>
    {city && <button onClick={() => map.jumpTo({ center: interchange, zoom: 15 })}>{en ? 'Zhongli IC' : '中壢交流道'}</button>}
    {detail && roads.some(r => r.speed !== null) && <span>{en ? 'MOTC · km/h' : '交通部 · 公里/時'} · {clock.format(Math.min(...roads.map(r => Date.parse(r.at))))} TPE</span>}
    {detail && docks.length > 0 && <span>YouBike · {en ? 'bikes' : '可借車輛'} · {clock.format(Math.min(...docks.map(d => Date.parse(d.at))))} TPE</span>}
  </div>;
}
