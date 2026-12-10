import React, { useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Edit2,
  Map as MapIcon,
  MapPin,
  Plus,
  Star,
  Loader2,
  Search,
  Trash2,
} from 'lucide-react';
import type { LocationData, SavedLocation } from '../types';
import {
  copyTextToClipboard,
  formatCoordinates,
  isValidLatitude,
  isValidLongitude,
} from '../utils/coordinates';
import { searchPlaces, type SearchPlaceResult } from '../utils/geocoding';
import { MapPickerModal } from './MapPickerModal';

interface LocationsViewProps {
  locations: SavedLocation[];
  onSaveLocation: (loc: SavedLocation) => Promise<void>;
  onDeleteLocation: (id: string) => Promise<void>;
  onUseInCustomCamera: (loc: SavedLocation) => void;
}

export const LocationsView: React.FC<LocationsViewProps> = ({
  locations,
  onSaveLocation,
  onDeleteLocation,
  onUseInCustomCamera,
}) => {
  const [editing, setEditing] = useState<SavedLocation | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [label, setLabel] = useState('');
  const [locationName, setLocationName] = useState('');
  const [fullAddress, setFullAddress] = useState('');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('');
  const [latStr, setLatStr] = useState('');
  const [lngStr, setLngStr] = useState('');
  const [isFavorite, setIsFavorite] = useState(true);
  const [formSearch, setFormSearch] = useState('');
  const [formResults, setFormResults] = useState<SearchPlaceResult[]>([]);
  const [formSearching, setFormSearching] = useState(false);

  const handleFormSearch = async () => {
    if (!formSearch.trim()) return;
    setFormSearching(true);
    const items = await searchPlaces(formSearch);
    setFormResults(items);
    setFormSearching(false);
  };

  const openNewForm = () => {
    setEditing(null);
    setLabel('');
    setLocationName('');
    setFullAddress('');
    setCity('');
    setCountry('');
    setLatStr('');
    setLngStr('');
    setIsFavorite(true);
    setShowForm(true);
  };

  const openEditForm = (loc: SavedLocation) => {
    setEditing(loc);
    setLabel(loc.label);
    setLocationName(loc.locationName);
    setFullAddress(loc.fullAddress);
    setCity(loc.city);
    setCountry(loc.country);
    setLatStr(String(loc.latitude));
    setLngStr(String(loc.longitude));
    setIsFavorite(loc.isFavorite);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (!isValidLatitude(lat) || !isValidLongitude(lng)) return;

    await onSaveLocation({
      id: editing?.id || `loc_${Date.now()}`,
      label: label.trim() || locationName.trim() || 'Saved Spot',
      locationName: locationName.trim() || label.trim() || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      fullAddress: fullAddress.trim() || `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
      city: city.trim(),
      country: country.trim(),
      latitude: lat,
      longitude: lng,
      isFavorite,
      updatedAt: new Date().toISOString(),
    });
    setShowForm(false);
  };

  const handleCopy = async (loc: SavedLocation) => {
    const ok = await copyTextToClipboard(`${loc.latitude.toFixed(6)}, ${loc.longitude.toFixed(6)}`);
    if (ok) {
      setCopiedId(loc.id);
      window.setTimeout(() => setCopiedId(null), 1600);
    }
  };

  const handleMapSelect = (picked: LocationData) => {
    if (picked.latitude === null || picked.longitude === null) return;
    setLatStr(picked.latitude.toFixed(6));
    setLngStr(picked.longitude.toFixed(6));
    setLocationName(picked.locationName);
    setFullAddress(picked.fullAddress);
    setCity(picked.city);
    setCountry(picked.country);
    if (!label) setLabel(picked.city || picked.locationName);
    setShowForm(true);
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-2xl flex-col overflow-y-auto px-4 py-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-white">Saved Locations</h1>
          <p className="text-xs text-slate-400">
            Favorites & recent spots ready offline for Custom Camera and Photo Upload.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setShowMap(true)}
            className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-surface-900 px-3 py-2 text-xs font-semibold text-sky-300 hover:bg-slate-800"
          >
            <MapIcon className="h-3.5 w-3.5" /> Map
          </button>
          <button
            type="button"
            onClick={openNewForm}
            className="flex items-center gap-1.5 rounded-xl bg-sky-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400"
          >
            <Plus className="h-4 w-4" /> Add
          </button>
        </div>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-sky-500/40 bg-surface-900 p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">
              {editing ? 'Edit Saved Location' : 'Add Custom Location'}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Cancel
            </button>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={formSearch}
              onChange={(e) => setFormSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleFormSearch();
                }
              }}
              placeholder="Search place, Plus Code (PH95+F73, Shikarbar), or Lat,Lng..."
              className="flex-1 rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleFormSearch}
              disabled={formSearching}
              className="rounded-lg bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              {formSearching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
            </button>
          </div>

          {formResults.length > 0 && (
            <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-700 bg-surface-950 divide-y divide-slate-800">
              {formResults.map((r) => (
                <button
                  key={r.placeId}
                  type="button"
                  onClick={() => {
                    setLatStr(r.latitude.toFixed(6));
                    setLngStr(r.longitude.toFixed(6));
                    setLocationName(r.locationName);
                    setFullAddress(r.displayName);
                    setCity(r.city);
                    setCountry(r.country);
                    if (!label) setLabel(r.city || r.locationName);
                    setFormResults([]);
                    setFormSearch('');
                  }}
                  className="block w-full px-3 py-2 text-left text-xs hover:bg-slate-800"
                >
                  <div className="font-medium text-white">{r.locationName}</div>
                  <div className="truncate text-slate-400">{r.displayName}</div>
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Short Label (e.g. Site A, Office)"
              className="rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
            />
            <input
              type="text"
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
              placeholder="Location Title (City, State, Country)"
              className="rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          <input
            type="text"
            value={fullAddress}
            onChange={(e) => setFullAddress(e.target.value)}
            placeholder="Full Address"
            className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
          />

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              inputMode="decimal"
              required
              value={latStr}
              onChange={(e) => setLatStr(e.target.value)}
              placeholder="Latitude (-90 to 90)"
              className="rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
            />
            <input
              type="text"
              inputMode="decimal"
              required
              value={lngStr}
              onChange={(e) => setLngStr(e.target.value)}
              placeholder="Longitude (-180 to 180)"
              className="rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={isFavorite}
                onChange={(e) => setIsFavorite(e.target.checked)}
              />
              Mark as Favorite
            </label>
            <button
              type="submit"
              className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400"
            >
              {editing ? 'Update Location' : 'Save Location'}
            </button>
          </div>
        </form>
      )}

      {locations.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-surface-900 p-10 text-center space-y-2">
          <MapPin className="mx-auto h-9 w-9 text-slate-600" />
          <div className="text-sm font-semibold text-white">No saved locations yet</div>
          <p className="text-xs text-slate-400">
            Add coordinates manually or pick spots on the map for quick offline reuse.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {locations.map((loc) => {
            const dms = formatCoordinates(loc.latitude, loc.longitude, 'dms');
            return (
              <div
                key={loc.id}
                className="rounded-xl border border-slate-800 bg-surface-900 p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {loc.isFavorite && (
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400 shrink-0" />
                      )}
                      <span className="truncate text-sm font-bold text-white">{loc.label}</span>
                    </div>
                    <div className="text-xs text-slate-300 truncate">{loc.locationName}</div>
                    <div className="text-[11px] text-slate-400 line-clamp-1">{loc.fullAddress}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUseInCustomCamera(loc)}
                    className="flex shrink-0 items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 py-1.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/30"
                  >
                    <Camera className="h-3.5 w-3.5" /> Use
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2 text-[11px]">
                  <div className="font-mono text-slate-300">
                    {loc.latitude.toFixed(6)}, {loc.longitude.toFixed(6)}
                    <span className="ml-2 text-slate-500">({dms.combined})</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopy(loc)}
                      className="rounded-md border border-slate-700 px-2 py-1 text-slate-300 hover:bg-slate-800"
                      title="Copy coordinates"
                    >
                      {copiedId === loc.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditForm(loc)}
                      className="rounded-md border border-slate-700 px-2 py-1 text-slate-300 hover:bg-slate-800"
                      title="Edit"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteLocation(loc.id)}
                      className="rounded-md border border-red-500/30 px-2 py-1 text-red-400 hover:bg-red-500/15"
                      title="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showMap && (
        <MapPickerModal
          initialLocation={{
            latitude: 22.5726,
            longitude: 88.3639,
            locationName: '',
            fullAddress: '',
            city: '',
            country: '',
            source: 'custom-manual',
          }}
          onSelect={handleMapSelect}
          onClose={() => setShowMap(false)}
        />
      )}
    </div>
  );
};
