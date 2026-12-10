export function isValidLatitude(lat: number): boolean {
  return Number.isFinite(lat) && lat >= -90 && lat <= 90;
}

export function isValidLongitude(lng: number): boolean {
  return Number.isFinite(lng) && lng >= -180 && lng <= 180;
}

export function decimalToDMS(value: number, isLat: boolean): string {
  const abs = Math.abs(value);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = ((minFloat - min) * 60).toFixed(1);
  const dir = isLat ? (value >= 0 ? 'N' : 'S') : value >= 0 ? 'E' : 'W';
  return `${deg}°${String(min).padStart(2, '0')}'${sec}"${dir}`;
}

export function formatCoordinates(
  lat: number | null,
  lng: number | null,
  format: 'decimal' | 'dms' = 'decimal'
): { latText: string; lngText: string; combined: string } {
  if (lat === null || lng === null || !isValidLatitude(lat) || !isValidLongitude(lng)) {
    return {
      latText: 'Lat --',
      lngText: 'Long --',
      combined: 'Coordinates unavailable',
    };
  }
  if (format === 'dms') {
    const latDms = decimalToDMS(lat, true);
    const lngDms = decimalToDMS(lng, false);
    return {
      latText: `Lat ${latDms}`,
      lngText: `Long ${lngDms}`,
      combined: `${latDms}, ${lngDms}`,
    };
  }
  const latStr = `${lat.toFixed(6)}°`;
  const lngStr = `${lng.toFixed(6)}°`;
  return {
    latText: `Lat ${latStr}`,
    lngText: `Long ${lngStr}`,
    combined: `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
  };
}

// ============================================================================
// Open Location Code (Google Maps Plus Code) — Pure Offline Encoder & Decoder
// ============================================================================
const OLC_ALPHABET = '23456789CFGHJMPQRVWX';
const PAIR_RESOLUTIONS = [20.0, 1.0, 0.05, 0.0025, 0.000125];

export function encodeFullPlusCode(lat: number, lng: number): string {
  if (!isValidLatitude(lat) || !isValidLongitude(lng)) return '';
  let latVal = Math.min(Math.max(lat, -90), 89.999999) + 90;
  let lngVal = ((lng + 180) % 360 + 360) % 360;

  let code = '';
  for (let i = 0; i < 5; i += 1) {
    const res = PAIR_RESOLUTIONS[i];
    const latDigit = Math.floor(latVal / res);
    const lngDigit = Math.floor(lngVal / res);
    latVal -= latDigit * res;
    lngVal -= lngDigit * res;
    code += OLC_ALPHABET[latDigit % 20] + OLC_ALPHABET[lngDigit % 20];
    if (i === 3) code += '+';
  }
  return code;
}

export function encodeShortPlusCode(lat: number, lng: number): string {
  const full = encodeFullPlusCode(lat, lng);
  return full ? full.slice(4) : '';
}

export function decodeFullPlusCode(rawCode: string): { latitude: number; longitude: number } | null {
  const cleaned = rawCode.trim().toUpperCase().replace(/\s+/g, '');
  const plusIdx = cleaned.indexOf('+');
  if (plusIdx !== 8) return null;

  const noPlus = cleaned.replace('+', '').replace(/0/g, '');
  let lat = 0;
  let lng = 0;
  let latPrec = 20;
  let lngPrec = 20;

  // Pair section (first 10 characters = 5 pairs)
  const pairLen = Math.min(noPlus.length, 10);
  for (let i = 0; i < pairLen; i += 2) {
    const latChar = OLC_ALPHABET.indexOf(noPlus[i]);
    const lngChar = i + 1 < pairLen ? OLC_ALPHABET.indexOf(noPlus[i + 1]) : 0;
    if (latChar < 0 || lngChar < 0) return null;
    const res = PAIR_RESOLUTIONS[i / 2];
    lat += latChar * res;
    lng += lngChar * res;
    latPrec = res;
    lngPrec = res;
  }

  // Optional grid refinement characters (beyond 10th char, e.g. 11th char in "PH95+F73")
  for (let i = 10; i < noPlus.length; i += 1) {
    const digit = OLC_ALPHABET.indexOf(noPlus[i]);
    if (digit < 0) return null;
    const row = Math.floor(digit / 4);
    const col = digit % 4;
    latPrec /= 5;
    lngPrec /= 4;
    lat += row * latPrec;
    lng += col * lngPrec;
  }

  const centerLat = lat + latPrec / 2 - 90;
  const centerLng = lng + lngPrec / 2 - 180;
  if (!isValidLatitude(centerLat) || !isValidLongitude(centerLng)) return null;
  return { latitude: centerLat, longitude: centerLng };
}

export function recoverShortPlusCode(
  shortCode: string,
  refLat: number,
  refLng: number
): { latitude: number; longitude: number; fullCode: string } | null {
  const cleaned = shortCode.trim().toUpperCase();
  const plusIdx = cleaned.indexOf('+');
  if (plusIdx < 2 || plusIdx > 8 || plusIdx % 2 !== 0) return null;

  if (plusIdx === 8) {
    const dec = decodeFullPlusCode(cleaned);
    return dec ? { ...dec, fullCode: cleaned } : null;
  }

  const paddingLen = 8 - plusIdx;
  const refFull = encodeFullPlusCode(refLat, refLng);
  if (!refFull) return null;

  const candidate = refFull.slice(0, paddingLen) + cleaned;
  const decoded = decodeFullPlusCode(candidate);
  if (!decoded) return null;

  const resolution = Math.pow(20, 2 - paddingLen / 2);
  const halfRes = resolution / 2;

  let lat = decoded.latitude;
  let lng = decoded.longitude;

  if (refLat + halfRes < lat && lat - resolution >= -90) {
    lat -= resolution;
  } else if (refLat - halfRes > lat && lat + resolution <= 90) {
    lat += resolution;
  }

  if (refLng + halfRes < lng) {
    lng -= resolution;
  } else if (refLng - halfRes > lng) {
    lng += resolution;
  }

  return {
    latitude: lat,
    longitude: lng,
    fullCode: encodeFullPlusCode(lat, lng),
  };
}

export interface ParsedPlusCodeQuery {
  code: string;
  isFull: boolean;
  locality: string;
}

export function extractPlusCodeFromQuery(query: string): ParsedPlusCodeQuery | null {
  const trimmed = query.trim();
  // Match full (e.g. 7MJCH9F7+8H) or short (e.g. PH95+F73, H9F7+8H) Plus Codes
  const match = trimmed.match(
    /(^|[\s,])([23456789CFGHJMPQRVWX]{2,8}\+[23456789CFGHJMPQRVWX]{2,3})(?=$|[\s,])/i
  );
  if (!match) return null;
  const code = match[2].toUpperCase();
  const plusIdx = code.indexOf('+');
  if (plusIdx % 2 !== 0) return null;

  const locality = trimmed
    .replace(match[0], ' ')
    .replace(/^[\s,]+|[\s,]+$/g, '')
    .trim();

  return {
    code,
    isFull: plusIdx === 8,
    locality,
  };
}

export function parseRawCoordinatesQuery(
  query: string
): { latitude: number; longitude: number } | null {
  const trimmed = query.trim();
  const match = trimmed.match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (isValidLatitude(lat) && isValidLongitude(lng)) {
    return { latitude: lat, longitude: lng };
  }
  return null;
}

const COUNTRY_NAME_TO_ISO: Record<string, string> = {
  india: 'IN',
  ind: 'IN',
  'united states': 'US',
  usa: 'US',
  'united kingdom': 'GB',
  uk: 'GB',
  gbr: 'GB',
  canada: 'CA',
  can: 'CA',
  australia: 'AU',
  aus: 'AU',
  germany: 'DE',
  deu: 'DE',
  france: 'FR',
  fra: 'FR',
  japan: 'JP',
  jpn: 'JP',
  bangladesh: 'BD',
  bgd: 'BD',
  nepal: 'NP',
  npl: 'NP',
  pakistan: 'PK',
  pak: 'PK',
  'sri lanka': 'LK',
  lka: 'LK',
  singapore: 'SG',
  sgp: 'SG',
  'united arab emirates': 'AE',
  uae: 'AE',
  are: 'AE',
  italy: 'IT',
  spain: 'ES',
  brazil: 'BR',
};

export function countryToFlagEmoji(country?: string, countryCode?: string): string {
  const iso =
    (countryCode && countryCode.length === 2 ? countryCode.toUpperCase() : '') ||
    (country ? COUNTRY_NAME_TO_ISO[country.trim().toLowerCase()] || '' : '');
  if (!iso || iso.length !== 2) return '';
  const codePoints = [...iso].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65);
  return String.fromCodePoint(...codePoints);
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
