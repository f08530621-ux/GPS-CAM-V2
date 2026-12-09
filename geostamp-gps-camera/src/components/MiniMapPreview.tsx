import React, { useEffect, useState } from 'react';
import { MapPin } from 'lucide-react';
import { isValidLatitude, isValidLongitude } from '../utils/coordinates';

interface MiniMapPreviewProps {
  latitude: number | null;
  longitude: number | null;
  zoom?: number;
  sizeClass?: string;
}

const SATELLITE_TILE =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const OSM_TILE =
  import.meta.env.VITE_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

function latLngToTileCoords(lat: number, lng: number, zoom: number) {
  const n = Math.pow(2, zoom);
  const xFloat = ((lng + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const yFloat = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return {
    x: Math.floor(xFloat),
    y: Math.floor(yFloat),
    fracX: xFloat - Math.floor(xFloat),
    fracY: yFloat - Math.floor(yFloat),
  };
}

export const MiniMapPreview: React.FC<MiniMapPreviewProps> = ({
  latitude,
  longitude,
  zoom = 16,
  sizeClass = 'h-[86px] w-[86px]',
}) => {
  const [provider, setProvider] = useState<'satellite' | 'osm' | 'offline'>('satellite');

  const valid =
    latitude !== null &&
    longitude !== null &&
    isValidLatitude(latitude) &&
    isValidLongitude(longitude);

  useEffect(() => {
    setProvider(navigator.onLine && valid ? 'satellite' : 'offline');
  }, [latitude, longitude, valid]);

  const tile = valid ? latLngToTileCoords(latitude!, longitude!, zoom) : null;
  const tileUrl =
    tile && provider !== 'offline'
      ? (provider === 'satellite' ? SATELLITE_TILE : OSM_TILE)
          .replace('{z}', String(zoom))
          .replace('{x}', String(tile.x))
          .replace('{y}', String(tile.y))
      : null;

  // Position the pin accurately on the tile or center if offline
  const pinLeftPct = tile && provider !== 'offline' ? Math.max(18, Math.min(82, tile.fracX * 100)) : 50;
  const pinTopPct = tile && provider !== 'offline' ? Math.max(20, Math.min(80, tile.fracY * 100)) : 48;

  return (
    <div
      className={`relative ${sizeClass} shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-[#2a3d2e] via-[#3b4f3a] to-[#25332a] shadow-xl`}
    >
      {tileUrl ? (
        <img
          src={tileUrl}
          alt="Location map preview"
          className="h-full w-full object-cover"
          onError={() => {
            if (provider === 'satellite') setProvider('osm');
            else setProvider('offline');
          }}
        />
      ) : (
        <div
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              'linear-gradient(to right, #e2e8f0 1px, transparent 1px), linear-gradient(to bottom, #e2e8f0 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        />
      )}

      {/* Red GPS Pin positioned at exact set location */}
      <div
        className="pointer-events-none absolute -translate-x-1/2 -translate-y-full"
        style={{ left: `${pinLeftPct}%`, top: `${pinTopPct}%` }}
      >
        <MapPin className="h-6 w-6 fill-red-500 text-red-950 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]" />
      </div>

      <span className="absolute bottom-0.5 left-1.5 text-[9px] font-bold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
        {provider === 'satellite'
          ? 'Sat Map'
          : provider === 'osm'
          ? 'OSM Map'
          : valid
          ? 'GPS Map'
          : 'No GPS'}
      </span>
    </div>
  );
};
