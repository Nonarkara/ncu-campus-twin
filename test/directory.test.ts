import { expect, it } from 'vitest';
import { isDirectory } from '../src/shared/directory';
import cooked from '../public/data/directory.json';

const meta = cooked.meta;
const entry = { zh: '圖書館', url: 'https://www.lib.ncu.edu.tw/' };
const fixture = (row: unknown) => ({ meta, categories: [{ key: 'facility', entries: [row] }] });

it('accepts the complete shipped directory and legacy entries with absent optional fields', () => {
  expect(isDirectory(cooked)).toBe(true);
  expect(isDirectory(fixture(entry))).toBe(true);
  expect(isDirectory({ meta, categories: [] })).toBe(true);
});

it('rejects the wrong-shaped snapshot and malformed nested directory rows', () => {
  for (const value of [
    { error: 'Maintenance' }, { meta, categories: [{ key: 'facility' }] },
    { meta, categories: [{ key: 'facility', entries: [null] }] },
    fixture({ ...entry, zh: { name: 'Library' } }),
    fixture({ ...entry, capacity: { value: '25', unit: 'seats', source: entry.url } }),
    fixture({ ...entry, tels: [{ label: '123' }] }),
  ]) {
    expect(isDirectory(value)).toBe(false);
  }
});

it('keeps the browser link contract and rejects unsupported link and map targets', () => {
  expect(isDirectory(fixture({ ...entry, osm: 'way/1', tels: [{ label: 'Office', href: 'tel:+88634267127;ext=12' }] }))).toBe(true);
  expect(isDirectory(fixture({ ...entry, url: 'data:text/html,invalid' }))).toBe(false);
  expect(isDirectory(fixture({ ...entry, osm: 'Library' }))).toBe(false);
  expect(isDirectory(fixture({ ...entry, tels: [{ label: 'Office', href: entry.url }] }))).toBe(false);
});
