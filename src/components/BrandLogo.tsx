import React from 'react';
import { APP_CONFIG } from '../config/appConfig';

interface BrandLogoProps {
  compact?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false }) => {
  return (
    <div className="flex items-center gap-2.5 select-none whitespace-nowrap shrink-0">
      <svg
        width={compact ? 26 : 28}
        height={compact ? 26 : 28}
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="8" fill="var(--accent-primary)" />
        <circle cx="16" cy="16" r="8.5" stroke="var(--accent-on-primary)" strokeWidth="1.5" />
        <ellipse cx="16" cy="16" rx="4.2" ry="8.5" stroke="var(--accent-on-primary)" strokeWidth="1.35" />
        <path d="M8 16H24" stroke="var(--accent-on-primary)" strokeWidth="1.35" strokeLinecap="round" />
        <path d="M16 7.5V24.5" stroke="var(--accent-on-primary)" strokeWidth="1.35" strokeLinecap="round" />
        <circle cx="16" cy="16" r="1.6" fill="var(--accent-on-primary)" />
      </svg>
      <span className="font-display text-[1.15rem] font-semibold tracking-tight text-[var(--text-primary)] leading-none">
        {APP_CONFIG.appName}
      </span>
    </div>
  );
};
