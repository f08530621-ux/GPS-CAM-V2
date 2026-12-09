# GeoStamp Pro — GPS Camera

GeoStamp Pro is a mobile-first GPS camera and photo-stamping app built with React, TypeScript, Vite, Tailwind CSS and Capacitor.

## Features

- Direct rear/front camera capture with selectable resolution, supported flash/torch and hardware zoom.
- Live GPS location, reverse-geocoded address and optional weather when network access is available.
- Custom location and date/time with manual metadata visibly distinguished from actual capture metadata.
- Upload existing photos and inspect/preserve original EXIF information.
- Four watermark templates, map preview, coordinate format, position, scale, text colour and opacity controls.
- Crop presets, manual rotation, before/after preview and JPEG quality control.
- Local IndexedDB photo gallery and saved locations.
- PWA service-worker caching for supported browser deployments.

## Run locally

Requirements: Node.js 20+ and npm.

```bash
npm ci
npm run typecheck
npm run build
npm run dev
```

## Build Android APK

The GitHub Actions workflow **Build and Release Android APK** runs automatically on pushes to `main`, and can also be started manually from the Actions tab.

The workflow:
1. Installs the pinned Capacitor Android toolchain.
2. Runs the TypeScript check and Vite production build.
3. Generates and synchronises the native Android project.
4. Adds camera, location and network permissions.
5. Builds and verifies the Android debug APK.
6. Uploads a downloadable workflow artifact and publishes a GitHub Release containing the APK and SHA-256 checksum.

Download the latest APK from the repository's **Releases** page. The CI APK is debug-signed for sideloading and testing. It is not Play Store production-signed; publishing to Google Play requires a private upload key and secure signing configuration.

## Privacy and permissions

Camera and location permissions are requested by Android when those features are used. Photos are processed locally and saved in the on-device IndexedDB gallery. Optional address/weather/map data requires an internet connection. Do not grant camera or location access unless you intend to use those functions.

## Compatibility notes

- Camera and GPS access require a secure context (HTTPS or the native Android WebView).
- Flash, hardware zoom and orientation sensors depend on device/browser support.
- HEIC/HEIF decoding is not guaranteed by browser engines; use JPEG or PNG when upload decoding is unavailable.
- Address lookup, weather and map tiles need an internet connection; core capture, manual coordinates and editing can work offline after the app has loaded.
