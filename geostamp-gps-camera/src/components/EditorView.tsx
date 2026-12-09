import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Crop,
  Download,
  Eye,
  Info,
  Layers,
  MapPin,
  RotateCcw,
  RotateCw,
  Save,
  Share2,
} from 'lucide-react';
import type {
  AppSettings,
  CropPreset,
  EditTransform,
  EditorSession,
  LocationData,
  OverlayConfig,
  PhotoRecord,
  SavedLocation,
  TimestampConfig,
  WatermarkPosition,
  WatermarkTemplate,
} from '../types';
import { embedExifIntoJpegDataUrl, dataUrlToBlob } from '../utils/exif';
import { renderStampedPhotoToCanvas, saveBlobToDevice } from '../utils/overlayRenderer';
import { LocationTimeEditor } from './LocationTimeEditor';
import { MapPickerModal } from './MapPickerModal';
import { FooterCredit } from './FooterCredit';

interface EditorViewProps {
  session: EditorSession;
  settings: AppSettings;
  savedLocations: SavedLocation[];
  liveLocation: LocationData | null;
  onSaveFavorite: (loc: LocationData) => void;
  onSavePhoto: (record: PhotoRecord) => Promise<void>;
  onClose: () => void;
}

const TEMPLATES: { id: WatermarkTemplate; label: string }[] = [
  { id: 'classic-gps', label: 'Classic GPS Map' },
  { id: 'compact-badge', label: 'Compact Badge' },
  { id: 'survey-banner', label: 'Survey Banner' },
  { id: 'minimal-editorial', label: 'Clean Editorial' },
];

const POSITIONS: { id: WatermarkPosition; label: string }[] = [
  { id: 'bottom-full', label: 'Bottom Wide' },
  { id: 'bottom-left', label: 'Bottom Left' },
  { id: 'bottom-right', label: 'Bottom Right' },
  { id: 'top-left', label: 'Top Left' },
  { id: 'top-right', label: 'Top Right' },
];

const CROPS: CropPreset[] = ['original', '1:1', '4:3', '16:9', '3:4', '9:16'];
const TEXT_COLORS = ['#ffffff', '#fde68a', '#7dd3fc', '#bef264'];

