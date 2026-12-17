import React from 'react';

interface DoomsLogoProps {
  size?: number;
  className?: string;
}

export const DoomsLogo: React.FC<DoomsLogoProps> = ({ size = 32, className = '' }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="dooms-outer-grad" x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
        <linearGradient id="dooms-core-grad" x1="22" y1="18" x2="42" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ECFDF5" />
          <stop offset="45%" stopColor="#34D399" />
          <stop offset="100%" stopColor="#10B981" />
        </linearGradient>
      </defs>

      {/* Outer obsidian hexagonal shield */}
      <path
        d="M32 4L56 18V46L32 60L8 46V18L32 4Z"
        fill="#0D2119"
        stroke="url(#dooms-outer-grad)"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />

      {/* Inner orbital precision frame */}
      <path
        d="M32 11.5L49.5 21.5V42.5L32 52.5L14.5 42.5V21.5L32 11.5Z"
        stroke="#10B981"
        strokeOpacity="0.38"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />

      {/* Faceted AI core diamond */}
      <path
        d="M32 17L45 32L32 47L19 32L32 17Z"
        fill="url(#dooms-core-grad)"
        fillOpacity="0.92"
      />

      {/* Inner neural aperture */}
      <path
        d="M32 24.5L38.5 32L32 39.5L25.5 32L32 24.5Z"
        fill="#07130F"
      />
      <circle cx="32" cy="32" r="2.2" fill="#34D399" />
    </svg>
  );
};
