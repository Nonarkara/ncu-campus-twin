import { useEffect, useRef, useState, type ReactNode } from 'react';
import { campusLinkUrl, type CampusLink, type LinkLanguage } from './shared/campus-links';
import type { Entry } from './shared/directory';
import { polygonCentroid } from './shared/campus';
import { fieldPdfPath, type FieldEdition } from './shared/field-editions';
import type { VegetationView, vegetationPilot } from './TwinLens';

type L = LinkLanguage;
type FieldArea = NonNullable<ReturnType<typeof vegetationPilot>>;

export function CopyCampusLink({ link, l }: { link: CampusLink; l: L }) {
  const [status, setStatus] = useState<'copied' | 'manual' | null>(null);
  const manual = useRef<HTMLInputElement>(null);
  const url = campusLinkUrl(link, l).href;
  useEffect(() => { manual.current?.select(); }, [status]);
  return <>
    <button className="inline-jump" onClick={async () => {
      try {
        await navigator.clipboard.writeText(url);
        setStatus('copied');
      } catch {
        setStatus('manual');
      }
    }}>{l === 'en' ? 'Copy link' : '複製連結'}</button>
    {status === 'manual' && <input ref={manual} className="share-url" aria-label={l === 'en' ? 'Share link' : '分享連結'}
      value={url} readOnly autoFocus onFocus={event => event.currentTarget.select()} />}
    <span className="meta" role="status" lang={l === 'en' ? 'en' : 'zh-Hant'}>{status === 'copied' && (l === 'en' ? 'Link copied' : '已複製連結')}</span>
  </>;
}

export function DestinationDetails({ link, entry, mapAvailable, onMap, onClose, dock, l }: {
  link: CampusLink; entry: Entry; mapAvailable: boolean; onMap: (trigger: HTMLButtonElement) => void; onClose: () => void;
  dock: { bikes: number; free: number; time: string } | null; l: L;
}) {
  const en = l === 'en';
  const building = link.id === 'international-affairs'
    ? (en ? 'Teaching and Research Building (TR), first floor' : '教學研究大樓一樓')
    : (en ? 'Main Library' : entry.building);
  return <section className="shared-detail" lang={en ? 'en' : 'zh-Hant'} tabIndex={-1} aria-labelledby="destination-title">
    <h1 id="destination-title">{en ? entry.en : entry.zh}</h1>
    <p lang={en ? 'zh-Hant' : 'en'}>{en ? entry.zh : entry.en}</p>
    <p>{building}</p>
    <p>{en ? 'National Central University · 300 Zhongda Road, Zhongli' : '國立中央大學・中壢區中大路 300 號'}</p>
    <div className="shared-actions">
      {mapAvailable && <button className="inline-jump" onClick={event => onMap(event.currentTarget)}>
        {en ? 'Show building on map' : '在地圖上顯示建物'} ›
      </button>}
      <a href={entry.url}>{en ? 'Official page' : '官方網頁'}</a>
      <CopyCampusLink key={l} link={link} l={l} />
      <button className="inline-jump" onClick={onClose}>{en ? 'Close destination' : '關閉目的地'}</button>
    </div>
    {link.id === 'library' && <p className="meta library-dock">
      <a href="https://admission.ncu.edu.tw/p/412-1024-2400.php">{en ? 'Library YouBike station' : '中央大學圖書館 YouBike 站'}</a>
      {dock && (en ? ` · ${dock.bikes} bikes · ${dock.free} spaces · YouBike ${dock.time} TPE`
        : `・${dock.bikes} 輛可借・${dock.free} 格可還・YouBike ${dock.time}（臺灣時間）`)}
    </p>}
  </section>;
}

