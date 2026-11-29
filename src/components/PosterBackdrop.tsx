import React, { useEffect, useState } from 'react';
import { POSTER_PRESETS } from '../data/eventDefaults';
import { EventConfig } from '../types/event';

interface PosterBackdropProps {
  event: EventConfig;
  dimmed?: boolean;
}

export const PosterBackdrop: React.FC<PosterBackdropProps> = ({
  event,
  dimmed = false,
}) => {
  const [customFailed, setCustomFailed] = useState(false);
  const [landscapeFailed, setLandscapeFailed] = useState(false);
  const [portraitFailed, setPortraitFailed] = useState(false);

  const activePreset =
    POSTER_PRESETS.find((p) => p.id === event.posterPresetId) ||
    POSTER_PRESETS[0];

  const customSrc = event.customPosterUrl?.trim() || '';
  const landscapeSrc = activePreset.landscape;
  const portraitSrc = activePreset.portrait;

  const scrimAlpha = Math.min(
    0.9,
    Math.max(0, (event.backdropScrimOpacity ?? 30) / 100)
  );
  const baseColor = event.backdropColor || '#4A1228';
  const mode = event.backdropMode || 'poster';

  useEffect(() => {
    setCustomFailed(false);
  }, [customSrc]);

  useEffect(() => {
    setLandscapeFailed(false);
    setPortraitFailed(false);
  }, [landscapeSrc, portraitSrc]);

  const showCustomImage = mode === 'poster' && Boolean(customSrc) && !customFailed;

  const getScrimStyle = (): React.CSSProperties => {
    if (dimmed) {
      return {
        backgroundColor: 'rgba(10, 10, 14, 0.52)',
        backdropFilter: 'blur(20px) saturate(145%)',
        WebkitBackdropFilter: 'blur(20px) saturate(145%)',
      };
    }
    if (scrimAlpha === 0) {
      return { backgroundColor: 'transparent' };
    }
    if (mode === 'solid') {
      return {
        backgroundColor: `rgba(9, 9, 11, ${(scrimAlpha * 0.35).toFixed(2)})`,
      };
    }
    if (mode === 'gradient') {
      return {
        background: `linear-gradient(to bottom, rgba(9, 9, 11, ${(
          scrimAlpha * 0.15
        ).toFixed(2)}) 0%, rgba(9, 9, 11, ${(scrimAlpha * 0.45).toFixed(
          2
        )}) 100%)`,
      };
    }
    return {
      background: `linear-gradient(to bottom, rgba(9, 9, 11, ${(
        scrimAlpha * 0.35
      ).toFixed(2)}) 0%, rgba(9, 9, 11, ${(scrimAlpha * 0.18).toFixed(
        2
      )}) 45%, rgba(9, 9, 11, ${Math.min(0.88, scrimAlpha * 1.25).toFixed(
        2
      )}) 100%)`,
    };
  };

  return (
    <div className="fixed inset-0 z-0 overflow-hidden bg-neutral-950 pointer-events-none select-none">
      {/* Base solid or gradient canvas */}
      <div
        className="absolute inset-0 transition-all duration-300"
        style={
          mode === 'solid'
            ? { backgroundColor: baseColor }
            : {
                background: `radial-gradient(circle at 75% 18%, ${baseColor} 0%, #09090b 85%)`,
              }
        }
      />

      {/* Custom Uploaded or URL Poster */}
      {showCustomImage && (
        <img
          src={customSrc}
          alt={`${event.title} custom event poster`}
          referrerPolicy="no-referrer"
          onError={() => setCustomFailed(true)}
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
      )}

      {/* Preset Responsive Posters when no custom poster (or if custom URL fails) */}
      {mode === 'poster' && !showCustomImage && (
        <>
          {!portraitFailed && portraitSrc && (
            <img
              src={portraitSrc}
              alt={`${event.title} event poster`}
              referrerPolicy="no-referrer"
              onError={() => setPortraitFailed(true)}
              className="block md:hidden absolute inset-0 h-full w-full object-cover object-center"
            />
          )}

          {!landscapeFailed && landscapeSrc && (
            <img
              src={landscapeSrc}
              alt={`${event.title} event poster`}
              referrerPolicy="no-referrer"
              onError={() => setLandscapeFailed(true)}
              className="hidden md:block absolute inset-0 h-full w-full object-cover object-center"
            />
          )}
        </>
      )}

      {/* Measured contrast scrim */}
      <div
        className="absolute inset-0 transition-all duration-300"
        style={getScrimStyle()}
      />
    </div>
  );
};
