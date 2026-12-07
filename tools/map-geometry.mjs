// Shared by the rendered checker and the browser release gates.
export function inspectMapGeometry({ requireReady = false, requireShare = false } = {}) {
  const viewport = { width: document.documentElement.clientWidth, height: innerHeight };
  const surface = document.querySelector('#map, [data-map], .leaflet-container, .maplibregl-map');
  const canvas = surface?.querySelector('canvas');
  const tile = surface?.querySelector('img.leaflet-tile-loaded');
  const graphics = canvas ?? (tile?.complete && tile.naturalWidth ? surface : null);
  const rect = graphics?.getBoundingClientRect();
  const ready = !!rect?.width && !!rect.height && graphics.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
    !surface.matches('.map-loading') && !surface.querySelector('.map-message') &&
    (!requireReady || surface.dataset.mapReady === 'true');
  const findings = [];
  if (!ready) {
    findings.push({
      pattern: 'MP-01', severity: 'S1', selector: '#map',
      evidence: { mapPresent: !!surface, graphicsPresent: !!graphics, ready: false },
      fix: 'Measure the ready map and keep loading and fallback states distinct.',
    });
    return { ready, share: 0, findings };
  }

  const visibleWidth = Math.max(0, Math.min(rect.right, viewport.width) - Math.max(rect.left, 0));
  const visibleHeight = Math.max(0, Math.min(rect.bottom, viewport.height) - Math.max(rect.top, 0));
  const share = visibleWidth * visibleHeight / (viewport.width * viewport.height);
  // MapLibre may round the canvas height down by one CSS pixel.
  if (requireShare && share + 1 / viewport.height < 0.60) {
    findings.push({
      pattern: 'MP-01', severity: 'S1', selector: '#map canvas',
      evidence: { firstScreenPct: +(100 * share).toFixed(2), visibleWidth, visibleHeight },
      fix: 'Give the ready map 60% of the operating viewport.',
    });
  }

  for (const [first, second] of [
    ['.mapctl', '.legend'],
    ['.maplibregl-ctrl-scale', '.maplibregl-ctrl-attrib'],
  ]) {
    const a = surface.querySelector(first)?.getBoundingClientRect();
    const b = surface.querySelector(second)?.getBoundingClientRect();
    if (!a || !b) continue;
    const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (width > 0.5 && height > 0.5) {
      findings.push({
        pattern: 'MP-03', severity: 'S1', selector: `${first} × ${second}`,
        evidence: { overlapWidth: +width.toFixed(2), overlapHeight: +height.toFixed(2) },
        fix: 'Reserve separate space for the controls and attribution.',
      });
    }
  }
  return { ready, share, findings };
}
