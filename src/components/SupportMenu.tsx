import React, { useEffect, useRef, useState } from 'react';
import { getUiText } from '../data/uiTextCatalog';
import { EventConfig } from '../types/event';

const WhatsAppLogo: React.FC<{ className?: string }> = ({
  className = 'h-4 w-4',
}) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M16 3C8.82 3 3 8.82 3 16c0 2.31.61 4.56 1.77 6.55L3 29l6.62-1.73A12.94 12.94 0 0 0 16 29c7.18 0 13-5.82 13-13S23.18 3 16 3Z"
      fill="#25D366"
    />
    <path
      d="M22.42 18.88c-.35-.18-2.08-1.03-2.4-1.15-.32-.12-.55-.18-.79.18-.23.35-.91 1.15-1.12 1.38-.2.24-.41.27-.76.09-.35-.18-1.49-.55-2.83-1.75-1.05-.93-1.76-2.09-1.96-2.44-.2-.35-.02-.54.15-.72.16-.16.35-.41.53-.62.18-.2.24-.35.35-.58.12-.24.06-.44-.03-.62-.09-.18-.79-1.91-1.08-2.61-.29-.69-.58-.59-.79-.6h-.67c-.23 0-.61.09-.94.44-.32.35-1.23 1.2-1.23 2.93s1.26 3.4 1.44 3.63c.18.24 2.48 3.79 6.01 5.31.84.36 1.49.58 2 .74.84.27 1.61.23 2.21.14.67-.1 2.08-.85 2.37-1.67.29-.82.29-1.53.2-1.67-.09-.15-.32-.24-.67-.41Z"
      fill="#FFFFFF"
    />
  </svg>
);

interface SupportMenuProps {
  event: EventConfig;
}

export function sanitizeCommunityUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const withScheme =
    /^https?:\/\//i.test(trimmed)
      ? trimmed
      : /^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)
      ? `https://${trimmed}`
      : '';
  if (!withScheme) return '';
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

export const SupportMenu: React.FC<SupportMenuProps> = ({ event }) => {
  const [showUnconfiguredNotice, setShowUnconfiguredNotice] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const label =
    event.whatsappButtonLabel?.trim() ||
    getUiText(event, 'home.whatsappBtnText');
  const communityUrl = sanitizeCommunityUrl(event.whatsappCommunityUrl);

  useEffect(() => {
    if (!showUnconfiguredNotice) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setShowUnconfiguredNotice(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [showUnconfiguredNotice]);

  if (communityUrl) {
    return (
      <a
        href={communityUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Join ${label}`}
        title={label}
        className="ios-glass-pill min-h-[44px] px-3.5 sm:px-4 py-2 inline-flex items-center gap-2 rounded-full text-white text-xs sm:text-[13px] font-semibold whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#30D158]"
      >
        <WhatsAppLogo className="h-4 w-4 shrink-0" />
        <span>{label}</span>
      </a>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setShowUnconfiguredNotice((prev) => !prev)}
        aria-expanded={showUnconfiguredNotice}
        aria-label={label}
        title={label}
        className="ios-glass-pill min-h-[44px] px-3.5 sm:px-4 py-2 inline-flex items-center gap-2 rounded-full text-white text-xs sm:text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#30D158]"
      >
        <WhatsAppLogo className="h-4 w-4 shrink-0" />
        <span>{label}</span>
      </button>

      {showUnconfiguredNotice && (
        <div
          role="dialog"
          aria-label="WhatsApp Community Link Status"
          className="ios-modal-sheet ios-sheet-pop absolute right-0 mt-2.5 w-72 rounded-[22px] p-4 z-50 text-left space-y-1.5"
        >
          <p className="text-xs font-semibold text-[#30D158]">
            {getUiText(event, 'home.whatsappHeading', label)}
          </p>
          <p className="text-xs text-white/80 leading-relaxed">
            {getUiText(event, 'home.whatsappUnavailable')}
          </p>
        </div>
      )}
    </div>
  );
};
