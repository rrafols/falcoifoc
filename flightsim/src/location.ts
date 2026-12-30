export interface Location {
  lat: number;
  lon: number;
  /** m above sea level, and degrees clockwise from north; missing if the text doesn't say. */
  alt?: number;
  heading?: number;
}

const NUMBER = '(-?\\d+(?:\\.\\d+)?)';

/**
 * A place written by a person or copied from somewhere: what key L copies, `41.21, 1.66` with or without altitude and heading,
 * `41.21°N 1.66°E`, `41°12'38"N 1°39'29"E`, or a Google Maps address. Null if it isn't one.
 */
export function readLocation(text: string): Location | null {
  const of = (lat?: string | number, lon?: string | number, alt?: string, heading?: string): Location | null => {
    const at: Location = { lat: Number(lat), lon: Number(lon) };
    if (!(Math.abs(at.lat) <= 90 && Math.abs(at.lon) <= 180)) return null;
    if (alt !== undefined) at.alt = Number(alt);
    if (heading !== undefined) at.heading = ((Number(heading) % 360) + 360) % 360;
    return at;
  };
  const field = (name: string) => new RegExp(`\\b${name}["']?\\s*:\\s*${NUMBER}`).exec(text)?.[1];
  if (field('lat') && field('lon')) return of(field('lat'), field('lon'), field('alt'), field('heading'));
  // Google Maps: the place that was chosen rather than the middle of the map.
  if (/^\s*https?:/.test(text)) {
    const url = text.replace(/%2C/gi, ',').replace(/%20|\+/g, '');
    const m = new RegExp(`!3d${NUMBER}!4d${NUMBER}`).exec(url) ?? new RegExp(`[@=/]${NUMBER},${NUMBER}`).exec(url);
    return m && of(m[1], m[2]);
  }
  const m = [...text.matchAll(/(\d+(?:\.\d+)?)\s*°\s*(?:(\d+(?:\.\d+)?)\s*['′’]\s*)?(?:(\d+(?:\.\d+)?)\s*(?:["″”]|''))?\s*([NSEWO])/gi)];
  if (m.length === 2) {
    const [lat, lon] = m.map(([, d, min = '0', s = '0', side]) => (Number(d) + Number(min) / 60 + Number(s) / 3600) * (/[SWO]/i.test(side) ? -1 : 1));
    return of(lat, lon);
  }
  // With decimal commas: 41,21 1,66.
  if (/^\s*-?\d+,\d+\s*[;\s]\s*-?\d+,\d+\s*$/.test(text)) text = text.replace(/,/g, '.');
  const plain = new RegExp(`^\\s*\\(?${NUMBER}[\\s,;]+${NUMBER}(?:[\\s,;]+${NUMBER})?(?:[\\s,;]+${NUMBER})?\\)?\\s*$`).exec(text);
  return plain && of(plain[1], plain[2], plain[3], plain[4]);
}
