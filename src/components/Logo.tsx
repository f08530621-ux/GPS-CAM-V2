import React from 'react';

interface LogoProps {
  size?: number;
  className?: string;
}

export const GeoStampLogo: React.FC<LogoProps> = ({ size = 28, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 128 128"
    fill="none"
    className={className}
    aria-label="GeoStamp Pro Logo"
  >
    <rect width="128" height="128" rx="28" fill="#0f172a" />
    <rect x="6" y="6" width="116" height="116" rx="22" stroke="#38bdf8" strokeOpacity="0.3" strokeWidth="3" />
    <path
      d="M26 48C26 42.477 30.477 38 36 38H44L50 29C51.5 26.8 54 25.5 56.7 25.5H71.3C74 25.5 76.5 26.8 78 29L84 38H92C97.523 38 102 42.477 102 48V88C102 93.523 97.523 98 92 98H36C30.477 98 26 93.523 26 88V48Z"
      fill="#1e293b"
      stroke="#38bdf8"
      strokeWidth="4"
    />
    <circle cx="64" cy="68" r="20" fill="#090b10" stroke="#38bdf8" strokeWidth="3.5" />
    <path
      d="M64 53C57.925 53 53 57.925 53 64C53 71.8 64 82 64 82C64 82 75 71.8 75 64C75 57.925 70.075 53 64 53Z"
      fill="#0ea5e9"
    />
    <circle cx="64" cy="63.5" r="4.5" fill="#ffffff" />
    <circle cx="90" cy="49" r="4" fill="#22c55e" />
  </svg>
);
