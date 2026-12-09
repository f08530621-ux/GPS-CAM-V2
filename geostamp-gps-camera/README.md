# GeoStamp Pro — GPS Camera

GeoStamp Pro is a mobile-first GPS camera and photo-stamping application. It combines live or manually selected location data with capture time, map context, and editable watermark layouts. The project is built with React, TypeScript, Vite, Tailwind CSS, Leaflet, and Capacitor.

## Features

- **Live camera:** Uses the device camera, live geolocation, timestamp, and device orientation. Camera controls include camera switching, supported zoom/torch controls, resolution presets, and portrait/landscape framing.
- **Custom capture metadata:** Select a location on the map, search for a place, enter coordinates manually, or reuse a saved location. Set a custom date, time, and timezone where required.
- **Photo import:** Open an existing image, inspect supported EXIF metadata, and create a stamped export without overwriting the original uploaded file.
- **Watermark studio:** Choose from multiple layouts and tune position, scale, typography, colors, opacity, map preview, and JPEG quality.
- **Image editing:** Crop using aspect-ratio presets, adjust crop zoom and position, rotate, and compare the original with the edited result.
- **Local library:** Store photos, settings, and saved locations in browser storage on the device.
- **PWA/offline support:** Static application assets can be cached for offline use. Map tiles, place search, reverse geocoding, and weather require an internet connection.
- **Responsive mobile interface:** Camera, upload, editor, gallery, saved locations, and settings views are designed for small screens.

## Architecture

The application is intentionally kept in one project directory. UI, device integration, and data-processing concerns are separated by responsibility.

```text
geostamp-gps-camera/
├── public/
│   ├── icons/                    # PWA and application icons
│   ├── manifest.webmanifest      # Installable PWA metadata
│   └── sw.js                     # Offline asset caching
├── src/
│   ├── components/
│   │   ├── CameraView.tsx        # Live and custom camera workflows
│   │   ├── EditorView.tsx        # Crop, rotate, watermark and export
│   │   ├── GalleryView.tsx       # Locally saved photographs
│   │   ├── LocationTimeEditor.tsx
│   │   ├── LocationsView.tsx     # Saved and recent locations
│   │   ├── MapPickerModal.tsx    # Interactive map and place selection
│   │   ├── MiniMapPreview.tsx
│   │   ├── SettingsView.tsx
│   │   ├── UploadView.tsx
│   │   ├── FooterCredit.tsx
│   │   └── Logo.tsx
│   ├── hooks/
│   │   ├── useDeviceOrientation.ts
│   │   └── useGeolocation.ts
│   ├── utils/
│   │   ├── coordinates.ts        # Coordinate validation and formatting
│   │   ├── datetime.ts            # Time formatting and timezone helpers
│   │   ├── exif.ts                # JPEG EXIF read/write
│   │   ├── geocoding.ts            # Place search, reverse geocoding and weather
│   │   ├── overlayRenderer.ts     # Canvas rendering, crop and image export
│   │   └── storage.ts              # IndexedDB and local settings persistence
│   ├── App.tsx                    # Application state and primary navigation
│   ├── main.tsx                   # React application entry point
│   ├── types.ts                   # Shared TypeScript models
│   ├── index.css
│   ├── piexifjs.d.ts
│   └── vite-env.d.ts
├── .env.example
├── .gitignore
├── capacitor.config.ts
├── index.html
├── package.json
├── package-lock.json
├── postcss.config.js
├── tailwind.config.js
├── tsconfig.json
└── vite.config.ts
```

The GitHub Actions workflow is stored at the **repository root** in `.github/workflows/release-apk.yml`; it builds this directory as its working directory. Generated `dist/` and `android/` folders are not source-controlled.

## Requirements

- Node.js 18 or newer and npm 9 or newer.
- A modern browser for web/PWA development.
- Android Studio and Android SDK only when building locally for Android.
- Camera and location permissions on the target device.

Camera and geolocation browser APIs require a secure context (HTTPS) or localhost. The Android application uses the Capacitor WebView.

## Local development

```bash
# From the repository root
cd geostamp-gps-camera

# Install the exact dependency versions in the lockfile
npm ci

# Start the Vite development server
npm run dev

# Run static TypeScript validation
npm run typecheck

# Create the production web bundle
npm run build

# Preview the production bundle
npm run preview
```

The production bundle is generated in `dist/`. Do not commit this generated folder.

### Environment configuration

Copy `.env.example` to `.env.local` when you need to override the default map tile URL:

```bash
cp .env.example .env.local
```

| Variable | Purpose |
| --- | --- |
| `VITE_TILE_URL` | Optional Leaflet street-map tile URL template. Defaults to OpenStreetMap tiles. |

Vite exposes `VITE_*` variables in client-side code. Do not put passwords, private API keys, or other secrets in these variables.

## Android APK build

### Automated GitHub release

The repository workflow is `../.github/workflows/release-apk.yml`. It runs on pushes to `main` and can also be started manually:

1. Open the repository's **Actions** tab.
2. Select **Build and Release Android APK**.
3. Choose **Run workflow**.
4. After the run succeeds, download `GeoStamp-Pro-GPS-Camera.apk` from the published GitHub Release. The release also includes `SHA256SUMS.txt`.

The workflow builds from this directory, runs TypeScript validation and the Vite production build, creates the Capacitor Android platform, adds the required camera/location/network permissions, runs Gradle, verifies the APK signature, and publishes the artifacts.

### Local Android build

Capacitor packages are installed by the cloud workflow at a pinned version. To build locally with the same toolchain:

```bash
npm ci
npm install --no-save --no-package-lock @capacitor/core@6.2.1 @capacitor/cli@6.2.1 @capacitor/android@6.2.1
npm run build

# Run once when creating the Android project for the first time
npx cap add android

# Run after subsequent web-source changes
npx cap sync android

cd android
./gradlew assembleDebug
```

The debug APK is generated at `android/app/build/outputs/apk/debug/app-debug.apk`.

**Signing:** Automated builds use Android's debug signing configuration. This is suitable for direct testing, not for Google Play distribution. A production release requires a managed signing key and a separate release-signing configuration. Depending on the debug keystore used by the build environment, Android may require uninstalling an older debug build before installing a newer one.

## Data, permissions and external services

- Camera access requires the camera permission.
- Live GPS and the map's “My GPS” action require location permission.
- Location search and reverse geocoding use OpenStreetMap Nominatim.
- Map display can use OpenStreetMap street tiles and Esri World Imagery satellite tiles; the chosen street tile template can be configured with `VITE_TILE_URL`.
- Weather information is retrieved from Open-Meteo when online.
- Photo editing and local records are handled on-device in the browser storage environment. Network-dependent lookup and map features send the relevant query or coordinates to their external service providers.

Review the usage policies and attribution requirements of the map, geocoding, and weather providers before operating a public deployment at scale.

## Validation checklist

- Test camera permission granted, denied, and revoked.
- Test front/rear camera switching and the available hardware controls on real devices.
- Test live location, manual coordinates, map pin movement, and saved locations.
- Verify original and custom timestamp/location labels on the watermark and exported EXIF.
- Test JPEG and PNG imports, EXIF extraction, crop/zoom/offset, rotation, and export.
- Test offline launch after the first successful load; expect online map/search/weather services to be unavailable offline.
- Test on the actual Android devices and browser versions you intend to support.

The automated workflow validates compilation and APK packaging; it does not replace physical-device camera, GPS, storage, or UX testing.
