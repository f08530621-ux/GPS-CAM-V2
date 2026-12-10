import type { LocationData, WeatherData } from '../types';
import {
  decodeFullPlusCode,
  extractPlusCodeFromQuery,
  parseRawCoordinatesQuery,
  recoverShortPlusCode,
} from './coordinates';

const ARCGIS_SEARCH =
  'https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates';
const ARCGIS_REVERSE =
  'https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/reverseGeocode';
const OPEN_METEO_GEO = 'https://geocoding-api.open-meteo.com/v1/search';
const BIGDATACLOUD_REVERSE = 'https://api.bigdatacloud.net/data/reverse-geocode-client';
const NOMINATIM_BASE =
  import.meta.env.VITE_NOMINATIM_BASE_URL || 'https://nominatim.openstreetmap.org';
const WEATHER_BASE =
  import.meta.env.VITE_WEATHER_API_URL || 'https://api.open-meteo.com/v1/forecast';

export interface SearchPlaceResult {
  placeId: string;
  displayName: string;
  locationName: string;
  city: string;
  state: string;
  country: string;
  latitude: number;
  longitude: number;
}

const WMO_CODES: Record<number, string> = {
  0: 'Clear Sky',
  1: 'Mainly Clear',
  2: 'Partly Cloudy',
  3: 'Overcast',
  45: 'Foggy',
  48: 'Rime Fog',
  51: 'Light Drizzle',
  53: 'Drizzle',
  55: 'Dense Drizzle',
  61: 'Light Rain',
  63: 'Rain',
  65: 'Heavy Rain',
  71: 'Light Snow',
  73: 'Snow',
  75: 'Heavy Snow',
  80: 'Rain Showers',
  81: 'Heavy Showers',
  95: 'Thunderstorm',
};

const ISO3_TO_COUNTRY_NAME: Record<string, string> = {
  IND: 'India',
  USA: 'United States',
  GBR: 'United Kingdom',
  CAN: 'Canada',
  AUS: 'Australia',
  BGD: 'Bangladesh',
  NPL: 'Nepal',
  PAK: 'Pakistan',
  LKA: 'Sri Lanka',
  SGP: 'Singapore',
  ARE: 'United Arab Emirates',
  DEU: 'Germany',
  FRA: 'France',
  JPN: 'Japan',
};

async function fetchWithTimeout(url: string, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
  } finally {
    window.clearTimeout(timer);
  }
}

// ============================================================================
// Reverse Geocoding Cascade (ArcGIS -> BigDataCloud -> Nominatim)
// ============================================================================
async function reverseGeocodeArcGIS(
  latitude: number,
  longitude: number
): Promise<Partial<LocationData> | null> {
  try {
    const url = `${ARCGIS_REVERSE}?location=${encodeURIComponent(
      `${longitude},${latitude}`
    )}&f=json&langCode=en`;
    const res = await fetchWithTimeout(url, 6000);
    if (!res.ok) return null;
    const data = await res.json();
    const addr = data?.address;
    if (!addr) return null;

    const city = addr.City || addr.Subregion || addr.Neighborhood || addr.District || '';
    const state = addr.Region || '';
    const rawCountry = addr.CntryName || addr.CountryCode || '';
    const country = ISO3_TO_COUNTRY_NAME[rawCountry.toUpperCase()] || rawCountry;
    const title = [city || addr.ShortLabel || addr.PlaceName, state, country]
      .filter((v, i, a) => Boolean(v) && a.indexOf(v) === i)
      .join(', ');
    const full =
      addr.LongLabel ||
      [addr.Address, addr.Neighborhood, city, state, addr.Postal, country]
        .filter((v, i, a) => Boolean(v) && a.indexOf(v) === i)
        .join(', ');

    if (!title && !full) return null;
    return {
      locationName: title || full,
      fullAddress: full || title,
      city: city || addr.ShortLabel || '',
      state,
      country,
    };
  } catch {
    return null;
  }
}

async function reverseGeocodeBigDataCloud(
  latitude: number,
  longitude: number
): Promise<Partial<LocationData> | null> {
  try {
    const url = `${BIGDATACLOUD_REVERSE}?latitude=${encodeURIComponent(
      latitude
    )}&longitude=${encodeURIComponent(longitude)}&localityLanguage=en`;
    const res = await fetchWithTimeout(url, 6000);
    if (!res.ok) return null;
    const data = await res.json();
    const city = data.city || data.locality || '';
    const state = data.principalSubdivision || '';
    const country = data.countryName || '';
    const parts = [data.locality, city, state, data.postcode, country].filter(
      (v, i, a) => Boolean(v) && a.indexOf(v) === i
    );
    const title = [city || data.locality, state, country]
      .filter((v, i, a) => Boolean(v) && a.indexOf(v) === i)
      .join(', ');
    if (!title) return null;
    return {
      locationName: title,
      fullAddress: parts.join(', ') || title,
      city: city || data.locality || '',
      state,
      country,
    };
  } catch {
    return null;
  }
}

