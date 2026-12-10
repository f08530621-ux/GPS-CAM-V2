# GeoStamp Pro — GPS Camera

GeoStamp Pro is a mobile-first GPS camera and photo-stamping application with live or custom location metadata, timestamp overlays, EXIF support, a watermark editor, local gallery, and offline-capable PWA features.

## Canonical application source

The **single maintained application project** is in [geostamp-gps-camera/](./geostamp-gps-camera/).

- [Application documentation](./geostamp-gps-camera/README.md)
- [Source code](./geostamp-gps-camera/src/)
- [Android setup script](./geostamp-gps-camera/scripts/setup-android.mjs)
- [Capacitor configuration](./geostamp-gps-camera/capacitor.config.ts)

Do not use duplicate application files at the repository root. The Android release workflow builds only from geostamp-gps-camera/.

## Android APK download

Download the latest published APK from the **[GitHub Releases page](https://github.com/f08530621-ux/GPS-CAM-V2/releases/latest)**.

Each successful Android release includes:
- `GeoStamp-Pro-GPS-Camera.apk`
- `SHA256SUMS.txt` for integrity verification

The automated APK is debug-signed for direct installation and testing. A Play Store production signing key and production release pipeline are not configured.

## Automated Android build

The workflow is [`.github/workflows/release-apk.yml`](./.github/workflows/release-apk.yml). It runs on pushes to `main` and can also be started manually from the repository's **Actions** tab.

The workflow installs the locked dependencies, runs TypeScript checks and the Vite production build, generates and configures the Capacitor Android platform, assembles the APK, verifies its signature, and publishes a GitHub Release with the checksum.

## Local web development

Requirements: Node.js 20+ and npm.

```bash
cd geostamp-gps-camera
npm ci
npm run dev
```

Validate and build the web application:

```bash
npm run typecheck
npm run build
```

For Android build instructions and device-testing notes, see the [application README](./geostamp-gps-camera/README.md).
