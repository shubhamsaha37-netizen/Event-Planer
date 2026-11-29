import React from 'react';
import { ExternalLink } from 'lucide-react';
import { EventConfig } from '../types/event';

interface LiveStreamButtonProps {
  event: EventConfig;
}

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)
    ? `https://${trimmed}`
    : '';
  if (!candidate) return '';
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

export const LiveStreamButton: React.FC<LiveStreamButtonProps> = ({ event }) => {
  if (!event.isLiveActive) {
    return null;
  }

  const liveUrl = normalizeUrl(event.facebookLiveUrl);
  const label = event.liveButtonLabel?.trim() || 'Live';

  if (liveUrl) {
    return (
      <a
        href={liveUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Join ${label} stream`}
        className="ios-glass-pill inline-flex items-center gap-2.5 min-h-[44px] px-4 py-2 rounded-full text-white text-xs sm:text-[13px] font-semibold whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF453A]"
      >
        <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FF453A] opacity-80" />
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#FF453A]" />
        </span>
        <span>{label}</span>
        <ExternalLink className="h-3.5 w-3.5 text-white/75 shrink-0" />
      </a>
    );
  }

  return (
    <button
      type="button"
      disabled
      aria-disabled="true"
      aria-label={`${label} stream offline`}
      className="inline-flex items-center gap-2.5 min-h-[44px] px-4 py-2 rounded-full bg-white/[0.08] text-white/50 border border-white/12 backdrop-blur-2xl text-xs sm:text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-default select-none"
    >
      <span
        className="h-2.5 w-2.5 rounded-full bg-white/35 shrink-0"
        aria-hidden="true"
      />
      <span>{label}</span>
    </button>
  );
};
