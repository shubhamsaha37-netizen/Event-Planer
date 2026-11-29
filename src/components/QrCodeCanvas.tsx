import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download } from 'lucide-react';

interface QrCodeCanvasProps {
  value: string;
  size?: number;
  label?: string;
  downloadFilename?: string;
}

export const QrCodeCanvas: React.FC<QrCodeCanvasProps> = ({
  value,
  size = 180,
  label = 'QR Code',
  downloadFilename,
}) => {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [error, setError] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    setError(false);
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 2,
      color: {
        dark: '#0A0A0A',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setError(true);
      });

    return () => {
      active = false;
    };
  }, [value, size]);

  if (error || !dataUrl) {
    return (
      <div
        className="flex items-center justify-center rounded-xl bg-white text-neutral-700 border border-neutral-200 font-mono text-xs p-4 text-center"
        style={{ width: size, height: size }}
      >
        {error ? 'Unable to render QR' : 'Generating QR...'}
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col items-center gap-2">
      <div className="p-2.5 rounded-xl bg-white border border-white/20 shadow-sm">
        <img
          src={dataUrl}
          alt={label}
          width={size}
          height={size}
          referrerPolicy="no-referrer"
          className="block rounded-md"
        />
      </div>
      {downloadFilename && (
        <a
          href={dataUrl}
          download={downloadFilename}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300 hover:text-amber-200 transition-colors min-h-[36px] px-2 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Save QR PNG</span>
        </a>
      )}
    </div>
  );
};
