# GeoStamp Pro — GPS Camera (Custom Location & Timestamp)

A production-ready, mobile-first **GPS Camera** Progressive Web App (PWA) and Android-ready (Capacitor) application built with React, TypeScript, Vite, Tailwind CSS, Leaflet, and HTML5 Canvas.

## Core Capabilities

1. **Mode 1 — Direct Camera**: Opens rear/front camera via `getUserMedia`, reads live device GPS (`navigator.geolocation`), live date/time, optional live weather (Open-Meteo), and displays a real-time **Vertical / Horizontal Spirit-Level Indicator** (`DeviceOrientationEvent`) so portrait captures level vertically and landscape captures level horizontally.
2. **Mode 2 — Camera with Custom Location**: Lets you choose a custom location (manual Lat/Lng, address/place search, interactive Leaflet map pin, or saved favorite) and custom date/time (12h/24h, timezone) before capturing. Keeps actual capture metadata strictly separate from manually entered metadata and transparently labels `CUSTOM LOCATION` / `MANUAL TIME` on both the overlay and EXIF tags.
3. **Mode 3 — Upload Existing Photo**: Supports JPEG & PNG uploads (with clear compatibility guidance for HEIC/HEIF), automatically reads existing EXIF GPS and capture timestamps, preserves the original file untouched, and exports a stamped JPEG with updated EXIF metadata.
4. **4 Professional Watermark Templates**: Classic GPS Map Card (with live OpenStreetMap mini-map thumbnail + offline vector grid fallback), Compact Corner Badge, Field Survey Technical Banner, and Clean Editorial Scrim.
5. **Photo Studio**: Crop presets (`Original`, `1:1`, `4:3`, `16:9`, `3:4`, `9:16`), Rotate 90° L/R, watermark position, scale, text size, text color, background opacity, JPEG quality, and Before/After comparison.
6. **100% Local & Offline-First**: Runs entirely in the browser with Service Worker caching and IndexedDB storage (`My Photos` and `Saved Locations`). Includes a one-tap **Delete All Local Data** option in Settings.

---

## Repository Structure

```text
geostamp-gps-camera/
├── public/
│   ├── icons/
│   │   ├── logo.svg               # Original GeoStamp Pro SVG logo
│   │   ├── icon-192.png           # PWA icon 192x192
│   │   ├── icon-512.png           # PWA icon 512x512
│   │   └── icon-maskable-512.png  # Android maskable adaptive icon
│   ├── manifest.webmanifest       # PWA manifest
│   └── sw.js                      # Offline Service Worker
├── src/
│   ├── components/
│   │   ├── CameraView.tsx         # Mode 1 (Direct) & Mode 2 (Custom) camera + spirit level
│   │   ├── EditorView.tsx         # Watermark studio, crop/rotate, Before/After, JPEG export
│   │   ├── FooterCredit.tsx       # Persistent developer credit
│   │   ├── GalleryView.tsx        # My Photos (IndexedDB) + original vs stamped viewer
│   │   ├── LocationTimeEditor.tsx # Manual Lat/Lng, DMS, search, saved picks, date/time
│   │   ├── LocationsView.tsx      # Saved favorites & recent locations manager
│   │   ├── Logo.tsx               # Original GeoStamp Pro SVG component
│   │   ├── MapPickerModal.tsx     # Leaflet satellite/street map picker + Nominatim search
│   │   ├── MiniMapPreview.tsx      # Coordinate-centred satellite/OSM thumbnail
│   │   ├── SettingsView.tsx       # Defaults, PWA install, storage stats, Delete All Data
│   │   └── UploadView.tsx         # Mode 3: Upload photo + EXIF reader + HEIC check
│   ├── hooks/
│   │   ├── useDeviceOrientation.ts # Portrait/landscape & spirit-level tilt sensor hook
│   │   └── useGeolocation.ts       # Live GPS watcher + reverse geocode + weather
│   ├── utils/
│   │   ├── coordinates.ts          # Decimal <-> DMS converter, validation, clipboard
│   │   ├── datetime.ts             # 12h/24h, timezone & EXIF date formatting
│   │   ├── exif.ts                 # piexifjs EXIF read/write with live vs manual audit
│   │   ├── geocoding.ts            # Optional Nominatim & Open-Meteo APIs
│   │   ├── overlayRenderer.ts      # Full-res HTML5 Canvas renderer + OSM mini-map
│   │   └── storage.ts              # IndexedDB + LocalStorage persistence
│   ├── App.tsx
│   ├── index.css
│   ├── main.tsx
│   ├── piexifjs.d.ts
│   └── types.ts
├── capacitor.config.ts            # Capacitor Android APK configuration
├── index.html
├── package.json
├── postcss.config.js
├── tailwind.config.js
├── tsconfig.json
├── vite.config.ts
├── .env.example
└── LICENSE

Note: GitHub Actions workflows are stored at the repository root in
`../.github/workflows/`. The Android release workflow builds this directory,
not a duplicate project at the repository root.
```

---

## Library Versions

