import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, Loader2, MapPin, Search, WifiOff, X } from 'lucide-react';
import type { LocationData } from '../types';
import {
  formatCoordinates,
  isValidLatitude,
  isValidLongitude,
} from '../utils/coordinates';
import {
  fetchCurrentWeather,
  reverseGeocode,
  searchPlaces,
  type SearchPlaceResult,
} from '../utils/geocoding';

interface MapPickerModalProps {
  initialLocation: LocationData;
  onSelect: (location: LocationData) => void;
  onClose: () => void;
}

const TILE_URL =
  import.meta.env.VITE_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

export const MapPickerModal: React.FC<MapPickerModalProps> = ({
  initialLocation,
  onSelect,
  onClose,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);

  const hasInitialCoords =
    initialLocation.latitude !== null &&
    initialLocation.longitude !== null &&
    isValidLatitude(initialLocation.latitude) &&
    isValidLongitude(initialLocation.longitude);
  // Centre the map on India when no position exists, but never pre-fill or save a guessed coordinate.
  const defaultLat = hasInitialCoords ? initialLocation.latitude as number : 20.5937;
  const defaultLng = hasInitialCoords ? initialLocation.longitude as number : 78.9629;

  const [latInput, setLatInput] = useState(hasInitialCoords ? defaultLat.toFixed(6) : '');
  const [lngInput, setLngInput] = useState(hasInitialCoords ? defaultLng.toFixed(6) : '');
  const [locationName, setLocationName] = useState(initialLocation.locationName || '');
  const [fullAddress, setFullAddress] = useState(initialLocation.fullAddress || '');
  const [city, setCity] = useState(initialLocation.city || '');
  const [country, setCountry] = useState(initialLocation.country || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [results, setResults] = useState<SearchPlaceResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const updateMapPin = (lat: number, lng: number, pan = true) => {
    if (!mapInstanceRef.current || !markerRef.current) return;
    markerRef.current.setLatLng([lat, lng]);
    if (pan) {
      mapInstanceRef.current.setView([lat, lng], Math.max(mapInstanceRef.current.getZoom(), 14));
    }
  };

  const handleResolveCoords = async (lat: number, lng: number) => {
    setLatInput(lat.toFixed(6));
    setLngInput(lng.toFixed(6));
    if (!navigator.onLine) {
      if (!locationName) setLocationName(`Custom (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
      return;
    }
    setResolving(true);
    const geo = await reverseGeocode(lat, lng);
    setResolving(false);
    if (geo) {
      setLocationName(geo.locationName || '');
      setFullAddress(geo.fullAddress || '');
      setCity(geo.city || '');
      setCountry(geo.country || '');
    }
  };

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [defaultLat, defaultLng],
      zoom: 14,
      zoomControl: true,
    });

    L.tileLayer(TILE_URL, {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.circleMarker([defaultLat, defaultLng], {
      radius: 10,
      color: '#ffffff',
      weight: 3,
      fillColor: '#ef4444',
      fillOpacity: 1,
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      marker.setLatLng([lat, lng]);
      handleResolveCoords(lat, lng);
    });

    mapInstanceRef.current = map;
    markerRef.current = marker;
    // Leaflet may initialise before the flex modal finishes laying out.
    const resizeTimer = window.setTimeout(() => map.invalidateSize({ pan: false }), 180);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
    };
  }, []);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    const found = await searchPlaces(searchQuery);
    setResults(found);
    setSearching(false);
  };

  const handlePickResult = (item: SearchPlaceResult) => {
    setLatInput(item.latitude.toFixed(6));
    setLngInput(item.longitude.toFixed(6));
    setLocationName(item.locationName);
    setFullAddress(item.displayName);
    setCity(item.city);
    setCountry(item.country);
    setResults([]);
    updateMapPin(item.latitude, item.longitude, true);
  };

  const handleConfirm = async () => {
    const lat = Number(latInput);
    const lng = Number(lngInput);
    if (!isValidLatitude(lat) || !isValidLongitude(lng)) return;

    const weather = navigator.onLine ? await fetchCurrentWeather(lat, lng) : null;
    onSelect({
      latitude: lat,
      longitude: lng,
      locationName: locationName.trim() || `Custom (${lat.toFixed(4)}°, ${lng.toFixed(4)}°)`,
      fullAddress: fullAddress.trim() || `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
      city: city.trim(),
      country: country.trim(),
      source: 'custom-manual',
      weather,
    });
    onClose();
  };

  const parsedLat = Number(latInput);
  const parsedLng = Number(lngInput);
  const validCoords =
    latInput.trim() !== '' &&
    lngInput.trim() !== '' &&
    isValidLatitude(parsedLat) &&
    isValidLongitude(parsedLng);
  const dmsPreview = validCoords
    ? formatCoordinates(parsedLat, parsedLng, 'dms').combined
    : 'Enter valid coordinates (-90..90, -180..180)';

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-surface-950/95 backdrop-blur-sm">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <div className="flex items-center gap-2">
          <MapPin className="h-5 w-5 text-sky-400" />
          <h2 className="text-base font-semibold text-white">Select Custom Location</h2>
        </div>
        <button
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          aria-label="Close map picker"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Search bar */}
      <div className="border-b border-slate-800 bg-surface-900 px-4 py-2.5">
        {!online ? (
          <div className="flex items-center gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>Offline mode: Map tiles & search unavailable. Enter Latitude & Longitude manually below.</span>
          </div>
        ) : (
          <form onSubmit={handleSearch} className="relative flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search address, city, or landmark..."
                className="w-full rounded-lg border border-slate-700 bg-surface-950 py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="rounded-lg bg-sky-500 px-3.5 py-2 text-sm font-medium text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Search'}
            </button>
          </form>
        )}

        {results.length > 0 && (
          <div className="mt-2 max-h-44 overflow-y-auto rounded-lg border border-slate-700 bg-surface-950 divide-y divide-slate-800">
            {results.map((item) => (
              <button
                key={item.placeId}
                type="button"
                onClick={() => handlePickResult(item)}
                className="flex w-full items-start gap-2.5 px-3 py-2 text-left text-xs hover:bg-slate-800"
              >
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
                <div>
                  <div className="font-medium text-white">{item.locationName}</div>
                  <div className="line-clamp-1 text-slate-400">{item.displayName}</div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Interactive Map */}
      <div className="relative flex-1 bg-surface-900">
        <div ref={mapContainerRef} className="h-full w-full z-0" />
        <div className="pointer-events-none absolute left-3 top-3 z-[400] rounded-md bg-surface-950/85 px-2.5 py-1 text-[11px] font-medium text-slate-200 backdrop-blur">
          Tap anywhere on the map to drop pin
        </div>
      </div>

      {/* Coordinate & Address Form */}
      <div className="border-t border-slate-800 bg-surface-900 p-4 space-y-3">
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">Latitude</label>
            <input
              type="number"
              step="any"
              value={latInput}
              onChange={(e) => {
                setLatInput(e.target.value);
                const lat = Number(e.target.value);
                if (isValidLatitude(lat) && isValidLongitude(parsedLng)) {
                  updateMapPin(lat, parsedLng, true);
                }
              }}
              className="w-full rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">Longitude</label>
            <input
              type="number"
              step="any"
              value={lngInput}
              onChange={(e) => {
                setLngInput(e.target.value);
                const lng = Number(e.target.value);
                if (isValidLatitude(parsedLat) && isValidLongitude(lng)) {
                  updateMapPin(parsedLat, lng, true);
                }
              }}
              className="w-full rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span className="font-mono">{dmsPreview}</span>
          {resolving && (
            <span className="flex items-center gap-1 text-sky-400">
              <Loader2 className="h-3 w-3 animate-spin" /> Resolving address…
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            type="text"
            value={locationName}
            onChange={(e) => setLocationName(e.target.value)}
            placeholder="Location title (e.g. Salt Lake, Kolkata)"
            className="rounded-lg border border-slate-700 bg-surface-950 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
          />
          <input
            type="text"
            value={fullAddress}
            onChange={(e) => setFullAddress(e.target.value)}
            placeholder="Full street address"
            className="rounded-lg border border-slate-700 bg-surface-950 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => validCoords && handleResolveCoords(parsedLat, parsedLng)}
            disabled={!validCoords || !online || resolving}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-surface-850 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40"
          >
            <Crosshair className="h-3.5 w-3.5" /> Lookup Address
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!validCoords}
            className="flex-1 rounded-lg bg-sky-500 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-40"
          >
            Apply Custom Location
          </button>
        </div>
      </div>
      <footer className="shrink-0 border-t border-slate-800/80 bg-surface-950 px-3 py-1.5 text-center text-[10px] font-semibold tracking-[0.12em] text-slate-500">
        DEVELOPED BY MR. SUDIPTA DAS
      </footer>
    </div>
  );
};
