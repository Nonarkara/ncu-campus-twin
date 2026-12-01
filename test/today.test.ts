import { describe, it, expect } from 'vitest';
import { buildToday, currentBulletinItems, RULES, TODAY_MAX_AGE_MS, type Feed, type Forecast, type Air } from '../src/shared/today';
import { routes, scheduledRows, serviceDay, taipei, upcoming, type Row } from '../src/shared/transit';

const hours = (date: string) => Array.from({ length: 48 }, (_, i) => {
  const d = new Date(Date.parse(date + 'T00:00:00Z') + i * 3600e3); return d.toISOString().slice(0, 16); });
function fc(over: Partial<Forecast> = {}): Feed<Forecast> {
  const time = hours('2026-11-23'); const z = (v: number) => time.map(() => v);
  return { meta: { source: 't', tier: 'forecast', asOf: '2026-11-23T09:00:00+08:00' }, data: { time, precip: z(0), prob: z(0), temp: z(22), gust: z(5), uv: z(2), ...over } };
}
const air = (pm25: number): Feed<Air> => ({ meta: { source: 'a', tier: 'live', asOf: 'x' }, data: { pm25, n: 5, observedAt: 'x' } });
const MON_0900_TPE = new Date('2026-11-23T01:00:00Z');

describe('Today engine', () => {
  it('Taipei clock is UTC+8', () => expect(taipei(MON_0900_TPE)).toMatchObject({ date: '2026-11-23', hm: '09:00', weekend: false }));

  it('calm day → no exceptions, honest blank', () => {
    const t = buildToday(MON_0900_TPE, fc(), air(10));
    expect(t.items).toHaveLength(0);
    expect(t.steady.length).toBeGreaterThan(0);
  });

  it('heavy rain at the CWA threshold becomes an act item', () => {
    const f = fc(); f.data!.precip[13] = RULES.heavyRainHour.mm; // 12:00
    const t = buildToday(MON_0900_TPE, f, air(10));
    expect(t.items[0]).toMatchObject({ id: 'rain-heavy', level: 'act', by: '12:00' });
  });

  it('assigns interval-end irradiation, rain and gusts to the hour when they start', () => {
    const f = fc();
    f.data!.ghi = f.data!.time.map((_, i) => i * 10);
    f.data!.precip[9] = 45;
    f.data!.precip[10] = 2;
    f.data!.gust[10] = 10;
    f.data!.temp[9] = 30;
    const bulletin = buildToday(MON_0900_TPE, f, air(10));
    expect(bulletin.hourly[0]).toMatchObject({ hm: '09:00', ghi: 100, precip: 2, gust: 10, temp: 30 });
    expect(bulletin.hourly[23]).toMatchObject({ hm: '08:00', ghi: 330 });
    expect(bulletin.items).toEqual([]);
  });

  it('detects an intense hour in the second half of the forecast across midnight', () => {
    const f = fc(); f.data!.precip[26] = RULES.heavyRainHour.mm;
    expect(buildToday(MON_0900_TPE, f, air(10)).items).toContainEqual(expect.objectContaining({
      id: 'rain-heavy', by: '01:00', rule: RULES.heavyRainHour.src,
    }));
  });

  it('applies the 24-hour rain rule without an hourly deadline when both thresholds are crossed', () => {
    const f = fc(); f.data!.precip.fill(4, 10, 30); f.data!.precip[10] = RULES.heavyRainHour.mm;
    const bulletin = buildToday(MON_0900_TPE, f, air(10));
    expect(bulletin.items).toContainEqual(expect.objectContaining({
      id: 'rain-heavy', rule: RULES.heavyRainDay.src, by: null, validUntil: undefined,
    }));
  });

  it('omits an incomplete chart and total while retaining a known rain alert', () => {
    const f = fc(); f.data!.precip[10] = null; f.data!.temp[25] = null; f.data!.precip[26] = 40;
    const t = buildToday(MON_0900_TPE, f, air(10));
    expect(t.hourly).toEqual([]);
    expect(t.forecastMeta).toMatchObject({ tier: 'unavailable', asOf: null });
    expect(t.steady.map(s => s.id)).not.toContain('weather');
    expect(t.items.find(i => i.id === 'rain-heavy')?.detail[0]).toBe('40 mm/h at 01:00');
  });

  it('omits invalid air readings while accepting a real zero', () => {
    for (const invalid of [NaN, Infinity, -1]) {
      expect(buildToday(MON_0900_TPE, fc(), air(invalid)).steady.map(s => s.id)).not.toContain('air');
    }
    expect(buildToday(MON_0900_TPE, fc(), air(0)).steady.find(s => s.id === 'air')?.value[0]).toContain('0 µg/m³');
  });

  it('keeps measured and modeled PM2.5 as concentrations without issuing AQI-based decisions', () => {
    const modeled: Feed<Air> = {
      meta: { source: 'CAMS', tier: 'modeled', asOf: '2026-11-23T09:00:00+08:00' },
      data: { pm25: 90, n: 0, observedAt: '2026-11-23T09:00:00+08:00' },
    };
    for (const input of [air(90), modeled]) {
      const today = buildToday(MON_0900_TPE, fc(), input);
      expect(today.items).toEqual([]);
      expect(today.steady.find(s => s.id === 'air')).toMatchObject({
        label: ['Campus PM2.5', '校園 PM2.5'], meta: input.meta,
        value: expect.arrayContaining([expect.stringContaining('90 µg/m³')]),
      });
    }
  });

  it('expires a retained bulletin while a new same-source bulletin can still have decisions', () => {
    const forecast = fc(); forecast.data!.gust[13] = 24;
    const now = MON_0900_TPE.getTime();
    const bulletin = buildToday(MON_0900_TPE, forecast, air(10));
    expect(currentBulletinItems(bulletin, now + TODAY_MAX_AGE_MS - 1).map(i => i.id)).toEqual(['gust']);
    expect(currentBulletinItems(bulletin, now + TODAY_MAX_AGE_MS)).toEqual([]);
    expect(currentBulletinItems(bulletin, now - 1)).toEqual([]);
    const updated = new Date(now + TODAY_MAX_AGE_MS);
    expect(currentBulletinItems(buildToday(updated, forecast, air(10)), updated.getTime()).map(i => i.id)).toEqual(['gust']);
  });

  it('uses absolute Taiwan time for event expiry across midnight', () => {
    const forecast = fc();
    forecast.data!.gust[24] = 24;
    forecast.data!.uv[26] = 9;
    forecast.meta.asOf = '2026-11-23T23:00:00+08:00';
    const before = new Date('2026-11-23T23:56:00+08:00');
    const after = new Date('2026-11-24T00:01:00+08:00');
    const bulletin = buildToday(before, forecast, air(10));
    expect(currentBulletinItems(bulletin, before.getTime()).map(i => i.id)).toEqual(['gust', 'uv']);
    expect(currentBulletinItems(bulletin, after.getTime()).map(i => i.id)).toEqual(['uv']);
    expect(bulletin.items[0].validUntil).toBe('2026-11-23T16:00:00.000Z');
  });

  it('rejects invalid, unavailable or expired forecast timestamps and legacy AQI actions', () => {
    const forecast = fc(); forecast.data!.gust[13] = 24;
    const bulletin = buildToday(MON_0900_TPE, forecast, air(10));
    const item = bulletin.items[0];
    for (const meta of [
      { ...item.meta, asOf: 'not a timestamp' },
      { ...item.meta, asOf: '2026-11-23T07:45:00+08:00' },
      { ...item.meta, asOf: '2026-11-23T09:00:01+08:00' },
      { ...item.meta, tier: 'unavailable' as const },
    ]) {
      expect(currentBulletinItems({ ...bulletin, items: [{ ...item, meta }] }, MON_0900_TPE.getTime())).toEqual([]);
    }
    expect(currentBulletinItems({ ...bulletin, items: [{ ...item, id: 'pm25' }] }, MON_0900_TPE.getTime())).toEqual([]);
  });

  it('missing feeds never invent numbers', () => {
    const t = buildToday(MON_0900_TPE, { data: null, meta: { source: 's', tier: 'unavailable', asOf: null } },
      { data: null, meta: { source: 'a', tier: 'unavailable', asOf: null } });
    expect(t.steady.map(s => s.id)).not.toContain('weather');
    expect(t.steady.map(s => s.id)).not.toContain('air');
  });

  it('honesty envelope: every rendered value carries source and tier', () => {
    const f = fc(); f.data!.gust[11] = 20; f.data!.temp[13] = 37;
    const t = buildToday(MON_0900_TPE, f, air(50));
    for (const x of [...t.items, ...t.steady]) { expect(x.meta.source).toBeTruthy(); expect(x.meta.tier).toBeTruthy(); }
    expect(t.items.every(i => i.rule && i.owner)).toBe(true);
  });

  it('uses the published break pattern on campus break weekdays', () => {
    const rows: Row[] = [['132', '07:00', '07:20', 'wkday'], ['133', '07:40', '08:00', 'brk'], ['133', '07:45', '08:05', 'term'], ['132', '19:40', '20:00', 'wkend']];
    expect(scheduledRows(rows, 'term').map(r => r[2])).toEqual(['07:20', '08:05']);
    expect(scheduledRows(rows, 'break').map(r => r[2])).toEqual(['07:20', '08:00']);
    expect(scheduledRows(rows, 'weekend').map(r => r[2])).toEqual(['08:00', '20:00']);
  });

  it.each([
    ['2026-11-22T16:00:00Z', 'term'],
    ['2026-12-25T01:00:00Z', 'unverified'],
    ['2026-12-28T01:00:00Z', 'break'],
    ['2027-02-14T16:00:00Z', 'term'],
    ['2027-06-07T01:00:00Z', 'break'],
    ['2027-08-02T01:00:00Z', 'unverified'],
  ])('classifies Taipei service at %s as %s', (instant, day) => {
    expect(serviceDay(taipei(new Date(instant)))).toBe(day);
  });

  it('withholds departure claims on unverified days in Today', () => {
    const t = buildToday(new Date('2026-12-25T01:00:00Z'), fc(), air(10));
    expect(t.steady.find(row => row.id === 'taipei')).toMatchObject({
      value: ['Check operator timetable', '請查客運班表'], meta: { tier: 'unavailable' },
    });
  });

  it('uses the NCU departure column and stops counting after the last trip', () => {
    const { rows, col } = routes.toHSR;
    expect(upcoming(rows, col, '17:59', 'term').at(-1)?.[col]).toBe('18:00');
    expect(upcoming(rows, col, '18:01', 'term')).toEqual([]);
  });
});
