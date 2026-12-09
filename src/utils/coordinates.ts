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

// Pure offline Open Location Code (Plus Code) encoder (short 6+ character local code)
const OLC_ALPHABET = '23456789CFGHJMPQRVWX';

export function encodeShortPlusCode(lat: number, lng: number): string {
  if (!isValidLatitude(lat) || !isValidLongitude(lng)) return '';
  let latVal = Math.min(Math.max(lat, -90), 89.999999) + 90;
  let lngVal = ((lng + 180) % 360 + 360) % 360;

  let code = '';
  let placeVal = 20;
  for (let i = 0; i < 5; i += 1) {
    const latDigit = Math.floor(latVal / placeVal);
    const lngDigit = Math.floor(lngVal / placeVal);
    latVal -= latDigit * placeVal;
    lngVal -= lngDigit * placeVal;
    code += OLC_ALPHABET[latDigit % 20] + OLC_ALPHABET[lngDigit % 20];
    if (i === 3) code += '+';
    placeVal /= 20;
  }
  // Return local short code (e.g. "PH95+F7")
  return code.slice(4);
}

const COUNTRY_NAME_TO_ISO: Record<string, string> = {
  india: 'IN',
  'united states': 'US',
  usa: 'US',
  'united kingdom': 'GB',
  uk: 'GB',
  canada: 'CA',
  australia: 'AU',
  germany: 'DE',
  france: 'FR',
  japan: 'JP',
  bangladesh: 'BD',
  nepal: 'NP',
  pakistan: 'PK',
  'sri lanka': 'LK',
  singapore: 'SG',
  'united arab emirates': 'AE',
  uae: 'AE',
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
