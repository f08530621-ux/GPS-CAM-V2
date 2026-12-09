import React, { useEffect, useState } from 'react';
import {
  Download,
  HardDrive,
  ShieldCheck,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { AppSettings, WatermarkPosition, WatermarkTemplate } from '../types';
import { COMMON_TIMEZONES } from '../utils/datetime';
import { estimateStorageUsage } from '../utils/storage';
import { GeoStampLogo } from './Logo';

interface SettingsViewProps {
  settings: AppSettings;
  onChangeSettings: (next: AppSettings) => void;
  onDeleteAllData: () => Promise<void>;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onChangeSettings,
  onDeleteAllData,
  canInstallPwa,
  onInstallPwa,
}) => {
  const [storageInfo, setStorageInfo] = useState<string>('Checking local storage…');
  const [confirmClear, setConfirmClear] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const onOn = () => setOnline(true);
    const onOff = () => setOnline(false);
    window.addEventListener('online', onOn);
    window.addEventListener('offline', onOff);

    estimateStorageUsage().then((est) => {
      if (!est) {
        setStorageInfo('Stored locally in IndexedDB');
        return;
      }
      const usedMb = (est.usedBytes / (1024 * 1024)).toFixed(2);
      const quotaMb = Math.round(est.quotaBytes / (1024 * 1024));
      setStorageInfo(`${usedMb} MB used of ~${quotaMb} MB browser quota`);
    });

    return () => {
      window.removeEventListener('online', onOn);
      window.removeEventListener('offline', onOff);
    };
  }, []);

  return (
    <div className="mx-auto flex h-full w-full max-w-2xl flex-col overflow-y-auto px-4 py-5 space-y-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <GeoStampLogo size={34} />
          <div>
            <h1 className="text-lg font-bold text-white">Settings</h1>
            <p className="text-xs text-slate-400">GeoStamp Pro v1.0.0 • Offline-Ready PWA</p>
          </div>
        </div>
        <span
          className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
            online ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
          }`}
        >
          {online ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          {online ? 'Online' : 'Offline Mode'}
        </span>
      </div>

      {/* PWA Install Banner */}
      {canInstallPwa && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-sky-500/40 bg-sky-500/10 p-4">
          <div>
            <div className="text-sm font-bold text-white">Install GeoStamp Pro App</div>
            <p className="text-xs text-slate-300">
              Add to your Android or iOS home screen for full-screen camera launch & offline use.
            </p>
          </div>
          <button
            type="button"
            onClick={onInstallPwa}
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400"
          >
            <Download className="h-4 w-4" /> Install
          </button>
        </div>
      )}

      {/* Default Overlay Settings */}
      <div className="rounded-2xl border border-slate-800 bg-surface-900 p-4 space-y-4">
        <h2 className="text-xs font-bold uppercase tracking-wide text-slate-400">
          Camera & Watermark Defaults
        </h2>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-slate-300">Default Template</label>
            <select
              value={settings.defaultTemplate}
              onChange={(e) =>
                onChangeSettings({
                  ...settings,
                  defaultTemplate: e.target.value as WatermarkTemplate,
                })
              }
              className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
            >
              <option value="classic-gps">Classic GPS Map</option>
              <option value="compact-badge">Compact Corner Badge</option>
              <option value="survey-banner">Survey Technical Banner</option>
              <option value="minimal-editorial">Minimal Editorial</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-300">Default Position</label>
            <select
              value={settings.defaultPosition}
              onChange={(e) =>
                onChangeSettings({
                  ...settings,
                  defaultPosition: e.target.value as WatermarkPosition,
                })
              }
              className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
            >
              <option value="bottom-full">Bottom Full-Width</option>
              <option value="bottom-left">Bottom Left</option>
              <option value="bottom-right">Bottom Right</option>
              <option value="top-left">Top Left</option>
              <option value="top-right">Top Right</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-300">Coordinate Format</label>
            <select
              value={settings.defaultCoordFormat}
              onChange={(e) =>
                onChangeSettings({
                  ...settings,
                  defaultCoordFormat: e.target.value as 'decimal' | 'dms',
                })
              }
              className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
            >
              <option value="decimal">Decimal Degrees (22.572645°)</option>
              <option value="dms">DMS (22°34'21.5"N)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-300">Default Timezone</label>
            <select
              value={settings.defaultTimezone}
              onChange={(e) =>
                onChangeSettings({ ...settings, defaultTimezone: e.target.value })
              }
              className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz.value} value={tz.value}>
                  {tz.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <div className="mb-1 flex justify-between text-xs">
            <span className="text-slate-300">Default Export JPEG Quality</span>
            <span className="font-mono text-white">
              {Math.round(settings.defaultJpegQuality * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.7}
            max={1}
            step={0.02}
            value={settings.defaultJpegQuality}
            onChange={(e) =>
              onChangeSettings({ ...settings, defaultJpegQuality: Number(e.target.value) })
            }
            className="w-full accent-sky-400"
          />
        </div>

        <div className="space-y-2.5 pt-1 text-xs text-slate-200">
          <label className="flex items-center justify-between cursor-pointer">
            <span>Use 24-hour clock format</span>
            <input
              type="checkbox"
              checked={settings.defaultFormat24h}
              onChange={(e) =>
                onChangeSettings({ ...settings, defaultFormat24h: e.target.checked })
              }
            />
          </label>
          <label className="flex items-center justify-between cursor-pointer">
            <span>Show miniature map preview on Classic GPS card</span>
            <input
              type="checkbox"
              checked={settings.showMapByDefault}
              onChange={(e) =>
                onChangeSettings({ ...settings, showMapByDefault: e.target.checked })
              }
            />
          </label>
          <label className="flex items-center justify-between cursor-pointer">
            <span>Fetch live weather when online (Open-Meteo)</span>
            <input
              type="checkbox"
              checked={settings.showWeatherByDefault}
              onChange={(e) =>
                onChangeSettings({ ...settings, showWeatherByDefault: e.target.checked })
              }
            />
          </label>
          <label className="flex items-center justify-between cursor-pointer">
            <span>Show vertical / horizontal camera spirit level</span>
            <input
              type="checkbox"
              checked={settings.showLevelIndicator}
              onChange={(e) =>
                onChangeSettings({ ...settings, showLevelIndicator: e.target.checked })
              }
            />
          </label>
        </div>
      </div>

      {/* Privacy & Local Data */}
      <div className="rounded-2xl border border-slate-800 bg-surface-900 p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-400">
          <ShieldCheck className="h-4 w-4 text-emerald-400" /> Privacy & Local Storage
        </div>
        <p className="text-xs leading-relaxed text-slate-300">
          All photographs, EXIF processing, and watermark rendering happen 100% locally in your
          browser. Your photos are never uploaded to any server. Online services (OpenStreetMap
          Nominatim & Open-Meteo) are optional and receive only coordinates when resolving addresses
          or weather.
        </p>
        <div className="flex items-center gap-2 rounded-lg bg-surface-950 px-3 py-2 text-xs text-slate-300">
          <HardDrive className="h-4 w-4 text-sky-400 shrink-0" />
          <span>{storageInfo}</span>
        </div>

        {!confirmClear ? (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="flex items-center gap-1.5 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-400 hover:bg-red-500/20"
          >
            <Trash2 className="h-4 w-4" /> Delete All Local Data
          </button>
        ) : (
          <div className="rounded-xl border border-red-500/50 bg-red-500/15 p-3 space-y-2">
            <p className="text-xs font-medium text-red-200">
              Permanently delete all saved photos, saved locations, and settings from this device?
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  await onDeleteAllData();
                  setConfirmClear(false);
                }}
                className="rounded-lg bg-red-500 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-red-400"
              >
                Yes, Delete Everything
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-lg border border-slate-700 bg-surface-900 px-3.5 py-1.5 text-xs text-slate-200"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
