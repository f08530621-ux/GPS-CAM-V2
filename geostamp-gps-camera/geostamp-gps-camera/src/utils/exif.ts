import piexif from 'piexifjs';
import type { ExifMetadata, LocationData, TimestampConfig } from '../types';
import { formatExifDateTime } from './datetime';
import { isValidLatitude, isValidLongitude } from './coordinates';

function toAscii(str: string): string {
  return str.replace(/[^\x20-\x7E]/g, '').slice(0, 220);
}

function dmsRationalToDecimal(
  dms: [[number, number], [number, number], [number, number]],
  ref: string
): number | null {
  if (!Array.isArray(dms) || dms.length < 3) return null;
  const deg = dms[0][1] ? dms[0][0] / dms[0][1] : 0;
  const min = dms[1][1] ? dms[1][0] / dms[1][1] : 0;
  const sec = dms[2][1] ? dms[2][0] / dms[2][1] : 0;
  let dec = deg + min / 60 + sec / 3600;
  if (ref === 'S' || ref === 'W') dec = -dec;
  return Number.isFinite(dec) ? dec : null;
}

function decimalToRationalDMS(
  decimal: number
): [[number, number], [number, number], [number, number]] {
  const abs = Math.abs(decimal);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = Math.round((minFloat - min) * 60 * 10000);
  return [
    [deg, 1],
    [min, 1],
    [sec, 10000],
  ];
}

export async function readExifFromFile(file: Blob): Promise<ExifMetadata | null> {
  if (file.type && !file.type.includes('jpeg') && !file.type.includes('jpg')) {
    return null;
  }
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const dataUrl = reader.result as string;
        if (!dataUrl || !dataUrl.startsWith('data:image/jpeg')) {
          resolve(null);
          return;
        }
        const exifObj = piexif.load(dataUrl);
        const zeroth = exifObj['0th'] || {};
        const exif = exifObj.Exif || {};
        const gps = exifObj.GPS || {};

        let latitude: number | null = null;
        let longitude: number | null = null;

        if (gps[piexif.GPSIFD.GPSLatitude] && gps[piexif.GPSIFD.GPSLatitudeRef]) {
          latitude = dmsRationalToDecimal(
            gps[piexif.GPSIFD.GPSLatitude],
            gps[piexif.GPSIFD.GPSLatitudeRef]
          );
        }
        if (gps[piexif.GPSIFD.GPSLongitude] && gps[piexif.GPSIFD.GPSLongitudeRef]) {
          longitude = dmsRationalToDecimal(
            gps[piexif.GPSIFD.GPSLongitude],
            gps[piexif.GPSIFD.GPSLongitudeRef]
          );
        }

        resolve({
          make: typeof zeroth[piexif.ImageIFD.Make] === 'string' ? zeroth[piexif.ImageIFD.Make] : undefined,
          model: typeof zeroth[piexif.ImageIFD.Model] === 'string' ? zeroth[piexif.ImageIFD.Model] : undefined,
          software: typeof zeroth[piexif.ImageIFD.Software] === 'string' ? zeroth[piexif.ImageIFD.Software] : undefined,
          dateTimeOriginal:
            typeof exif[piexif.ExifIFD.DateTimeOriginal] === 'string'
              ? exif[piexif.ExifIFD.DateTimeOriginal]
              : undefined,
          latitude,
          longitude,
        });
      } catch {
        resolve(null);
      }
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

export function embedExifIntoJpegDataUrl(
  jpegDataUrl: string,
  displayedLocation: LocationData,
  timestampConfig: TimestampConfig,
  actualCapturedAt: string,
  originalExif?: ExifMetadata | null
): string {
  try {
    const zeroth: Record<number, unknown> = {};
    const exif: Record<number, unknown> = {};
    const gps: Record<number, unknown> = {};

    if (originalExif?.make) zeroth[piexif.ImageIFD.Make] = toAscii(originalExif.make);
    if (originalExif?.model) zeroth[piexif.ImageIFD.Model] = toAscii(originalExif.model);
    zeroth[piexif.ImageIFD.Software] = 'GeoStamp Pro GPS Camera';

    const locTag =
      displayedLocation.source === 'live-gps'
        ? 'LIVE_GPS'
        : displayedLocation.source === 'exif-original'
        ? 'ORIGINAL_EXIF_GPS'
        : 'CUSTOM_MANUAL_LOCATION';
    const timeTag =
      timestampConfig.source === 'live-device'
        ? 'LIVE_TIME'
        : timestampConfig.source === 'exif-original'
        ? 'ORIGINAL_EXIF_TIME'
        : 'CUSTOM_MANUAL_TIME';

    zeroth[piexif.ImageIFD.ImageDescription] = toAscii(
      `GeoStamp Pro | LocSource=${locTag} | TimeSource=${timeTag} | ActualCapture=${actualCapturedAt}`
    );

    const exifDt = formatExifDateTime(timestampConfig.isoString);
    zeroth[piexif.ImageIFD.DateTime] = exifDt;
    exif[piexif.ExifIFD.DateTimeOriginal] =
      originalExif?.dateTimeOriginal && timestampConfig.source === 'custom-manual'
        ? toAscii(originalExif.dateTimeOriginal)
        : exifDt;
    exif[piexif.ExifIFD.DateTimeDigitized] = formatExifDateTime(actualCapturedAt);

    if (
      displayedLocation.latitude !== null &&
      displayedLocation.longitude !== null &&
      isValidLatitude(displayedLocation.latitude) &&
      isValidLongitude(displayedLocation.longitude)
    ) {
      gps[piexif.GPSIFD.GPSLatitudeRef] = displayedLocation.latitude >= 0 ? 'N' : 'S';
      gps[piexif.GPSIFD.GPSLatitude] = decimalToRationalDMS(displayedLocation.latitude);
      gps[piexif.GPSIFD.GPSLongitudeRef] = displayedLocation.longitude >= 0 ? 'E' : 'W';
      gps[piexif.GPSIFD.GPSLongitude] = decimalToRationalDMS(displayedLocation.longitude);
      if (typeof displayedLocation.altitude === 'number' && Number.isFinite(displayedLocation.altitude)) {
        gps[piexif.GPSIFD.GPSAltitudeRef] = displayedLocation.altitude >= 0 ? 0 : 1;
        gps[piexif.GPSIFD.GPSAltitude] = [Math.round(Math.abs(displayedLocation.altitude) * 100), 100];
      }
    }

    const exifBytes = piexif.dump({ '0th': zeroth, Exif: exif, GPS: gps });
    return piexif.insert(exifBytes, jpegDataUrl);
  } catch {
    return jpegDataUrl;
  }
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}
