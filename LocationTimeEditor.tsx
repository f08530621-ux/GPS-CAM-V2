import React, { useEffect, useState } from 'react';
import {
  BookmarkPlus,
  Clock,
  Copy,
  Check,
  Map as MapIcon,
  MapPin,
  Navigation,
  Search,
  Loader2,
} from 'lucide-react';
import type { LocationData, SavedLocation, TimestampConfig } from '../types';
import {
  copyTextToClipboard,
  formatCoordinates,
  isValidLatitude,
  isValidLongitude,
} from '../utils/coordinates';
import {
  COMMON_TIMEZONES,
  combineLocalDateAndTime,
  toLocalDateInputValue,
  toLocalTimeInputValue,
  formatStampDateTime,
} from '../utils/datetime';
import { MiniMapPreview } from './MiniMapPreview';
import { fetchCurrentWeather, reverseGeocode, searchPlaces, type SearchPlaceResult } from '../utils/geocoding';

interface LocationTimeEditorProps {
  location: LocationData;
  onChangeLocation: (loc: LocationData) => void;
  timestamp: TimestampConfig;
  onChangeTimestamp: (ts: TimestampConfig) => void;
  savedLocations: SavedLocation[];
  onSaveFavorite: (loc: LocationData) => void;
  onOpenMapPicker: () => void;
  liveLocation?: LocationData | null;
}