- `react` / `react-dom`: `^18.3.1`
- `typescript`: `^5.7.2`
- `vite`: `^5.4.11`
- `tailwindcss`: `^3.4.17`
- `leaflet`: `^1.9.4`
- `lucide-react`: `^0.468.0`
- `piexifjs`: `^1.0.6`

---

## Local Installation & Running

Prerequisites: **Node.js 18+** and **npm 9+**.

```bash
# 1. Unzip the archive and enter the folder
cd geostamp-gps-camera

# 2. Install dependencies
npm install

# 3. Run local development server (accessible on LAN for phone testing)
npm run dev

# 4. Typecheck & build production bundle
npm run typecheck
npm run build

# 5. Preview production build locally
npm run preview
```

---

## GitHub Upload & GitHub Pages Deployment (HTTPS)

Camera (`getUserMedia`) and Geolocation APIs require **HTTPS** on mobile browsers. GitHub Pages provides free HTTPS automatically.

1. **Create a new repository** on GitHub (e.g., `geostamp-gps-camera`) with visibility set to **Public** (or Private on paid plans). Do not initialize with a README.
2. **Extract the downloaded ZIP** onto your computer and open a terminal inside `geostamp-gps-camera/`.
3. **Push the source code to GitHub**:
   ```bash
   git init
   git add .
   git commit -m "Initial commit: GeoStamp Pro GPS Camera"
   git branch -M main
   git remote add origin https://github.com/<YOUR_USERNAME>/geostamp-gps-camera.git
   git push -u origin main
   ```
4. **Enable GitHub Pages**:
   - Open your repository on GitHub → **Settings** → **Pages**.
   - Under **Build and deployment → Source**, choose **GitHub Actions**.
5. **Automatic Deployment**:
   - The included `.github/workflows/deploy.yml` workflow automatically runs `npm run build` and deploys `dist/` to `https://<YOUR_USERNAME>.github.io/geostamp-gps-camera/`.
6. **Install on Android Home Screen (PWA)**:
   - Open the published HTTPS URL in **Chrome on Android**.
   - Tap the **Install** banner in Settings (or Chrome menu `⋮` → **Install app** / **Add to Home screen**).
   - Launch **GeoStamp** from your home screen in full-screen standalone mode with offline support.

---

## Building the Native Android APK

The repository-root workflow `../.github/workflows/release-apk.yml` builds this
`geostamp-gps-camera/` directory directly. You can also build locally:

### Option A — 1-Click Cloud Build on GitHub Actions (No Android Studio Required)
1. Push this repository to GitHub.
2. Open the repository **Actions** tab and run **Build and Release Android APK**, or push to `main`.
3. Download the APK from the latest GitHub Release or the workflow's **Artifacts** section.

### Option B — Build Locally with Android Studio
```bash
cd geostamp-gps-camera
npm install
npm run build
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap add android
npx cap sync android
npx cap open android
# In Android Studio: Build -> Build Bundle(s) / APK(s) -> Build APK(s)
```

---

## Testing Checklist

- **Camera Permission**: Grant camera permission on HTTPS; test denying permission to verify the recovery UI and Upload Photo fallback.
- **Vertical & Horizontal Level**: Hold phone vertically (Portrait) and rotate horizontally (Landscape) to verify the spirit-level badge and captured photo orientation.
- **Custom Location & Time**: Switch to **Custom** tab, open **Set Location / Time**, test manual Lat/Lng, DMS conversion, Leaflet map pin, and custom date/time. Verify the `CUSTOM LOCATION` / `MANUAL TIME` badge renders clearly.
- **Upload & EXIF**: Upload a JPEG with GPS EXIF to verify automatic GPS extraction; test uploading a `.heic` file to confirm the compatibility notice.
- **Offline Behavior**: Turn on Airplane Mode after first load; confirm Camera, Manual Coordinates, Saved Locations, Studio Editor, and JPEG Export all continue working.

---

## Optional Online APIs (No API Keys Required)

- **OpenStreetMap Nominatim** (`https://nominatim.openstreetmap.org`): Address/place search and reverse geocoding.
- **OpenStreetMap Standard Tiles** (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`): Interactive Leaflet map and Classic GPS mini-map thumbnail.
- **Open-Meteo** (`https://api.open-meteo.com/v1/forecast`): Live temperature & weather condition when online.

All endpoints can be customized via `.env` (see `.env.example`).

---

## Known Browser & Device Limitations

- **HTTPS Required**: Browsers block camera and GPS access on plain `http://` URLs (except `localhost`).
- **Torch / Hardware Zoom**: Torch (flash) and continuous hardware zoom are supported primarily on Android Chrome; iOS Safari does not expose `torch` via WebRTC MediaTrackCapabilities.
- **HEIC Uploads**: Most browsers cannot decode `.heic`/`.heif` natively without server-side conversion; the app detects HEIC and guides the user to JPEG/PNG.
- **Direct Gallery Folder**: Web browsers save exported JPEGs into the device's `Downloads` folder (which Android Gallery / Google Photos indexes automatically) or via the native Android Share sheet.
