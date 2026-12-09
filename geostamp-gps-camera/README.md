# GeoStamp Pro — GPS Camera

A mobile-first GPS camera and photo-stamping application built with React, TypeScript, Vite, Tailwind CSS, Leaflet, HTML5 Canvas, and Capacitor.

## Main features

- **Live camera capture:** Rear/front camera, live GPS and timestamp, device orientation, and supported torch/zoom controls.
- **Custom capture metadata:** Choose a location through search, map selection, manual coordinates, or saved locations; configure a custom date, time, and timezone.
- **Photo import:** Read supported JPEG/PNG EXIF data and export a stamped copy without overwriting the original.
- **Watermark studio:** Multiple templates, map preview, text and background controls, crop presets, zoom, positioning, rotation, and JPEG quality.
- **Local gallery and saved locations:** Store and manage local records on the device.
- **PWA support:** Installable web app with service-worker caching; online map tiles, place search, reverse geocoding, and weather need connectivity.

## Source layout

This folder is the single application project used by the repository's release workflow.

```text
geostamp-gps-camera/
├── public/                 # PWA manifest, service worker and icons
├── scripts/
│   └── setup-android.mjs   # Configures the generated Capacitor Android project
├── src/
│   ├── components/         # Camera, editor, gallery, map, upload and settings UI
│   ├── hooks/              # Device orientation and geolocation
│   └── utils/              # Coordinates, EXIF, geocoding, rendering and storage
├── capacitor.config.ts
├── package.json
├── package-lock.json
└── README.md
```

Generated `dist/`, `android/`, `node_modules/`, and local environment files are not source files and must not be committed.

## Web development

Requirements: Node.js 20+ and npm.

```bash
npm ci
npm run dev
```

Validate and create the production web bundle:

```bash
npm run typecheck
npm run build
```

The build output is generated in `dist/`.

## Android APK

The repository-level workflow at `.github/workflows/release-apk.yml` builds this directory on each push to `main`. It:

1. Installs the locked npm dependencies and Capacitor 6.2.1 Android toolchain.
2. Runs TypeScript validation and the Vite production build.
3. Generates the Android platform with Capacitor.
4. Runs `scripts/setup-android.mjs` to configure permissions and register `GeoStampGalleryPlugin`.
5. Synchronises Capacitor, builds and verifies the APK, then publishes the APK and SHA-256 checksum as a GitHub Release.

For a local Android build, first install the matching Capacitor packages and generate the platform:

```bash
npm install --no-save --no-package-lock @capacitor/core@6.2.1 @capacitor/cli@6.2.1 @capacitor/android@6.2.1
npm run build
npx cap add android
npm run android:sync
cd android
./gradlew assembleDebug
```

The custom gallery plugin saves images under `DCIM/GeoStampPro/`. Android 10 (API 29) and newer use MediaStore and do not require broad photo-library/storage permissions to add an image created by this app. Android 9 (API 28) and below request legacy write permission only when the user saves an image. Camera and location permissions are declared for their respective features; the setup script does not trigger permission prompts at app startup.

The automated APK is debug-signed for direct installation and testing. A Play Store production signing key and release pipeline are not configured.

## Device testing

Automated CI verifies TypeScript compilation, web bundling, Android packaging, and APK signature. It does not replace testing on a physical phone. Test camera access, GPS accuracy, landscape/portrait orientation, image export to the gallery, crop/rotate behaviour, and offline launch on the Android versions you intend to support.

Camera and browser geolocation APIs require HTTPS in a browser (or localhost during development).
