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

const SATELLITE_TILE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const OSM_TILE_URL =
  import.meta.env.VITE_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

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

function loadCorsImage(url: string, timeoutMs = 3500): Promise<HTMLImageElement | null> {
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
  const { x, y, fracX, fracY } = latLngToTile(lat, lng, zoom);

  // Build a 3x3 tile composite and crop centered exactly on (lat, lng)
  const loadGrid = async (template: string): Promise<HTMLCanvasElement | null> => {
    const offsets = [-1, 0, 1];
    const jobs: Promise<{ dx: number; dy: number; img: HTMLImageElement | null }>[] = [];
    for (const dy of offsets) {
      for (const dx of offsets) {
        const url = template
          .replace('{z}', String(zoom))
          .replace('{x}', String(x + dx))
          .replace('{y}', String(y + dy));
        jobs.push(loadCorsImage(url, 3200).then((img) => ({ dx, dy, img })));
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
  if (sat) return sat;
  return loadGrid(OSM_TILE_URL);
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
  // Subtle blue heading cone like classic GPS map pin
  const coneGrad = ctx.createRadialGradient(0, size * 0.35, 1, size * 0.65, size * 0.55, size * 0.9);
  coneGrad.addColorStop(0, 'rgba(59, 130, 246, 0.55)');
  coneGrad.addColorStop(1, 'rgba(59, 130, 246, 0)');
  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.35);
  ctx.arc(0, size * 0.35, size * 0.95, 0.12, 1.05);
  ctx.closePath();
  ctx.fill();

  // Pin body
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, -size * 0.16, size * 0.36, Math.PI * 0.85, Math.PI * 0.15, false);
  ctx.lineTo(0, size * 0.42);
  ctx.closePath();
  ctx.fill();

  // Inner dark dot (classic pin style)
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
  tileImg: HTMLImageElement | HTMLCanvasElement | null,
  location: LocationData
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, size * 0.07);
  ctx.clip();

  if (tileImg) {
    ctx.drawImage(tileImg, x, y, size, size);
  } else {
    // Offline satellite-inspired terrain fallback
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

  // Red location pin with blue heading cone
  drawLocationPin(ctx, x + size * 0.5, y + size * 0.48, size * 0.36, '#ef4444');

  // Bottom-left crisp map attribution label (original, non-trademarked)
  const labelSize = Math.max(10, Math.round(size * 0.15));
  ctx.font = `700 ${labelSize}px Inter, system-ui, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.lineWidth = Math.max(2, labelSize * 0.18);
  ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  const mapLabel = tileImg ? 'Sat Map' : location.latitude !== null ? 'GPS Map' : 'No GPS';
  ctx.strokeText(mapLabel, x + size * 0.08, y + size - size * 0.06);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(mapLabel, x + size * 0.08, y + size - size * 0.06);

  ctx.restore();
}

function getCropRect(
  srcW: number,
  srcH: number,
  preset: CropPreset
): { sx: number; sy: number; sw: number; sh: number } {
  if (preset === 'original') {
    return { sx: 0, sy: 0, sw: srcW, sh: srcH };
  }
  const [rw, rh] = preset.split(':').map(Number);
  const targetRatio = rw / rh;
  const srcRatio = srcW / srcH;

  if (srcRatio > targetRatio) {
    const sw = Math.round(srcH * targetRatio);
    const sx = Math.round((srcW - sw) / 2);
    return { sx, sy: 0, sw, sh: srcH };
  }
  const sh = Math.round(srcW / targetRatio);
  const sy = Math.round((srcH - sh) / 2);
  return { sx: 0, sy, sw: srcW, sh };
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

  const crop = getCropRect(rotW, rotH, transform.cropPreset);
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
    // Authentic Two-Block GPS Map Camera Layout:
    // [ Square Satellite Map ]  gap  [ Dark Rounded Info Card + Top-Right Brand Tab ]
    const totalW = W - margin * 2;
    const gap = Math.round(baseUnit * 0.65);
    const padX = Math.round(baseUnit * 0.9);
    const padY = Math.round(baseUnit * 0.72);

    const titleSize = Math.round(baseUnit * 1.48 * fontScale);
    const bodySize = Math.round(baseUnit * 0.88 * fontScale);
    const tabFont = Math.round(baseUnit * 0.66 * fontScale);

    const lineHTitle = Math.round(titleSize * 1.24);
    const lineHBody = Math.round(bodySize * 1.38);

    // Estimate card height first so map square matches card height cleanly
    const estLines = 3 + (weatherLine ? 1 : 0);
    const cardH = Math.max(
      Math.round(baseUnit * 6.8),
      padY * 2 + lineHTitle + Math.round(baseUnit * 0.25) + lineHBody * estLines
    );

    const mapSize = overlay.showMapPreview ? Math.min(cardH, Math.round(totalW * 0.26)) : 0;
    const infoCardW = overlay.showMapPreview ? totalW - mapSize - gap : totalW;

    const isTop = overlay.position === 'top-left' || overlay.position === 'top-right';
    const tabH = overlay.showLogo ? Math.round(tabFont * 1.9) : 0;
    const baseY = isTop ? margin + tabH : H - cardH - margin;
    const mapX = margin;
    const cardX = overlay.showMapPreview ? mapX + mapSize + gap : margin;

    // 1. Left Square Satellite/GPS Map Card
    if (overlay.showMapPreview && mapSize > 0) {
      drawMiniMapThumbnail(ctx, mapX, baseY + (cardH - mapSize), mapSize, tileImg, location);
    }

    // 2. Top-Right Brand Tab sitting flush above the right dark card
    if (overlay.showLogo) {
      const logoSz = Math.round(tabH * 0.72);
      const tabText = statusBadgeText ? `GeoStamp • ${statusBadgeText}` : 'GeoStamp Camera';
      ctx.font = `600 ${tabFont}px Inter, system-ui, sans-serif`;
      const tabW = logoSz + ctx.measureText(tabText).width + Math.round(baseUnit * 1.15);
      const tabX = cardX + infoCardW - tabW;
      const tabY = baseY - tabH + 2;

      ctx.save();
      drawRoundedRect(ctx, tabX, tabY, tabW, tabH + 4, Math.round(baseUnit * 0.42));
      ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(0.88, bgAlpha + 0.08)})`;
      ctx.fill();
      drawMiniGeoStampLogo(ctx, tabX + Math.round(baseUnit * 0.32), tabY + Math.round((tabH - logoSz) / 2), logoSz);
      ctx.fillStyle = statusBadgeText ? '#fcd34d' : '#ffffff';
      ctx.fillText(
        tabText,
        tabX + Math.round(baseUnit * 0.55) + logoSz,
        tabY + Math.round((tabH - tabFont) / 2)
      );
      ctx.restore();
    }

    // 3. Right Semi-Transparent Dark Rounded Info Card
    drawRoundedRect(ctx, cardX, baseY, infoCardW, cardH, Math.round(baseUnit * 0.55));
    ctx.fillStyle = `rgba(0, 0, 0, ${bgAlpha})`;
    ctx.fill();

    const tx = cardX + padX;
    const textMaxW = infoCardW - padX * 2;
    let ty = baseY + padY;

    // Line 1: City, State, Country + Flag
    ctx.fillStyle = textColor;
    ctx.font = `500 ${titleSize}px Inter, system-ui, sans-serif`;
    const titleLines = wrapTextLines(ctx, headerTitle, textMaxW, 1);
    ctx.fillText(titleLines[0] || headerTitle, tx, ty);
    ty += lineHTitle + Math.round(baseUnit * 0.16);

    // Line 2: Plus Code + Full Address
    ctx.fillStyle = subTextColor;
    ctx.font = `400 ${bodySize}px Inter, system-ui, sans-serif`;
    const addrLines = wrapTextLines(ctx, addressText, textMaxW, 1);
    ctx.fillText(addrLines[0] || addressText, tx, ty);
    ty += lineHBody;

    // Line 3: Lat & Long
    ctx.fillStyle = subTextColor;
    ctx.font = `400 ${bodySize}px Inter, system-ui, sans-serif`;
    ctx.fillText(`${coords.latText} ${coords.lngText}`, tx, ty);
    ty += lineHBody;

    // Line 4: Weekday, Date, Time, GMT Offset
    ctx.fillStyle = subTextColor;
    ctx.font = `400 ${bodySize}px Inter, system-ui, sans-serif`;
    ctx.fillText(dt.fullLine, tx, ty);
    ty += lineHBody;

    // Optional Weather Line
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

    if (statusBadgeText) {
      ctx.fillStyle = '#fcd34d';
      ctx.font = `600 ${badgeSize}px Inter, system-ui, sans-serif`;
      ctx.fillText(`● ${statusBadgeText}`, cx, cy);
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
    // minimal-editorial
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
      `${dt.fullLine}${weatherLine ? ` • ${weatherLine}` : ''}${
        statusBadgeText ? ` • ${statusBadgeText}` : ''
      }`,
      tx,
      cy
    );
  }

  ctx.restore();
}

export async function saveBlobToDevice(
  blob: Blob,
  filename: string,
  preferShare = false
): Promise<'shared' | 'downloaded'> {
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

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
