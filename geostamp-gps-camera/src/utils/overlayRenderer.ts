import type {
  CropPreset,
  EditTransform,
  LocationData,
  OverlayConfig,
  TimestampConfig,
} from '../types';
import {
  countryToFlagEmoji,
  encodeShortPlusCode,
  formatCoordinates,
  isValidLatitude,
  isValidLongitude,
} from './coordinates';
import { formatStampDateTime } from './datetime';

declare global {
  interface Window {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      nativePromise?: <T = unknown>(
        pluginName: string,
        methodName: string,
        options?: Record<string, unknown>
      ) => Promise<T>;
      registerPlugin?: <T = unknown>(pluginName: string) => T;
      Plugins?: {
        GeoStampGallery?: {
          saveToGallery: (opts: {
            base64: string;
            filename: string;
          }) => Promise<{ saved?: boolean; path?: string }>;
        };
      };
    };
    GeoStampAndroid?: {
      saveImageToGallery: (base64Data: string, filename: string) => string;
    };
  }
}

const SATELLITE_TILE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const OSM_TILE_URL =
  import.meta.env.VITE_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

// In-memory map tile cache so Crop, Rotate, and Overlay edits render instantaneously
const mapTileCache = new Map<string, HTMLCanvasElement>();

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function latLngToTile(
  lat: number,
  lng: number,
  zoom: number
): { x: number; y: number; fracX: number; fracY: number } {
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

function loadCorsImage(url: string, timeoutMs = 3000): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), timeoutMs);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

async function fetchMapTileImage(lat: number, lng: number, zoom = 16): Promise<HTMLCanvasElement | null> {
  if (!navigator.onLine || !isValidLatitude(lat) || !isValidLongitude(lng)) return null;
  const cacheKey = `${lat.toFixed(4)}_${lng.toFixed(4)}_${zoom}`;
  const cached = mapTileCache.get(cacheKey);
  if (cached) return cached;

  const { x, y, fracX, fracY } = latLngToTile(lat, lng, zoom);

  const loadGrid = async (template: string): Promise<HTMLCanvasElement | null> => {
    const offsets = [-1, 0, 1];
    const jobs: Promise<{ dx: number; dy: number; img: HTMLImageElement | null }>[] = [];
    for (const dy of offsets) {
      for (const dx of offsets) {
        const url = template
          .replace('{z}', String(zoom))
          .replace('{x}', String(x + dx))
          .replace('{y}', String(y + dy));
        jobs.push(loadCorsImage(url, 3000).then((img) => ({ dx, dy, img })));
      }
    }
    const results = await Promise.all(jobs);
    const center = results.find((r) => r.dx === 0 && r.dy === 0)?.img;
    if (!center) return null;

    const tileSize = 256;
    const grid = document.createElement('canvas');
    grid.width = tileSize * 3;
    grid.height = tileSize * 3;
    const gctx = grid.getContext('2d')!;
    for (const r of results) {
      if (r.img) {
        gctx.drawImage(r.img, (r.dx + 1) * tileSize, (r.dy + 1) * tileSize, tileSize, tileSize);
      }
    }

    const out = document.createElement('canvas');
    out.width = tileSize;
    out.height = tileSize;
    const octx = out.getContext('2d')!;
    const cx = tileSize + fracX * tileSize;
    const cy = tileSize + fracY * tileSize;
    octx.drawImage(
      grid,
      Math.round(cx - tileSize / 2),
      Math.round(cy - tileSize / 2),
      tileSize,
      tileSize,
      0,
      0,
      tileSize,
      tileSize
    );
    return out;
  };

  const sat = await loadGrid(SATELLITE_TILE_URL);
  if (sat) {
    mapTileCache.set(cacheKey, sat);
    return sat;
  }
  const osm = await loadGrid(OSM_TILE_URL);
  if (osm) {
    mapTileCache.set(cacheKey, osm);
    return osm;
  }
  return null;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  if (!text) return [];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.length > 0) {
    const last = lines[maxLines - 1];
    if (ctx.measureText(last).width > maxWidth) {
      let trimmed = last;
      while (trimmed.length > 3 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
        trimmed = trimmed.slice(0, -1);
      }
      lines[maxLines - 1] = `${trimmed}…`;
    }
  }
  return lines;
}

