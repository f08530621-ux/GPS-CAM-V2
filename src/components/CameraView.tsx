import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Clock,
  Compass,
  Flashlight,
  FlashlightOff,
  Image as ImageIcon,
  MapPin,
  RefreshCw,
  SlidersHorizontal,
  SwitchCamera,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import type {
  AppSettings,
  EditorSession,
  LocationData,
  SavedLocation,
  TimestampConfig,
} from '../types';
import { useDeviceOrientation } from '../hooks/useDeviceOrientation';
import { countryToFlagEmoji, encodeShortPlusCode, formatCoordinates } from '../utils/coordinates';
import { formatStampDateTime } from '../utils/datetime';
import { GeoStampLogo } from './Logo';
import { LocationTimeEditor } from './LocationTimeEditor';

interface CameraViewProps {
  mode: 'direct' | 'custom';
  liveLocation: LocationData;
  gpsLoading: boolean;
  gpsError: string | null;
  onRefreshGps: () => void;
  customLocation: LocationData;
  onChangeCustomLocation: (loc: LocationData) => void;
  customTimestamp: TimestampConfig;
  onChangeCustomTimestamp: (ts: TimestampConfig) => void;
  savedLocations: SavedLocation[];
  onSaveFavorite: (loc: LocationData) => void;
  onOpenMapPicker: () => void;
  settings: AppSettings;
  onCaptured: (session: EditorSession) => void;
  onOpenGallery: () => void;
  onSwitchToUpload: () => void;
  lastPhotoThumbUrl?: string | null;
}

type ResolutionPreset = 'auto' | '720p' | '1080p' | '4k';
type FrameLock = 'auto' | 'portrait' | 'landscape';

function getMapPreviewTileUrl(latitude: number, longitude: number, zoom = 16): string {
  const safeLat = Math.max(-85.05112878, Math.min(85.05112878, latitude));
  const n = Math.pow(2, zoom);
  const x = Math.floor(((longitude + 180) / 360) * n);
  const latRad = (safeLat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2) * n);
  return 'https://tile.openstreetmap.org/' + zoom + '/' + x + '/' + y + '.png';
}

const RESOLUTION_MAP: Record<ResolutionPreset, { width?: number; height?: number; label: string }> = {
  auto: { label: 'Auto' },
  '720p': { width: 1280, height: 720, label: 'HD' },
  '1080p': { width: 1920, height: 1080, label: 'FHD' },
  '4k': { width: 3840, height: 2160, label: '4K' },
};

