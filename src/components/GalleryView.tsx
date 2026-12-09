import React, { useEffect, useState } from 'react';
import {
  Camera,
  Download,
  Edit3,
  Eye,
  Image as ImageIcon,
  MapPin,
  Trash2,
  X,
} from 'lucide-react';
import type { PhotoRecord } from '../types';
import { formatCoordinates } from '../utils/coordinates';
import { formatStampDateTime } from '../utils/datetime';
import { saveBlobToDevice } from '../utils/overlayRenderer';

interface GalleryViewProps {
  photos: PhotoRecord[];
  onDeletePhoto: (id: string) => Promise<void>;
  onReEditPhoto: (record: PhotoRecord) => void;
  onGoToCamera: () => void;
}

export const GalleryView: React.FC<GalleryViewProps> = ({
  photos,
  onDeletePhoto,
  onReEditPhoto,
  onGoToCamera,
}) => {
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<PhotoRecord | null>(null);
  const [viewOriginal, setViewOriginal] = useState(false);
  const [modalImgUrl, setModalImgUrl] = useState<string | null>(null);

  useEffect(() => {
    const urls: Record<string, string> = {};
    photos.forEach((p) => {
      urls[p.id] = URL.createObjectURL(p.exportedBlob);
    });
    setThumbUrls(urls);
    return () => {
      Object.values(urls).forEach((u) => URL.revokeObjectURL(u));
    };
  }, [photos]);

  useEffect(() => {
    if (!selected) {
      setModalImgUrl(null);
      return;
    }
    const url = URL.createObjectURL(viewOriginal ? selected.originalBlob : selected.exportedBlob);
    setModalImgUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selected, viewOriginal]);

  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col overflow-y-auto px-4 py-5 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-white">My Photos</h1>
          <p className="text-xs text-slate-400">
            Stored locally on your device ({photos.length} {photos.length === 1 ? 'photo' : 'photos'})
          </p>
        </div>
      </div>

      {photos.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-slate-800 bg-surface-900 p-10 text-center space-y-3">
          <ImageIcon className="h-10 w-10 text-slate-600" />
          <div className="text-sm font-semibold text-white">No saved photos yet</div>
          <p className="max-w-xs text-xs text-slate-400">
            Capture a photo with Direct Camera, Custom Camera, or upload an existing photo to stamp it.
          </p>
          <button
            type="button"
            onClick={onGoToCamera}
            className="flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400"
          >
            <Camera className="h-4 w-4" /> Open Camera
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((photo) => {
            const isManual =
              photo.displayedLocation.source === 'custom-manual' ||
              photo.displayedTimestamp.source === 'custom-manual';
            return (
              <button
                key={photo.id}
                type="button"
                onClick={() => {
                  setSelected(photo);
                  setViewOriginal(false);
                }}
                className="group relative aspect-[3/4] overflow-hidden rounded-xl border border-slate-800 bg-surface-900 text-left hover:border-sky-500"
              >
                {thumbUrls[photo.id] && (
                  <img
                    src={thumbUrls[photo.id]}
                    alt={photo.displayedLocation.locationName}
                    className="h-full w-full object-cover transition-transform group-hover:scale-105"
                  />
                )}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent p-2.5">
                  <div className="flex items-center gap-1 text-[10px] font-semibold text-white truncate">
                    <MapPin className="h-3 w-3 shrink-0 text-sky-400" />
                    <span className="truncate">{photo.displayedLocation.locationName || 'Photo'}</span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between text-[9px] text-slate-300">
                    <span>{new Date(photo.createdAt).toLocaleDateString()}</span>
                    <span
                      className={`rounded px-1 py-0.2 font-bold uppercase ${
                        isManual ? 'bg-amber-500/25 text-amber-300' : 'bg-emerald-500/25 text-emerald-300'
                      }`}
                    >
                      {isManual ? 'Custom' : 'Live'}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex flex-col bg-surface-950/95 backdrop-blur-sm">
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
            <div className="truncate pr-2">
              <div className="truncate text-sm font-bold text-white">
                {selected.displayedLocation.locationName}
              </div>
              <div className="text-[11px] text-slate-400">
                {selected.width}×{selected.height} • {selected.orientation}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setViewOriginal((v) => !v)}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                  viewOriginal
                    ? 'bg-amber-500 text-slate-950'
                    : 'border border-slate-700 bg-surface-900 text-slate-200'
                }`}
              >
                <Eye className="h-3.5 w-3.5" /> {viewOriginal ? 'Original' : 'Stamped'}
              </button>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="flex flex-1 items-center justify-center bg-black p-3 overflow-hidden">
            {modalImgUrl && (
              <img
                src={modalImgUrl}
                alt="Selected photo"
                className="max-h-full max-w-full rounded-lg object-contain"
              />
            )}
          </div>

          {/* Metadata Summary */}
          <div className="border-t border-slate-800 bg-surface-900 p-4 space-y-3">
            <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
              <div className="rounded-lg border border-slate-800 bg-surface-950 p-2.5">
                <div className="text-[10px] font-bold uppercase text-sky-400">Displayed on Photo</div>
                <div className="mt-1 font-mono text-[11px] text-white">
                  {formatCoordinates(
                    selected.displayedLocation.latitude,
                    selected.displayedLocation.longitude,
                    selected.overlayConfig.coordFormat
                  ).combined}
                </div>
                <div className="text-[11px] text-slate-400">
                  {formatStampDateTime(
                    selected.displayedTimestamp.isoString,
                    selected.displayedTimestamp.format24h,
                    selected.displayedTimestamp.timezone
                  ).fullLine}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-surface-950 p-2.5">
                <div className="text-[10px] font-bold uppercase text-slate-400">Actual Capture Record</div>
                <div className="mt-1 font-mono text-[11px] text-slate-200">
                  {selected.actualLocation?.latitude != null
                    ? `${selected.actualLocation.latitude.toFixed(6)}, ${selected.actualLocation.longitude?.toFixed(6)}`
                    : 'Not recorded'}
                </div>
                <div className="text-[11px] text-slate-400">
                  Captured: {new Date(selected.actualCapturedAt).toLocaleString()}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  saveBlobToDevice(
                    selected.exportedBlob,
                    `GeoStamp_${selected.id}.jpg`,
                    false
                  )
                }
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-sky-400"
              >
                <Download className="h-4 w-4" /> Download Stamped
              </button>
              <button
                type="button"
                onClick={() => {
                  const rec = selected;
                  setSelected(null);
                  onReEditPhoto(rec);
                }}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-surface-850 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Edit3 className="h-4 w-4" /> Re-Edit
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onDeletePhoto(selected.id);
                  setSelected(null);
                }}
                className="flex items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-red-400 hover:bg-red-500/20"
                aria-label="Delete photo"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