function drawLocationPin(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color = '#ef4444') {
  ctx.save();
  ctx.translate(cx, cy);
  const coneGrad = ctx.createRadialGradient(0, size * 0.35, 1, size * 0.65, size * 0.55, size * 0.9);
  coneGrad.addColorStop(0, 'rgba(59, 130, 246, 0.55)');
  coneGrad.addColorStop(1, 'rgba(59, 130, 246, 0)');
  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.35);
  ctx.arc(0, size * 0.35, size * 0.95, 0.12, 1.05);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, -size * 0.16, size * 0.36, Math.PI * 0.85, Math.PI * 0.15, false);
  ctx.lineTo(0, size * 0.42);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#450a0a';
  ctx.beginPath();
  ctx.arc(0, -size * 0.16, size * 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawMiniGeoStampLogo(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, size * 0.22);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = Math.max(1, size * 0.07);
  ctx.stroke();

  const cx = x + size / 2;
  const cy = y + size * 0.46;
  ctx.fillStyle = '#0ea5e9';
  ctx.beginPath();
  ctx.arc(cx, cy - size * 0.05, size * 0.24, Math.PI * 0.85, Math.PI * 0.15, false);
  ctx.lineTo(cx, cy + size * 0.34);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, cy - size * 0.05, size * 0.09, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawMiniMapThumbnail(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  tileImg: HTMLImageElement | HTMLCanvasElement | null
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, size * 0.07);
  ctx.clip();

  if (tileImg) {
    ctx.drawImage(tileImg, x, y, size, size);
  } else {
    const bgGrad = ctx.createLinearGradient(x, y, x + size, y + size);
    bgGrad.addColorStop(0, '#2a3d2e');
    bgGrad.addColorStop(0.5, '#3b4f3a');
    bgGrad.addColorStop(1, '#25332a');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(x, y, size, size);

    ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
    ctx.lineWidth = Math.max(1.5, size * 0.018);
    ctx.beginPath();
    ctx.moveTo(x + size * 0.15, y);
    ctx.lineTo(x + size * 0.42, y + size);
    ctx.moveTo(x, y + size * 0.58);
    ctx.lineTo(x + size, y + size * 0.48);
    ctx.stroke();
  }

  // Red location pin with blue heading cone (clean, no "Sat Map" text)
  drawLocationPin(ctx, x + size * 0.5, y + size * 0.48, size * 0.36, '#ef4444');
  ctx.restore();
}

function getCropRect(
  srcW: number,
  srcH: number,
  preset: CropPreset,
  zoom = 1,
  offsetX = 0,
  offsetY = 0
): { sx: number; sy: number; sw: number; sh: number } {
  let baseW = srcW;
  let baseH = srcH;

  if (preset !== 'original') {
    const [rw, rh] = preset.split(':').map(Number);
    const targetRatio = rw / rh;
    const srcRatio = srcW / srcH;

    if (srcRatio > targetRatio) {
      baseW = Math.round(srcH * targetRatio);
      baseH = srcH;
    } else {
      baseW = srcW;
      baseH = Math.round(srcW / targetRatio);
    }
  }

  const safeZoom = Math.max(1, Math.min(2.5, zoom));
  const sw = Math.max(64, Math.round(baseW / safeZoom));
  const sh = Math.max(64, Math.round(baseH / safeZoom));

  const maxShiftX = Math.max(0, (srcW - sw) / 2);
  const maxShiftY = Math.max(0, (srcH - sh) / 2);
  const clampedX = Math.max(-1, Math.min(1, offsetX));
  const clampedY = Math.max(-1, Math.min(1, offsetY));

  const sx = Math.round((srcW - sw) / 2 + clampedX * maxShiftX);
  const sy = Math.round((srcH - sh) / 2 + clampedY * maxShiftY);

  return {
    sx: Math.max(0, Math.min(srcW - sw, sx)),
    sy: Math.max(0, Math.min(srcH - sh, sy)),
    sw,
    sh,
  };
}

export interface RenderOutput {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  orientation: 'portrait' | 'landscape';
}

