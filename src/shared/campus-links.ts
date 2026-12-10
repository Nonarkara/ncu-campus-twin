import type { Entry } from './directory';

export type CampusLink = { kind: 'destination' | 'field'; id: string };
export type LinkLanguage = 'en' | 'zh';

export const DESTINATIONS = [
  { id: 'library', zh: '圖書館', footprint: 'way/202806573' },
  { id: 'international-affairs', zh: '國際事務處', footprint: 'way/996613836' },
] as const;

export const destinationFor = (entry: Entry) =>
  DESTINATIONS.find(destination => destination.zh === entry.zh && destination.footprint === entry.osm);

export function readCampusLink(search: string): CampusLink | null {
  const params = new URLSearchParams(search);
  if (params.has('place')) return { kind: 'destination', id: params.get('place') ?? '' };
  if (params.has('field')) return { kind: 'field', id: params.get('field') ?? '' };
  return null;
}

export function campusLinkUrl(link: CampusLink | null, language: LinkLanguage, origin = location.origin) {
  const url = new URL('/', origin);
  if (link) {
    url.searchParams.set(link.kind === 'destination' ? 'place' : 'field', link.id);
    url.searchParams.set('lang', language === 'zh' ? 'zh-Hant' : 'en');
  }
  return url;
}
