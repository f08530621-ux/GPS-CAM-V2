export type ActiveTab =
  | 'camera'
  | 'custom-camera'
  | 'upload'
  | 'photos'
  | 'locations'
  | 'settings';

export type LocationSource = 'live-gps' | 'custom-manual' | 'exif-original' | 'none';
export type TimeSource = 'live-device' | 'custom-manual' | 'exif-original';

export interface WeatherData {
  temperatureC: number;
  condition: string;
  windKmh?: number;
  fetchedAt: string;
}

export interface LocationData {
  latitude: number | null;
  longitude: number | null;
  accuracy?: number | null;
  altitude?: number | null;
  locationName: string;
  fullAddress: string;
  city: string;
  state?: string;
  country: string;
  source: LocationSource;
  weather?: WeatherData | null;
}

export interface TimestampConfig {
  useAuto: boolean;
  isoString: string; // displayed timestamp
  format24h: boolean;
  timezone: string; // e.g. 'Asia/Kolkata' or 'local'
  source: TimeSource;
}

export type WatermarkTemplate =
  | 'classic-gps'
  | 'compact-badge'
  | 'survey-banner'
  | 'minimal-editorial';

export type WatermarkPosition =
  | 'bottom-full'
  | 'bottom-left'
  | 'bottom-right'
  | 'top-left'
  | 'top-right';

export type CropPreset = 'original' | '1:1' | '4:3' | '16:9' | '3:4' | '9:16';

export interface OverlayConfig {
  template: WatermarkTemplate;
  position: WatermarkPosition;
  scale: number; // 0.7 to 1.35
  textSize: number; // 0.8 to 1.35
  textColor: string;
  bgOpacity: number; // 0 to 0.95
  showMapPreview: boolean;
  showWeather: boolean;
  showLogo: boolean;
  showPin: boolean;
  coordFormat: 'decimal' | 'dms';
  jpegQuality: number; // 0.7 to 1.0
}

export interface EditTransform {
  rotation: 0 | 90 | 180 | 270;
  cropPreset: CropPreset;
}

export interface ExifMetadata {
  make?: string;
  model?: string;
  dateTimeOriginal?: string;
  latitude?: number | null;
  longitude?: number | null;
  software?: string;
  userComment?: string;
}

export interface PhotoRecord {
  id: string;
  createdAt: string;
  mode: 'direct-camera' | 'custom-camera' | 'upload';
  originalBlob: Blob;
  exportedBlob: Blob;
  width: number;
  height: number;
  orientation: 'portrait' | 'landscape';
  actualLocation: LocationData | null;
  displayedLocation: LocationData;
  actualCapturedAt: string;
  displayedTimestamp: TimestampConfig;
  overlayConfig: OverlayConfig;
  originalExif?: ExifMetadata | null;
}

export interface SavedLocation {
  id: string;
  label: string;
  locationName: string;
  fullAddress: string;
  city: string;
  country: string;
  latitude: number;
  longitude: number;
  isFavorite: boolean;
  updatedAt: string;
}

export interface AppSettings {
  defaultTemplate: WatermarkTemplate;
  defaultPosition: WatermarkPosition;
  defaultFormat24h: boolean;
  defaultCoordFormat: 'decimal' | 'dms';
  defaultJpegQuality: number;
  showWeatherByDefault: boolean;
  showMapByDefault: boolean;
  showLevelIndicator: boolean;
  defaultTimezone: string;
}

export interface EditorSession {
  sourceMode: 'direct-camera' | 'custom-camera' | 'upload';
  originalBlob: Blob;
  originalFileName: string;
  actualCapturedAt: string;
  actualLocation: LocationData | null;
  displayedLocation: LocationData;
  timestampConfig: TimestampConfig;
  originalExif?: ExifMetadata | null;
  existingPhotoId?: string;
}