export async function renderStampedPhotoToCanvas(params: {
  sourceBlob: Blob;
  location: LocationData;
  timestamp: TimestampConfig;
  overlay: OverlayConfig;
  transform: EditTransform;
  skipOverlay?: boolean;
  maxDimension?: number;
}): Promise<RenderOutput> {
  const { sourceBlob, location, timestamp, overlay, transform, skipOverlay, maxDimension } = params;
  const img = await loadImageFromBlob(sourceBlob);

  const rot = transform.rotation;
  const isOddRot = rot === 90 || rot === 270;
  const rotW = isOddRot ? img.naturalHeight : img.naturalWidth;
  const rotH = isOddRot ? img.naturalWidth : img.naturalHeight;

  const rotCanvas = document.createElement('canvas');
  rotCanvas.width = rotW;
  rotCanvas.height = rotH;
  const rctx = rotCanvas.getContext('2d')!;
  rctx.save();
  rctx.translate(rotW / 2, rotH / 2);
  rctx.rotate((rot * Math.PI) / 180);
  rctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  rctx.restore();

  const crop = getCropRect(
    rotW,
    rotH,
    transform.cropPreset,
    transform.cropZoom ?? 1,
    transform.cropOffsetX ?? 0,
    transform.cropOffsetY ?? 0
  );
  let outW = crop.sw;
  let outH = crop.sh;

  if (maxDimension && Math.max(outW, outH) > maxDimension) {
    const ratio = maxDimension / Math.max(outW, outH);
    outW = Math.round(outW * ratio);
    outH = Math.round(outH * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(rotCanvas, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, outW, outH);

  const orientation: 'portrait' | 'landscape' = outH >= outW ? 'portrait' : 'landscape';

  if (skipOverlay) {
    return { canvas, width: outW, height: outH, orientation };
  }

  let tileImg: HTMLImageElement | HTMLCanvasElement | null = null;
  if (
    overlay.showMapPreview &&
    overlay.template === 'classic-gps' &&
    location.latitude !== null &&
    location.longitude !== null
  ) {
    tileImg = await fetchMapTileImage(location.latitude, location.longitude, 16);
  }

  drawGpsOverlay(ctx, outW, outH, location, timestamp, overlay, tileImg, orientation);
  return { canvas, width: outW, height: outH, orientation };
}

function drawGpsOverlay(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  location: LocationData,
  timestamp: TimestampConfig,
  overlay: OverlayConfig,
  tileImg: HTMLImageElement | HTMLCanvasElement | null,
  orientation: 'portrait' | 'landscape'
) {
  const shortSide = Math.min(W, H);
  const baseUnit = shortSide * 0.022 * overlay.scale;
  const fontScale = overlay.textSize;
  const margin = Math.round(shortSide * 0.025);

  const coords = formatCoordinates(location.latitude, location.longitude, overlay.coordFormat);
  const dt = formatStampDateTime(timestamp.isoString, timestamp.format24h, timestamp.timezone);

  const flag = countryToFlagEmoji(location.country);
  const rawTitle =
    location.locationName ||
    [location.city, location.state, location.country].filter(Boolean).join(', ') ||
    'Location Not Set';
  const headerTitle = flag && !rawTitle.includes(flag) ? `${rawTitle} ${flag}` : rawTitle;

  const plusCode =
    location.latitude !== null && location.longitude !== null
      ? encodeShortPlusCode(location.latitude, location.longitude)
      : '';
  const baseAddr = location.fullAddress || rawTitle;
  const addressText =
    plusCode && !baseAddr.toUpperCase().includes('+')
      ? `${plusCode}, ${baseAddr}`
      : baseAddr;

  const isManualLoc = location.source === 'custom-manual';
  const isManualTime = timestamp.source === 'custom-manual';
  const statusBadgeText =
    isManualLoc && isManualTime
      ? 'Custom Location • Manual Time'
      : isManualLoc
      ? 'Custom Location'
      : isManualTime
      ? 'Manual Time'
      : '';

  const weatherLine =
    overlay.showWeather && location.weather
      ? `${location.weather.temperatureC}°C • ${location.weather.condition}`
      : '';

  const textColor = overlay.textColor || '#ffffff';
  const subTextColor =
    textColor.toLowerCase() === '#ffffff' ? 'rgba(255, 255, 255, 0.94)' : textColor;
  const bgAlpha = Math.max(0, Math.min(0.95, overlay.bgOpacity));

  ctx.save();
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  if (overlay.template === 'classic-gps') {
    const isCorner = overlay.position !== 'bottom-full';
    const fullW = W - margin * 2;
    const totalW = isCorner ? Math.round(fullW * 0.82) : fullW;
    const gap = Math.round(baseUnit * 0.65);
    const padX = Math.round(baseUnit * 0.88);
    const padY = Math.round(baseUnit * 0.72);

    const titleSize = Math.round(baseUnit * 1.42 * fontScale);
    const bodySize = Math.round(baseUnit * 0.86 * fontScale);
    const tabFont = Math.round(baseUnit * 0.64 * fontScale);

    const lineHTitle = Math.round(titleSize * 1.24);
    const lineHBody = Math.round(bodySize * 1.38);

    const estLines = 3 + (weatherLine ? 1 : 0);
    const cardH = Math.max(
      Math.round(baseUnit * 6.5),
      padY * 2 + lineHTitle + Math.round(baseUnit * 0.25) + lineHBody * estLines
    );

    const mapSize = overlay.showMapPreview ? Math.min(cardH, Math.round(totalW * 0.26)) : 0;
    const infoCardW = overlay.showMapPreview ? totalW - mapSize - gap : totalW;

    const isTop = overlay.position === 'top-left' || overlay.position === 'top-right';
    const isRight = overlay.position === 'bottom-right' || overlay.position === 'top-right';
    const tabH = overlay.showLogo ? Math.round(tabFont * 1.9) : 0;
    const baseY = isTop ? margin + tabH : H - cardH - margin;
    const blockStartX = isRight ? W - margin - totalW : margin;
    const mapX = blockStartX;
    const cardX = overlay.showMapPreview ? mapX + mapSize + gap : blockStartX;

    if (overlay.showMapPreview && mapSize > 0) {
      drawMiniMapThumbnail(ctx, mapX, baseY + (cardH - mapSize), mapSize, tileImg);
    }

    if (overlay.showLogo) {
      const logoSz = Math.round(tabH * 0.72);
      const tabText = 'GeoStamp Camera';
      ctx.font = `600 ${tabFont}px Inter, system-ui, sans-serif`;
      const tabW = logoSz + ctx.measureText(tabText).width + Math.round(baseUnit * 1.15);
      const tabX = cardX + infoCardW - tabW;
      const tabY = baseY - tabH + 2;

      ctx.save();
      drawRoundedRect(ctx, tabX, tabY, tabW, tabH + 4, Math.round(baseUnit * 0.42));
      ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(0.88, bgAlpha + 0.08)})`;
      ctx.fill();
      drawMiniGeoStampLogo(
        ctx,
        tabX + Math.round(baseUnit * 0.32),
        tabY + Math.round((tabH - logoSz) / 2),
        logoSz
      );
      ctx.fillStyle = '#ffffff';
      ctx.fillText(
        tabText,
        tabX + Math.round(baseUnit * 0.55) + logoSz,
        tabY + Math.round((tabH - tabFont) / 2)
      );
      ctx.restore();
    }

    drawRoundedRect(ctx, cardX, baseY, infoCardW, cardH, Math.round(baseUnit * 0.55));
    ctx.fillStyle = `rgba(0, 0, 0, ${bgAlpha})`;
    ctx.fill();

    const tx = cardX + padX;
    const textMaxW = infoCardW - padX * 2;
    let ty = baseY + padY;

    ctx.fillStyle = textColor;
    ctx.font = `500 ${titleSize}px Inter, system-ui, sans-serif`;
    const titleLines = wrapTextLines(ctx, headerTitle, textMaxW, 1);
    ctx.fillText(titleLines[0] || headerTitle, tx, ty);
    ty += lineHTitle + Math.round(baseUnit * 0.16);

    ctx.fillStyle = subTextColor;
    ctx.font = `400 ${bodySize}px Inter, system-ui, sans-serif`;
    const addrLines = wrapTextLines(ctx, addressText, textMaxW, 1);
    ctx.fillText(addrLines[0] || addressText, tx, ty);
    ty += lineHBody;

    ctx.fillText(`${coords.latText} ${coords.lngText}`, tx, ty);
    ty += lineHBody;

    ctx.fillText(dt.fullLine, tx, ty);
    ty += lineHBody;

    if (weatherLine) {
      ctx.fillStyle = '#bae6fd';
      ctx.font = `500 ${Math.round(bodySize * 0.92)}px Inter, system-ui, sans-serif`;
      ctx.fillText(weatherLine, tx, ty);
    }
  } else if (overlay.template === 'compact-badge') {
    const pad = Math.round(baseUnit * 0.8);
    const titleSize = Math.round(baseUnit * 1.08 * fontScale);
    const metaSize = Math.round(baseUnit * 0.8 * fontScale);
    const badgeSize = Math.round(baseUnit * 0.58 * fontScale);

    const cardW = Math.min(W - margin * 2, Math.round(shortSide * 0.76 * overlay.scale));
    const innerW = cardW - pad * 2;
    ctx.font = `600 ${titleSize}px Inter, system-ui, sans-serif`;
    const titleLines = wrapTextLines(ctx, headerTitle, innerW, 1);
    ctx.font = `400 ${metaSize}px Inter, system-ui, sans-serif`;
    const addrLines = wrapTextLines(ctx, addressText, innerW, 1);

    const cardH =
      pad * 2 +
      Math.round(titleSize * 1.32) +
      Math.round(metaSize * 1.36) * (weatherLine ? 4 : 3) +
      (statusBadgeText ? Math.round(badgeSize * 1.7) : 0);

    let x = margin;
    let y = H - cardH - margin;
    if (overlay.position === 'bottom-right') x = W - cardW - margin;
    if (overlay.position === 'top-left') y = margin;
    if (overlay.position === 'top-right') {
      x = W - cardW - margin;
      y = margin;
    }

    drawRoundedRect(ctx, x, y, cardW, cardH, Math.round(baseUnit * 0.55));
    ctx.fillStyle = `rgba(0, 0, 0, ${bgAlpha})`;
    ctx.fill();

    let cy = y + pad;
    const cx = x + pad;
    ctx.fillStyle = textColor;
    ctx.font = `600 ${titleSize}px Inter, system-ui, sans-serif`;
    ctx.fillText(titleLines[0] || headerTitle, cx, cy);
    cy += Math.round(titleSize * 1.32);

    ctx.fillStyle = subTextColor;
    ctx.font = `400 ${metaSize}px Inter, system-ui, sans-serif`;
    ctx.fillText(addrLines[0] || '', cx, cy);
    cy += Math.round(metaSize * 1.36);

    ctx.fillText(`${coords.latText} ${coords.lngText}`, cx, cy);
    cy += Math.round(metaSize * 1.36);

    ctx.fillText(dt.fullLine, cx, cy);
    cy += Math.round(metaSize * 1.36);

    if (weatherLine) {
      ctx.fillStyle = '#bae6fd';
      ctx.fillText(weatherLine, cx, cy);
      cy += Math.round(metaSize * 1.36);
    }


  } else if (overlay.template === 'survey-banner') {
    const padX = Math.round(shortSide * 0.035);
    const padY = Math.round(baseUnit * 0.75);
    const titleSize = Math.round(baseUnit * 1.05 * fontScale);
    const monoSize = Math.round(baseUnit * 0.78 * fontScale);
    const bannerH = padY * 2 + Math.round(titleSize * 1.35) + Math.round(monoSize * 2.85);
    const isTop = overlay.position === 'top-left' || overlay.position === 'top-right';
    const by = isTop ? 0 : H - bannerH;

    ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(0.95, bgAlpha + 0.08)})`;
    ctx.fillRect(0, by, W, bannerH);
    ctx.fillStyle = statusBadgeText ? '#f59e0b' : '#22c55e';
    ctx.fillRect(0, isTop ? bannerH - 3 : by, W, 3);

    let cy = by + padY;
    ctx.fillStyle = textColor;
    ctx.font = `600 ${titleSize}px Inter, system-ui, sans-serif`;
    ctx.fillText(headerTitle, padX, cy);

    ctx.textAlign = 'right';
    ctx.fillStyle = statusBadgeText ? '#fcd34d' : '#4ade80';
    ctx.font = `600 ${Math.round(monoSize * 0.85)}px "JetBrains Mono", monospace`;
    ctx.fillText(
      `[${(statusBadgeText || 'LIVE GPS').toUpperCase()} • ${orientation.toUpperCase()}]`,
      W - padX,
      cy + Math.round((titleSize - monoSize * 0.85) / 2)
    );
    ctx.textAlign = 'left';
    cy += Math.round(titleSize * 1.35);

    ctx.fillStyle = '#ffffff';
    ctx.font = `500 ${monoSize}px "JetBrains Mono", monospace`;
    ctx.fillText(`${coords.latText}  ${coords.lngText}`, padX, cy);
    cy += Math.round(monoSize * 1.4);

    ctx.fillStyle = subTextColor;
    ctx.font = `400 ${monoSize}px Inter, system-ui, sans-serif`;
    ctx.fillText(`${dt.fullLine}${weatherLine ? `  |  ${weatherLine}` : ''}`, padX, cy);
  } else {
    const scrimH = Math.round(shortSide * 0.28 * overlay.scale);
    const isTop = overlay.position === 'top-left' || overlay.position === 'top-right';
    const grad = ctx.createLinearGradient(0, isTop ? 0 : H - scrimH, 0, isTop ? scrimH : H);
    const alpha = Math.min(0.88, bgAlpha);
    if (isTop) {
      grad.addColorStop(0, `rgba(0,0,0,${alpha})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, scrimH);
    } else {
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(0,0,0,${alpha})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, H - scrimH, W, scrimH);
    }

    const titleSize = Math.round(baseUnit * 1.28 * fontScale);
    const metaSize = Math.round(baseUnit * 0.84 * fontScale);
    const alignRight = overlay.position === 'bottom-right' || overlay.position === 'top-right';
    ctx.textAlign = alignRight ? 'right' : 'left';
    const tx = alignRight ? W - margin * 1.2 : margin * 1.2;

    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = Math.round(baseUnit * 0.5);
    ctx.shadowOffsetY = 2;

    const totalH = Math.round(titleSize * 1.35 + metaSize * 2.9);
    let cy = isTop ? margin * 1.2 : H - totalH - margin * 1.2;

    ctx.fillStyle = textColor;
    ctx.font = `600 ${titleSize}px Inter, system-ui, sans-serif`;
    ctx.fillText(headerTitle, tx, cy);
    cy += Math.round(titleSize * 1.35);

    ctx.fillStyle = subTextColor;
    ctx.font = `400 ${metaSize}px Inter, system-ui, sans-serif`;
    ctx.fillText(`${coords.latText} ${coords.lngText}`, tx, cy);
    cy += Math.round(metaSize * 1.4);

    ctx.fillText(
      `${dt.fullLine}${weatherLine ? ` • ${weatherLine}` : ''}`,
      tx,
      cy
    );
  }

  ctx.restore();
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function saveBlobToDevice(
  blob: Blob,
  filename: string,
  preferShare = false
): Promise<'android-gallery' | 'shared' | 'downloaded'> {
  const cap = window.Capacitor;

  // 1. Direct Capacitor native bridge (works reliably in Capacitor 5/6/7 without JS plugin wrapper)
  if (!preferShare && cap) {
    try {
      const base64 = await blobToBase64(blob);

      if (typeof cap.nativePromise === 'function') {
        const res = await cap.nativePromise<{ saved?: boolean; path?: string }>(
          'GeoStampGallery',
          'saveToGallery',
          { base64, filename }
        );
        if (res?.saved) return 'android-gallery';
      }

      if (cap.Plugins?.GeoStampGallery?.saveToGallery) {
        const res = await cap.Plugins.GeoStampGallery.saveToGallery({ base64, filename });
        if (res?.saved) return 'android-gallery';
      }

      if (typeof cap.registerPlugin === 'function') {
        const plugin = cap.registerPlugin<{
          saveToGallery: (opts: {
            base64: string;
            filename: string;
          }) => Promise<{ saved?: boolean; path?: string }>;
        }>('GeoStampGallery');
        const res = await plugin.saveToGallery({ base64, filename });
        if (res?.saved) return 'android-gallery';
      }
    } catch {
      // Fallback below
    }
  }

  // 1b. Legacy WebView JS interface fallback
  if (!preferShare && window.GeoStampAndroid?.saveImageToGallery) {
    try {
      const base64 = await blobToBase64(blob);
      const result = window.GeoStampAndroid.saveImageToGallery(base64, filename);
      if (result && result.startsWith('OK:')) {
        return 'android-gallery';
      }
    } catch {
      // Fallback below
    }
  }

  // 2. Native Share Sheet (Android / iOS)
  if (preferShare && navigator.share && navigator.canShare) {
    try {
      const file = new File([blob], filename, { type: blob.type || 'image/jpeg' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'GeoStamp Pro Photo',
        });
        return 'shared';
      }
    } catch {
      // Fallback to direct download
    }
  }

  // 3. Standard Web / PWA download
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'downloaded';
}