export const EditorView: React.FC<EditorViewProps> = ({
  session,
  settings,
  savedLocations,
  liveLocation,
  onSaveFavorite,
  onSavePhoto,
  onClose,
}) => {
  const [location, setLocation] = useState<LocationData>(session.displayedLocation);
  const [timestamp, setTimestamp] = useState<TimestampConfig>(session.timestampConfig);
  const [overlay, setOverlay] = useState<OverlayConfig>({
    template: settings.defaultTemplate,
    position: settings.defaultPosition,
    scale: 1,
    textSize: 1,
    textColor: '#ffffff',
    bgOpacity: 0.72,
    showMapPreview: settings.showMapByDefault,
    showWeather: settings.showWeatherByDefault,
    showLogo: true,
    showPin: true,
    coordFormat: settings.defaultCoordFormat,
    jpegQuality: settings.defaultJpegQuality,
  });
  const [transform, setTransform] = useState<EditTransform>({
    rotation: 0,
    cropPreset: 'original',
    cropZoom: 1,
    cropOffsetX: 0,
    cropOffsetY: 0,
  });

  const [activePanel, setActivePanel] = useState<'style' | 'location' | 'crop' | 'meta'>('style');
  const [showBefore, setShowBefore] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [dimensions, setDimensions] = useState<{ w: number; h: number; orientation: 'portrait' | 'landscape' }>({
    w: 0,
    h: 0,
    orientation: 'portrait',
  });
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveCount, setSaveCount] = useState(0);
  const [savedNotice, setSavedNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Render live preview whenever overlay/transform/location/time changes
  useEffect(() => {
    let cancelled = false;
    let url1: string | null = null;
    let url2: string | null = null;

    (async () => {
      try {
        const stamped = await renderStampedPhotoToCanvas({
          sourceBlob: session.originalBlob,
          location,
          timestamp,
          overlay,
          transform,
          maxDimension: 1200,
        });
        if (cancelled) return;
        setDimensions({ w: stamped.width, h: stamped.height, orientation: stamped.orientation });

        const stampedBlob = await new Promise<Blob | null>((r) =>
          stamped.canvas.toBlob((b) => r(b), 'image/jpeg', 0.9)
        );
        if (stampedBlob && !cancelled) {
          url1 = URL.createObjectURL(stampedBlob);
          setPreviewUrl(url1);
        }

        const clean = await renderStampedPhotoToCanvas({
          sourceBlob: session.originalBlob,
          location,
          timestamp,
          overlay,
          transform,
          skipOverlay: true,
          maxDimension: 1200,
        });
        const cleanBlob = await new Promise<Blob | null>((r) =>
          clean.canvas.toBlob((b) => r(b), 'image/jpeg', 0.9)
        );
        if (cleanBlob && !cancelled) {
          url2 = URL.createObjectURL(cleanBlob);
          setBeforeUrl(url2);
        }
      } catch {
        // ignore transient render error
      }
    })();

    return () => {
      cancelled = true;
      if (url1) URL.revokeObjectURL(url1);
      if (url2) URL.revokeObjectURL(url2);
    };
  }, [session.originalBlob, location, timestamp, overlay, transform]);

  const buildFinalJpeg = async (): Promise<{
    blob: Blob;
    width: number;
    height: number;
    orientation: 'portrait' | 'landscape';
  }> => {
    const out = await renderStampedPhotoToCanvas({
      sourceBlob: session.originalBlob,
      location,
      timestamp,
      overlay,
      transform,
    });
    const rawDataUrl = out.canvas.toDataURL('image/jpeg', overlay.jpegQuality);
    const exifDataUrl = embedExifIntoJpegDataUrl(
      rawDataUrl,
      location,
      timestamp,
      session.actualCapturedAt,
      session.originalExif
    );
    return {
      blob: dataUrlToBlob(exifDataUrl),
      width: out.width,
      height: out.height,
      orientation: out.orientation,
    };
  };

  const handleSaveToAppAndDevice = async (action: 'save-app' | 'download' | 'share') => {
    if (saving) return;
    setSaving(true);
    setSavedNotice(null);
    try {
      const finalImg = await buildFinalJpeg();
      const nowMs = Date.now();
      const stampStr = new Date(nowMs).toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const safeName = `GeoStamp_${stampStr}_${String(nowMs % 1000).padStart(3, '0')}.jpg`;

      // Export to Device Album FIRST so IndexedDB quota can never block saving to Gallery
      let exportMethod: 'android-gallery' | 'shared' | 'downloaded' | 'app-only' = 'app-only';
      if (action === 'download') {
        exportMethod = await saveBlobToDevice(finalImg.blob, safeName, false);
      } else if (action === 'share') {
        exportMethod = await saveBlobToDevice(finalImg.blob, safeName, true);
      }

      // Save copy to local My Photos (IndexedDB) non-blockingly with a fresh unique ID per export
      try {
        const record: PhotoRecord = {
          id: `photo_${nowMs}`,
          createdAt: new Date(nowMs).toISOString(),
          mode: session.sourceMode,
          originalBlob: session.originalBlob,
          exportedBlob: finalImg.blob,
          width: finalImg.width,
          height: finalImg.height,
          orientation: finalImg.orientation,
          actualLocation: session.actualLocation,
          displayedLocation: location,
          actualCapturedAt: session.actualCapturedAt,
          displayedTimestamp: timestamp,
          overlayConfig: overlay,
          originalExif: session.originalExif,
        };
        await onSavePhoto(record);
      } catch {
        // Ignore IndexedDB quota errors; device album export still succeeded
      }

      const nextCount = saveCount + 1;
      setSaveCount(nextCount);

      if (exportMethod === 'android-gallery') {
        setSavedNotice({
          type: 'ok',
          text: `Saved #${nextCount} to Album (DCIM/GeoStampPro/${safeName})`,
        });
      } else if (exportMethod === 'shared') {
        setSavedNotice({ type: 'ok', text: `Shared #${nextCount} successfully!` });
      } else if (exportMethod === 'downloaded') {
        setSavedNotice({ type: 'ok', text: `Exported #${nextCount} (${safeName})` });
      } else {
        setSavedNotice({ type: 'ok', text: `Saved #${nextCount} to My Photos.` });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export failed';
      setSavedNotice({ type: 'err', text: `Save error: ${msg}` });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-surface-950">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between border-b border-slate-800 bg-surface-900 px-3 py-2.5">
        <button
          type="button"
          onClick={onClose}
          className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>

        <div className="text-center">
          <div className="text-xs font-bold text-white">Photo Studio</div>
          {dimensions.w > 0 && (
            <div className="text-[10px] text-slate-400">
              {dimensions.w}×{dimensions.h} • {dimensions.orientation.toUpperCase()}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowBefore((b) => !b)}
          className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
            showBefore
              ? 'bg-amber-500 text-slate-950'
              : 'border border-slate-700 bg-surface-850 text-slate-200'
          }`}
        >
          <Eye className="h-3.5 w-3.5" /> {showBefore ? 'Before' : 'After'}
        </button>
      </div>

      {/* Photo Preview Canvas */}
      <div className="relative flex min-h-[38vh] max-h-[46vh] flex-1 items-center justify-center bg-black p-3 overflow-hidden">
        {(showBefore ? beforeUrl : previewUrl) ? (
          <img
            src={(showBefore ? beforeUrl : previewUrl) || ''}
            alt="GPS Photo Preview"
            className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
          />
        ) : (
          <div className="text-xs text-slate-400">Rendering preview…</div>
        )}
        <span className="absolute left-3 top-3 rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-slate-200 backdrop-blur">
          {showBefore ? 'ORIGINAL (UNMODIFIED)' : 'EXPORT PREVIEW'}
        </span>
      </div>

      {savedNotice && (
        <div
          className={`flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium border-y ${
            savedNotice.type === 'ok'
              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
              : 'bg-red-500/20 text-red-300 border-red-500/30'
          }`}
        >
          <Check className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{savedNotice.text}</span>
        </div>
      )}

      {/* Editor Sub-Tabs */}
      <div className="grid grid-cols-4 border-y border-slate-800 bg-surface-900 text-[11px] font-semibold">
        {[
          { id: 'style', label: 'Overlay', icon: Layers },
          { id: 'location', label: 'Loc & Time', icon: MapPin },
          { id: 'crop', label: 'Crop/Rot', icon: Crop },
          { id: 'meta', label: 'Metadata', icon: Info },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activePanel === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActivePanel(tab.id as typeof activePanel)}
              className={`flex items-center justify-center gap-1.5 py-2.5 border-b-2 transition-colors ${
                active
                  ? 'border-sky-400 text-sky-400 bg-sky-500/5'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {tab.label}
            </button>
          );
        })}
      </div>

      {/* Active Control Panel */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {activePanel === 'style' && (
          <div className="space-y-4">
            {/* Template */}
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Watermark Template
              </label>
              <div className="grid grid-cols-2 gap-2">
                {TEMPLATES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setOverlay({ ...overlay, template: t.id })}
                    className={`rounded-lg border px-3 py-2 text-xs font-medium text-left ${
                      overlay.template === t.id
                        ? 'border-sky-400 bg-sky-500/15 text-white'
                        : 'border-slate-800 bg-surface-900 text-slate-300'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Position */}
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Overlay Position
              </label>
              <div className="flex flex-wrap gap-1.5">
                {POSITIONS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setOverlay({ ...overlay, position: p.id })}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                      overlay.position === p.id
                        ? 'border-sky-400 bg-sky-500/15 text-sky-300'
                        : 'border-slate-800 bg-surface-900 text-slate-400'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Sliders */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-800 bg-surface-900 p-3">
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-slate-400">Overlay Size</span>
                  <span className="font-mono text-white">{Math.round(overlay.scale * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.75}
                  max={1.3}
                  step={0.05}
                  value={overlay.scale}
                  onChange={(e) => setOverlay({ ...overlay, scale: Number(e.target.value) })}
                  className="w-full accent-sky-400"
                />
              </div>

              <div className="rounded-xl border border-slate-800 bg-surface-900 p-3">
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-slate-400">Text Size</span>
                  <span className="font-mono text-white">{Math.round(overlay.textSize * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={1.3}
                  step={0.05}
                  value={overlay.textSize}
                  onChange={(e) => setOverlay({ ...overlay, textSize: Number(e.target.value) })}
                  className="w-full accent-sky-400"
                />
              </div>

              <div className="rounded-xl border border-slate-800 bg-surface-900 p-3">
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-slate-400">Background Opacity</span>
                  <span className="font-mono text-white">{Math.round(overlay.bgOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.95}
                  step={0.05}
                  value={overlay.bgOpacity}
                  onChange={(e) => setOverlay({ ...overlay, bgOpacity: Number(e.target.value) })}
                  className="w-full accent-sky-400"
                />
              </div>

              <div className="rounded-xl border border-slate-800 bg-surface-900 p-3">
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-slate-400">JPEG Quality</span>
                  <span className="font-mono text-white">{Math.round(overlay.jpegQuality * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.7}
                  max={1}
                  step={0.02}
                  value={overlay.jpegQuality}
                  onChange={(e) => setOverlay({ ...overlay, jpegQuality: Number(e.target.value) })}
                  className="w-full accent-sky-400"
                />
              </div>
            </div>

            {/* Text Color & Toggles */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-surface-900 p-3">
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-400">Text Color:</span>
                {TEXT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setOverlay({ ...overlay, textColor: c })}
                    style={{ backgroundColor: c }}
                    className={`h-6 w-6 rounded-full border-2 ${
                      overlay.textColor === c ? 'border-sky-400 scale-110' : 'border-slate-600'
                    }`}
                    aria-label={`Color ${c}`}
                  />
                ))}
              </div>

              <div className="flex flex-wrap gap-3 text-xs text-slate-300">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={overlay.showMapPreview}
                    onChange={(e) => setOverlay({ ...overlay, showMapPreview: e.target.checked })}
                  />
                  Mini Map
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={overlay.showWeather}
                    onChange={(e) => setOverlay({ ...overlay, showWeather: e.target.checked })}
                  />
                  Weather
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={overlay.showLogo}
                    onChange={(e) => setOverlay({ ...overlay, showLogo: e.target.checked })}
                  />
                  Logo
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={overlay.coordFormat === 'dms'}
                    onChange={(e) =>
                      setOverlay({ ...overlay, coordFormat: e.target.checked ? 'dms' : 'decimal' })
                    }
                  />
                  DMS Coords
                </label>
              </div>
            </div>
          </div>
        )}

        {activePanel === 'location' && (
          <LocationTimeEditor
            location={location}
            onChangeLocation={setLocation}
            timestamp={timestamp}
            onChangeTimestamp={setTimestamp}
            savedLocations={savedLocations}
            onSaveFavorite={onSaveFavorite}
            onOpenMapPicker={() => setShowMapPicker(true)}
            liveLocation={liveLocation}
          />
        )}

        {activePanel === 'crop' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-800 bg-surface-900 p-3.5 space-y-2.5">
              <div className="text-xs font-semibold text-white">Rotate Photo</div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setTransform((t) => ({
                      ...t,
                      rotation: (((t.rotation - 90) % 360) + 360) % 360 as 0 | 90 | 180 | 270,
                    }))
                  }
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-surface-950 py-2 text-xs font-medium text-white hover:bg-slate-800"
                >
                  <RotateCcw className="h-4 w-4" /> Rotate Left 90°
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setTransform((t) => ({
                      ...t,
                      rotation: ((t.rotation + 90) % 360) as 0 | 90 | 180 | 270,
                    }))
                  }
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-surface-950 py-2 text-xs font-medium text-white hover:bg-slate-800"
                >
                  <RotateCw className="h-4 w-4" /> Rotate Right 90°
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-surface-900 p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">Aspect Ratio Crop</span>
                <button
                  type="button"
                  onClick={() =>
                    setTransform({
                      rotation: 0,
                      cropPreset: 'original',
                      cropZoom: 1,
                      cropOffsetX: 0,
                      cropOffsetY: 0,
                    })
                  }
                  className="text-[11px] font-medium text-sky-400 hover:underline"
                >
                  Reset Crop
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {CROPS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setTransform((t) => ({ ...t, cropPreset: c }))}
                    className={`rounded-lg border py-2 text-xs font-semibold uppercase ${
                      transform.cropPreset === c
                        ? 'border-sky-400 bg-sky-500/15 text-sky-300'
                        : 'border-slate-700 bg-surface-950 text-slate-300'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>

              <div className="space-y-2.5 pt-1 border-t border-slate-800">
                <div>
                  <div className="mb-1 flex justify-between text-[11px]">
                    <span className="text-slate-400">Crop Zoom</span>
                    <span className="font-mono text-white">
                      {Math.round((transform.cropZoom ?? 1) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={2.5}
                    step={0.05}
                    value={transform.cropZoom ?? 1}
                    onChange={(e) =>
                      setTransform((t) => ({ ...t, cropZoom: Number(e.target.value) }))
                    }
                    className="w-full accent-sky-400"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="mb-1 flex justify-between text-[11px]">
                      <span className="text-slate-400">Pan Left / Right</span>
                      <span className="font-mono text-white">
                        {Math.round((transform.cropOffsetX ?? 0) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={transform.cropOffsetX ?? 0}
                      onChange={(e) =>
                        setTransform((t) => ({ ...t, cropOffsetX: Number(e.target.value) }))
                      }
                      className="w-full accent-sky-400"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-[11px]">
                      <span className="text-slate-400">Pan Up / Down</span>
                      <span className="font-mono text-white">
                        {Math.round((transform.cropOffsetY ?? 0) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={transform.cropOffsetY ?? 0}
                      onChange={(e) =>
                        setTransform((t) => ({ ...t, cropOffsetY: Number(e.target.value) }))
                      }
                      className="w-full accent-sky-400"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activePanel === 'meta' && (
          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-slate-800 bg-surface-900 p-3.5 space-y-2">
              <div className="font-semibold text-white">Actual Capture Metadata (Preserved)</div>
              <div className="text-slate-400">
                Actual Capture Time:{' '}
                <span className="font-mono text-slate-200">{session.actualCapturedAt}</span>
              </div>
              <div className="text-slate-400">
                Actual GPS:{' '}
                <span className="font-mono text-slate-200">
                  {session.actualLocation?.latitude != null
                    ? `${session.actualLocation.latitude.toFixed(6)}, ${session.actualLocation.longitude?.toFixed(6)}`
                    : 'Not recorded'}
                </span>
              </div>
              {session.originalExif?.model && (
                <div className="text-slate-400">
                  Original Camera:{' '}
                  <span className="text-slate-200">
                    {session.originalExif.make} {session.originalExif.model}
                  </span>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-800 bg-surface-900 p-3.5 space-y-2">
              <div className="font-semibold text-white">Displayed / Exported Metadata</div>
              <div className="text-slate-400">
                Location Source:{' '}
                <span className="font-semibold text-amber-300 uppercase">{location.source}</span>
              </div>
              <div className="text-slate-400">
                Timestamp Source:{' '}
                <span className="font-semibold text-amber-300 uppercase">{timestamp.source}</span>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-400">
                Exported JPEGs include GPS EXIF tags and an explicit transparency marker distinguishing
                live GPS from manually adjusted coordinates or time.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Export Bar */}
      <div className="flex items-center gap-2 border-t border-slate-800 bg-surface-900 p-3">
        <button
          type="button"
          disabled={saving}
          onClick={() => handleSaveToAppAndDevice('save-app')}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-surface-850 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
        >
          <Save className="h-4 w-4" /> Save
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => handleSaveToAppAndDevice('download')}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-40"
        >
          <Download className="h-4 w-4" /> {saving ? 'Exporting…' : 'Save to Device (JPEG)'}
        </button>
        {typeof navigator.share === 'function' && (
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSaveToAppAndDevice('share')}
            className="flex items-center justify-center rounded-xl border border-slate-700 bg-surface-850 p-2.5 text-white hover:bg-slate-800 disabled:opacity-40"
            aria-label="Share photo"
          >
            <Share2 className="h-4 w-4" />
          </button>
        )}
      </div>

      <FooterCredit />

      {showMapPicker && (
        <MapPickerModal
          initialLocation={location}
          onSelect={(loc) => setLocation(loc)}
          onClose={() => setShowMapPicker(false)}
        />
      )}
    </div>
  );
};
