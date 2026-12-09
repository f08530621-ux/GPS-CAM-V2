import type { AppSettings, PhotoRecord, SavedLocation } from '../types';

const DB_NAME = 'GeoStampProDB';
const DB_VERSION = 1;
const STORE_PHOTOS = 'photos';
const STORE_LOCATIONS = 'locations';
const SETTINGS_KEY = 'geostamp_pro_settings_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  defaultTemplate: 'classic-gps',
  defaultPosition: 'bottom-full',
  defaultFormat24h: false,
  defaultCoordFormat: 'decimal',
  defaultJpegQuality: 0.92,
  showWeatherByDefault: true,
  showMapByDefault: true,
  showLevelIndicator: true,
  defaultTimezone: 'local',
};

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
        const photosStore = db.createObjectStore(STORE_PHOTOS, { keyPath: 'id' });
        photosStore.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_LOCATIONS)) {
        const locStore = db.createObjectStore(STORE_LOCATIONS, { keyPath: 'id' });
        locStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function savePhotoRecord(record: PhotoRecord): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PHOTOS, 'readwrite');
    tx.objectStore(STORE_PHOTOS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listPhotoRecords(): Promise<PhotoRecord[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PHOTOS, 'readonly');
    const req = tx.objectStore(STORE_PHOTOS).getAll();
    req.onsuccess = () => {
      const items = (req.result as PhotoRecord[]) || [];
      items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deletePhotoRecord(id: string): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PHOTOS, 'readwrite');
    tx.objectStore(STORE_PHOTOS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveLocationItem(loc: SavedLocation): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_LOCATIONS, 'readwrite');
    tx.objectStore(STORE_LOCATIONS).put(loc);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listSavedLocations(): Promise<SavedLocation[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_LOCATIONS, 'readonly');
    const req = tx.objectStore(STORE_LOCATIONS).getAll();
    req.onsuccess = () => {
      const items = (req.result as SavedLocation[]) || [];
      items.sort((a, b) => {
        if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteSavedLocation(id: string): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_LOCATIONS, 'readwrite');
    tx.objectStore(STORE_LOCATIONS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore quota errors
  }
}

export async function deleteAllLocalData(): Promise<void> {
  try {
    localStorage.removeItem(SETTINGS_KEY);
  } catch {
    // ignore
  }
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_PHOTOS, STORE_LOCATIONS], 'readwrite');
    tx.objectStore(STORE_PHOTOS).clear();
    tx.objectStore(STORE_LOCATIONS).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function estimateStorageUsage(): Promise<{ usedBytes: number; quotaBytes: number } | null> {
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      return {
        usedBytes: est.usage || 0,
        quotaBytes: est.quota || 0,
      };
    }
  } catch {
    // ignore
  }
  return null;
}
