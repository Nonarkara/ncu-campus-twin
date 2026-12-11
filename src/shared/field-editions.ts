import editions from '../../data/field-editions.json';
import { polygonCentroid } from './campus';
import type { RepeatCell } from './vegetation';

export const fieldEditions = editions;
export type FieldEdition = typeof editions[number];
export const findFieldEdition = (id: string) => editions.find(edition => edition.id === id);

export const fieldPdfPath = (edition: FieldEdition, language: 'en' | 'zh') =>
  `/field/${edition.id}/${language === 'en' ? 'en' : 'zh-Hant'}.pdf`;

/** Check the entire archived source footprint before using its reviewed reference cell. */
export function archivedFieldReference(edition: FieldEdition, scenes: { id: string; date: string }[],
  threshold: number, cells: RepeatCell[]) {
  if (threshold !== edition.threshold || scenes.length !== edition.sceneIds.length ||
      scenes.some((scene, i) => scene.id !== edition.sceneIds[i] || scene.date !== edition.dates[i])) return null;
  const original = new Set(edition.cells.map(cell => JSON.stringify(cell)));
  if (edition.cells.length !== original.size || cells.length !== original.size || !cells.every(cell =>
    cell.geometry.coordinates.length === 1 && original.delete(JSON.stringify(cell.geometry.coordinates[0])))) return null;
  if (!edition.cells.some(cell => JSON.stringify(cell) === JSON.stringify(edition.referenceCell))) return null;
  return polygonCentroid(edition.referenceCell);
}