export async function reverseGeocode(
  latitude: number,
  longitude: number
): Promise<Partial<LocationData> | null> {
  if (!navigator.onLine) return null;

  const arcgis = await reverseGeocodeArcGIS(latitude, longitude);
  if (arcgis) return arcgis;

  const bdc = await reverseGeocodeBigDataCloud(latitude, longitude);
  if (bdc) return bdc;

  try {
    const url = `${NOMINATIM_BASE}/reverse?format=jsonv2&lat=${encodeURIComponent(
      latitude
    )}&lon=${encodeURIComponent(longitude)}&addressdetails=1`;
    const res = await fetchWithTimeout(url, 5000);
    if (!res.ok) return null;
    const data = await res.json();
    const addr = data.address || {};
    const city =
      addr.city || addr.town || addr.village || addr.suburb || addr.county || '';
    const state = addr.state || addr.region || '';
    const country = addr.country || '';
    const title = [city || data.name, state, country].filter(Boolean).join(', ');
    return {
      locationName: title || data.display_name || 'Selected Location',
      fullAddress: data.display_name || title,
      city,
      state,
      country,
    };
  } catch {
    return null;
  }
}

// ============================================================================
// Place, Address, Plus Code & Coordinate Search Engine
// ============================================================================
async function searchArcGIS(query: string): Promise<SearchPlaceResult[]> {
  try {
    const url = `${ARCGIS_SEARCH}?SingleLine=${encodeURIComponent(
      query.trim()
    )}&f=json&maxLocations=6&outFields=Match_addr,LongLabel,City,Region,Country,CntryName`;
    const res = await fetchWithTimeout(url, 7000);
    if (!res.ok) return [];
    const data = await res.json();
    const candidates = Array.isArray(data?.candidates) ? data.candidates : [];
    return candidates
      .filter((c: Record<string, unknown>) => c.location)
      .map((c: Record<string, unknown>, idx: number) => {
        const loc = c.location as { x: number; y: number };
        const attrs = (c.attributes as Record<string, string>) || {};
        const rawCountry = attrs.CntryName || attrs.Country || '';
        const country = ISO3_TO_COUNTRY_NAME[rawCountry.toUpperCase()] || rawCountry;
        const city = attrs.City || '';
        const state = attrs.Region || '';
        const address = String(attrs.LongLabel || c.address || attrs.Match_addr || query);
        const title =
          [city, state, country].filter(Boolean).join(', ') ||
          String(c.address || address);
        return {
          placeId: `arcgis_${idx}_${loc.y.toFixed(5)}_${loc.x.toFixed(5)}`,
          displayName: address,
          locationName: title,
          city: city || String(c.address || '').split(',')[0] || '',
          state,
          country,
          latitude: Number(loc.y),
          longitude: Number(loc.x),
        };
      });
  } catch {
    return [];
  }
}

async function searchOpenMeteo(query: string): Promise<SearchPlaceResult[]> {
  try {
    const url = `${OPEN_METEO_GEO}?name=${encodeURIComponent(
      query.trim()
    )}&count=6&language=en&format=json`;
    const res = await fetchWithTimeout(url, 6000);
    if (!res.ok) return [];
    const data = await res.json();
    const results = Array.isArray(data?.results) ? data.results : [];
    return results.map((item: Record<string, unknown>) => {
      const name = String(item.name || query);
      const state = String(item.admin1 || '');
      const country = String(item.country || '');
      const title = [name, state, country].filter(Boolean).join(', ');
      return {
        placeId: `om_${item.id || Math.random()}`,
        displayName: [name, item.admin2, state, country].filter(Boolean).join(', '),
        locationName: title,
        city: name,
        state,
        country,
        latitude: Number(item.latitude),
        longitude: Number(item.longitude),
      };
    });
  } catch {
    return [];
  }
}

async function searchNominatim(query: string): Promise<SearchPlaceResult[]> {
  try {
    const url = `${NOMINATIM_BASE}/search?format=jsonv2&q=${encodeURIComponent(
      query.trim()
    )}&addressdetails=1&limit=5`;
    const res = await fetchWithTimeout(url, 5000);
    if (!res.ok) return [];
    const items = await res.json();
    if (!Array.isArray(items)) return [];
    return items.map((item: Record<string, unknown>) => {
      const addr = (item.address as Record<string, string>) || {};
      const city = addr.city || addr.town || addr.village || addr.suburb || addr.county || '';
      const state = addr.state || '';
      const country = addr.country || '';
      const name = String(item.name || city || item.display_name || 'Location');
      return {
        placeId: `nom_${item.place_id || Math.random()}`,
        displayName: String(item.display_name || name),
        locationName: [city || name, state, country].filter(Boolean).join(', '),
        city: city || name,
        state,
        country,
        latitude: Number(item.lat),
        longitude: Number(item.lon),
      };
    });
  } catch {
    return [];
  }
}

