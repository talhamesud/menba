import React from 'react';
import { APP_CONFIG } from '../config/appConfig';

interface BrandLogoProps {
  compact?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false }) => {
  const baseUrl = import.meta.env?.BASE_URL ?? '/';
  const logoSrc = `${baseUrl}assets/aistudio/Menba_Logo_88c18c61.png`;
  const sizeClass = compact ? 'h-[26px] w-[26px]' : 'h-[28px] w-[28px]';

  return (
    <div className="flex items-center gap-2 select-none whitespace-nowrap shrink-0">
      <span
        aria-hidden="true"
        className={`${sizeClass} shrink-0 inline-block bg-[var(--accent-text)]`}
        style={{
          WebkitMaskImage: `url("${logoSrc}")`,
          maskImage: `url("${logoSrc}")`,
          WebkitMaskRepeat: 'no-repeat',
          maskRepeat: 'no-repeat',
          WebkitMaskPosition: 'center',
          maskPosition: 'center',
          WebkitMaskSize: 'contain',
          maskSize: 'contain',
        }}
      />
      <span className="font-display text-[1.15rem] font-semibold tracking-tight text-[var(--text-primary)] leading-none">
        {APP_CONFIG.appName}
      </span>
    </div>
  );
};
