import React, { useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileImage, MapPin, Upload } from 'lucide-react';
import type { AppSettings, EditorSession, LocationData } from '../types';
import { readExifFromFile } from '../utils/exif';
import { reverseGeocode } from '../utils/geocoding';

interface UploadViewProps {
  liveLocation: LocationData;
  customLocation: LocationData;
  settings: AppSettings;
  onStartEditor: (session: EditorSession) => void;
}

export const UploadView: React.FC<UploadViewProps> = ({
  liveLocation,
  customLocation,
  settings,
  onStartEditor,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  const processFile = async (file: File) => {
    setErrorMsg(null);
    setInfoMsg(null);

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const mime = file.type.toLowerCase();

    if (ext === 'heic' || ext === 'heif' || mime.includes('heic') || mime.includes('heif')) {
      setErrorMsg(
        'HEIC/HEIF photos are not natively decoded by most web browsers. Please convert the image to JPEG or PNG (on iPhone: Settings → Camera → Formats → Most Compatible, or share as JPEG) and upload again.'
      );
      return;
    }

    const supported =
      mime === 'image/jpeg' ||
      mime === 'image/jpg' ||
      mime === 'image/png' ||
      mime === 'image/webp' ||
      ['jpg', 'jpeg', 'png', 'webp'].includes(ext);

    if (!supported) {
      setErrorMsg(
        `Unsupported file format (${file.type || ext || 'unknown'}). Please upload a JPEG or PNG photograph.`
      );
      return;
    }

    setProcessing(true);
    try {
      const exif = await readExifFromFile(file);
      const nowIso = new Date().toISOString();

      let initialLocation: LocationData =
        customLocation.latitude !== null
          ? { ...customLocation, source: 'custom-manual' }
          : liveLocation.latitude !== null
          ? { ...liveLocation }
          : {
              latitude: null,
              longitude: null,
              locationName: 'Add Custom Location',
              fullAddress: 'Enter coordinates or search address in editor',
              city: '',
              country: '',
              source: 'custom-manual',
            };

      let actualLoc: LocationData | null = null;

      if (exif && exif.latitude != null && exif.longitude != null) {
        const geo = navigator.onLine ? await reverseGeocode(exif.latitude, exif.longitude) : null;
        const exifLoc: LocationData = {
          latitude: exif.latitude,
          longitude: exif.longitude,
          locationName:
            geo?.locationName || `EXIF GPS (${exif.latitude.toFixed(4)}°, ${exif.longitude.toFixed(4)}°)`,
          fullAddress:
            geo?.fullAddress || `Lat ${exif.latitude.toFixed(6)}, Long ${exif.longitude.toFixed(6)}`,
          city: geo?.city || '',
          state: geo?.state || '',
          country: geo?.country || '',
          source: 'exif-original',
        };
        initialLocation = exifLoc;
        actualLoc = exifLoc;
        setInfoMsg('Original EXIF GPS coordinates detected and loaded from photo.');
      }

      // Parse EXIF DateTimeOriginal (YYYY:MM:DD HH:MM:SS) if present
      let initialIso = nowIso;
      let timeSource: 'live-device' | 'exif-original' | 'custom-manual' = 'live-device';
      if (exif?.dateTimeOriginal) {
        const normalized = exif.dateTimeOriginal.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3');
        const parsed = new Date(normalized);
        if (!Number.isNaN(parsed.getTime())) {
          initialIso = parsed.toISOString();
          timeSource = 'exif-original';
        }
      }

      onStartEditor({
        sourceMode: 'upload',
        originalBlob: file,
        originalFileName: file.name,
        actualCapturedAt: exif?.dateTimeOriginal ? initialIso : nowIso,
        actualLocation: actualLoc,
        displayedLocation: initialLocation,
        timestampConfig: {
          useAuto: timeSource === 'live-device',
          isoString: initialIso,
          format24h: settings.defaultFormat24h,
          timezone: settings.defaultTimezone,
          source: timeSource,
        },
        originalExif: exif,
      });
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-xl flex-col overflow-y-auto px-4 py-6 space-y-5">
      <div>
        <h1 className="text-lg font-bold text-white">Upload Existing Photo</h1>
        <p className="mt-1 text-xs text-slate-400">
          Add a GPS Camera overlay, custom coordinates, or timestamp to any JPEG or PNG photo from
          your device. Your original file is never modified.
        </p>
      </div>

      {/* Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const f = e.dataTransfer.files?.[0];
          if (f) processFile(f);
        }}
        onClick={() => inputRef.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-10 text-center transition-colors ${
          dragging
            ? 'border-sky-400 bg-sky-500/10'
            : 'border-slate-700 bg-surface-900 hover:border-sky-500/70 hover:bg-surface-850'
        }`}
      >
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-400">
          <Upload className="h-7 w-7" />
        </div>
        <h2 className="mt-4 text-sm font-semibold text-white">
          {processing ? 'Reading photo & EXIF metadata…' : 'Tap to choose photo or drag & drop'}
        </h2>
        <p className="mt-1 text-xs text-slate-400">Supports JPEG & PNG • Processed 100% locally on device</p>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.heic"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) processFile(f);
            e.target.value = '';
          }}
        />
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <p className="leading-relaxed">{errorMsg}</p>
        </div>
      )}

      {infoMsg && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <p>{infoMsg}</p>
        </div>
      )}

      {/* Feature Highlights */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-surface-900 p-3.5 space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <FileImage className="h-4 w-4 text-sky-400" /> Preserves Original EXIF
          </div>
          <p className="text-[11px] leading-relaxed text-slate-400">
            Reads existing GPS coordinates & capture date automatically and keeps your original image untouched.
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-surface-900 p-3.5 space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <MapPin className="h-4 w-4 text-sky-400" /> Transparent Labeling
          </div>
          <p className="text-[11px] leading-relaxed text-slate-400">
            Manually entered locations and times are clearly marked so edited overlays are never confused with live GPS.
          </p>
        </div>
      </div>
    </div>
  );
};
