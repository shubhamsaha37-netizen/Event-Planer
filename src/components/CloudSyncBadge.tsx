import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { CheckCircle2, Clock, Cloud, CloudOff, LogOut, Send } from 'lucide-react';
import {
  signInWithGoogleCloudSync,
  signOutGoogleCloudSync,
} from '../firebase';
import { submitOperatorCloudSyncRequest } from '../services/firestoreSync';
import { showToast } from './ToastNotification';

export interface CloudSyncStatus {
  authReady: boolean;
  user: User | null;
  isAdmin: boolean;
  isOperator: boolean;
  requestStatus: 'none' | 'pending' | 'approved' | 'rejected';
  checking: boolean;
}

interface CloudSyncBadgeProps {
  status: CloudSyncStatus;
  staffUsername?: string;
  compact?: boolean;
}

export const CloudSyncBadge: React.FC<CloudSyncBadgeProps> = ({
  status,
  staffUsername,
  compact = false,
}) => {
  const [busy, setBusy] = useState(false);
  const [optimisticPendingUid, setOptimisticPendingUid] = useState<string | null>(
    null
  );

  const handleConnect = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await signInWithGoogleCloudSync();
      showToast({
        title: 'Google Connected',
        message: 'Checking cloud sync authorization...',
        variant: 'info',
        dedupeKey: 'cloud-auth-connect',
        cooldownMs: 3000,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        showToast({
          title: 'Google Sign-In Failed',
          message: msg,
          variant: 'warning',
          dedupeKey: 'cloud-auth-err',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRequestAccess = async () => {
    if (!status.user || busy) return;
    setBusy(true);
    try {
      await submitOperatorCloudSyncRequest(status.user, staffUsername);
      setOptimisticPendingUid(status.user.uid);
      showToast({
        title: 'Access Request Sent',
        message:
          'Ask Admin to approve your Google account in Admin Dashboard -> Cloud Sync Approvals.',
        variant: 'success',
        dedupeKey: 'cloud-access-request',
      });
    } catch {
      showToast({
        title: 'Request Failed',
        message: 'Could not send cloud access request. Please retry.',
        variant: 'error',
        dedupeKey: 'cloud-access-request-err',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    if (busy) return;
    setBusy(true);
    setOptimisticPendingUid(null);
    try {
      await signOutGoogleCloudSync();
    } finally {
      setBusy(false);
    }
  };

  if (!status.authReady) {
    return null;
  }

  if (!status.user) {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleConnect()}
        className="min-h-[40px] px-3.5 py-1.5 rounded-full bg-[#389BFF]/18 hover:bg-[#389BFF]/28 border border-[#389BFF]/45 text-xs font-semibold text-[#8EC8FF] inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
        title="Connect Google account for instant multi-device Firestore sync"
      >
        <Cloud className="h-3.5 w-3.5 shrink-0" />
        <span>
          {busy
            ? 'Connecting...'
            : compact
            ? 'Cloud Sync'
            : 'Connect Cloud Sync (Google)'}
        </span>
      </button>
    );
  }

  if (status.checking) {
    return (
      <span className="ios-glass-pill min-h-[40px] px-3.5 py-1.5 rounded-full text-xs font-semibold text-white/75 inline-flex items-center gap-1.5">
        <Cloud className="h-3.5 w-3.5 animate-pulse text-[#389BFF]" />
        <span>Syncing...</span>
      </span>
    );
  }

  if (status.isOperator) {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-full bg-[#30D158]/16 border border-[#30D158]/40 pl-3 pr-1.5 py-1 min-h-[40px]">
        <span className="h-2 w-2 rounded-full bg-[#30D158] animate-pulse shrink-0" />
        <CheckCircle2 className="h-3.5 w-3.5 text-[#30D158] shrink-0" />
        <span className="text-xs font-semibold text-[#A6F4B8] whitespace-nowrap">
          {status.isAdmin ? 'Admin Live Sync' : 'Live Sync'}
        </span>
        {!compact && status.user.email && (
          <span className="hidden md:inline text-[11px] text-white/65 truncate max-w-[160px]">
            · {status.user.email}
          </span>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleDisconnect()}
          title={`Signed in as ${status.user.email || 'Google user'} — Disconnect Cloud Sync`}
          aria-label="Disconnect Google Cloud Sync"
          className="h-7 w-7 rounded-full hover:bg-white/10 text-white/65 hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  const effectiveRequestStatus =
    status.requestStatus === 'none' && optimisticPendingUid === status.user.uid
      ? 'pending'
      : status.requestStatus;

  return (
    <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FF9F0A]/16 border border-[#FF9F0A]/40 pl-3 pr-1.5 py-1 min-h-[40px]">
      {effectiveRequestStatus === 'pending' ? (
        <>
          <Clock className="h-3.5 w-3.5 text-[#FFD60A] shrink-0" />
          <span className="text-xs font-semibold text-[#FFD60A] whitespace-nowrap">
            Approval Pending
          </span>
        </>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleRequestAccess()}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FFD60A] hover:text-white cursor-pointer disabled:opacity-60"
        >
          {effectiveRequestStatus === 'rejected' ? (
            <CloudOff className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Send className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>
            {busy
              ? 'Sending...'
              : effectiveRequestStatus === 'rejected'
              ? 'Retry Cloud Sync'
              : 'Request Cloud Sync'}
          </span>
        </button>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleDisconnect()}
        title={`Signed in as ${status.user.email || 'Google user'} — Switch Google Account`}
        aria-label="Disconnect Google Account"
        className="h-7 w-7 rounded-full hover:bg-white/10 text-white/65 hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer"
      >
        <LogOut className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
