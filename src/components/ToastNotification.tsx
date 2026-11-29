import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  WifiOff,
  X,
} from 'lucide-react';

export type ToastVariant = 'error' | 'warning' | 'info' | 'success';

export interface ToastOptions {
  title: string;
  message: string;
  variant?: ToastVariant;
  dedupeKey?: string;
  durationMs?: number;
  cooldownMs?: number;
}

interface ToastItem {
  id: string;
  title: string;
  message: string;
  variant: ToastVariant;
  dedupeKey?: string;
  durationMs: number;
  createdAt: number;
}

type Listener = (items: ToastItem[]) => void;

const MAX_VISIBLE_TOASTS = 3;
const DEFAULT_DURATION_MS = 6000;
const DEFAULT_COOLDOWN_MS = 10000;

let activeToasts: ToastItem[] = [];
const listeners = new Set<Listener>();
const lastShownByDedupeKey = new Map<string, number>();

function emitToasts() {
  const snapshot = [...activeToasts];
  listeners.forEach((listener) => listener(snapshot));
}

export function dismissToast(id: string): void {
  const next = activeToasts.filter((t) => t.id !== id);
  if (next.length === activeToasts.length) return;
  activeToasts = next;
  emitToasts();
}

export function showToast(options: ToastOptions): string {
  const now = Date.now();
  const variant = options.variant || 'info';
  const durationMs =
    typeof options.durationMs === 'number' && options.durationMs > 0
      ? options.durationMs
      : DEFAULT_DURATION_MS;
  const cooldownMs =
    typeof options.cooldownMs === 'number' && options.cooldownMs >= 0
      ? options.cooldownMs
      : DEFAULT_COOLDOWN_MS;

  if (options.dedupeKey) {
    const existingIndex = activeToasts.findIndex(
      (t) => t.dedupeKey === options.dedupeKey
    );
    if (existingIndex !== -1) {
      const updatedId = activeToasts[existingIndex].id;
      const updatedItem: ToastItem = {
        id: updatedId,
        title: options.title,
        message: options.message,
        variant,
        dedupeKey: options.dedupeKey,
        durationMs,
        createdAt: now,
      };
      activeToasts = [
        ...activeToasts.filter((_, idx) => idx !== existingIndex),
        updatedItem,
      ];
      lastShownByDedupeKey.set(options.dedupeKey, now);
      emitToasts();
      return updatedId;
    }

    const lastShown = lastShownByDedupeKey.get(options.dedupeKey) || 0;
    if (cooldownMs > 0 && now - lastShown < cooldownMs) {
      return '';
    }
    lastShownByDedupeKey.set(options.dedupeKey, now);
  }

  const id = `toast-${now}-${Math.random().toString(36).slice(2, 7)}`;
  const item: ToastItem = {
    id,
    title: options.title,
    message: options.message,
    variant,
    dedupeKey: options.dedupeKey,
    durationMs,
    createdAt: now,
  };

  activeToasts = [...activeToasts, item].slice(-MAX_VISIBLE_TOASTS);
  emitToasts();
  return id;
}

const ToastCard: React.FC<{ item: ToastItem }> = ({ item }) => {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => {
      dismissToast(item.id);
    }, item.durationMs);
    return () => window.clearTimeout(timer);
  }, [item.id, item.durationMs, item.createdAt, paused]);

  const styleMap: Record<
    ToastVariant,
    {
      border: string;
      iconWrap: string;
      titleColor: string;
      Icon: React.FC<{ className?: string }>;
    }
  > = {
    error: {
      border: 'border-[#FF453A]/40',
      iconWrap: 'bg-[#FF453A]/15 border-[#FF453A]/35 text-[#FF6961]',
      titleColor: 'text-[#FF8A80]',
      Icon: WifiOff,
    },
    warning: {
      border: 'border-[#FF9F0A]/40',
      iconWrap: 'bg-[#FF9F0A]/15 border-[#FF9F0A]/35 text-[#FFD60A]',
      titleColor: 'text-[#FFD60A]',
      Icon: AlertTriangle,
    },
    info: {
      border: 'border-[#0A84FF]/40',
      iconWrap: 'bg-[#0A84FF]/15 border-[#0A84FF]/35 text-[#389BFF]',
      titleColor: 'text-[#64B5FF]',
      Icon: Info,
    },
    success: {
      border: 'border-[#30D158]/40',
      iconWrap: 'bg-[#30D158]/15 border-[#30D158]/35 text-[#30D158]',
      titleColor: 'text-[#30D158]',
      Icon: CheckCircle2,
    },
  };

  const theme = styleMap[item.variant];
  const { Icon } = theme;

  return (
    <div
      role={item.variant === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`pointer-events-auto ios-modal-sheet ios-sheet-pop rounded-[18px] border ${theme.border} px-4 py-3.5 shadow-2xl flex items-start gap-3`}
    >
      <div
        className={`h-8 w-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${theme.iconWrap}`}
      >
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className={`text-xs font-bold tracking-tight ${theme.titleColor}`}>
          {item.title}
        </p>
        <p className="text-xs text-white/80 leading-relaxed break-words">
          {item.message}
        </p>
      </div>
      <button
        type="button"
        onClick={() => dismissToast(item.id)}
        aria-label="Dismiss notification"
        className="h-7 w-7 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white/70 hover:text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};

export const ToastNotificationViewport: React.FC = () => {
  const [toasts, setToasts] = useState<ToastItem[]>(() => [...activeToasts]);

  useEffect(() => {
    const listener: Listener = (items) => {
      setToasts(items);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Network and sync notifications"
      className="fixed z-[100] bottom-4 right-4 sm:bottom-6 sm:right-6 flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
    >
      {toasts.map((item) => (
        <ToastCard key={item.id} item={item} />
      ))}
    </div>
  );
};
