declare module 'piexifjs' {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  export interface ExifDict {
    '0th'?: Record<number, any>;
    Exif?: Record<number, any>;
    GPS?: Record<number, any>;
    Interop?: Record<number, any>;
    '1st'?: Record<number, any>;
    thumbnail?: string | null;
  }

  const piexif: {
    ImageIFD: Record<string, number>;
    ExifIFD: Record<string, number>;
    GPSIFD: Record<string, number>;
    load(jpegDataUrl: string): ExifDict;
    dump(exifObj: ExifDict): string;
    insert(exifBytes: string, jpegDataUrl: string): string;
  };

  export default piexif;
}
