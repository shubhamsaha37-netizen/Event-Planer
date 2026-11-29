import React, { useEffect, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';

interface ResilientImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  surfaceColor?: string;
  borderColor?: string;
  textColor?: string;
}

export const ResilientImage: React.FC<ResilientImageProps> = ({
  src,
  alt,
  className = '',
  fallbackTitle,
  surfaceColor = '#F1F5F9',
  borderColor = '#CBD5E1',
  textColor = '#475569',
}) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (!src || hasError) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 p-6 text-center ${className}`}
        style={{
          background: `linear-gradient(135deg, ${surfaceColor} 0%, ${borderColor} 100%)`,
          color: textColor,
        }}
        role="img"
        aria-label={alt || fallbackTitle || 'Image placeholder'}
      >
        <ImageIcon className="h-7 w-7 opacity-60" strokeWidth={1.5} />
        <span className="text-xs font-medium opacity-80 max-w-[22ch] truncate">
          {fallbackTitle || alt || 'Custom Image'}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
    />
  );
};
