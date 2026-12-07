export interface Entry {
  zh?: string | null;
  en?: string | null;
  url: string;
  phone?: string | null;
  building?: string | null;
  osm?: string | null;
  note?: string | null;
  capacity?: { value: number; unit: string; source: string; stale?: string | null } | null;
  tels?: { label: string; href: string }[];
}

export interface Directory {
  meta: { source: string; asOf: string };
  categories: { key: string; entries: Entry[] }[];
}

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const optionalText = (value: unknown) => value == null || typeof value === 'string';

function webUrl(value: unknown): boolean {
  if (!text(value)) return false;
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password;
  } catch {
    return false;
  }
}

function validEntry(value: unknown): value is Entry {
  if (!object(value) || !(text(value.zh) || text(value.en)) || !webUrl(value.url)) return false;
  if (![value.zh, value.en, value.phone, value.building, value.note].every(optionalText)) return false;
  if (value.osm != null && (typeof value.osm !== 'string' || !/^(way|relation)\/[1-9]\d*$/.test(value.osm))) return false;
  const capacity = value.capacity;
  if (capacity != null && (!object(capacity) || typeof capacity.value !== 'number' ||
    !Number.isFinite(capacity.value) || capacity.value < 0 || !text(capacity.unit) ||
    !webUrl(capacity.source) || !optionalText(capacity.stale))) return false;
  return value.tels === undefined || (Array.isArray(value.tels) && value.tels.every(tel =>
    object(tel) && text(tel.label) && typeof tel.href === 'string' && /^tel:\+?\d[\d().-]*(?:(?:;ext=|,)\d+)?$/i.test(tel.href),
  ));
}

/** Treat a malformed directory as unavailable rather than rendering a partial snapshot as complete. */
export function isDirectory(value: unknown): value is Directory {
  if (!object(value) || !object(value.meta) || !text(value.meta.source) || !text(value.meta.asOf) ||
    !Number.isFinite(Date.parse(value.meta.asOf)) || !Array.isArray(value.categories)) return false;
  return value.categories.every(category => object(category) && text(category.key) &&
    Array.isArray(category.entries) && category.entries.every(validEntry));
}

/** Assign keys from record identity before filtering, including repeated source URLs. */
export function directoryEntries(category: Directory['categories'][number]) {
  const occurrences = new Map<string, number>();
  return category.entries.map(entry => {
    const identity = JSON.stringify([category.key, entry.url, entry.zh ?? '', entry.en ?? '', entry.building ?? '', entry.osm ?? '', entry.phone ?? '']);
    const occurrence = occurrences.get(identity) ?? 0;
    occurrences.set(identity, occurrence + 1);
    return { key: `${identity}:${occurrence}`, entry };
  });
}