/** A north-up sketch of the selected source grid, used on screen and in print. */
function FieldSketch({ area, l, selected, onSelect }: {
  area: FieldArea; l: L; selected: number | null; onSelect: (index: number) => void;
}) {
  const sketch = useRef<HTMLCanvasElement>(null);
  const cellPaths = useRef<Path2D[]>([]);
  useEffect(() => {
    const canvas = sketch.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const rings = area.cells.map(cell => cell.geometry.coordinates[0]);
    const points = rings.flat();
    const west = Math.min(...points.map(point => point[0]));
    const north = Math.max(...points.map(point => point[1]));
    const east = Math.max(...points.map(point => point[0]));
    const south = Math.min(...points.map(point => point[1]));
    const longitudeScale = Math.cos(north * Math.PI / 180);
    const scale = Math.min(184 / ((east - west) * longitudeScale), 132 / (north - south));
    const draw = (activeCell: number | null) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#fbf6e8';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#213236';
      ctx.font = '20px sans-serif';
      ctx.fillText('N ↑', 193, 25);
      ctx.fillStyle = '#914331';
      ctx.strokeStyle = '#fbf6e8';
      ctx.lineWidth = 1;
      cellPaths.current = rings.map((ring, index) => {
        const path = new Path2D();
        ring.forEach(([lon, lat], i) => {
          const x = 16 + (lon - west) * longitudeScale * scale;
          const y = 14 + (north - lat) * scale;
          if (i === 0) path.moveTo(x, y);
          else path.lineTo(x, y);
        });
        path.closePath();
        ctx.fillStyle = index === activeCell ? '#213236' : '#914331';
        ctx.fill(path);
        ctx.stroke(path);
        return path;
      });
      const [lon, lat] = area.coord;
      ctx.beginPath();
      ctx.arc(16 + (lon - west) * longitudeScale * scale, 14 + (north - lat) * scale, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#213236';
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();
    };
    const beforePrint = () => draw(null);
    const afterPrint = () => draw(selected);
    draw(selected);
    window.addEventListener('beforeprint', beforePrint);
    window.addEventListener('afterprint', afterPrint);
    return () => {
      window.removeEventListener('beforeprint', beforePrint);
      window.removeEventListener('afterprint', afterPrint);
    };
  }, [area, selected]);
  return <canvas className="field-sketch" ref={sketch} width={244} height={158} role="img"
    onClick={event => {
      const canvas = event.currentTarget;
      const context = canvas.getContext('2d');
      const rect = canvas.getBoundingClientRect();
      if (!context || !rect.width || !rect.height) return;
      const x = (event.clientX - rect.left) * canvas.width / rect.width;
      const y = (event.clientY - rect.top) * canvas.height / rect.height;
      const index = cellPaths.current.findIndex(path => context.isPointInPath(path, x, y));
      if (index >= 0) onSelect(index);
    }}
    aria-label={l === 'en' ? 'North-up diagram of the selected cells, 20 metres per cell' : '現勘網格示意圖，上方為北，每格 20 公尺'} />;
}

function FieldDownload({ edition, l }: { edition: FieldEdition; l: L }) {
  return <a href={fieldPdfPath(edition, l)} download={`NCU-${edition.id}-${l === 'en' ? 'en' : 'zh-Hant'}.pdf`}>
    {l === 'en' ? 'Download PDF' : '下載 PDF'}
  </a>;
}

export function ArchivedFieldDetails({ edition, l }: { edition: FieldEdition; l: L }) {
  const en = l === 'en';
  return <section className="shared-detail archived-field" lang={en ? 'en' : 'zh-Hant'} aria-labelledby="archived-field-title">
    <h1 id="archived-field-title">{en ? 'Archived vegetation field check' : '植被現勘存檔'}</h1>
    <p>{en ? 'Comparison scenes' : '比較影像'} {edition.dates[1]} / {edition.dates[0]}</p>
    <p className="meta">{en ? 'The PDF records this edition. Twin shows the current campus map.' : 'PDF 保留此版本。孿生地圖顯示目前的校園資料。'}</p>
    <div className="shared-actions"><FieldDownload edition={edition} l={l} /></div>
  </section>;
}