async function searchPlaceByName(query: string): Promise<SearchPlaceResult[]> {
  // Primary: ArcGIS World Geocode (fast, CORS-open for https://localhost, supports Indian villages/streets/PINs)
  const arcgis = await searchArcGIS(query);
  if (arcgis.length > 0) return arcgis;

  // Fallback 1: Open-Meteo Geocoding
  const om = await searchOpenMeteo(query);
  if (om.length > 0) return om;

  // Fallback 2: Nominatim
  return searchNominatim(query);
}

export async function searchPlaces(
  query: string,
  refLat?: number | null,
  refLng?: number | null
): Promise<SearchPlaceResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  // 1. Direct Raw Coordinates (e.g. "21.718152, 87.558412") — works offline too!
  const rawCoords = parseRawCoordinatesQuery(trimmed);
  if (rawCoords) {
    const geo = navigator.onLine
      ? await reverseGeocode(rawCoords.latitude, rawCoords.longitude)
      : null;
    return [
      {
        placeId: `coords_${rawCoords.latitude}_${rawCoords.longitude}`,
        displayName:
          geo?.fullAddress ||
          `Coordinates: ${rawCoords.latitude.toFixed(6)}, ${rawCoords.longitude.toFixed(6)}`,
        locationName:
          geo?.locationName ||
          `Location (${rawCoords.latitude.toFixed(4)}°, ${rawCoords.longitude.toFixed(4)}°)`,
        city: geo?.city || '',
        state: geo?.state || '',
        country: geo?.country || '',
        latitude: rawCoords.latitude,
        longitude: rawCoords.longitude,
      },
    ];
  }

  // 2. Google Maps Plus Code (Full e.g. "7MJCH9F7+8H" OR Short + City e.g. "PH95+F73, Shikarbar, West Bengal")
  const plusParsed = extractPlusCodeFromQuery(trimmed);
  if (plusParsed) {
    let decoded: { latitude: number; longitude: number } | null = null;

    if (plusParsed.isFull) {
      decoded = decodeFullPlusCode(plusParsed.code);
    } else {
      let rLat = typeof refLat === 'number' ? refLat : 22.5726;
      let rLng = typeof refLng === 'number' ? refLng : 88.3639;
      if (plusParsed.locality && navigator.onLine) {
        const refMatches = await searchPlaceByName(plusParsed.locality);
        if (refMatches.length > 0) {
          rLat = refMatches[0].latitude;
          rLng = refMatches[0].longitude;
        }
      }
      decoded = recoverShortPlusCode(plusParsed.code, rLat, rLng);
    }

    if (decoded) {
      const geo = navigator.onLine
        ? await reverseGeocode(decoded.latitude, decoded.longitude)
        : null;
      return [
        {
          placeId: `pluscode_${plusParsed.code}_${decoded.latitude.toFixed(5)}`,
          displayName: geo?.fullAddress
            ? `${plusParsed.code}, ${geo.fullAddress}`
            : plusParsed.locality
            ? `${plusParsed.code}, ${plusParsed.locality}`
            : `Plus Code ${plusParsed.code}`,
          locationName:
            geo?.locationName || plusParsed.locality || `Plus Code ${plusParsed.code}`,
          city: geo?.city || '',
          state: geo?.state || '',
          country: geo?.country || '',
          latitude: decoded.latitude,
          longitude: decoded.longitude,
        },
      ];
    }
  }

  // 3. Online Place / Address / Village / PIN Code search
  if (!navigator.onLine) return [];
  return searchPlaceByName(trimmed);
}

export async function fetchCurrentWeather(
  latitude: number,
  longitude: number
): Promise<WeatherData | null> {
  if (!navigator.onLine) return null;
  try {
    const url = `${WEATHER_BASE}?latitude=${encodeURIComponent(
      latitude
    )}&longitude=${encodeURIComponent(longitude)}&current_weather=true`;
    const res = await fetchWithTimeout(url, 5000);
    if (!res.ok) return null;
    const data = await res.json();
    const cw = data.current_weather;
    if (!cw || typeof cw.temperature !== 'number') return null;
    return {
      temperatureC: Math.round(cw.temperature),
      condition: WMO_CODES[cw.weathercode as number] || 'Live Weather',
      windKmh: typeof cw.windspeed === 'number' ? Math.round(cw.windspeed) : undefined,
      fetchedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}
