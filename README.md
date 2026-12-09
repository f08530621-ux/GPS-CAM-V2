# GeoStamp Pro — GPS Camera

A mobile-first GPS camera and photo-stamping application built with React, TypeScript, Vite, Tailwind CSS, Leaflet, and Capacitor.

**The canonical application source is in [`geostamp-gps-camera/`](geostamp-gps-camera/).** The repository root contains shared GitHub Actions workflows and repository-level documentation only.

## Project links

- [Application source and setup guide](geostamp-gps-camera/README.md)
- [Latest Android release](https://github.com/f08530621-ux/GPS-CAM-V2/releases/latest)
- [Android build workflow](https://github.com/f08530621-ux/GPS-CAM-V2/actions/workflows/release-apk.yml)

## Quick start

```bash
cd geostamp-gps-camera
npm ci
npm run dev
```

Run the production checks before submitting changes:

```bash
npm run typecheck
npm run build
```

## Repository layout

```text
GPS-CAM-V2/
├── .github/
│   └── workflows/
│       └── release-apk.yml       # Builds and publishes the Android APK
├── geostamp-gps-camera/          # The only application source project
│   ├── public/                   # PWA manifest, service worker and icons
│   ├── src/
│   │   ├── components/           # Camera, editor, gallery and settings UI
│   │   ├── hooks/                # Device orientation and geolocation
│   │   └── utils/                # Coordinates, EXIF, maps, rendering and storage
│   ├── capacitor.config.ts
│   ├── package.json
│   └── README.md
├── .editorconfig
└── .gitignore
```

Generated output such as `dist/`, `android/`, `node_modules/`, and local environment files is intentionally excluded from version control.

## Android releases

Every push to `main` runs the Android build workflow. The workflow type-checks and builds the canonical project, generates the Capacitor Android platform, assembles and verifies the APK, then publishes the APK and SHA-256 checksum as a GitHub Release.

The automated package is **debug-signed for installation and testing**. A production signing key and a Play Store release pipeline are not configured in this repository.

See the [application README](geostamp-gps-camera/README.md) for architecture, development, environment configuration, platform requirements, and testing notes.