export const CameraView: React.FC<CameraViewProps> = ({
  mode,
  liveLocation,
  gpsLoading,
  gpsError,
  onRefreshGps,
  customLocation,
  onChangeCustomLocation,
  customTimestamp,
  onChangeCustomTimestamp,
  savedLocations,
  onSaveFavorite,
  onOpenMapPicker,
  settings,
  onCaptured,
  onOpenGallery,
  onSwitchToUpload,
  lastPhotoThumbUrl,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [resolution, setResolution] = useState<ResolutionPreset>('1080p');
  const [frameLock, setFrameLock] = useState<FrameLock>('auto');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number; step: number } | null>(null);
  const [zoomValue, setZoomValue] = useState(1);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [startingCamera, setStartingCamera] = useState(true);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [showCustomDrawer, setShowCustomDrawer] = useState(false);
  const [nowIso, setNowIso] = useState(() => new Date().toISOString());
  const [mapTileFailed, setMapTileFailed] = useState(false);

  useEffect(() => {
    setMapTileFailed(false);
  }, [mode, liveLocation.latitude, liveLocation.longitude, customLocation.latitude, customLocation.longitude]);

  const levelState = useDeviceOrientation();
  const effectiveOrientation: 'portrait' | 'landscape' =
    frameLock === 'auto' ? levelState.orientation : frameLock;

  // Live ticking clock for overlay preview
  useEffect(() => {
    const id = window.setInterval(() => setNowIso(new Date().toISOString()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    stopStream();
    setStartingCamera(true);
    setCameraError(null);
    setTorchSupported(false);
    setTorchOn(false);
    setZoomRange(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStartingCamera(false);
      setCameraError(
        'Camera API is unavailable. Ensure you opened this app over HTTPS (or localhost) on a device with a camera.'
      );
      return;
    }

    const resCfg = RESOLUTION_MAP[resolution];
    const videoConstraints: MediaTrackConstraints = {
      facingMode: { ideal: facingMode },
      ...(resCfg.width ? { width: { ideal: resCfg.width } } : {}),
      ...(resCfg.height ? { height: { ideal: resCfg.height } } : {}),
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false,
      });
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      const track = stream.getVideoTracks()[0];
      if (track && typeof track.getCapabilities === 'function') {
        const caps = track.getCapabilities() as MediaTrackCapabilities & {
          torch?: boolean;
          zoom?: { min: number; max: number; step: number };
        };
        if (caps.torch) setTorchSupported(true);
        if (caps.zoom && typeof caps.zoom.min === 'number' && typeof caps.zoom.max === 'number') {
          setZoomRange({
            min: caps.zoom.min,
            max: Math.min(caps.zoom.max, 8),
            step: caps.zoom.step || 0.1,
          });
          setZoomValue(caps.zoom.min);
        }
      }
      setStartingCamera(false);
    } catch (err) {
      setStartingCamera(false);
      const e = err as DOMException;
      if (e?.name === 'NotAllowedError' || e?.name === 'PermissionDeniedError') {
        setCameraError(
          'Camera permission was denied. Allow camera access in your browser site settings and tap Retry.'
        );
      } else if (e?.name === 'NotFoundError') {
        setCameraError('No camera hardware detected on this device. You can still use Upload Photo mode.');
      } else {
        setCameraError(e?.message || 'Unable to start camera stream.');
      }
    }
  }, [facingMode, resolution, stopStream]);

  useEffect(() => {
    startCamera();
    return () => stopStream();
  }, [startCamera, stopStream]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleZoomChange = async (val: number) => {
    setZoomValue(val);
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({
        advanced: [{ zoom: val } as MediaTrackConstraintSet],
      });
    } catch {
      // ignore unsupported live zoom
    }
  };

  const activeLocation: LocationData = mode === 'custom' ? customLocation : liveLocation;
  const activeTimestamp: TimestampConfig =
    mode === 'custom'
      ? {
          ...customTimestamp,
          isoString: customTimestamp.useAuto ? nowIso : customTimestamp.isoString,
        }
      : {
          useAuto: true,
          isoString: nowIso,
          format24h: settings.defaultFormat24h,
          timezone: settings.defaultTimezone,
          source: 'live-device',
        };

  const handleCapture = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    setShutterFlash(true);
    window.setTimeout(() => setShutterFlash(false), 160);

    const vw = video.videoWidth;
    const vh = video.videoHeight;

    // Ensure captured aspect aligns with vertical (portrait) or horizontal (landscape) framing
    let sx = 0;
    let sy = 0;
    let sw = vw;
    let sh = vh;

    if (effectiveOrientation === 'portrait' && vw > vh) {
      // Crop center 3:4 vertical frame from landscape sensor if user holds phone vertically or locks portrait
      sw = Math.round(vh * 0.75);
      sx = Math.round((vw - sw) / 2);
    } else if (effectiveOrientation === 'landscape' && vh > vw) {
      // Crop center 4:3 horizontal frame if user holds phone horizontally or locks landscape
      sh = Math.round(vw * 0.75);
      sy = Math.round((vh - sh) / 2);
    }

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d')!;

    if (facingMode === 'user') {
      ctx.translate(sw, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.96)
    );
    if (!blob) return;

    const captureIso = new Date().toISOString();
    onCaptured({
      sourceMode: mode === 'custom' ? 'custom-camera' : 'direct-camera',
      originalBlob: blob,
      originalFileName: `GeoStamp_${captureIso.replace(/[:.]/g, '-').slice(0, 19)}.jpg`,
      actualCapturedAt: captureIso,
      actualLocation: liveLocation.latitude !== null ? { ...liveLocation } : null,
      displayedLocation: { ...activeLocation },
      timestampConfig: {
        ...activeTimestamp,
        isoString: activeTimestamp.useAuto ? captureIso : activeTimestamp.isoString,
      },
    });
  };

  const coords = formatCoordinates(
    activeLocation.latitude,
    activeLocation.longitude,
    settings.defaultCoordFormat
  );
  const dt = formatStampDateTime(
    activeTimestamp.isoString,
    activeTimestamp.format24h,
    activeTimestamp.timezone
  );

  const isManual =
    activeLocation.source === 'custom-manual' || activeTimestamp.source === 'custom-manual';

  return (
    <div className="relative flex h-full w-full flex-col bg-black overflow-hidden">
      {/* Top Camera HUD Bar */}
      <div className="z-20 flex items-center justify-between gap-2 bg-gradient-to-b from-black/85 via-black/50 to-transparent px-3 pt-3 pb-4">
        <div className="flex items-center gap-2">
          <GeoStampLogo size={26} />
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold tracking-tight text-white">GeoStamp Pro</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                  mode === 'custom'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                }`}
              >
                {mode === 'custom' ? 'Custom Mode' : 'Live GPS'}
              </span>
            </div>
            <div className="text-[10px] text-slate-300">
              {effectiveOrientation === 'portrait' ? 'Vertical (Portrait)' : 'Horizontal (Landscape)'}
              {levelState.sensorActive ? ` • ${levelState.tiltDeg > 0 ? '+' : ''}${levelState.tiltDeg}°` : ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Orientation Lock Pill */}
          <button
            type="button"
            onClick={() =>
              setFrameLock((prev) =>
                prev === 'auto' ? 'portrait' : prev === 'portrait' ? 'landscape' : 'auto'
              )
            }
            className="rounded-lg bg-black/60 border border-white/15 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:bg-black/80"
            title="Switch Vertical / Horizontal Frame Level"
          >
            {frameLock === 'auto' ? 'AUTO' : frameLock === 'portrait' ? 'VERT' : 'HORIZ'}
          </button>

          {/* Resolution Selector */}
          <button
            type="button"
            onClick={() =>
              setResolution((prev) =>
                prev === 'auto' ? '720p' : prev === '720p' ? '1080p' : prev === '1080p' ? '4k' : 'auto'
              )
            }
            className="rounded-lg bg-black/60 border border-white/15 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:bg-black/80"
            title="Camera resolution"
          >
            {RESOLUTION_MAP[resolution].label}
          </button>

          {/* Torch / Flash */}
          {torchSupported && (
            <button
              type="button"
              onClick={toggleTorch}
              className={`rounded-lg p-1.5 border ${
                torchOn
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-black/60 text-white border-white/15'
              }`}
              aria-label="Toggle flash"
            >
              {torchOn ? <Flashlight className="h-4 w-4" /> : <FlashlightOff className="h-4 w-4" />}
            </button>
          )}

          {/* Refresh GPS */}
          {mode === 'direct' && (
            <button
              type="button"
              onClick={onRefreshGps}
              className="rounded-lg bg-black/60 border border-white/15 p-1.5 text-white hover:bg-black/80"
              aria-label="Refresh GPS"
            >
              <RefreshCw className={`h-4 w-4 ${gpsLoading ? 'animate-spin text-sky-400' : ''}`} />
            </button>
          )}
        </div>
      </div>

      {/* Mode 2: Custom Location / Time Quick Action Strip */}
      {mode === 'custom' && (
        <div className="z-20 mx-3 mb-1 flex items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-surface-900/90 px-3 py-2 backdrop-blur">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
              <MapPin className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                {customLocation.locationName || 'Tap Edit to set custom location'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
              <Clock className="h-3 w-3 shrink-0" />
              <span className="truncate">
                {customTimestamp.useAuto ? 'Auto Current Time' : dt.fullLine}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowCustomDrawer(true)}
            className="flex shrink-0 items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" /> Set Location / Time
          </button>
        </div>
      )}

      {/* GPS Warning Banner if Denied */}
      {mode === 'direct' && gpsError && (
        <div className="z-20 mx-3 mb-1 flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/15 px-3 py-1.5 text-[11px] text-amber-200 backdrop-blur">
          <span className="truncate">{gpsError}</span>
          <button
            type="button"
            onClick={onRefreshGps}
            className="shrink-0 font-semibold text-amber-300 underline"
          >
            Retry
          </button>
        </div>
      )}

      {/* Live Video Viewfinder */}
      <div className="relative flex-1 overflow-hidden bg-black flex items-center justify-center">
        {cameraError ? (
          <div className="mx-6 max-w-sm rounded-2xl border border-slate-800 bg-surface-900 p-5 text-center space-y-3">
            <AlertCircle className="mx-auto h-9 w-9 text-amber-400" />
            <h3 className="text-sm font-semibold text-white">Camera Unavailable</h3>
            <p className="text-xs leading-relaxed text-slate-400">{cameraError}</p>
            <div className="flex gap-2 justify-center pt-1">
              <button
                type="button"
                onClick={startCamera}
                className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
              >
                Retry Camera
              </button>
              <button
                type="button"
                onClick={onSwitchToUpload}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-surface-850 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                <Upload className="h-3.5 w-3.5" /> Upload Photo
              </button>
            </div>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`h-full w-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
            />

            {/* Spirit Level Horizon Indicator (Adapts for Vertical Portrait vs Horizontal Landscape) */}
            {settings.showLevelIndicator && !startingCamera && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div
                  className="flex items-center gap-2 transition-transform duration-75"
                  style={{ transform: `rotate(${-levelState.tiltDeg}deg)` }}
                >
                  <div
                    className={`h-[2px] w-10 rounded-full ${
                      levelState.isLevel ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-white/60'
                    }`}
                  />
                  <div
                    className={`flex h-6 items-center gap-1 rounded-full border px-2 text-[10px] font-mono font-bold backdrop-blur-sm ${
                      levelState.isLevel
                        ? 'border-emerald-400/80 bg-emerald-500/20 text-emerald-300'
                        : 'border-white/30 bg-black/45 text-white/90'
                    }`}
                  >
                    <Compass className="h-3 w-3" />
                    {effectiveOrientation === 'portrait' ? 'VERT' : 'HORIZ'}{' '}
                    {levelState.isLevel ? 'LEVEL' : `${Math.abs(levelState.tiltDeg).toFixed(0)}°`}
                  </div>
                  <div
                    className={`h-[2px] w-10 rounded-full ${
                      levelState.isLevel ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-white/60'
                    }`}
                  />
                </div>
              </div>
            )}

            {/* Shutter flash feedback */}
            {shutterFlash && <div className="pointer-events-none absolute inset-0 bg-white/80 z-30" />}

            {/* Zoom slider (when device supports hardware zoom) */}
            {zoomRange && (
              <div className="absolute right-3 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-1.5 rounded-full bg-black/55 px-1.5 py-2.5 backdrop-blur">
                <ZoomIn className="h-3.5 w-3.5 text-slate-300" />
                <input
                  type="range"
                  min={zoomRange.min}
                  max={zoomRange.max}
                  step={zoomRange.step}
                  value={zoomValue}
                  onChange={(e) => handleZoomChange(Number(e.target.value))}
                  className="h-24 w-1.5 accent-sky-400 [writing-mode:vertical-lr] rotate-180"
                  aria-label="Camera zoom"
                />
                <span className="font-mono text-[10px] text-white">{zoomValue.toFixed(1)}x</span>
              </div>
            )}

            {/* Authentic Live GPS Map Camera Overlay Preview */}
            <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-10">
              <div className="mx-auto max-w-lg flex items-end gap-2">
                {settings.showMapByDefault && (
                  <button
                    type="button"
                    onClick={onOpenMapPicker}
                    aria-label={activeLocation.latitude !== null ? 'Change map location' : 'Set location on map'}
                    className="pointer-events-auto relative h-[86px] w-[86px] shrink-0 overflow-hidden rounded-lg border border-white/20 bg-gradient-to-br from-slate-700 via-slate-800 to-slate-950 shadow-xl flex items-center justify-center"
                  >
                    {activeLocation.latitude !== null && activeLocation.longitude !== null && !mapTileFailed ? (
                      <img
                        src={getMapPreviewTileUrl(activeLocation.latitude, activeLocation.longitude)}
                        alt="Map tile for selected location"
                        className="absolute inset-0 h-full w-full object-cover"
                        loading="lazy"
                        onError={() => setMapTileFailed(true)}
                      />
                    ) : (
                      <div className="absolute inset-0 opacity-30" style={{ backgroundImage: 'linear-gradient(35deg, transparent 45%, #94a3b8 46%, #94a3b8 48%, transparent 49%), linear-gradient(120deg, transparent 45%, #94a3b8 46%, #94a3b8 48%, transparent 49%)', backgroundSize: '32px 32px' }} />
                    )}
                    {activeLocation.latitude !== null && activeLocation.longitude !== null ? (
                      <MapPin className="relative z-10 h-7 w-7 fill-red-500 text-red-950 drop-shadow-md" />
                    ) : (
                      <span className="relative z-10 rounded-md bg-black/70 px-2 py-1 text-[10px] font-bold text-white">Set Location</span>
                    )}
                    <span className="absolute bottom-0 inset-x-0 bg-black/70 px-1 py-0.5 text-[8px] text-white/90">
                      {activeLocation.latitude !== null ? (mapTileFailed ? 'Map unavailable' : '© OpenStreetMap') : 'Tap to choose'}
                    </span>
                  </button>
                )}

                <div className="min-w-0 flex-1 flex flex-col items-end">
                  {/* Top-Right Brand Tab */}
                  <div className="mb-[-2px] flex items-center gap-1 rounded-t-md bg-black/75 px-2 py-0.5 text-[9px] font-semibold backdrop-blur-sm">
                    <GeoStampLogo size={12} />
                    <span className={isManual ? 'text-amber-300' : 'text-white'}>
                      {isManual ? 'GeoStamp • Custom' : 'GeoStamp Camera'}
                    </span>
                  </div>

                  {/* Main Dark Translucent Info Card */}
                  <div className="w-full rounded-lg rounded-tr-none bg-black/65 px-3 py-2 backdrop-blur-sm shadow-xl space-y-0.5">
                    <div className="truncate text-[14px] font-medium leading-tight text-white">
                      {activeLocation.locationName || 'Locating GPS…'}{' '}
                      {countryToFlagEmoji(activeLocation.country)}
                    </div>
                    <p className="truncate text-[10px] leading-snug text-white/90">
                      {activeLocation.latitude !== null && activeLocation.longitude !== null
                        ? `${encodeShortPlusCode(activeLocation.latitude, activeLocation.longitude)}, `
                        : ''}
                      {activeLocation.fullAddress || 'Acquiring address details…'}
                    </p>
                    <div className="text-[10px] leading-snug text-white/95">
                      {coords.latText} {coords.lngText}
                    </div>
                    <div className="truncate text-[10px] leading-snug text-white/90">
                      {dt.fullLine}
                      {settings.showWeatherByDefault && activeLocation.weather
                        ? ` • ${activeLocation.weather.temperatureC}°C`
                        : ''}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Bottom Camera Controls Bar */}
      <div className="z-20 flex items-center justify-around bg-surface-950 px-6 py-4 border-t border-slate-800/80">
        {/* Recent Photo Thumbnail */}
        <button
          type="button"
          onClick={onOpenGallery}
          className="relative flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl border border-slate-700 bg-surface-900 hover:border-sky-500"
          aria-label="Open My Photos"
        >
          {lastPhotoThumbUrl ? (
            <img src={lastPhotoThumbUrl} alt="Last capture" className="h-full w-full object-cover" />
          ) : (
            <ImageIcon className="h-5 w-5 text-slate-400" />
          )}
        </button>

        {/* Primary Shutter Button */}
        <button
          type="button"
          onClick={handleCapture}
          disabled={Boolean(cameraError) || startingCamera}
          className="group relative flex h-[70px] w-[70px] items-center justify-center rounded-full border-[4px] border-white/90 p-1 active:scale-95 transition-transform disabled:opacity-40"
          aria-label="Capture photo"
        >
          <span
            className={`h-full w-full rounded-full transition-colors ${
              mode === 'custom'
                ? 'bg-amber-400 group-hover:bg-amber-300'
                : 'bg-white group-hover:bg-sky-100'
            }`}
          />
          <Camera className="pointer-events-none absolute h-6 w-6 text-slate-950/75" />
        </button>

        {/* Switch Front / Rear Camera */}
        <button
          type="button"
          onClick={() => setFacingMode((f) => (f === 'environment' ? 'user' : 'environment'))}
          className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-700 bg-surface-900 text-white hover:bg-slate-800"
          aria-label="Switch front or rear camera"
        >
          <SwitchCamera className="h-5 w-5" />
        </button>
      </div>

      {/* Custom Location & Date/Time Slide-Over Drawer (Mode 2) */}
      {showCustomDrawer && (
        <div className="fixed inset-0 z-40 flex flex-col justify-end bg-black/70 backdrop-blur-sm">
          <div className="max-h-[85vh] overflow-y-auto rounded-t-2xl border-t border-slate-700 bg-surface-950 p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">Custom Camera Settings</h3>
                <p className="text-[11px] text-slate-400">
                  Manual location and time are transparently labeled on the photo & EXIF.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomDrawer(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <LocationTimeEditor
              location={customLocation}
              onChangeLocation={onChangeCustomLocation}
              timestamp={customTimestamp}
              onChangeTimestamp={onChangeCustomTimestamp}
              savedLocations={savedLocations}
              onSaveFavorite={onSaveFavorite}
              onOpenMapPicker={onOpenMapPicker}
              liveLocation={liveLocation}
            />

            <button
              type="button"
              onClick={() => setShowCustomDrawer(false)}
              className="w-full rounded-xl bg-sky-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400"
            >
              Done — Return to Camera
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
