import { useCallback, useEffect, useRef, useState } from 'react';
import type { LocationData } from '../types';
import { fetchCurrentWeather, reverseGeocode } from '../utils/geocoding';

export type GpsPermissionState = 'prompt' | 'granted' | 'denied' | 'unavailable';

export function useGeolocation(enableWeather: boolean) {
  const [location, setLocation] = useState<LocationData>({
    latitude: null,
    longitude: null,
    accuracy: null,
    altitude: null,
    locationName: 'Locating GPS…',
    fullAddress: 'Waiting for device GPS signal',
    city: '',
    country: '',
    source: 'none',
    weather: null,
  });
  const [permission, setPermission] = useState<GpsPermissionState>('prompt');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastGeocodeCoords = useRef<{ lat: number; lng: number } | null>(null);

  const enrichCoords = useCallback(
    async (lat: number, lng: number, accuracy: number | null, altitude: number | null) => {
      // Avoid hammering Nominatim if moved < 25m
      const prev = lastGeocodeCoords.current;
      const movedSignificantly =
        !prev || Math.abs(prev.lat - lat) > 0.00025 || Math.abs(prev.lng - lng) > 0.00025;

      setLocation((curr) => ({
        ...curr,
        latitude: lat,
        longitude: lng,
        accuracy,
        altitude,
        source: 'live-gps',
        locationName:
          curr.source === 'live-gps' && !movedSignificantly
            ? curr.locationName
            : navigator.onLine
            ? 'Resolving address…'
            : `GPS ${lat.toFixed(4)}°, ${lng.toFixed(4)}°`,
        fullAddress:
          curr.source === 'live-gps' && !movedSignificantly
            ? curr.fullAddress
            : navigator.onLine
            ? 'Fetching street address…'
            : 'Offline — Live GPS Coordinates Active',
      }));

      if (!movedSignificantly || !navigator.onLine) return;
      lastGeocodeCoords.current = { lat, lng };

      const [geo, weather] = await Promise.all([
        reverseGeocode(lat, lng),
        enableWeather ? fetchCurrentWeather(lat, lng) : Promise.resolve(null),
      ]);

      setLocation((curr) => ({
        ...curr,
        latitude: lat,
        longitude: lng,
        accuracy,
        altitude,
        source: 'live-gps',
        locationName: geo?.locationName || `GPS ${lat.toFixed(4)}°, ${lng.toFixed(4)}°`,
        fullAddress: geo?.fullAddress || `Lat ${lat.toFixed(6)}, Long ${lng.toFixed(6)}`,
        city: geo?.city || '',
        state: geo?.state || '',
        country: geo?.country || '',
        weather: weather ?? curr.weather,
      }));
    },
    [enableWeather]
  );

  const requestLocation = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setPermission('unavailable');
      setError('Geolocation is not supported by this browser.');
      return;
    }
    setLoading(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPermission('granted');
        setLoading(false);
        enrichCoords(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.accuracy,
          pos.coords.altitude
        );
      },
      (err) => {
        setLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setPermission('denied');
          setError('Location permission denied. Enable GPS permission or use Custom Camera.');
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setError('GPS signal unavailable. Move outdoors or enter coordinates manually.');
        } else {
          setError('GPS request timed out. Tap Refresh GPS to retry.');
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 }
    );
  }, [enrichCoords]);

  useEffect(() => {
    if (!('geolocation' in navigator)) {
      setPermission('unavailable');
      return;
    }
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setPermission('granted');
        setError(null);
        enrichCoords(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.accuracy,
          pos.coords.altitude
        );
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setPermission('denied');
          setError('Location permission denied.');
        }
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [enrichCoords]);

  return { location, permission, loading, error, requestLocation };
}
