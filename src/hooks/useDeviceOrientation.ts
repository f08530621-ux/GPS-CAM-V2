import { useEffect, useState } from 'react';

export interface OrientationLevelState {
  orientation: 'portrait' | 'landscape';
  tiltDeg: number; // -45 to +45 roll relative to current orientation horizon
  isLevel: boolean; // within ±2.5 degrees
  sensorActive: boolean;
}

export function useDeviceOrientation(): OrientationLevelState {
  const [state, setState] = useState<OrientationLevelState>(() => {
    const isLandscape = typeof window !== 'undefined' && window.innerWidth > window.innerHeight;
    return {
      orientation: isLandscape ? 'landscape' : 'portrait',
      tiltDeg: 0,
      isLevel: true,
      sensorActive: false,
    };
  });

  useEffect(() => {
    const updateOrientation = () => {
      const angle = window.screen?.orientation?.angle ?? 0;
      const isLandscape =
        angle === 90 || angle === 270 || window.innerWidth > window.innerHeight;
      setState((prev) => ({
        ...prev,
        orientation: isLandscape ? 'landscape' : 'portrait',
      }));
    };

    const handleDeviceOrientation = (e: DeviceOrientationEvent) => {
      if (e.gamma === null && e.beta === null) return;
      const gamma = e.gamma ?? 0; // left-right tilt in portrait (-90..90)
      const beta = e.beta ?? 0; // front-back tilt (-180..180)
      const angle = window.screen?.orientation?.angle ?? 0;
      const isLandscape =
        angle === 90 || angle === 270 || window.innerWidth > window.innerHeight;

      // In portrait, horizon level is measured by gamma near 0.
      // In landscape, horizon level is measured by beta near 0.
      const rawTilt = isLandscape ? beta : gamma;
      const clamped = Math.max(-45, Math.min(45, Math.round(rawTilt * 10) / 10));
      setState({
        orientation: isLandscape ? 'landscape' : 'portrait',
        tiltDeg: clamped,
        isLevel: Math.abs(clamped) <= 2.5,
        sensorActive: true,
      });
    };

    window.addEventListener('resize', updateOrientation);
    window.screen?.orientation?.addEventListener?.('change', updateOrientation);
    window.addEventListener('deviceorientation', handleDeviceOrientation);

    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.screen?.orientation?.removeEventListener?.('change', updateOrientation);
      window.removeEventListener('deviceorientation', handleDeviceOrientation);
    };
  }, []);

  return state;
}