export function FieldDetails({ area, view, onMap, onClose, l, children }: {
  area: FieldArea;
  view: VegetationView;
  children: ReactNode;
  onClose: () => void;
  onMap: (trigger: HTMLButtonElement) => void; l: L;
}) {
  const en = l === 'en';
  const [latest, earlier, baseline] = area.scenes;
  const [selected, setSelected] = useState<number | null>(null);
  const selectedCell = selected === null ? null : area.cells[selected];
  const referenceRing = area.edition && JSON.stringify(area.edition.referenceCell);
  const referenceIndex = area.cells.findIndex(cell => {
    const ring = cell.geometry.coordinates[0];
    return referenceRing ? JSON.stringify(ring) === referenceRing
      : polygonCentroid(ring).every((value, axis) => value === area.coord[axis]);
  });
  const comparisons = [
    { date: earlier.date, delta: selectedCell?.properties.r, visible: view !== 'latest' },
    { date: latest.date, delta: selectedCell?.properties.d, visible: view !== 'earlier' },
  ];
  const formatDelta = (value: number | null | undefined) => value != null && Number.isFinite(value)
    ? `${value > 0 ? '+' : ''}${value.toFixed(3)}` : (en ? 'Unavailable' : '無資料');

  return <section className="shared-detail field-detail" lang={en ? "en" : "zh-Hant"} tabIndex={-1} aria-labelledby="field-title">
    <h1 id="field-title">{en ? 'Vegetation field check' : '植被現勘'}</h1>
    <p>{en ? `${area.cellCount} cells · ~${(area.cellCount * 0.04).toFixed(2)} ha of sampled grid`
      : `${area.cellCount} 個網格・取樣範圍約 ${(area.cellCount * 0.04).toFixed(2)} 公頃`}</p>
    <button className="inline-jump field-show-map" onClick={event => onMap(event.currentTarget)}>{en ? 'Show map' : '顯示地圖'} ›</button>
    <figure className="field-figure">
      <FieldSketch area={area} l={l} selected={selected} onSelect={setSelected} />
      <figcaption className="meta">
        {en ? 'ESA Sentinel‑2 L2A · observed · 20 m grid' : 'ESA Sentinel‑2 L2A・觀測・20 公尺網格'}
        <br />{en ? 'Reference scene' : '基準影像'}{' '}
        <a href={baseline.sourceUrl}>{baseline.date}</a>{' · '}
        {en ? 'Comparison scenes' : '比較影像'}{' '}
        <a href={earlier.sourceUrl}>{earlier.date}</a>{' / '}
        <a href={latest.sourceUrl}>{latest.date}</a>
        <br />{en ? 'Dot = reference cell centre' : '圓點＝參考網格中心'}
        <span className="field-map-legend"><br />{en ? 'Pale cells = other changes. Blank = no comparison.' : '淺色網格＝其他變化。空白＝無可比資料。'}</span>
        <br />{en ? 'NDVI fell by at least' : '兩次比較的 NDVI 降幅皆達'}{' '}{area.threshold}{en ? ' in each comparison.' : '。'}
      </figcaption>
    </figure>
    {referenceIndex >= 0 && <div className="field-cell-reading">
      <div className="field-cell-actions">
        <button className="inline-jump" onClick={() => setSelected(referenceIndex)}>
          {en ? 'Inspect marked cell' : '查看標記網格'}
        </button>
        {selected === null
          ? <span className="meta">{en ? 'Or select a cell on the diagram.' : '也可在圖上選取網格。'}</span>
          : <div className="field-cell-step" role="group" aria-label={en ? 'Browse field cells' : '瀏覽現勘網格'}>
            <button className="inline-jump" aria-label={en ? 'Previous cell' : '上一格'} disabled={selected === 0}
              onClick={() => setSelected(selected - 1)}>←</button>
            <button className="inline-jump" aria-label={en ? 'Next cell' : '下一格'} disabled={selected === area.cells.length - 1}
              onClick={() => setSelected(selected + 1)}>→</button>
          </div>}
      </div>
      {children}
      <div role="status" aria-live="polite">
        {selectedCell && <>
          <p className="meta">{selected === referenceIndex
            ? (en ? 'Marked cell' : '標記網格') : (en ? 'Selected cell' : '選取網格')}
            {' · '}{baseline.date}{' · NDVI '}{selectedCell.properties.p.toFixed(3)}</p>
          <dl className="field-cell-deltas">
            {comparisons.filter(comparison => comparison.visible).map(comparison => (
              <div key={comparison.date}>
                <dt><time dateTime={comparison.date}>{comparison.date}</time></dt>
                <dd>{en ? 'NDVI change' : 'NDVI 變化'}{' '}{formatDelta(comparison.delta)}</dd>
              </div>
            ))}
          </dl>
        </>}
      </div>
    </div>}
    {referenceIndex < 0 && children}
    <p>{en ? 'What is visible here on the ground? Record the date, vegetation, and any visible disturbance.' : '現地看得到什麼？請記錄日期、植被及可見的擾動。'}</p>
    <p className="meta">
      {en ? 'National Central University · reference cell centre' : '國立中央大學・參考網格中心'}
      {' · '}{area.coord[1].toFixed(5)}°N, {area.coord[0].toFixed(5)}°E (WGS84)
    </p>
    <p className="meta">{en ? 'Candidate for site inspection · Field observation pending' : '現勘候選區・待現地查證'}</p>
    <p className="meta field-print-source">
      <a href={campusLinkUrl({ kind: 'field', id: area.id }, l, 'https://ncu.nonarkara.org').href}>
        {en ? 'Open this field edition' : '開啟此現勘版本'} · {area.id}
      </a>
    </p>
    <div className="shared-actions">
      <CopyCampusLink key={l} link={{ kind: 'field', id: area.id }} l={l} />
      {area.edition && <FieldDownload edition={area.edition} l={l} />}
      <button className="inline-jump" onClick={() => window.print()}>{en ? 'Print field card' : '列印現勘卡'}</button>
      <button className="inline-jump" onClick={onClose}>{en ? 'Close field card' : '關閉現勘卡'}</button>
    </div>
  </section>;
}
