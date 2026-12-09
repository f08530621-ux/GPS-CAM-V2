import React, { useEffect, useState } from 'react';
import {
  Camera,
  Image as ImageIcon,
  MapPin,
  MapPinned,
  Settings,
  Upload,
} from 'lucide-react';
import type {
  ActiveTab,
  AppSettings,
  EditorSession,
  LocationData,
  PhotoRecord,
  SavedLocation,
  TimestampConfig,
} from './types';
import { useGeolocation } from './hooks/useGeolocation';
import {
  DEFAULT_SETTINGS,
  deleteAllLocalData,
  deletePhotoRecord,
  deleteSavedLocation,
  listPhotoRecords,
  listSavedLocations,
  loadSettings,
  saveLocationItem,
  savePhotoRecord,
  saveSettings,
} from './utils/storage';
import { CameraView } from './components/CameraView';
import { UploadView } from './components/UploadView';
import { EditorView } from './components/EditorView';
import { GalleryView } from './components/GalleryView';
import { LocationsView } from './components/LocationsView';
import { SettingsView } from './components/SettingsView';
import { MapPickerModal } from './components/MapPickerModal';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const NAV_ITEMS: { id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'camera', label: 'Camera', icon: Camera },
  { id: 'custom-camera', label: 'Custom', icon: MapPinned },
  { id: 'upload', label: 'Upload', icon: Upload },
  { id: 'photos', label: 'My Photos', icon: ImageIcon },
  { id: 'locations', label: 'Locations', icon: MapPin },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('camera');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [photos, setPhotos] = useState<PhotoRecord[]>([]);
  const [savedLocations, setSavedLocations] = useState<SavedLocation[]>([]);
  const [editorSession, setEditorSession] = useState<EditorSession | null>(null);
  const [showCustomMapModal, setShowCustomMapModal] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [lastThumbUrl, setLastThumbUrl] = useState<string | null>(null);

  const { location: liveLocation, loading: gpsLoading, error: gpsError, requestLocation } =
    useGeolocation(settings.showWeatherByDefault);

  const [customLocation, setCustomLocation] = useState<LocationData>({
    latitude: null,
    longitude: null,
    locationName: '',
    fullAddress: '',
    city: '',
    state: '',
    country: '',
    source: 'none',
  });

  const [customTimestamp, setCustomTimestamp] = useState<TimestampConfig>({
    useAuto: true,
    isoString: new Date().toISOString(),
    format24h: settings.defaultFormat24h,
    timezone: settings.defaultTimezone,
    source: 'live-device',
  });

  // Load persisted IndexedDB data on startup
  useEffect(() => {
    Promise.all([listPhotoRecords(), listSavedLocations()])
      .then(([p, locs]) => {
        setPhotos(p);
        setSavedLocations(locs);
      })
      .catch(() => {});
  }, []);

  // Maintain latest photo thumbnail URL for camera quick-gallery button
  useEffect(() => {
    if (photos.length === 0) {
      setLastThumbUrl(null);
      return;
    }
    const url = URL.createObjectURL(photos[0].exportedBlob);
    setLastThumbUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photos]);

  // Capture PWA beforeinstallprompt event
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleUpdateSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleSavePhoto = async (record: PhotoRecord) => {
    await savePhotoRecord(record);
    const updated = await listPhotoRecords();
    setPhotos(updated);
  };

  const handleDeletePhoto = async (id: string) => {
    await deletePhotoRecord(id);
    setPhotos((prev) => prev.filter((p) => p.id !== id));
  };

  const handleSaveFavoriteLocation = async (loc: LocationData) => {
    if (loc.latitude === null || loc.longitude === null) return;
    const item: SavedLocation = {
      id: `loc_${Date.now()}`,
      label: loc.city || loc.locationName || 'Saved Spot',
      locationName: loc.locationName || `${loc.latitude.toFixed(4)}, ${loc.longitude.toFixed(4)}`,
      fullAddress: loc.fullAddress || `${loc.latitude.toFixed(6)}, ${loc.longitude.toFixed(6)}`,
      city: loc.city,
      country: loc.country,
      latitude: loc.latitude,
      longitude: loc.longitude,
      isFavorite: true,
      updatedAt: new Date().toISOString(),
    };
    await saveLocationItem(item);
    const all = await listSavedLocations();
    setSavedLocations(all);
  };

  const handleSaveLocationRecord = async (loc: SavedLocation) => {
    await saveLocationItem(loc);
    const all = await listSavedLocations();
    setSavedLocations(all);
  };

  const handleDeleteLocation = async (id: string) => {
    await deleteSavedLocation(id);
    setSavedLocations((prev) => prev.filter((l) => l.id !== id));
  };

  const handleUseLocationInCustomCamera = (loc: SavedLocation) => {
    setCustomLocation({
      latitude: loc.latitude,
      longitude: loc.longitude,
      locationName: loc.locationName,
      fullAddress: loc.fullAddress,
      city: loc.city,
      country: loc.country,
      source: 'custom-manual',
    });
    setActiveTab('custom-camera');
  };

  const handleDeleteAllData = async () => {
    await deleteAllLocalData();
    setPhotos([]);
    setSavedLocations([]);
    setSettings(DEFAULT_SETTINGS);
  };

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
  };

  if (editorSession) {
    return (
      <EditorView
        session={editorSession}
        settings={settings}
        savedLocations={savedLocations}
        liveLocation={liveLocation.latitude !== null ? liveLocation : null}
        onSaveFavorite={handleSaveFavoriteLocation}
        onSavePhoto={handleSavePhoto}
        onClose={() => setEditorSession(null)}
      />
    );
  }

  return (
    <div className="flex h-full w-full flex-col bg-surface-950 text-slate-100">
      {/* Main Viewport */}
      <main className="relative flex-1 overflow-hidden">
        {(activeTab === 'camera' || activeTab === 'custom-camera') && (
          <CameraView
            mode={activeTab === 'custom-camera' ? 'custom' : 'direct'}
            liveLocation={liveLocation}
            gpsLoading={gpsLoading}
            gpsError={gpsError}
            onRefreshGps={requestLocation}
            customLocation={customLocation}
            onChangeCustomLocation={setCustomLocation}
            customTimestamp={customTimestamp}
            onChangeCustomTimestamp={setCustomTimestamp}
            savedLocations={savedLocations}
            onSaveFavorite={handleSaveFavoriteLocation}
            onOpenMapPicker={() => {
              // A selected map point is a custom-location capture, never a fake live-GPS fix.
              if (activeTab === 'camera') {
                if (liveLocation.latitude !== null && liveLocation.longitude !== null) {
                  setCustomLocation({ ...liveLocation });
                }
                setActiveTab('custom-camera');
              }
              setShowCustomMapModal(true);
            }}
            settings={settings}
            onCaptured={(session) => setEditorSession(session)}
            onOpenGallery={() => setActiveTab('photos')}
            onSwitchToUpload={() => setActiveTab('upload')}
            lastPhotoThumbUrl={lastThumbUrl}
          />
        )}

        {activeTab === 'upload' && (
          <UploadView
            liveLocation={liveLocation}
            customLocation={customLocation}
            settings={settings}
            onStartEditor={(session) => setEditorSession(session)}
          />
        )}

        {activeTab === 'photos' && (
          <GalleryView
            photos={photos}
            onDeletePhoto={handleDeletePhoto}
            onReEditPhoto={(record) =>
              setEditorSession({
                sourceMode: record.mode,
                originalBlob: record.originalBlob,
                originalFileName: `GeoStamp_${record.id}.jpg`,
                actualCapturedAt: record.actualCapturedAt,
                actualLocation: record.actualLocation,
                displayedLocation: record.displayedLocation,
                timestampConfig: record.displayedTimestamp,
                originalExif: record.originalExif,
                existingPhotoId: record.id,
              })
            }
            onGoToCamera={() => setActiveTab('camera')}
          />
        )}

        {activeTab === 'locations' && (
          <LocationsView
            locations={savedLocations}
            onSaveLocation={handleSaveLocationRecord}
            onDeleteLocation={handleDeleteLocation}
            onUseInCustomCamera={handleUseLocationInCustomCamera}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            settings={settings}
            onChangeSettings={handleUpdateSettings}
            onDeleteAllData={handleDeleteAllData}
            canInstallPwa={Boolean(installPrompt)}
            onInstallPwa={handleInstallPwa}
          />
        )}
      </main>

      {/* Bottom 6-Tab Mobile Navigation Bar */}
      <nav
        aria-label="Main Navigation"
        className="z-30 grid grid-cols-6 border-t border-slate-800 bg-surface-900/95 backdrop-blur pb-safe"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium transition-colors ${
                active ? 'text-sky-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className={`h-5 w-5 ${active ? 'stroke-[2.3]' : 'stroke-[1.8]'}`} />
              <span className="truncate max-w-full px-0.5">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <footer className="shrink-0 border-t border-slate-800/80 bg-surface-950 px-3 py-1.5 text-center text-[10px] font-semibold tracking-[0.12em] text-slate-500">
        DEVELOPED BY MR. SUDIPTA DAS
      </footer>

      {showCustomMapModal && (
        <MapPickerModal
          initialLocation={customLocation}
          onSelect={(loc) => setCustomLocation(loc)}
          onClose={() => setShowCustomMapModal(false)}
        />
      )}
    </div>
  );
}
