import type { LocationData, WeatherData } from '../types';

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

async function fetchWithTimeout(url: string, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
      },
    });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function reverseGeocode(
  latitude: number,
  longitude: number
): Promise<Partial<LocationData> | null> {
  if (!navigator.onLine) return null;
  try {
    const url = `${NOMINATIM_BASE}/reverse?format=jsonv2&lat=${encodeURIComponent(
      latitude
    )}&lon=${encodeURIComponent(longitude)}&addressdetails=1`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return null;
    const data = await res.json();
    const addr = data.address || {};
    const city =
      addr.city ||
      addr.town ||
      addr.village ||
      addr.suburb ||
      addr.municipality ||
      addr.county ||
      '';
    const state = addr.state || addr.region || '';
    const country = addr.country || '';
    const landmark =
      data.name ||
      addr.neighbourhood ||
      addr.suburb ||
      addr.road ||
      city ||
      'Selected Location';
    const locationTitle = [city || landmark, state, country].filter(Boolean).join(', ');
    return {
      locationName: locationTitle || landmark,
      fullAddress: data.display_name || locationTitle,
      city: city || landmark,
      state,
      country,
    };
  } catch {
    return null;
  }
}

export async function searchPlaces(query: string): Promise<SearchPlaceResult[]> {
  if (!query.trim() || !navigator.onLine) return [];
  try {
    const url = `${NOMINATIM_BASE}/search?format=jsonv2&q=${encodeURIComponent(
      query.trim()
    )}&addressdetails=1&limit=6`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const items = await res.json();
    if (!Array.isArray(items)) return [];
    return items.map((item: Record<string, unknown>) => {
      const addr = (item.address as Record<string, string>) || {};
      const city =
        addr.city ||
        addr.town ||
        addr.village ||
        addr.suburb ||
        addr.county ||
        '';
      const state = addr.state || '';
      const country = addr.country || '';
      const name = String(item.name || city || item.display_name || 'Location');
      return {
        placeId: String(item.place_id || Math.random()),
        displayName: String(item.display_name || name),
        locationName: [name, state, country].filter(Boolean).join(', '),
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

export async function fetchCurrentWeather(
  latitude: number,
  longitude: number
): Promise<WeatherData | null> {
  if (!navigator.onLine) return null;
  try {
    const url = `${WEATHER_BASE}?latitude=${encodeURIComponent(
      latitude
    )}&longitude=${encodeURIComponent(longitude)}&current_weather=true`;
    const res = await fetchWithTimeout(url, 6000);
    if (!res.ok) return null;
    const data = await res.json();
    const cw = data.current_weather;
    if (!cw || typeof cw.temperature !== 'number') return null;
    return {
      temperatureC: Math.round(cw.temperature),
      condition: WMO_CODES[cw.weathercode as number] || 'Weather Live',
      windKmh: typeof cw.windspeed === 'number' ? Math.round(cw.windspeed) : undefined,
      fetchedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}
