import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  Copy,
  Download,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { EventConfig } from '../types/event';

interface AdminAccountSecurityPanelProps {
  event: EventConfig;
  adminToken: string | null;
  onAdminTokenChange: (token: string | null) => void;
  onUpdateEvent: (updater: (prev: EventConfig) => EventConfig) => void;
  onAdminIdentitySaved?: (username: string, deskName: string) => void;
}

export const AdminAccountSecurityPanel: React.FC<
  AdminAccountSecurityPanelProps
> = ({
  event,
  adminToken,
  onAdminTokenChange,
  onUpdateEvent,
  onAdminIdentitySaved,
}) => {
  // Profile state
  const [deskNameInput, setDeskNameInput] = useState(
    event.organizerDeskName || 'Admin Control Desk'
  );
  const [usernameInput, setUsernameInput] = useState(
    event.organizerUsername || 'admin'
  );
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileError, setProfileError] = useState('');

  // Passcode state
  const [currentPasscode, setCurrentPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [passcodeBusy, setPasscodeBusy] = useState(false);
  const [passcodeMsg, setPasscodeMsg] = useState('');
  const [passcodeError, setPasscodeError] = useState('');

  // Master Key state
  const [masterKeyConfigured, setMasterKeyConfigured] = useState(false);
  const [masterKeyEnvActive, setMasterKeyEnvActive] = useState(false);
  const [masterKeyHint, setMasterKeyHint] = useState<string | null>(null);
  const [masterKeyCreatedAt, setMasterKeyCreatedAt] = useState<number | null>(
    null
  );
  const [envPasscodeConfigured, setEnvPasscodeConfigured] = useState(false);
  const [passcodeOverriddenByAdmin, setPasscodeOverriddenByAdmin] =
    useState(false);
  const [generatedMasterKey, setGeneratedMasterKey] = useState<string | null>(
    null
  );
  const [masterKeyBusy, setMasterKeyBusy] = useState(false);
  const [masterKeyError, setMasterKeyError] = useState('');
  const [copiedMasterKey, setCopiedMasterKey] = useState(false);

  // Sync local profile inputs if event changes externally
  useEffect(() => {
    setDeskNameInput(event.organizerDeskName || 'Admin Control Desk');
    setUsernameInput(event.organizerUsername || 'admin');
  }, [event.organizerDeskName, event.organizerUsername]);

  const fetchAuthStatus = async () => {
    try {
      const res = await fetch('/api/razorpay/public-config', {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        masterKeyConfigured?: boolean;
        masterKeyEnvActive?: boolean;
        masterKeyHint?: string | null;
        masterKeyCreatedAt?: number | null;
        envPasscodeConfigured?: boolean;
        passcodeOverriddenByAdmin?: boolean;
      };
      setMasterKeyConfigured(Boolean(data.masterKeyConfigured));
      setMasterKeyEnvActive(Boolean(data.masterKeyEnvActive));
      setMasterKeyHint(data.masterKeyHint || null);
      setMasterKeyCreatedAt(data.masterKeyCreatedAt || null);
      setEnvPasscodeConfigured(Boolean(data.envPasscodeConfigured));
      setPasscodeOverriddenByAdmin(Boolean(data.passcodeOverriddenByAdmin));
    } catch {
      // Ignore if temporarily unreachable
    }
  };

  useEffect(() => {
    void fetchAuthStatus();
  }, []);

  const handleSaveAdminProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profileBusy) return;
    setProfileMsg('');
    setProfileError('');

    const cleanDesk = deskNameInput.trim();
    const cleanUser = usernameInput
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '');

    if (cleanDesk.length < 2) {
      setProfileError('Admin Panel / Desk Name must be at least 2 characters.');
      return;
    }
    if (cleanUser.length < 2) {
      setProfileError(
        'Admin Login Username must be at least 2 characters (letters, numbers, ., _, -).'
      );
      return;
    }

    if (!adminToken) {
      setProfileError(
        'Admin session token missing. Please Sign Out and Sign In again.'
      );
      return;
    }

    setProfileBusy(true);
    try {
      const res = await fetch('/api/admin/profile', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          organizerDeskName: cleanDesk,
          organizerUsername: cleanUser,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        organizerUsername?: string;
        organizerDeskName?: string;
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        if (res.status === 401) onAdminTokenChange(null);
        setProfileError(data.error || 'Could not update Admin Name & Username.');
        return;
      }

      const finalUser = data.organizerUsername || cleanUser;
      const finalDesk = data.organizerDeskName || cleanDesk;
      if (data.token) {
        onAdminTokenChange(data.token);
      }
      onUpdateEvent((prev) => ({
        ...prev,
        organizerUsername: finalUser,
        organizerDeskName: finalDesk,
      }));
      if (onAdminIdentitySaved) {
        onAdminIdentitySaved(finalUser, finalDesk);
      }
      setUsernameInput(finalUser);
      setDeskNameInput(finalDesk);
      setProfileMsg(
        `Saved! Admin Name: "${finalDesk}" · Login ID: @${finalUser}`
      );
    } catch {
      setProfileError('Could not reach backend server.');
    } finally {
      setProfileBusy(false);
    }
  };

  const handleUpdatePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passcodeBusy) return;
    setPasscodeMsg('');
    setPasscodeError('');

    if (!currentPasscode.trim() || newPasscode.trim().length < 4) {
      setPasscodeError(
        'Enter your current passcode and a new passcode (at least 4 characters).'
      );
      return;
    }
    if (newPasscode.trim() !== confirmPasscode.trim()) {
      setPasscodeError('New passcode and confirm passcode do not match.');
      return;
    }
    if (!adminToken) {
      setPasscodeError('Admin session token missing. Please unlock again.');
      return;
    }

    setPasscodeBusy(true);
    try {
      const res = await fetch('/api/admin/change-passcode', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          currentPasscode: currentPasscode.trim(),
          newPasscode: newPasscode.trim(),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        token?: string;
        passcodeOverriddenByAdmin?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        if (res.status === 401 && data.error?.toLowerCase().includes('session')) {
          onAdminTokenChange(null);
        }
        setPasscodeError(data.error || 'Could not update Admin Passcode.');
        return;
      }

      if (data.token) {
        onAdminTokenChange(data.token);
      }
      if (typeof data.passcodeOverriddenByAdmin === 'boolean') {
        setPasscodeOverriddenByAdmin(data.passcodeOverriddenByAdmin);
      }
      setCurrentPasscode('');
      setNewPasscode('');
      setConfirmPasscode('');
      setPasscodeMsg(
        'Admin Passcode updated securely! Use your new passcode on next login.'
      );
    } catch {
      setPasscodeError('Could not reach backend server.');
    } finally {
      setPasscodeBusy(false);
    }
  };

  const handleGenerateMasterKey = async () => {
    if (masterKeyBusy) return;
    setMasterKeyError('');
    if (!adminToken) {
      setMasterKeyError('Admin session token missing. Please unlock again.');
      return;
    }

    setMasterKeyBusy(true);
    try {
      const res = await fetch('/api/admin/master-key/generate', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
        },
      });
      const data = (await res.json()) as {
        ok?: boolean;
        masterKey?: string;
        masterKeyHint?: string | null;
        masterKeyCreatedAt?: number | null;
        masterKeyConfigured?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.masterKey) {
        if (res.status === 401) onAdminTokenChange(null);
        setMasterKeyError(data.error || 'Could not generate Master Key.');
        return;
      }

      setGeneratedMasterKey(data.masterKey);
      setMasterKeyConfigured(true);
      setMasterKeyHint(data.masterKeyHint || data.masterKey.slice(-4));
      setMasterKeyCreatedAt(data.masterKeyCreatedAt || Date.now());
      setCopiedMasterKey(false);
    } catch {
      setMasterKeyError('Could not reach backend server.');
    } finally {
      setMasterKeyBusy(false);
    }
  };

  const handleCopyMasterKey = async () => {
    if (!generatedMasterKey) return;
    try {
      await navigator.clipboard.writeText(generatedMasterKey);
      setCopiedMasterKey(true);
      setTimeout(() => setCopiedMasterKey(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownloadMasterKeyFile = () => {
    if (!generatedMasterKey) return;
    const content = [
      `${event.title} — ADMIN MASTER RECOVERY KEY`,
      `====================================================`,
      `Admin Desk Name : ${deskNameInput.trim() || event.organizerDeskName || 'Admin Control Desk'}`,
      `Admin Login ID  : ${usernameInput.trim() || event.organizerUsername || 'admin'}`,
      `Master Key      : ${generatedMasterKey}`,
      `Generated At    : ${new Date().toLocaleString()}`,
      ``,
      `KEEP THIS FILE SAFE & PRIVATE.`,
      `If you ever forget your Admin Passcode, click "Forgot Passcode? Recover with Master Key"`,
      `on the Organizer Login screen and enter this Master Key to regain access and set a new passcode.`,
      ``,
    ].join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(event.uniqueRegPrefix || 'admin')
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, '')}-master-recovery-key.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  return (
    <div className="p-5 sm:p-6 space-y-5">
      {/* 01. Admin Panel Name & Login Username */}
      <form
        onSubmit={(e) => void handleSaveAdminProfile(e)}
        className="ios-glass-subcard rounded-[20px] p-5 space-y-4"
      >
        <div>
          <h3 className="font-display text-sm sm:text-base font-semibold text-white flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#FFD60A]" />
            <span>01. Edit Admin Name &amp; Login Username</span>
          </h3>
          <p className="text-xs text-white/60 mt-1">
            Shown on the top banner of Admin Panel and recorded as Submitted By on every form registered by Admin.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-xs font-medium text-[#30D158]">
              Admin Panel / Person Desk Name
            </span>
            <input
              type="text"
              required
              maxLength={80}
              value={deskNameInput}
              onChange={(e) => setDeskNameInput(e.target.value)}
              placeholder="e.g. Main Admin Desk"
              className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-[#FFD60A]">
              Admin Login Username (User ID)
            </span>
            <input
              type="text"
              required
              maxLength={60}
              value={usernameInput}
              onChange={(e) => setUsernameInput(e.target.value)}
              placeholder="admin"
              className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm font-mono"
            />
          </label>
        </div>

        {profileError && (
          <p className="text-xs text-[#FF453A]" role="alert">
            {profileError}
          </p>
        )}
        {profileMsg && (
          <p className="text-xs text-[#30D158]">{profileMsg}</p>
        )}

        <button
          type="submit"
          disabled={profileBusy}
          className="min-h-[42px] px-5 py-2 rounded-full bg-[#FF9F0A] hover:bg-[#FFB340] text-neutral-950 text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
        >
          <UserCheck className="h-4 w-4" />
          <span>
            {profileBusy ? 'Saving...' : 'Save Admin Name & Username'}
          </span>
        </button>
      </form>

      {/* 02. Edit Admin Passcode */}
      <form
        onSubmit={(e) => void handleUpdatePasscode(e)}
        className="ios-glass-subcard rounded-[20px] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm sm:text-base font-semibold text-white flex items-center gap-2">
              <Lock className="h-4 w-4 text-[#30D158]" />
              <span>02. Change Admin Panel Passcode</span>
            </h3>
            <p className="text-xs text-white/60 mt-1">
              Edit your Admin Login Passcode anytime. Passcodes are stored salted and hashed on the server.
              {envPasscodeConfigured && !passcodeOverriddenByAdmin
                ? ' (Currently using ADMIN_PASSCODE secret until changed here.)'
                : passcodeOverriddenByAdmin
                ? ' (Custom Admin Passcode active.)'
                : ''}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block">
            <span className="text-xs font-medium text-white/75">
              Current Passcode
            </span>
            <input
              type="password"
              autoComplete="current-password"
              value={currentPasscode}
              onChange={(e) => setCurrentPasscode(e.target.value)}
              placeholder="Current passcode"
              className="ios-input mt-1.5 w-full min-h-[42px] px-3.5 text-xs font-mono placeholder:font-sans"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-white/75">
              New Passcode (min 4 chars)
            </span>
            <input
              type="password"
              autoComplete="new-password"
              value={newPasscode}
              onChange={(e) => setNewPasscode(e.target.value)}
              placeholder="New passcode"
              className="ios-input mt-1.5 w-full min-h-[42px] px-3.5 text-xs font-mono placeholder:font-sans"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-white/75">
              Confirm New Passcode
            </span>
            <input
              type="password"
              autoComplete="new-password"
              value={confirmPasscode}
              onChange={(e) => setConfirmPasscode(e.target.value)}
              placeholder="Re-enter new passcode"
              className="ios-input mt-1.5 w-full min-h-[42px] px-3.5 text-xs font-mono placeholder:font-sans"
            />
          </label>
        </div>

        {passcodeError && (
          <p className="text-xs text-[#FF453A]" role="alert">
            {passcodeError}
          </p>
        )}
        {passcodeMsg && (
          <p className="text-xs text-[#30D158]">{passcodeMsg}</p>
        )}

        <button
          type="submit"
          disabled={passcodeBusy}
          className="min-h-[42px] px-5 py-2 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
        >
          <KeyRound className="h-4 w-4" />
          <span>{passcodeBusy ? 'Updating...' : 'Update Admin Passcode'}</span>
        </button>
      </form>

      {/* 03. Master Recovery Key */}
      <div className="ios-glass-subcard rounded-[20px] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-sm sm:text-base font-semibold text-white flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#FFD60A]" />
              <span>03. Admin Master Recovery Key (Backup Key)</span>
            </h3>
            <p className="text-xs text-white/60 mt-1 max-w-2xl leading-relaxed">
              Generate 1 Master Key and download/save it safely. If you ever forget your Admin Passcode, click{' '}
              <strong className="text-white">
                &ldquo;Forgot Passcode? Recover with Master Key&rdquo;
              </strong>{' '}
              on the Organizer Login screen to unlock the Admin Panel and set a new passcode.
            </p>
          </div>

          <span
            className={`px-3 py-1.5 rounded-full border text-xs font-mono font-semibold shrink-0 ${
              masterKeyConfigured
                ? 'bg-[#30D158]/15 border-[#30D158]/40 text-[#30D158]'
                : 'bg-[#FF9F0A]/15 border-[#FF9F0A]/40 text-[#FFD60A]'
            }`}
          >
            {masterKeyConfigured
              ? masterKeyHint
                ? `Active (ends in ••••${masterKeyHint})`
                : masterKeyEnvActive
                ? 'Active (Env Secret)'
                : 'Active ✓'
              : 'Not Generated Yet'}
          </span>
        </div>

        {masterKeyCreatedAt && !generatedMasterKey && (
          <p className="text-[11px] text-white/55">
            Last Master Key generated on{' '}
            {new Date(masterKeyCreatedAt).toLocaleString()}. Generating a new
            Master Key immediately replaces the previous one.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={masterKeyBusy}
            onClick={() => void handleGenerateMasterKey()}
            className="min-h-[44px] px-5 py-2.5 rounded-full bg-[#FF9F0A] hover:bg-[#FFB340] text-neutral-950 text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
          >
            <RefreshCw
              className={`h-4 w-4 ${masterKeyBusy ? 'animate-spin' : ''}`}
            />
            <span>
              {masterKeyBusy
                ? 'Generating Key...'
                : masterKeyConfigured
                ? 'Generate / Rotate New Master Key'
                : 'Generate Master Recovery Key'}
            </span>
          </button>
        </div>

        {masterKeyError && (
          <p className="text-xs text-[#FF453A]" role="alert">
            {masterKeyError}
          </p>
        )}

        {generatedMasterKey && (
          <div className="p-4 sm:p-5 rounded-[18px] bg-[#FF9F0A]/12 border border-[#FF9F0A]/45 space-y-3">
            <div className="flex items-start gap-2.5 text-[#FFD60A] text-xs">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#FFD60A]" />
              <span>
                <strong>Copy or Download this Master Key right now!</strong> For
                security, only its cryptographic hash is saved on the server—it
                will not be shown again once you leave this page.
              </span>
            </div>

            <div className="px-4 py-3 rounded-[14px] bg-black/55 border border-[#FF9F0A]/40 flex flex-wrap items-center justify-between gap-3">
              <span className="font-mono text-base sm:text-lg font-bold tracking-wider text-[#FFD60A] select-all">
                {generatedMasterKey}
              </span>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyMasterKey()}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-white/[0.12] hover:bg-white/[0.2] border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedMasterKey ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#30D158]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy Key</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleDownloadMasterKeyFile}
                  className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download Backup (.txt)</span>
                </button>
              </div>
            </div>
          </div>
        )}

        <p className="text-[11px] text-white/45">
          Optional: You can also set an environment backup key via the{' '}
          <span className="font-mono text-white/75">ADMIN_MASTER_KEY</span>{' '}
          secret in AI Studio Settings.
        </p>
      </div>
    </div>
  );
};
