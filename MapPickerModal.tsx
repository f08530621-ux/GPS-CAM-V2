import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, Loader2, MapPin, Navigation, Search, WifiOff, X } from 'lucide-react';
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
const SATELLITE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

const RED_PIN_ICON = L.divIcon({
  className: 'geostamp-map-pin',
  html: `<div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;transform:translate(-50%,-100%);">
    <svg width="28" height="28" viewBox="0 0 24 24" fill="#ef4444" stroke="#ffffff" stroke-width="2">
      <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/>
      <circle cx="12" cy="9" r="2.8" fill="#450a0a" stroke="none"/>
    </svg>
  </div>`,
  iconSize: [0, 0],
  iconAnchor: [0, 0],
});

export const MapPickerModal: React.FC<MapPickerModalProps> = ({
  initialLocation,
  onSelect,
  onClose,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);

  const defaultLat = initialLocation.latitude ?? 22.5726;
  const defaultLng = initialLocation.longitude ?? 88.3639;

  const [latInput, setLatInput] = useState(defaultLat.toFixed(6));
  const [lngInput, setLngInput] = useState(defaultLng.toFixed(6));
  const [locationName, setLocationName] = useState(initialLocation.locationName || '');
  const [fullAddress, setFullAddress] = useState(initialLocation.fullAddress || '');
  const [city, setCity] = useState(initialLocation.city || '');
  const [stateName, setStateName] = useState(initialLocation.state || '');
  const [country, setCountry] = useState(initialLocation.country || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [results, setResults] = useState<SearchPlaceResult[]>([]);
  const [searchMsg, setSearchMsg] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [mapStyle, setMapStyle] = useState<'satellite' | 'street'>('satellite');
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
      mapInstanceRef.current.setView([lat, lng], Math.max(mapInstanceRef.current.getZoom(), 15));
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
      setStateName(geo.state || '');
      setCountry(geo.country || '');
    }
  };

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [defaultLat, defaultLng],
      zoom: 15,
      zoomControl: true,
    });

    const layer = L.tileLayer(SATELLITE_URL, {
      attribution: '&copy; Esri / OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);
    tileLayerRef.current = layer;

    const marker = L.marker([defaultLat, defaultLng], {
      icon: RED_PIN_ICON,
      draggable: true,
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      handleResolveCoords(pos.lat, pos.lng);
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      marker.setLatLng([lat, lng]);
      handleResolveCoords(lat, lng);
    });

    mapInstanceRef.current = map;
    markerRef.current = marker;

    // Crucial: ensure Leaflet recalculates size inside modal
    const t1 = window.setTimeout(() => map.invalidateSize(), 120);
    const t2 = window.setTimeout(() => map.invalidateSize(), 400);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      map.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
      tileLayerRef.current = null;
    };
  }, []);

  // Switch between Satellite and Street tiles
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    tileLayerRef.current = L.tileLayer(mapStyle === 'satellite' ? SATELLITE_URL : TILE_URL, {
      attribution: mapStyle === 'satellite' ? '&copy; Esri Imagery' : '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);
  }, [mapStyle]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    setSearchMsg(null);
    const found = await searchPlaces(searchQuery, isValidLatitude(parsedLat) ? parsedLat : null, isValidLongitude(parsedLng) ? parsedLng : null);
    setResults(found);
    setSearching(false);
    if (found.length === 0) {
      setSearchMsg('No matching places found. Try a broader city/address or tap directly on the map.');
    }
  };

  const handlePickResult = (item: SearchPlaceResult) => {
    setLatInput(item.latitude.toFixed(6));
    setLngInput(item.longitude.toFixed(6));
    setLocationName(item.locationName);
    setFullAddress(item.displayName);
    setCity(item.city);
    setStateName(item.state);
    setCountry(item.country);
    setResults([]);
    setSearchMsg(null);
    updateMapPin(item.latitude, item.longitude, true);
  };

  const handleLocateMe = () => {
    if (!('geolocation' in navigator)) return;
    setResolving(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        updateMapPin(pos.coords.latitude, pos.coords.longitude, true);
        handleResolveCoords(pos.coords.latitude, pos.coords.longitude);
      },
      () => setResolving(false),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleConfirm = () => {
    const lat = Number(latInput);
    const lng = Number(lngInput);
    if (!isValidLatitude(lat) || !isValidLongitude(lng)) return;

    const loc: LocationData = {
      latitude: lat,
      longitude: lng,
      locationName: locationName.trim() || `Custom (${lat.toFixed(4)}°, ${lng.toFixed(4)}°)`,
      fullAddress: fullAddress.trim() || `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
      city: city.trim(),
      state: stateName.trim(),
      country: country.trim(),
      source: 'custom-manual',
      weather: null,
    };
    onSelect(loc);
    onClose();
    if (navigator.onLine) {
      fetchCurrentWeather(lat, lng).then((w) => {
        if (w) onSelect({ ...loc, weather: w });
      });
    }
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
          type="button"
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
                placeholder="Search place, Plus Code (PH95+F73, Shikarbar), or Lat,Lng..."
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

        {searchMsg && <p className="mt-1.5 text-[11px] text-amber-300">{searchMsg}</p>}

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
          Tap or drag pin to set location
        </div>
        <div className="absolute right-3 top-3 z-[400] flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => setMapStyle((s) => (s === 'satellite' ? 'street' : 'satellite'))}
            className="rounded-lg border border-slate-600 bg-surface-950/90 px-2.5 py-1.5 text-[11px] font-semibold text-white shadow backdrop-blur hover:bg-slate-800"
          >
            {mapStyle === 'satellite' ? 'Street View' : 'Satellite View'}
          </button>
          <button
            type="button"
            onClick={handleLocateMe}
            className="flex items-center justify-center gap-1 rounded-lg border border-slate-600 bg-surface-950/90 px-2.5 py-1.5 text-[11px] font-semibold text-sky-300 shadow backdrop-blur hover:bg-slate-800"
          >
            <Navigation className="h-3.5 w-3.5" /> My GPS
          </button>
        </div>
      </div>

      {/* Coordinate & Address Form */}
      <div className="border-t border-slate-800 bg-surface-900 p-4 space-y-3">
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">Latitude</label>
            <input
              type="text"
              inputMode="decimal"
              value={latInput}
              onChange={(e) => {
                setLatInput(e.target.value);
                const lat = Number(e.target.value);
                if (e.target.value.trim() !== '' && isValidLatitude(lat) && isValidLongitude(parsedLng)) {
                  updateMapPin(lat, parsedLng, true);
                }
              }}
              className="w-full rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">Longitude</label>
            <input
              type="text"
              inputMode="decimal"
              value={lngInput}
              onChange={(e) => {
                setLngInput(e.target.value);
                const lng = Number(e.target.value);
                if (e.target.value.trim() !== '' && isValidLatitude(parsedLat) && isValidLongitude(lng)) {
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
            placeholder="Location title (e.g. Kolkata, West Bengal, India)"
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
    </div>
  );
};