export const LocationTimeEditor: React.FC<LocationTimeEditorProps> = ({
  location,
  onChangeLocation,
  timestamp,
  onChangeTimestamp,
  savedLocations,
  onSaveFavorite,
  onOpenMapPicker,
  liveLocation,
}) => {
  const [searchText, setSearchText] = useState('');
  const [searchResults, setSearchResults] = useState<SearchPlaceResult[]>([]);
  const [searchNote, setSearchNote] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [copied, setCopied] = useState(false);
  const [latStr, setLatStr] = useState(location.latitude !== null ? String(location.latitude) : '');
  const [lngStr, setLngStr] = useState(location.longitude !== null ? String(location.longitude) : '');

  useEffect(() => {
    const nextLat = location.latitude !== null ? String(location.latitude) : '';
    const nextLng = location.longitude !== null ? String(location.longitude) : '';
    if (Number(latStr) !== location.latitude) setLatStr(nextLat);
    if (Number(lngStr) !== location.longitude) setLngStr(nextLng);
  }, [location.latitude, location.longitude]);

  const handleSearch = async () => {
    if (!searchText.trim()) return;
    setSearching(true);
    setSearchNote(null);
    const items = await searchPlaces(searchText, location.latitude, location.longitude);
    setSearchResults(items);
    setSearching(false);
    if (items.length === 0) {
      setSearchNote('No results found. Try a city/village, Plus Code (e.g. PH95+F73, Shikarbar), or Lat,Lng.');
    }
  };

  const applySearchResult = (item: SearchPlaceResult) => {
    setSearchResults([]);
    setSearchText('');
    setSearchNote(null);
    const nextLoc: LocationData = {
      latitude: item.latitude,
      longitude: item.longitude,
      locationName: item.locationName,
      fullAddress: item.displayName,
      city: item.city,
      state: item.state,
      country: item.country,
      source: 'custom-manual',
      weather: null,
    };
    onChangeLocation(nextLoc);
    if (navigator.onLine) {
      fetchCurrentWeather(item.latitude, item.longitude).then((w) => {
        if (w) onChangeLocation({ ...nextLoc, weather: w });
      });
    }
  };

  const handleCoordChange = (field: 'latitude' | 'longitude', val: string) => {
    if (field === 'latitude') setLatStr(val);
    else setLngStr(val);
    const trimmed = val.trim();
    if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
      return;
    }
    const num = Number(trimmed);
    if (
      (field === 'latitude' && isValidLatitude(num)) ||
      (field === 'longitude' && isValidLongitude(num))
    ) {
      onChangeLocation({
        ...location,
        [field]: num,
        source: 'custom-manual',
      });
    }
  };

  const handleReverseLookup = async () => {
    if (
      location.latitude === null ||
      location.longitude === null ||
      !isValidLatitude(location.latitude) ||
      !isValidLongitude(location.longitude) ||
      !navigator.onLine
    ) {
      return;
    }
    setSearching(true);
    const [geo, weather] = await Promise.all([
      reverseGeocode(location.latitude, location.longitude),
      fetchCurrentWeather(location.latitude, location.longitude),
    ]);
    setSearching(false);
    onChangeLocation({
      ...location,
      locationName: geo?.locationName || location.locationName,
      fullAddress: geo?.fullAddress || location.fullAddress,
      city: geo?.city || location.city,
      country: geo?.country || location.country,
      source: 'custom-manual',
      weather: weather ?? location.weather,
    });
  };

  const handleCopyCoords = async () => {
    if (location.latitude === null || location.longitude === null) return;
    const text = `${location.latitude.toFixed(6)}, ${location.longitude.toFixed(6)}`;
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const dms = formatCoordinates(location.latitude, location.longitude, 'dms');

  return (
    <div className="space-y-4">
      {/* Location Card */}
      <div className="rounded-xl border border-slate-800 bg-surface-900 p-3.5 space-y-3">
        <div className="flex items-center gap-3 rounded-lg bg-surface-950/70 p-2 border border-slate-800">
          <MiniMapPreview
            latitude={location.latitude}
            longitude={location.longitude}
            sizeClass="h-16 w-16"
          />
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-white">
              {location.locationName || 'No Location Selected'}
            </div>
            <div className="line-clamp-2 text-[10px] text-slate-400">
              {location.fullAddress || 'Search an address, pick on map, or enter Lat/Long below'}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-sky-400" />
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-200">
              Location Details
            </span>
          </div>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
              location.source === 'live-gps'
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'bg-amber-500/15 text-amber-400'
            }`}
          >
            {location.source === 'live-gps'
              ? 'LIVE GPS'
              : location.source === 'exif-original'
              ? 'EXIF GPS'
              : 'CUSTOM MANUAL'}
          </span>
        </div>

        {/* Quick Actions */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onOpenMapPicker}
            className="flex items-center gap-1.5 rounded-lg bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/25"
          >
            <MapIcon className="h-3.5 w-3.5" /> Pick on Map
          </button>
          {liveLocation && liveLocation.latitude !== null && (
            <button
              type="button"
              onClick={() => onChangeLocation(liveLocation)}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25"
            >
              <Navigation className="h-3.5 w-3.5" /> Use Live GPS
            </button>
          )}
          <button
            type="button"
            onClick={() => onSaveFavorite(location)}
            disabled={location.latitude === null || location.longitude === null}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-surface-850 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40"
          >
            <BookmarkPlus className="h-3.5 w-3.5" /> Save
          </button>
          <button
            type="button"
            onClick={handleCopyCoords}
            disabled={location.latitude === null || location.longitude === null}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-surface-850 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        {/* Address Search */}
        <div className="flex gap-2">
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            placeholder="Search place, Plus Code (PH95+F73, Shikarbar), or Lat,Lng..."
            className="flex-1 rounded-lg border border-slate-700 bg-surface-950 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-50"
          />
          <button
            type="button"
            onClick={handleSearch}
            disabled={searching}
            className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-40"
          >
            {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
          </button>
        </div>

        {searchNote && <p className="text-[11px] text-amber-300">{searchNote}</p>}
        {searchResults.length > 0 && (
          <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-700 bg-surface-950 divide-y divide-slate-800">
            {searchResults.map((r) => (
              <button
                key={r.placeId}
                type="button"
                onClick={() => applySearchResult(r)}
                className="block w-full px-3 py-2 text-left text-xs hover:bg-slate-800"
              >
                <div className="font-medium text-white">{r.locationName}</div>
                <div className="truncate text-slate-400">{r.displayName}</div>
              </button>
            ))}
          </div>
        )}

        {/* Saved Locations Quick Pills */}
        {savedLocations.length > 0 && (
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {savedLocations.slice(0, 6).map((loc) => (
              <button
                key={loc.id}
                type="button"
                onClick={() =>
                  onChangeLocation({
                    latitude: loc.latitude,
                    longitude: loc.longitude,
                    locationName: loc.locationName,
                    fullAddress: loc.fullAddress,
                    city: loc.city,
                    country: loc.country,
                    source: 'custom-manual',
                  })
                }
                className="shrink-0 rounded-full border border-slate-700 bg-surface-950 px-2.5 py-1 text-[11px] text-slate-300 hover:border-sky-500 hover:text-white"
              >
                {loc.label || loc.locationName}
              </button>
            ))}
          </div>
        )}

        {/* Manual Lat/Lng */}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Latitude</label>
            <input
              type="text"
              inputMode="decimal"
              value={latStr}
              onChange={(e) => handleCoordChange('latitude', e.target.value)}
              placeholder="22.572645"
              className="w-full rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Longitude</label>
            <input
              type="text"
              inputMode="decimal"
              value={lngStr}
              onChange={(e) => handleCoordChange('longitude', e.target.value)}
              placeholder="88.363892"
              className="w-full rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span className="font-mono">DMS: {dms.combined}</span>
          {navigator.onLine && (
            <button
              type="button"
              onClick={handleReverseLookup}
              className="text-sky-400 hover:underline"
            >
              Auto-fill address
            </button>
          )}
        </div>

        {/* Location Title & Address */}
        <div className="space-y-2">
          <input
            type="text"
            value={location.locationName}
            onChange={(e) =>
              onChangeLocation({ ...location, locationName: e.target.value, source: 'custom-manual' })
            }
            placeholder="Location Name (City, State, Country)"
            className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
          />
          <input
            type="text"
            value={location.fullAddress}
            onChange={(e) =>
              onChangeLocation({ ...location, fullAddress: e.target.value, source: 'custom-manual' })
            }
            placeholder="Full Address"
            className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Date & Time Card */}
      <div className="rounded-xl border border-slate-800 bg-surface-900 p-3.5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-sky-400" />
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-200">
              Date & Time Stamp
            </span>
          </div>
          <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={timestamp.useAuto}
              onChange={(e) => {
                const useAuto = e.target.checked;
                onChangeTimestamp({
                  ...timestamp,
                  useAuto,
                  isoString: useAuto ? new Date().toISOString() : timestamp.isoString,
                  source: useAuto ? 'live-device' : 'custom-manual',
                });
              }}
              className="rounded border-slate-600 bg-surface-950 text-sky-500 focus:ring-sky-500"
            />
            Auto Current
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Date</label>
            <input
              type="date"
              value={toLocalDateInputValue(timestamp.isoString)}
              onChange={(e) => {
                const nextDate = e.target.value || toLocalDateInputValue(timestamp.isoString);
                const currTime = toLocalTimeInputValue(timestamp.isoString) || '12:00';
                onChangeTimestamp({
                  ...timestamp,
                  useAuto: false,
                  source: 'custom-manual',
                  isoString: combineLocalDateAndTime(nextDate, currTime),
                });
              }}
              className="w-full rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-xs text-white focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Time</label>
            <input
              type="time"
              value={toLocalTimeInputValue(timestamp.isoString)}
              onChange={(e) => {
                const currDate = toLocalDateInputValue(timestamp.isoString);
                const nextTime = e.target.value || toLocalTimeInputValue(timestamp.isoString);
                onChangeTimestamp({
                  ...timestamp,
                  useAuto: false,
                  source: 'custom-manual',
                  isoString: combineLocalDateAndTime(currDate, nextTime),
                });
              }}
              className="w-full rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-xs text-white focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="rounded-lg bg-surface-950/80 border border-slate-800 px-2.5 py-1.5 text-[11px] text-sky-300 font-mono">
          Stamp: {formatStampDateTime(timestamp.isoString, timestamp.format24h, timestamp.timezone).fullLine}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Clock Format</label>
            <div className="grid grid-cols-2 rounded-lg border border-slate-700 bg-surface-950 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => onChangeTimestamp({ ...timestamp, format24h: false })}
                className={`rounded-md py-1 font-medium ${
                  !timestamp.format24h ? 'bg-sky-500 text-slate-950' : 'text-slate-400'
                }`}
              >
                12-Hr
              </button>
              <button
                type="button"
                onClick={() => onChangeTimestamp({ ...timestamp, format24h: true })}
                className={`rounded-md py-1 font-medium ${
                  timestamp.format24h ? 'bg-sky-500 text-slate-950' : 'text-slate-400'
                }`}
              >
                24-Hr
              </button>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Timezone</label>
            <select
              value={timestamp.timezone}
              onChange={(e) => onChangeTimestamp({ ...timestamp, timezone: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-surface-950 px-2 py-1.5 text-xs text-white focus:border-sky-500 focus:outline-none"
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz.value} value={tz.value}>
                  {tz.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </div>
  );
};
