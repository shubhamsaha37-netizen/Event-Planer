import React, { useEffect, useRef, useState } from 'react';
import {
  Banknote,
  Calculator,
  Check,
  CheckCircle2,
  CreditCard,
  ImagePlus,
  KeyRound,
  Link2,
  Lock,
  Plus,
  QrCode,
  ShieldCheck,
  Smartphone,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  calculateSubjectFeeBreakdown,
  DEFAULT_EXTRA_SUBJECT_ABOVE_6_FEE,
  DEFAULT_PAIRED_SLAB_TIERS,
  DEFAULT_PER_SUBJECT_FEE,
  DEFAULT_SPECIAL_PER_SUBJECT_FEE,
  DEFAULT_SUBJECT_COUNT_TIERS,
  getActiveSpecialSubjectOptions,
  getActiveSubjectOptions,
  getSpecialSubjectIndividualFee,
  getSubjectIndividualFee,
} from '../data/eventDefaults';
import { AccessLevel, EventConfig, OnlinePaymentMode } from '../types/event';
import { compressImageFile } from '../utils/compressImage';

interface PaymentSettingsPanelProps {
  event: EventConfig;
  onlineAccess?: AccessLevel;
  cashPresetAccess?: AccessLevel;
  formStatusAccess?: AccessLevel;
  hidePasscodeChange?: boolean;
  externalAdminToken?: string | null;
  onAdminTokenChange?: (token: string | null) => void;
  onUpdateEvent: (updater: (prev: EventConfig) => EventConfig) => void;
}

export const PaymentSettingsPanel: React.FC<PaymentSettingsPanelProps> = ({
  event,
  onlineAccess = 'edit',
  cashPresetAccess = 'edit',
  formStatusAccess = 'edit',
  hidePasscodeChange = false,
  externalAdminToken,
  onAdminTokenChange,
  onUpdateEvent,
}) => {
  const [qrUploadStatus, setQrUploadStatus] = useState('');
  const qrFileInputRef = useRef<HTMLInputElement>(null);

  const [newSubjectName, setNewSubjectName] = useState('');
  const [newSubjectFee, setNewSubjectFee] = useState(
    String(DEFAULT_PER_SUBJECT_FEE)
  );
  const [bulkSubjectFee, setBulkSubjectFee] = useState(
    String(DEFAULT_PER_SUBJECT_FEE)
  );
  const [simSubjects, setSimSubjects] = useState<string[]>([]);
  const [newSpecialSubjectName, setNewSpecialSubjectName] = useState('');
  const [newSpecialSubjectFee, setNewSpecialSubjectFee] = useState(
    String(DEFAULT_SPECIAL_PER_SUBJECT_FEE)
  );
  const [bulkSpecialSubjectFee, setBulkSpecialSubjectFee] = useState(
    String(DEFAULT_SPECIAL_PER_SUBJECT_FEE)
  );
  const [simSpecialSubjects, setSimSpecialSubjects] = useState<string[]>([]);

  // Server Razorpay Secret Configuration State (Token kept in memory only)
  const [serverActiveMode, setServerActiveMode] = useState<'test' | 'live'>('test');
  const [testKeyId, setTestKeyId] = useState<string | null>(null);
  const [hasTestSecret, setHasTestSecret] = useState(false);
  const [liveKeyId, setLiveKeyId] = useState<string | null>(null);
  const [hasLiveSecret, setHasLiveSecret] = useState(false);
  const [envPasscodeActive, setEnvPasscodeActive] = useState(false);
  const [passcodeClaimed, setPasscodeClaimed] = useState(false);
  const [internalAdminToken, setInternalAdminToken] = useState<string | null>(null);
  const adminToken =
    onAdminTokenChange !== undefined ? (externalAdminToken ?? null) : internalAdminToken;
  const setAdminToken = (next: string | null) => {
    if (onAdminTokenChange) {
      onAdminTokenChange(next);
    } else {
      setInternalAdminToken(next);
    }
  };
  const [passcodeInput, setPasscodeInput] = useState('');
  const [secretInput, setSecretInput] = useState('');
  const [secretStatusMsg, setSecretStatusMsg] = useState('');
  const [secretErrorMsg, setSecretErrorMsg] = useState('');
  const [secretBusy, setSecretBusy] = useState(false);

  // Change Admin Passcode State (available once unlocked when env secret is unset)
  const [showChangePasscode, setShowChangePasscode] = useState(false);
  const [currentPasscodeInput, setCurrentPasscodeInput] = useState('');
  const [newPasscodeInput, setNewPasscodeInput] = useState('');
  const [confirmPasscodeInput, setConfirmPasscodeInput] = useState('');

  const [newFormStatusOption, setNewFormStatusOption] = useState('');

  const activeSubjects = getActiveSubjectOptions(event);
  const pricingMode = event.subjectPricingMode || 'paired_slab';
  const pairedTiers = event.pairedSlabTiers || DEFAULT_PAIRED_SLAB_TIERS;
  const extraAbove6Fee =
    typeof event.extraSubjectAbove6Fee === 'number'
      ? event.extraSubjectAbove6Fee
      : DEFAULT_EXTRA_SUBJECT_ABOVE_6_FEE;
  const maxSelectable = event.maxSelectableSubjects || 0;
  const activeSpecialSubjects = getActiveSpecialSubjectOptions(event);
  const specialPricingMode = event.specialSubjectPricingMode || 'per_subject';
  const specialPairedTiers =
    event.specialPairedSlabTiers || DEFAULT_PAIRED_SLAB_TIERS;
  const specialExtraAbove6Fee =
    typeof event.specialExtraSubjectAbove6Fee === 'number'
      ? event.specialExtraSubjectAbove6Fee
      : DEFAULT_EXTRA_SUBJECT_ABOVE_6_FEE;
  const maxSelectableSpecial = event.maxSelectableSpecialSubjects || 0;
  const simBreakdown = calculateSubjectFeeBreakdown(
    simSubjects,
    event,
    simSpecialSubjects
  );
  const simOnlineBreakdown = calculateSubjectFeeBreakdown(
    simSubjects,
    event,
    simSpecialSubjects,
    { includeOnlineProcessingFee: true }
  );

  const activeRazorpayMode: 'test' | 'live' =
    event.razorpayMode === 'live' ? 'live' : 'test';
  const legacyKey = (event.razorpayKeyId || '').trim();
  const activeModeKeyId =
    activeRazorpayMode === 'live'
      ? (
          event.razorpayLiveKeyId ??
          (legacyKey.toLowerCase().startsWith('rzp_live_') ? legacyKey : '')
        )
      : (
          event.razorpayTestKeyId ??
          (legacyKey.toLowerCase().startsWith('rzp_test_') ? legacyKey : '')
        );
  const activeModeServerKeyId =
    activeRazorpayMode === 'live' ? liveKeyId : testKeyId;
  const activeModeHasSecret =
    activeRazorpayMode === 'live' ? hasLiveSecret : hasTestSecret;
  const effectiveActiveKeyId = (
    activeModeKeyId ||
    activeModeServerKeyId ||
    ''
  ).trim();

  const applyPublicConfigPayload = (data: {
    activeMode?: 'test' | 'live';
    testKeyId?: string | null;
    hasTestSecret?: boolean;
    liveKeyId?: string | null;
    hasLiveSecret?: boolean;
    envPasscodeActive?: boolean;
    adminPasscodeClaimed?: boolean;
  }) => {
    if (data.activeMode === 'live' || data.activeMode === 'test') {
      setServerActiveMode(data.activeMode);
    }
    setTestKeyId(data.testKeyId || null);
    setHasTestSecret(Boolean(data.hasTestSecret));
    setLiveKeyId(data.liveKeyId || null);
    setHasLiveSecret(Boolean(data.hasLiveSecret));
    if (typeof data.envPasscodeActive === 'boolean') {
      setEnvPasscodeActive(data.envPasscodeActive);
    }
    if (typeof data.adminPasscodeClaimed === 'boolean') {
      setPasscodeClaimed(data.adminPasscodeClaimed);
    }
  };

  const fetchServerStatus = async () => {
    try {
      const res = await fetch('/api/razorpay/public-config');
      if (!res.ok) return;
      const data = (await res.json()) as {
        activeMode?: 'test' | 'live';
        testKeyId?: string | null;
        hasTestSecret?: boolean;
        liveKeyId?: string | null;
        hasLiveSecret?: boolean;
        envPasscodeActive?: boolean;
        adminPasscodeClaimed?: boolean;
      };
      applyPublicConfigPayload(data);
    } catch {
      // Ignore if backend unavailable
    }
  };

  useEffect(() => {
    void fetchServerStatus();
  }, []);

  const handlePaymentQrUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    if (onlineAccess !== 'edit') return;
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setQrUploadStatus('Loading payment QR...');
    try {
      const compressedDataUrl = await compressImageFile(file);
      onUpdateEvent((prev) => ({
        ...prev,
        activeOnlinePaymentMode: 'qr',
        customPaymentQrUrl: compressedDataUrl,
      }));
      setQrUploadStatus('Payment QR image uploaded and selected.');
    } catch {
      setQrUploadStatus(
        'Could not load this QR image. Please try a JPG or PNG.'
      );
    }
  };

  const handleApplyBulkSubjectFee = () => {
    if (onlineAccess !== 'edit') return;
    const num = Math.max(0, Number(bulkSubjectFee) || 0);
    onUpdateEvent((prev) => {
      const nextFees: Record<string, number> = { ...(prev.subjectFees || {}) };
      for (const subj of getActiveSubjectOptions(prev)) {
        nextFees[subj] = num;
      }
      return {
        ...prev,
        subjectFees: nextFees,
      };
    });
  };

  const handleAddSubject = () => {
    if (onlineAccess !== 'edit') return;
    const trimmed = newSubjectName.trim();
    if (!trimmed) return;
    const feeNum = Math.max(0, Number(newSubjectFee) || 0);
    onUpdateEvent((prev) => {
      const current = getActiveSubjectOptions(prev);
      if (current.includes(trimmed)) return prev;
      return {
        ...prev,
        subjectOptions: [...current, trimmed],
        subjectFees: {
          ...(prev.subjectFees || {}),
          [trimmed]: feeNum,
        },
      };
    });
    setNewSubjectName('');
  };

  const handleRenameSubject = (idx: number, nextName: string) => {
    if (onlineAccess !== 'edit') return;
    onUpdateEvent((prev) => {
      const current = getActiveSubjectOptions(prev);
      const oldName = current[idx];
      if (!oldName) return prev;
      const updatedList = current.map((item, i) =>
        i === idx ? nextName : item
      );
      const nextFees = { ...(prev.subjectFees || {}) };
      const oldFee = nextFees[oldName] ?? DEFAULT_PER_SUBJECT_FEE;
      if (nextName && nextName !== oldName) {
        delete nextFees[oldName];
        nextFees[nextName] = oldFee;
      }
      return {
        ...prev,
        subjectOptions: updatedList,
        subjectFees: nextFees,
      };
    });
  };

  const handleDeleteSubject = (idx: number) => {
    if (onlineAccess !== 'edit' || activeSubjects.length <= 1) return;
    onUpdateEvent((prev) => {
      const current = getActiveSubjectOptions(prev);
      const removed = current[idx];
      const nextList = current.filter((_, i) => i !== idx);
      const nextFees = { ...(prev.subjectFees || {}) };
      if (removed) delete nextFees[removed];
      return {
        ...prev,
        subjectOptions: nextList,
        subjectFees: nextFees,
      };
    });
    setSimSubjects((prev) =>
      prev.filter((s) => s !== activeSubjects[idx])
    );
  };

  const handleApplyBulkSpecialFee = () => {
    if (onlineAccess !== 'edit') return;
    const num = Math.max(0, Number(bulkSpecialSubjectFee) || 0);
    onUpdateEvent((prev) => {
      const nextFees: Record<string, number> = {
        ...(prev.specialSubjectFees || {}),
      };
      for (const subj of getActiveSpecialSubjectOptions(prev)) {
        nextFees[subj] = num;
      }
      return {
        ...prev,
        specialSubjectFees: nextFees,
      };
    });
  };

  const handleAddSpecialSubject = () => {
    if (onlineAccess !== 'edit') return;
    const trimmed = newSpecialSubjectName.trim();
    if (!trimmed) return;
    const feeNum = Math.max(0, Number(newSpecialSubjectFee) || 0);
    onUpdateEvent((prev) => {
      const current = getActiveSpecialSubjectOptions(prev);
      if (current.includes(trimmed)) return prev;
      return {
        ...prev,
        specialSubjectOptions: [...current, trimmed],
        specialSubjectFees: {
          ...(prev.specialSubjectFees || {}),
          [trimmed]: feeNum,
        },
      };
    });
    setNewSpecialSubjectName('');
  };

  const handleRenameSpecialSubject = (idx: number, nextName: string) => {
    if (onlineAccess !== 'edit') return;
    onUpdateEvent((prev) => {
      const current = getActiveSpecialSubjectOptions(prev);
      const oldName = current[idx];
      if (!oldName) return prev;
      const updatedList = current.map((item, i) =>
        i === idx ? nextName : item
      );
      const nextFees = { ...(prev.specialSubjectFees || {}) };
      const oldFee = nextFees[oldName] ?? DEFAULT_SPECIAL_PER_SUBJECT_FEE;
      if (nextName && nextName !== oldName) {
        delete nextFees[oldName];
        nextFees[nextName] = oldFee;
      }
      return {
        ...prev,
        specialSubjectOptions: updatedList,
        specialSubjectFees: nextFees,
      };
    });
  };

  const handleDeleteSpecialSubject = (idx: number) => {
    if (onlineAccess !== 'edit') return;
    onUpdateEvent((prev) => {
      const current = getActiveSpecialSubjectOptions(prev);
      const removed = current[idx];
      const nextList = current.filter((_, i) => i !== idx);
      const nextFees = { ...(prev.specialSubjectFees || {}) };
      if (removed) delete nextFees[removed];
      return {
        ...prev,
        specialSubjectOptions: nextList,
        specialSubjectFees: nextFees,
      };
    });
    setSimSpecialSubjects((prev) =>
      prev.filter((s) => s !== activeSpecialSubjects[idx])
    );
  };

  const handleClaimOrUnlockServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (onlineAccess !== 'edit') return;
    setSecretErrorMsg('');
    setSecretStatusMsg('');
    if (!passcodeInput.trim()) {
      setSecretErrorMsg('Enter server admin passcode.');
      return;
    }

    setSecretBusy(true);
    try {
      const endpoint =
        !passcodeClaimed && !envPasscodeActive
          ? '/api/admin/claim-passcode'
          : '/api/admin/unlock';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput.trim() }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setSecretErrorMsg(data.error || 'Passcode verification failed.');
        setSecretBusy(false);
        return;
      }
      setAdminToken(data.token);
      setPasscodeInput('');
      setPasscodeClaimed(true);
      setSecretStatusMsg(
        'Server session unlocked. You can now update Razorpay Key Secret.'
      );
    } catch {
      setSecretErrorMsg('Could not reach backend server.');
    } finally {
      setSecretBusy(false);
    }
  };

  const handleSaveServerSecret = async (clearSecret = false) => {
    if (onlineAccess !== 'edit' || !adminToken) return;
    setSecretErrorMsg('');
    setSecretStatusMsg('');
    setSecretBusy(true);

    try {
      const res = await fetch('/api/razorpay/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          mode: activeRazorpayMode,
          activeMode: activeRazorpayMode,
          keyId: activeModeKeyId.trim(),
          keySecret: clearSecret ? '' : secretInput.trim(),
          clearSecret,
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        activeMode?: 'test' | 'live';
        testKeyId?: string | null;
        hasTestSecret?: boolean;
        liveKeyId?: string | null;
        hasLiveSecret?: boolean;
        error?: string;
      };

      if (!res.ok) {
        if (res.status === 401) setAdminToken(null);
        setSecretErrorMsg(data.error || 'Could not update server config.');
        setSecretBusy(false);
        return;
      }

      applyPublicConfigPayload(data);
      setSecretInput('');
      const modeTitle = activeRazorpayMode === 'live' ? 'LIVE' : 'TEST';
      setSecretStatusMsg(
        clearSecret
          ? `Server Razorpay ${modeTitle} Key Secret cleared.`
          : `Razorpay ${modeTitle} Key ID & Server Key Secret saved securely on backend.`
      );
    } catch {
      setSecretErrorMsg('Failed to contact server.');
    } finally {
      setSecretBusy(false);
    }
  };

  const handleSwitchRazorpayMode = async (nextMode: 'test' | 'live') => {
    if (onlineAccess !== 'edit') return;
    setSecretErrorMsg('');
    setSecretStatusMsg('');

    onUpdateEvent((prev) => {
      const nextKeyId =
        nextMode === 'live'
          ? prev.razorpayLiveKeyId || ''
          : prev.razorpayTestKeyId || '';
      return {
        ...prev,
        razorpayMode: nextMode,
        razorpayKeyId: nextKeyId,
      };
    });

    if (adminToken) {
      try {
        const res = await fetch('/api/razorpay/config', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ activeMode: nextMode }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            activeMode?: 'test' | 'live';
            testKeyId?: string | null;
            hasTestSecret?: boolean;
            liveKeyId?: string | null;
            hasLiveSecret?: boolean;
          };
          applyPublicConfigPayload(data);
        }
      } catch {
        // Non-blocking sync
      }
    }
  };

  const handleChangeAdminPasscode = async () => {
    if (onlineAccess !== 'edit' || !adminToken) return;
    setSecretErrorMsg('');
    setSecretStatusMsg('');

    if (!currentPasscodeInput.trim() || newPasscodeInput.trim().length < 4) {
      setSecretErrorMsg(
        'Enter your current passcode and a new passcode (at least 4 characters).'
      );
      return;
    }
    if (newPasscodeInput.trim() !== confirmPasscodeInput.trim()) {
      setSecretErrorMsg('New passcode and confirm passcode do not match.');
      return;
    }

    setSecretBusy(true);
    try {
      const res = await fetch('/api/admin/change-passcode', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          currentPasscode: currentPasscodeInput.trim(),
          newPasscode: newPasscodeInput.trim(),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.token) {
        if (res.status === 401 && data.error?.toLowerCase().includes('session')) {
          setAdminToken(null);
        }
        setSecretErrorMsg(data.error || 'Could not change passcode.');
        setSecretBusy(false);
        return;
      }

      setAdminToken(data.token);
      setCurrentPasscodeInput('');
      setNewPasscodeInput('');
      setConfirmPasscodeInput('');
      setShowChangePasscode(false);
      setSecretStatusMsg('Server Admin Passcode updated successfully.');
    } catch {
      setSecretErrorMsg('Could not reach backend server.');
    } finally {
      setSecretBusy(false);
    }
  };

  const showOnline = onlineAccess !== 'none';
  const showCashPreset = cashPresetAccess !== 'none';
  const showFormStatus = formStatusAccess !== 'none';

  return (
    <div className="p-5 sm:p-6 space-y-6">
      {showOnline && (
        <fieldset
          disabled={onlineAccess !== 'edit'}
          className="ios-glass-subcard rounded-[20px] p-5 space-y-5 disabled:opacity-90"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-sm sm:text-base font-semibold text-white flex items-center gap-2">
                  <Calculator className="h-4 w-4 text-[#FFD60A]" />
                  <span>
                    01. Subject Selection &amp; Per-Subject Fee Controller
                  </span>
                </h3>
                {onlineAccess === 'view' && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#FF9F0A]/15 border border-[#FF9F0A]/35 text-[10px] font-semibold text-[#FFD60A] inline-flex items-center gap-1">
                    <Lock className="h-3 w-3" />
                    <span>View Only</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-white/60 mt-1">
                Control subject list, paired slab fees (1–2, 3–4, 5–6, +extra above 6), and live calculation.
              </p>
            </div>
          </div>

          {/* Pricing Mode Selector */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() =>
                onUpdateEvent((prev) => ({
                  ...prev,
                  subjectPricingMode: 'paired_slab',
                  pricingSchemaVersion: 2,
                }))
              }
              className={`p-4 rounded-[18px] border text-left transition-all cursor-pointer ${
                pricingMode === 'paired_slab'
                  ? 'bg-[#30D158]/16 border-[#30D158] ring-1 ring-[#30D158]/40'
                  : 'bg-white/[0.04] border-white/15 hover:bg-white/[0.08]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">
                  Paired Slab + 6+ Extra
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                    pricingMode === 'paired_slab'
                      ? 'bg-[#30D158] text-neutral-950'
                      : 'bg-white/10 text-white/55'
                  }`}
                >
                  {pricingMode === 'paired_slab' ? 'Active' : 'Select'}
                </span>
              </div>
              <p className="text-[11px] text-white/60 mt-1 leading-relaxed">
                1–2 = 2 Sub Fee · 3–4 = 4 Sub Fee · 5–6 = 6 Sub Fee · 6+ = +Extra per subject.
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateEvent((prev) => ({
                  ...prev,
                  subjectPricingMode: 'count_tier',
                  pricingSchemaVersion: 2,
                }))
              }
              className={`p-4 rounded-[18px] border text-left transition-all cursor-pointer ${
                pricingMode === 'count_tier'
                  ? 'bg-[#30D158]/16 border-[#30D158] ring-1 ring-[#30D158]/40'
                  : 'bg-white/[0.04] border-white/15 hover:bg-white/[0.08]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">
                  Custom Count Slab (1 / 2 / 3...)
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                    pricingMode === 'count_tier'
                      ? 'bg-[#30D158] text-neutral-950'
                      : 'bg-white/10 text-white/55'
                  }`}
                >
                  {pricingMode === 'count_tier' ? 'Active' : 'Select'}
                </span>
              </div>
              <p className="text-[11px] text-white/60 mt-1 leading-relaxed">
                Set separate custom ₹ rates for each exact count (1, 2, 3, 4... or All).
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateEvent((prev) => ({
                  ...prev,
                  subjectPricingMode: 'per_subject',
                  pricingSchemaVersion: 2,
                }))
              }
              className={`p-4 rounded-[18px] border text-left transition-all cursor-pointer ${
                pricingMode === 'per_subject'
                  ? 'bg-[#30D158]/16 border-[#30D158] ring-1 ring-[#30D158]/40'
                  : 'bg-white/[0.04] border-white/15 hover:bg-white/[0.08]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">
                  Per-Subject Individual Fee
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                    pricingMode === 'per_subject'
                      ? 'bg-[#30D158] text-neutral-950'
                      : 'bg-white/10 text-white/55'
                  }`}
                >
                  {pricingMode === 'per_subject' ? 'Active' : 'Select'}
                </span>
              </div>
              <p className="text-[11px] text-white/60 mt-1 leading-relaxed">
                Show ₹ fee per subject and add selected subject fees individually.
              </p>
            </button>
          </div>

          {/* Paired Slab & Extra-Above-6 Rule Controller */}
          {pricingMode === 'paired_slab' && (
            <div className="p-4 rounded-[18px] bg-[#30D158]/[0.07] border border-[#30D158]/30 space-y-3">
              <div>
                <span className="text-xs font-semibold text-white block">
                  Paired Subject Slab &amp; Above-6 Extra Rule (Admin Controller)
                </span>
                <span className="text-[11px] text-white/60">
                  1 ya 2 subject select karne par 1–2 wala fee lagega, 3–4 par 3–4 wala, 5–6 par 5–6 wala, aur 6 ke upar har extra subject par +Extra fee add hoga.
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="p-3 rounded-[14px] bg-black/30 border border-white/12 block">
                  <span className="text-[11px] font-semibold text-[#30D158] block">
                    1 or 2 Subjects Fee (₹)
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={pairedTiers.tier1_2}
                    onChange={(e) => {
                      const num = Math.max(0, Number(e.target.value || 0) || 0);
                      onUpdateEvent((prev) => ({
                        ...prev,
                        pairedSlabTiers: {
                          ...(prev.pairedSlabTiers || DEFAULT_PAIRED_SLAB_TIERS),
                          tier1_2: num,
                        },
                      }));
                    }}
                    className="ios-input mt-1.5 w-full min-h-[38px] px-3 text-sm font-mono font-bold"
                  />
                </label>

                <label className="p-3 rounded-[14px] bg-black/30 border border-white/12 block">
                  <span className="text-[11px] font-semibold text-[#30D158] block">
                    3 or 4 Subjects Fee (₹)
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={pairedTiers.tier3_4}
                    onChange={(e) => {
                      const num = Math.max(0, Number(e.target.value || 0) || 0);
                      onUpdateEvent((prev) => ({
                        ...prev,
                        pairedSlabTiers: {
                          ...(prev.pairedSlabTiers || DEFAULT_PAIRED_SLAB_TIERS),
                          tier3_4: num,
                        },
                      }));
                    }}
                    className="ios-input mt-1.5 w-full min-h-[38px] px-3 text-sm font-mono font-bold"
                  />
                </label>

                <label className="p-3 rounded-[14px] bg-black/30 border border-white/12 block">
                  <span className="text-[11px] font-semibold text-[#30D158] block">
                    5 or 6 Subjects Fee (₹)
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={pairedTiers.tier5_6}
                    onChange={(e) => {
                      const num = Math.max(0, Number(e.target.value || 0) || 0);
                      onUpdateEvent((prev) => ({
                        ...prev,
                        pairedSlabTiers: {
                          ...(prev.pairedSlabTiers || DEFAULT_PAIRED_SLAB_TIERS),
                          tier5_6: num,
                        },
                      }));
                    }}
                    className="ios-input mt-1.5 w-full min-h-[38px] px-3 text-sm font-mono font-bold"
                  />
                </label>

                <label className="p-3 rounded-[14px] bg-black/30 border border-[#FF9F0A]/35 block">
                  <span className="text-[11px] font-semibold text-[#FFD60A] block">
                    Above 6: +Per Extra Subject (₹)
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={extraAbove6Fee}
                    onChange={(e) => {
                      const num = Math.max(0, Number(e.target.value || 0) || 0);
                      onUpdateEvent((prev) => ({
                        ...prev,
                        extraSubjectAbove6Fee: num,
                      }));
                    }}
                    className="ios-input mt-1.5 w-full min-h-[38px] px-3 text-sm font-mono font-bold text-[#FFD60A]"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Max Subjects + Base Fee Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-white/75">
                Max Selectable Subjects (0 = Unlimited / All)
              </span>
              <input
                type="number"
                min="0"
                max={activeSubjects.length}
                value={maxSelectable}
                onChange={(e) => {
                  const val = Math.max(0, parseInt(e.target.value || '0', 10) || 0);
                  onUpdateEvent((prev) => ({
                    ...prev,
                    maxSelectableSubjects: val,
                  }));
                }}
                className="ios-input mt-1 w-full min-h-[42px] px-3.5 text-sm font-mono"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-white/75">
                Optional Base Registration Fee (₹)
              </span>
              <input
                type="number"
                min="0"
                value={event.baseRegistrationFee ?? 0}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value || 0) || 0);
                  onUpdateEvent((prev) => ({
                    ...prev,
                    baseRegistrationFee: val,
                  }));
                }}
                className="ios-input mt-1 w-full min-h-[42px] px-3.5 text-sm font-mono"
              />
            </label>

            {pricingMode === 'per_subject' && (
              <div className="block">
                <span className="text-xs font-medium text-white/75 block">
                  Quick Set All Subjects Fee (₹)
                </span>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    value={bulkSubjectFee}
                    onChange={(e) => setBulkSubjectFee(e.target.value)}
                    className="ios-input w-24 min-h-[42px] px-3 text-sm font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleApplyBulkSubjectFee}
                    className="flex-1 min-h-[42px] px-4 rounded-full bg-[#FF9F0A]/20 hover:bg-[#FF9F0A]/30 border border-[#FF9F0A]/40 text-xs font-semibold text-[#FFD60A] cursor-pointer"
                  >
                    Apply to All
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Subjects List (with Individual Fee Inputs only when per_subject mode is active) */}
          <div className="p-4 rounded-[18px] bg-white/[0.03] border border-white/12 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">
                {pricingMode === 'per_subject'
                  ? 'Subjects & Individual Fee (₹ per Subject)'
                  : 'Subjects List (Rename, Add, or Remove)'}
              </span>
              {pricingMode === 'per_subject' && (
                <span className="text-[11px] font-mono text-[#30D158]">
                  Sum of all {activeSubjects.length}: ₹
                  {activeSubjects.reduce(
                    (acc, s) => acc + getSubjectIndividualFee(s, event),
                    0
                  )}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {activeSubjects.map((subj, idx) => {
                const feeVal = getSubjectIndividualFee(subj, event);
                return (
                  <div
                    key={`${idx}-${subj}`}
                    className="flex items-center gap-2 p-2 rounded-[14px] bg-black/30 border border-white/10"
                  >
                    <input
                      type="text"
                      value={subj}
                      onChange={(e) => handleRenameSubject(idx, e.target.value)}
                      className="ios-input flex-1 min-w-0 min-h-[38px] px-2.5 text-xs"
                    />
                    {pricingMode === 'per_subject' && (
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-xs font-mono text-white/55">₹</span>
                        <input
                          type="number"
                          min="0"
                          aria-label={`Fee for ${subj}`}
                          value={feeVal}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value || 0) || 0);
                            onUpdateEvent((prev) => ({
                              ...prev,
                              subjectFees: {
                                ...(prev.subjectFees || {}),
                                [subj]: val,
                              },
                            }));
                          }}
                          className="ios-input w-20 min-h-[38px] px-2 text-xs font-mono text-[#FFD60A]"
                        />
                      </div>
                    )}
                    {onlineAccess === 'edit' && activeSubjects.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteSubject(idx)}
                        aria-label={`Delete ${subj}`}
                        className="min-h-[38px] px-2.5 rounded-full border border-white/10 hover:bg-[#FF453A]/20 text-white/55 hover:text-[#FF6961] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {onlineAccess === 'edit' && (
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <input
                  type="text"
                  value={newSubjectName}
                  onChange={(e) => setNewSubjectName(e.target.value)}
                  placeholder="New subject name (e.g. গল্প বলা প্রতিযোগিতা)"
                  className="ios-input flex-1 min-h-[40px] px-3.5 text-xs"
                />
                {pricingMode === 'per_subject' && (
                  <input
                    type="number"
                    min="0"
                    value={newSubjectFee}
                    onChange={(e) => setNewSubjectFee(e.target.value)}
                    placeholder="Fee ₹"
                    className="ios-input w-28 min-h-[40px] px-3 text-xs font-mono"
                  />
                )}
                <button
                  type="button"
                  onClick={handleAddSubject}
                  className="min-h-[40px] px-4 py-2 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Subject</span>
                </button>
              </div>
            )}
          </div>

          {/* Count-Tier Rules Editor (shown prominently when Count Slab mode is active) */}
          {pricingMode === 'count_tier' && (
            <div className="p-4 rounded-[18px] bg-[#30D158]/[0.07] border border-[#30D158]/30 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-white block">
                    Subject Count Slab Amounts (1, 2, 3... Subjects)
                  </span>
                  <span className="text-[11px] text-white/60">
                    Set exact ₹ amount for 1 subject, 2 subjects, 3 subjects, etc.
                  </span>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(event.allSubjectsUseSum)}
                  onClick={() =>
                    onUpdateEvent((prev) => ({
                      ...prev,
                      allSubjectsUseSum: !prev.allSubjectsUseSum,
                    }))
                  }
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-full border text-[11px] font-semibold cursor-pointer ${
                    event.allSubjectsUseSum
                      ? 'bg-[#30D158]/20 border-[#30D158] text-[#30D158]'
                      : 'bg-white/[0.06] border-white/15 text-white/75'
                  }`}
                >
                  All Selected:{' '}
                  {event.allSubjectsUseSum
                    ? 'Sum of All Individual Fees'
                    : 'Use Package Rate'}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {Array.from(
                  { length: Math.max(1, activeSubjects.length - 1) },
                  (_, i) => String(i + 1)
                ).map((countKey) => {
                  const tiers =
                    event.subjectCountTiers || DEFAULT_SUBJECT_COUNT_TIERS;
                  const val =
                    tiers[countKey] ??
                    Number(countKey) * DEFAULT_PER_SUBJECT_FEE;
                  return (
                    <label
                      key={countKey}
                      className="p-2.5 rounded-[14px] bg-black/30 border border-white/12 block"
                    >
                      <span className="text-[11px] text-white/75 block">
                        {countKey} Subject{countKey === '1' ? '' : 's'} (₹)
                      </span>
                      <input
                        type="number"
                        min="0"
                        value={val}
                        onChange={(e) => {
                          const num = Math.max(
                            0,
                            Number(e.target.value || 0) || 0
                          );
                          onUpdateEvent((prev) => ({
                            ...prev,
                            subjectCountTiers: {
                              ...(prev.subjectCountTiers ||
                                DEFAULT_SUBJECT_COUNT_TIERS),
                              [countKey]: num,
                            },
                          }));
                        }}
                        className="ios-input mt-1 w-full min-h-[36px] px-2.5 text-xs font-mono"
                      />
                    </label>
                  );
                })}

                <label className="p-2.5 rounded-[14px] bg-black/30 border border-[#FF9F0A]/35 block">
                  <span className="text-[11px] text-[#FFD60A] block">
                    All ({activeSubjects.length}) Subjects (₹)
                  </span>
                  <input
                    type="number"
                    min="0"
                    disabled={Boolean(event.allSubjectsUseSum)}
                    value={
                      event.allSubjectsUseSum
                        ? activeSubjects.reduce(
                            (acc, s) => acc + getSubjectIndividualFee(s, event),
                            0
                          )
                        : (event.subjectCountTiers || DEFAULT_SUBJECT_COUNT_TIERS)
                            .all ?? 350
                    }
                    onChange={(e) => {
                      const num = Math.max(0, Number(e.target.value || 0) || 0);
                      onUpdateEvent((prev) => ({
                        ...prev,
                        subjectCountTiers: {
                          ...(prev.subjectCountTiers ||
                            DEFAULT_SUBJECT_COUNT_TIERS),
                          all: num,
                        },
                      }));
                    }}
                    className="ios-input mt-1 w-full min-h-[36px] px-2.5 text-xs font-mono text-[#FFD60A] disabled:opacity-60"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Live Fee Preview Simulator (#9 + #10 Combined) */}
          <div className="p-4 rounded-[18px] bg-black/30 border border-white/12 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#30D158]">
                Live Amount Simulator (#9: {simSubjects.length} · #10: {simSpecialSubjects.length})
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-sm font-bold text-white tabular-nums">
                  Cash/Subjects: ₹{simBreakdown.totalAmount}
                </span>
                {simOnlineBreakdown.processingFee > 0 && (
                  <span className="font-mono text-xs font-bold text-[#FFD60A] bg-[#FF9F0A]/15 border border-[#FF9F0A]/35 px-2.5 py-0.5 rounded-full tabular-nums">
                    Online Total: ₹{simOnlineBreakdown.totalAmount} (+₹
                    {simOnlineBreakdown.processingFee}{' '}
                    {simOnlineBreakdown.processingFeeLabel})
                  </span>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {activeSubjects.map((subj) => {
                const active = simSubjects.includes(subj);
                return (
                  <button
                    key={`sim-${subj}`}
                    type="button"
                    onClick={() =>
                      setSimSubjects((prev) =>
                        prev.includes(subj)
                          ? prev.filter((item) => item !== subj)
                          : [...prev, subj]
                      )
                    }
                    className={`px-3 py-1 rounded-full border text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                      active
                        ? 'bg-[#FF9F0A]/20 border-[#FF9F0A] text-[#FFD60A]'
                        : 'bg-white/[0.05] border-white/15 text-white/75'
                    }`}
                  >
                    {active && <Check className="h-3 w-3" />}
                    <span>{subj}</span>
                  </button>
                );
              })}
            </div>
            {activeSpecialSubjects.length > 0 && (
              <div className="pt-2 border-t border-white/10 space-y-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#389BFF] block">
                  10) Special Bishay
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {activeSpecialSubjects.map((subj) => {
                    const active = simSpecialSubjects.includes(subj);
                    return (
                      <button
                        key={`sim-sp-${subj}`}
                        type="button"
                        onClick={() =>
                          setSimSpecialSubjects((prev) =>
                            prev.includes(subj)
                              ? prev.filter((item) => item !== subj)
                              : [...prev, subj]
                          )
                        }
                        className={`px-3 py-1 rounded-full border text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                          active
                            ? 'bg-[#389BFF]/25 border-[#389BFF] text-white'
                            : 'bg-white/[0.05] border-white/15 text-white/75'
                        }`}
                      >
                        {active && <Check className="h-3 w-3" />}
                        <span>
                          {subj} (₹{getSpecialSubjectIndividualFee(subj, event)})
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </fieldset>
      )}

      {showOnline && (
        <fieldset
          disabled={onlineAccess !== 'edit'}
          className="ios-glass-subcard rounded-[20px] p-5 space-y-5 disabled:opacity-90"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-sm sm:text-base font-semibold text-white flex items-center gap-2">
                  <Calculator className="h-4 w-4 text-[#389BFF]" />
                  <span>
                    01B. 10) Special Bishay List &amp; Fee Controller (বিশেষ বিষয়)
                  </span>
                </h3>
                {onlineAccess === 'view' && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#FF9F0A]/15 border border-[#FF9F0A]/35 text-[10px] font-semibold text-[#FFD60A] inline-flex items-center gap-1">
                    <Lock className="h-3 w-3" />
                    <span>View Only</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-white/60 mt-1">
                Appears right below #9 on the registration form. Participants can skip #9 and choose only from #10, or select from both (minimum 1 total required).
              </p>
            </div>
          </div>

          {/* Special Bishay Pricing Mode Selector */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() =>
                onUpdateEvent((prev) => ({
                  ...prev,
                  specialSubjectPricingMode: 'per_subject',
                }))
              }
              className={`p-4 rounded-[18px] border text-left transition-all cursor-pointer ${
                specialPricingMode === 'per_subject'
                  ? 'bg-[#389BFF]/18 border-[#389BFF] ring-1 ring-[#389BFF]/45'
                  : 'bg-white/[0.04] border-white/15 hover:bg-white/[0.08]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">
                  Per-Special Bishay Fee
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                    specialPricingMode === 'per_subject'
                      ? 'bg-[#389BFF] text-neutral-950'
                      : 'bg-white/10 text-white/55'
                  }`}
                >
                  {specialPricingMode === 'per_subject' ? 'Active' : 'Select'}
                </span>
              </div>
              <p className="text-[11px] text-white/60 mt-1 leading-relaxed">
                Show individual ₹ price badge on each Special Bishay and sum selected fees.
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateEvent((prev) => ({
                  ...prev,
                  specialSubjectPricingMode: 'paired_slab',
                }))
              }
              className={`p-4 rounded-[18px] border text-left transition-all cursor-pointer ${
                specialPricingMode === 'paired_slab'
                  ? 'bg-[#389BFF]/18 border-[#389BFF] ring-1 ring-[#389BFF]/45'
                  : 'bg-white/[0.04] border-white/15 hover:bg-white/[0.08]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">
                  Paired Slab + 6+ Extra
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                    specialPricingMode === 'paired_slab'
                      ? 'bg-[#389BFF] text-neutral-950'
                      : 'bg-white/10 text-white/55'
                  }`}
                >
                  {specialPricingMode === 'paired_slab' ? 'Active' : 'Select'}
                </span>
              </div>
              <p className="text-[11px] text-white/60 mt-1 leading-relaxed">
                1–2, 3–4, 5–6 paired slabs for Special Bishay like #9.
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateEvent((prev) => ({
                  ...prev,
                  specialSubjectPricingMode: 'count_tier',
                }))
              }
              className={`p-4 rounded-[18px] border text-left transition-all cursor-pointer ${
                specialPricingMode === 'count_tier'
                  ? 'bg-[#389BFF]/18 border-[#389BFF] ring-1 ring-[#389BFF]/45'
                  : 'bg-white/[0.04] border-white/15 hover:bg-white/[0.08]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">
                  Custom Count Slab (1 / 2...)
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                    specialPricingMode === 'count_tier'
                      ? 'bg-[#389BFF] text-neutral-950'
                      : 'bg-white/10 text-white/55'
                  }`}
                >
                  {specialPricingMode === 'count_tier' ? 'Active' : 'Select'}
                </span>
              </div>
              <p className="text-[11px] text-white/60 mt-1 leading-relaxed">
                Set exact ₹ amounts by count of Special Bishay selected.
              </p>
            </button>
          </div>

          {specialPricingMode === 'paired_slab' && (
            <div className="p-4 rounded-[18px] bg-[#389BFF]/[0.07] border border-[#389BFF]/30 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="p-3 rounded-[14px] bg-black/30 border border-white/12 block">
                  <span className="text-[11px] font-semibold text-[#64B5F6] block">
                    1 or 2 Special Bishay Fee (₹)
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={specialPairedTiers.tier1_2}
                    onChange={(e) => {
                      const num = Math.max(0, Number(e.target.value || 0) || 0);
                      onUpdateEvent((prev) => ({
                        ...prev,
                        specialPairedSlabTiers: {
                          ...(prev.specialPairedSlabTiers || DEFAULT_PAIRED_SLAB_TIERS),
                          tier1_2: num,
                        },
                      }));
                    }}
                    className="ios-input mt-1.5 w-full min-h-[38px] px-3 text-sm font-mono font-bold"
                  />
                </label>

                <label className="p-3 rounded-[14px] bg-black/30 border border-white/12 block">
                  <span className="text-[11px] font-semibold text-[#64B5F6] block">
                    3 or 4 Special Bishay Fee (₹)
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={specialPairedTiers.tier3_4}
                    onChange={(e) => {
                      const num = Math.max(0, Number(e.target.value || 0) || 0);
                      onUpdateEvent((prev) => ({
                        ...prev,
                        specialPairedSlabTiers: {
                          ...(prev.specialPairedSlabTiers || DEFAULT_PAIRED_SLAB_TIERS),
                          tier3_4: num,
                        },
                      }));
                    }}
                    className="ios-input mt-1.5 w-full min-h-[38px] px-3 text-sm font-mono font-bold"
                  />
                </label>

                <label className="p-3 rounded-[14px] bg-black/30 border border-white/12 block">
                  <span className="text-[11px] font-semibold text-[#64B5F6] block">
                    5 or 6 Special Bishay Fee (₹)
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={specialPairedTiers.tier5_6}
                    onChange={(e) => {
                      const num = Math.max(0, Number(e.target.value || 0) || 0);
                      onUpdateEvent((prev) => ({
                        ...prev,
                        specialPairedSlabTiers: {
                          ...(prev.specialPairedSlabTiers || DEFAULT_PAIRED_SLAB_TIERS),
                          tier5_6: num,
                        },
                      }));
                    }}
                    className="ios-input mt-1.5 w-full min-h-[38px] px-3 text-sm font-mono font-bold"
                  />
                </label>

                <label className="p-3 rounded-[14px] bg-black/30 border border-[#FF9F0A]/35 block">
                  <span className="text-[11px] font-semibold text-[#FFD60A] block">
                    Above 6: +Extra Fee (₹)
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={specialExtraAbove6Fee}
                    onChange={(e) => {
                      const num = Math.max(0, Number(e.target.value || 0) || 0);
                      onUpdateEvent((prev) => ({
                        ...prev,
                        specialExtraSubjectAbove6Fee: num,
                      }));
                    }}
                    className="ios-input mt-1.5 w-full min-h-[38px] px-3 text-sm font-mono font-bold text-[#FFD60A]"
                  />
                </label>
              </div>
            </div>
          )}

          {specialPricingMode === 'count_tier' && activeSpecialSubjects.length > 0 && (
            <div className="p-4 rounded-[18px] bg-[#389BFF]/[0.07] border border-[#389BFF]/30 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {Array.from(
                  { length: Math.max(1, activeSpecialSubjects.length) },
                  (_, i) => String(i + 1)
                ).map((countKey) => {
                  const tiers =
                    event.specialSubjectCountTiers || DEFAULT_SUBJECT_COUNT_TIERS;
                  const val =
                    tiers[countKey] ??
                    Number(countKey) * DEFAULT_SPECIAL_PER_SUBJECT_FEE;
                  return (
                    <label
                      key={`sp-tier-${countKey}`}
                      className="p-2.5 rounded-[14px] bg-black/30 border border-white/12 block"
                    >
                      <span className="text-[11px] text-white/75 block">
                        {countKey} Special (₹)
                      </span>
                      <input
                        type="number"
                        min="0"
                        value={val}
                        onChange={(e) => {
                          const num = Math.max(
                            0,
                            Number(e.target.value || 0) || 0
                          );
                          onUpdateEvent((prev) => ({
                            ...prev,
                            specialSubjectCountTiers: {
                              ...(prev.specialSubjectCountTiers ||
                                DEFAULT_SUBJECT_COUNT_TIERS),
                              [countKey]: num,
                            },
                          }));
                        }}
                        className="ios-input mt-1 w-full min-h-[36px] px-2.5 text-xs font-mono"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-white/75">
                Max Selectable Special Bishay (0 = Unlimited)
              </span>
              <input
                type="number"
                min="0"
                max={Math.max(0, activeSpecialSubjects.length)}
                value={maxSelectableSpecial}
                onChange={(e) => {
                  const val = Math.max(0, parseInt(e.target.value || '0', 10) || 0);
                  onUpdateEvent((prev) => ({
                    ...prev,
                    maxSelectableSpecialSubjects: val,
                  }));
                }}
                className="ios-input mt-1 w-full min-h-[42px] px-3.5 text-sm font-mono"
              />
            </label>

            {specialPricingMode === 'per_subject' && (
              <div className="block">
                <span className="text-xs font-medium text-white/75 block">
                  Quick Set All Special Bishay Fee (₹)
                </span>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    value={bulkSpecialSubjectFee}
                    onChange={(e) => setBulkSpecialSubjectFee(e.target.value)}
                    className="ios-input w-24 min-h-[42px] px-3 text-sm font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleApplyBulkSpecialFee}
                    className="flex-1 min-h-[42px] px-4 rounded-full bg-[#389BFF]/20 hover:bg-[#389BFF]/30 border border-[#389BFF]/40 text-xs font-semibold text-[#64B5F6] cursor-pointer"
                  >
                    Apply to All Special
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="p-4 rounded-[18px] bg-white/[0.03] border border-white/12 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">
                Special Bishay Items &amp; Individual Fee (₹)
              </span>
              <span className="text-[11px] font-mono text-[#64B5F6]">
                {activeSpecialSubjects.length} Special Item{activeSpecialSubjects.length === 1 ? '' : 's'}
              </span>
            </div>

            {activeSpecialSubjects.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {activeSpecialSubjects.map((subj, idx) => {
                  const feeVal = getSpecialSubjectIndividualFee(subj, event);
                  return (
                    <div
                      key={`sp-item-${idx}-${subj}`}
                      className="flex items-center gap-2 p-2 rounded-[14px] bg-black/30 border border-white/10"
                    >
                      <input
                        type="text"
                        value={subj}
                        onChange={(e) =>
                          handleRenameSpecialSubject(idx, e.target.value)
                        }
                        className="ios-input flex-1 min-w-0 min-h-[38px] px-2.5 text-xs"
                      />
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-xs font-mono text-white/55">₹</span>
                        <input
                          type="number"
                          min="0"
                          aria-label={`Fee for special bishay ${subj}`}
                          value={feeVal}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value || 0) || 0);
                            onUpdateEvent((prev) => ({
                              ...prev,
                              specialSubjectFees: {
                                ...(prev.specialSubjectFees || {}),
                                [subj]: val,
                              },
                            }));
                          }}
                          className="ios-input w-20 min-h-[38px] px-2 text-xs font-mono text-[#64B5F6]"
                        />
                      </div>
                      {onlineAccess === 'edit' && (
                        <button
                          type="button"
                          onClick={() => handleDeleteSpecialSubject(idx)}
                          aria-label={`Delete special bishay ${subj}`}
                          className="min-h-[38px] px-2.5 rounded-full border border-white/10 hover:bg-[#FF453A]/20 text-white/55 hover:text-[#FF6961] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-white/50">
                No Special Bishay items currently configured. Add items below to show section #10.
              </p>
            )}

            {onlineAccess === 'edit' && (
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <input
                  type="text"
                  value={newSpecialSubjectName}
                  onChange={(e) => setNewSpecialSubjectName(e.target.value)}
                  placeholder="New special bishay (e.g. বিশেষ ক্যুইজ প্রতিযোগিতা)"
                  className="ios-input flex-1 min-h-[40px] px-3.5 text-xs"
                />
                <input
                  type="number"
                  min="0"
                  value={newSpecialSubjectFee}
                  onChange={(e) => setNewSpecialSubjectFee(e.target.value)}
                  placeholder="Fee ₹"
                  className="ios-input w-28 min-h-[40px] px-3 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={handleAddSpecialSubject}
                  className="min-h-[40px] px-4 py-2 rounded-full bg-[#389BFF] hover:bg-[#52A9FF] text-neutral-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Special Bishay</span>
                </button>
              </div>
            )}
          </div>
        </fieldset>
      )}

      {showOnline && (
        <fieldset
          disabled={onlineAccess !== 'edit'}
          className="ios-glass-subcard rounded-[20px] p-5 space-y-5 disabled:opacity-90"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-sm sm:text-base font-semibold text-white flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-[#30D158]" />
                  <span>
                    02. Online Payment &amp; Razorpay Auto-Verify Gateway
                  </span>
                </h3>
                {onlineAccess === 'view' && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#FF9F0A]/15 border border-[#FF9F0A]/35 text-[10px] font-semibold text-[#FFD60A] inline-flex items-center gap-1">
                    <Lock className="h-3 w-3" />
                    <span>View Only</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-white/60 mt-1">
                Configure Razorpay Key ID &amp; Secret for automatic amount payment, auto-confirm, and auto-verification.
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={event.upiEnabled}
              onClick={() =>
                onUpdateEvent((prev) => ({
                  ...prev,
                  upiEnabled: !prev.upiEnabled,
                }))
              }
              className={`min-h-[42px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors shrink-0 ${
                onlineAccess === 'edit' ? 'cursor-pointer' : 'cursor-not-allowed'
              } ${
                event.upiEnabled
                  ? 'bg-[#30D158] hover:bg-[#34D85D] text-neutral-950'
                  : 'bg-white/[0.08] hover:bg-white/[0.14] text-white/75 border border-white/15'
              }`}
            >
              <span>
                {event.upiEnabled ? 'Online Payment: On' : 'Online Payment: Off'}
              </span>
            </button>
          </div>

          {/* Online Processing & Handling Fee Toggle & Rules */}
          <div
            className={`p-4 rounded-[18px] border space-y-3 ${
              event.onlineProcessingFeeEnabled
                ? 'bg-[#FF9F0A]/[0.08] border-[#FF9F0A]/40'
                : 'bg-white/[0.03] border-white/12'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Calculator className="h-3.5 w-3.5 text-[#FFD60A]" />
                  <span>
                    Online Processing &amp; Handling Fee (Online Submissions Only)
                  </span>
                </p>
                <p className="text-[11px] text-white/60 mt-0.5">
                  Turn ON to automatically add a flat ₹ or % processing &amp; handling charge to online registrations. Cash counter entries are never charged this fee.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(event.onlineProcessingFeeEnabled)}
                onClick={() =>
                  onUpdateEvent((prev) => ({
                    ...prev,
                    onlineProcessingFeeEnabled: !prev.onlineProcessingFeeEnabled,
                  }))
                }
                className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors shrink-0 ${
                  onlineAccess === 'edit' ? 'cursor-pointer' : 'cursor-not-allowed'
                } ${
                  event.onlineProcessingFeeEnabled
                    ? 'bg-[#FF9F0A] hover:bg-[#FFB340] text-neutral-950'
                    : 'bg-white/[0.08] hover:bg-white/[0.14] text-white/75 border border-white/15'
                }`}
              >
                <span>
                  {event.onlineProcessingFeeEnabled
                    ? 'Processing Fee: ON'
                    : 'Processing Fee: OFF'}
                </span>
              </button>
            </div>

            {event.onlineProcessingFeeEnabled && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-white/10">
                <label className="block">
                  <span className="text-[11px] font-medium text-white/75">
                    Fee Calculation Type
                  </span>
                  <select
                    value={event.onlineProcessingFeeMode || 'flat'}
                    onChange={(e) =>
                      onUpdateEvent((prev) => ({
                        ...prev,
                        onlineProcessingFeeMode:
                          e.target.value === 'percent' ? 'percent' : 'flat',
                      }))
                    }
                    className="ios-input mt-1 w-full min-h-[40px] px-3 text-xs bg-[#161a24]"
                  >
                    <option value="flat">Flat Amount (₹)</option>
                    <option value="percent">Percentage (% of Fee)</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-[11px] font-medium text-[#FFD60A]">
                    {(event.onlineProcessingFeeMode || 'flat') === 'percent'
                      ? 'Fee Percentage (%)'
                      : 'Flat Handling Fee (₹)'}
                  </span>
                  <input
                    type="number"
                    min="0"
                    step={
                      (event.onlineProcessingFeeMode || 'flat') === 'percent'
                        ? '0.1'
                        : '1'
                    }
                    max={
                      (event.onlineProcessingFeeMode || 'flat') === 'percent'
                        ? '100'
                        : '50000'
                    }
                    value={event.onlineProcessingFeeValue ?? 0}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value || 0) || 0);
                      onUpdateEvent((prev) => ({
                        ...prev,
                        onlineProcessingFeeValue: val,
                      }));
                    }}
                    placeholder="e.g. 10"
                    className="ios-input mt-1 w-full min-h-[40px] px-3 text-sm font-mono font-bold text-[#FFD60A]"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-medium text-white/75">
                    Display Label on Form
                  </span>
                  <input
                    type="text"
                    value={event.onlineProcessingFeeLabel ?? 'Processing & Handling Fee'}
                    onChange={(e) =>
                      onUpdateEvent((prev) => ({
                        ...prev,
                        onlineProcessingFeeLabel: e.target.value,
                      }))
                    }
                    placeholder="Processing & Handling Fee"
                    className="ios-input mt-1 w-full min-h-[40px] px-3 text-xs"
                  />
                </label>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(
              [
                {
                  id: 'qr' as OnlinePaymentMode,
                  num: 'Option 1',
                  title: 'Custom Payment QR',
                  desc: 'Upload your QR code image to receive payments directly.',
                  icon: QrCode,
                },
                {
                  id: 'gateway' as OnlinePaymentMode,
                  num: 'Option 2',
                  title: 'Razorpay Auto-Pay Gateway',
                  desc: 'Auto-fills subject fee, confirms payment & verifies form instantly.',
                  icon: CreditCard,
                },
                {
                  id: 'upi_redirect' as OnlinePaymentMode,
                  num: 'Option 3',
                  title: 'Admin UPI ID Redirect',
                  desc: 'Redirects to UPI app with Unique Code -> Processing until Admin confirms.',
                  icon: Smartphone,
                },
              ]
            ).map((opt) => {
              const Icon = opt.icon;
              const isActive =
                (event.activeOnlinePaymentMode || 'gateway') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    onUpdateEvent((prev) => ({
                      ...prev,
                      activeOnlinePaymentMode: opt.id,
                    }))
                  }
                  className={`p-4 rounded-[18px] border text-left transition-all flex flex-col justify-between gap-2.5 ${
                    onlineAccess === 'edit' ? 'cursor-pointer' : 'cursor-not-allowed'
                  } ${
                    isActive
                      ? 'bg-[#30D158]/15 border-[#30D158] ring-1 ring-[#30D158]/50'
                      : 'bg-white/[0.03] border-white/12 hover:bg-white/[0.07]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#30D158]">
                      <Icon className="h-3.5 w-3.5" />
                      <span>{opt.num}</span>
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        isActive
                          ? 'bg-[#30D158] text-neutral-950'
                          : 'bg-white/10 text-white/60'
                      }`}
                    >
                      {isActive ? 'Shown to Users' : 'Select'}
                    </span>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-white">{opt.title}</p>
                    <p className="text-[11px] text-white/60 mt-0.5 leading-relaxed">
                      {opt.desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Option 2 Config: Razorpay Gateway Controller */}
          <div
            className={`p-4 rounded-[18px] border space-y-4 ${
              (event.activeOnlinePaymentMode || 'gateway') === 'gateway'
                ? 'bg-[#30D158]/[0.07] border-[#30D158]/35'
                : 'bg-white/[0.03] border-white/10'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-[#30D158]" />
                  <span>Option 2 Controller: Razorpay Auto-Payment &amp; Auto-Verification</span>
                </p>
                <p className="text-[11px] text-white/60 mt-0.5">
                  Configure Test Mode (`rzp_test_...`) while testing, then switch to Live Mode (`rzp_live_...`) anytime from Admin Panel.
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-[10px] font-bold border ${
                  activeModeHasSecret
                    ? 'bg-[#30D158]/20 border-[#30D158]/40 text-[#30D158]'
                    : effectiveActiveKeyId
                    ? 'bg-[#FF9F0A]/20 border-[#FF9F0A]/40 text-[#FFD60A]'
                    : 'bg-white/5 border-white/15 text-white/60'
                }`}
              >
                {activeRazorpayMode === 'live' ? 'LIVE' : 'TEST'} ·{' '}
                {activeModeHasSecret
                  ? 'Order API + HMAC Verified ✓'
                  : effectiveActiveKeyId
                  ? 'Key ID Ready (Client Checkout)'
                  : 'Key ID Required'}
              </span>
            </div>

            {/* Test Mode vs Live Mode Switcher */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => void handleSwitchRazorpayMode('test')}
                className={`p-3.5 rounded-[16px] border text-left transition-all cursor-pointer ${
                  activeRazorpayMode === 'test'
                    ? 'bg-[#FF9F0A]/15 border-[#FF9F0A] ring-1 ring-[#FF9F0A]/45'
                    : 'bg-white/[0.03] border-white/12 hover:bg-white/[0.07]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#FFD60A]">
                    Test Mode (`rzp_test_...`)
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                      activeRazorpayMode === 'test'
                        ? 'bg-[#FF9F0A] text-neutral-950'
                        : 'bg-white/10 text-white/60'
                    }`}
                  >
                    {activeRazorpayMode === 'test' ? 'Active Mode' : 'Switch to Test'}
                  </span>
                </div>
                <p className="text-[11px] text-white/60 mt-1">
                  Safe sandbox payments without real money.{' '}
                  {hasTestSecret
                    ? 'Server Test Secret ✓'
                    : testKeyId || event.razorpayTestKeyId
                    ? 'Test Key ID set'
                    : 'Not configured'}
                </p>
              </button>

              <button
                type="button"
                onClick={() => void handleSwitchRazorpayMode('live')}
                className={`p-3.5 rounded-[16px] border text-left transition-all cursor-pointer ${
                  activeRazorpayMode === 'live'
                    ? 'bg-[#30D158]/15 border-[#30D158] ring-1 ring-[#30D158]/45'
                    : 'bg-white/[0.03] border-white/12 hover:bg-white/[0.07]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#30D158]">
                    Live Mode (`rzp_live_...`)
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                      activeRazorpayMode === 'live'
                        ? 'bg-[#30D158] text-neutral-950'
                        : 'bg-white/10 text-white/60'
                    }`}
                  >
                    {activeRazorpayMode === 'live' ? 'Active Mode' : 'Switch to Live'}
                  </span>
                </div>
                <p className="text-[11px] text-white/60 mt-1">
                  Real production UPI &amp; gateway collections.{' '}
                  {hasLiveSecret
                    ? 'Server Live Secret ✓'
                    : liveKeyId || event.razorpayLiveKeyId
                    ? 'Live Key ID set'
                    : 'Set before going live'}
                </p>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-medium text-[#30D158]">
                  {activeRazorpayMode === 'live'
                    ? 'Razorpay LIVE Key ID (rzp_live_...)'
                    : 'Razorpay TEST Key ID (rzp_test_...)'}
                </span>
                <input
                  type="text"
                  value={activeModeKeyId}
                  onChange={(e) => {
                    const val = e.target.value;
                    onUpdateEvent((prev) => ({
                      ...prev,
                      razorpayMode: activeRazorpayMode,
                      razorpayKeyId: val,
                      ...(activeRazorpayMode === 'live'
                        ? { razorpayLiveKeyId: val }
                        : { razorpayTestKeyId: val }),
                    }));
                  }}
                  placeholder={
                    activeModeServerKeyId ||
                    (activeRazorpayMode === 'live'
                      ? 'rzp_live_xxxxxxxxxxxx'
                      : 'rzp_test_xxxxxxxxxxxx')
                  }
                  className="ios-input mt-1 w-full min-h-[42px] px-3.5 text-sm font-mono"
                />
                {activeModeKeyId.trim() &&
                  ((activeRazorpayMode === 'test' &&
                    activeModeKeyId.trim().toLowerCase().startsWith('rzp_live_')) ||
                    (activeRazorpayMode === 'live' &&
                      activeModeKeyId.trim().toLowerCase().startsWith('rzp_test_'))) && (
                    <span className="text-[11px] text-[#FFD60A] mt-1 block">
                      {activeRazorpayMode === 'test'
                        ? 'Note: Key starts with rzp_live_. Switch to Live Mode above or enter rzp_test_ key.'
                        : 'Note: Key starts with rzp_test_. Enter your rzp_live_ key for Live Mode.'}
                    </span>
                  )}
              </label>

              <label className="block">
                <span className="text-xs font-medium text-white/75">
                  Gateway Display Name
                </span>
                <input
                  type="text"
                  value={event.gatewayName || ''}
                  onChange={(e) =>
                    onUpdateEvent((prev) => ({
                      ...prev,
                      gatewayName: e.target.value,
                    }))
                  }
                  placeholder="Razorpay"
                  className="ios-input mt-1 w-full min-h-[42px] px-3.5 text-sm"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-white/75">
                  Razorpay Checkout Brand Name
                </span>
                <input
                  type="text"
                  value={event.razorpayCheckoutName || ''}
                  onChange={(e) =>
                    onUpdateEvent((prev) => ({
                      ...prev,
                      razorpayCheckoutName: e.target.value,
                    }))
                  }
                  placeholder={event.title}
                  className="ios-input mt-1 w-full min-h-[42px] px-3.5 text-sm"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-white/75 flex items-center gap-1">
                  <Link2 className="h-3.5 w-3.5 text-white/55" />
                  <span>Fallback Hosted Page Link (Used if Key ID empty)</span>
                </span>
                <input
                  type="url"
                  value={event.gatewayUrl || ''}
                  onChange={(e) =>
                    onUpdateEvent((prev) => ({
                      ...prev,
                      gatewayUrl: e.target.value,
                    }))
                  }
                  placeholder="https://rzp.io/l/your-payment-page"
                  className="ios-input mt-1 w-full min-h-[42px] px-3.5 text-sm font-mono"
                />
              </label>
            </div>

            {/* Auto-Confirm & Auto-Verify Toggles */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                role="switch"
                aria-checked={event.autoConfirmRazorpay !== false}
                onClick={() =>
                  onUpdateEvent((prev) => ({
                    ...prev,
                    autoConfirmRazorpay: prev.autoConfirmRazorpay === false,
                  }))
                }
                className={`min-h-[44px] px-3.5 py-2 rounded-[14px] border text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  event.autoConfirmRazorpay !== false
                    ? 'bg-[#30D158]/15 border-[#30D158]/45 text-[#30D158]'
                    : 'bg-white/[0.04] border-white/15 text-white/70'
                }`}
              >
                <span>Auto-Confirm Payment on Success</span>
                <span>{event.autoConfirmRazorpay !== false ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={event.autoVerifyRazorpay !== false}
                onClick={() =>
                  onUpdateEvent((prev) => ({
                    ...prev,
                    autoVerifyRazorpay: prev.autoVerifyRazorpay === false,
                  }))
                }
                className={`min-h-[44px] px-3.5 py-2 rounded-[14px] border text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  event.autoVerifyRazorpay !== false
                    ? 'bg-[#30D158]/15 border-[#30D158]/45 text-[#30D158]'
                    : 'bg-white/[0.04] border-white/15 text-white/70'
                }`}
              >
                <span>Auto-Verify Form Status on Success</span>
                <span>{event.autoVerifyRazorpay !== false ? 'ON' : 'OFF'}</span>
              </button>
            </div>

            {/* Server-Side Razorpay Key Secret */}
            {onlineAccess === 'edit' && (
              <div className="p-4 rounded-[18px] bg-black/30 border border-white/12 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-[#FFD60A]" />
                    <span className="text-xs font-semibold text-white">
                      Server Razorpay {activeRazorpayMode === 'live' ? 'LIVE' : 'TEST'} Key Secret (HMAC Signature Verification)
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                    <span
                      className={`px-2.5 py-0.5 rounded-full border ${
                        hasTestSecret
                          ? 'bg-[#FF9F0A]/15 border-[#FF9F0A]/35 text-[#FFD60A]'
                          : 'bg-white/5 border-white/10 text-white/50'
                      }`}
                    >
                      Test Secret: {hasTestSecret ? 'Set ✓' : 'Unset'}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full border ${
                        hasLiveSecret
                          ? 'bg-[#30D158]/15 border-[#30D158]/35 text-[#30D158]'
                          : 'bg-white/5 border-white/10 text-white/50'
                      }`}
                    >
                      Live Secret: {hasLiveSecret ? 'Set ✓' : 'Unset'}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/75">
                      Server Active: {serverActiveMode.toUpperCase()}
                    </span>
                  </div>
                </div>

                {!adminToken ? (
                  <div className="space-y-2">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="password"
                        value={passcodeInput}
                        onChange={(e) => setPasscodeInput(e.target.value)}
                        placeholder={
                          !passcodeClaimed && !envPasscodeActive
                            ? 'Create one-time Server Admin Passcode (min 4 chars)'
                            : 'Enter Server Admin Passcode to unlock'
                        }
                        className="ios-input flex-1 min-h-[40px] px-3.5 text-xs"
                      />
                      <button
                        type="button"
                        disabled={secretBusy}
                        onClick={(e) => void handleClaimOrUnlockServer(e)}
                        className="min-h-[40px] px-4 py-2 rounded-full bg-[#FF9F0A] hover:bg-[#FFB340] text-neutral-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60"
                      >
                        <Unlock className="h-3.5 w-3.5" />
                        <span>
                          {!passcodeClaimed && !envPasscodeActive
                            ? 'Set Passcode & Unlock'
                            : 'Unlock Server Config'}
                        </span>
                      </button>
                    </div>
                    <p className="text-[11px] text-white/60">
                      {envPasscodeActive
                        ? 'ADMIN_PASSCODE is active via Environment Secrets.'
                        : !passcodeClaimed
                        ? 'First-time setup: create any passcode (4+ chars) to protect your Razorpay Test & Live Secrets. You can change it later after unlocking.'
                        : 'Unlock with your server admin passcode to save or update Razorpay Test/Live Secrets.'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="password"
                        value={secretInput}
                        onChange={(e) => setSecretInput(e.target.value)}
                        placeholder={`Enter Razorpay ${
                          activeRazorpayMode === 'live' ? 'LIVE' : 'TEST'
                        } Key Secret (stored on server only)`}
                        className="ios-input flex-1 min-h-[40px] px-3.5 text-xs font-mono"
                      />
                      <button
                        type="button"
                        disabled={secretBusy}
                        onClick={() => void handleSaveServerSecret(false)}
                        className="min-h-[40px] px-4 py-2 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold cursor-pointer shrink-0 disabled:opacity-60"
                      >
                        Save {activeRazorpayMode === 'live' ? 'LIVE' : 'TEST'} Key &amp; Secret
                      </button>
                      {activeModeHasSecret && (
                        <button
                          type="button"
                          disabled={secretBusy}
                          onClick={() => void handleSaveServerSecret(true)}
                          className="min-h-[40px] px-3.5 py-2 rounded-full border border-[#FF453A]/40 hover:bg-[#FF453A]/20 text-xs text-[#FF6961] cursor-pointer shrink-0"
                        >
                          Clear {activeRazorpayMode === 'live' ? 'Live' : 'Test'} Secret
                        </button>
                      )}
                    </div>

                    {!hidePasscodeChange && (
                      <>
                        {/* Change Admin Passcode / Lock controls */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10">
                          <button
                            type="button"
                            onClick={() => {
                              setShowChangePasscode((v) => !v);
                              setSecretErrorMsg('');
                            }}
                            className="text-[11px] font-semibold text-[#FFD60A] hover:text-white cursor-pointer"
                          >
                            {showChangePasscode
                              ? 'Hide Change Admin Passcode'
                              : 'Change Server Admin Passcode'}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setAdminToken(null);
                              setShowChangePasscode(false);
                              setSecretStatusMsg('Server config locked.');
                            }}
                            className="text-[11px] text-white/55 hover:text-white cursor-pointer"
                          >
                            Lock Session
                          </button>
                        </div>

                        {showChangePasscode && (
                          <div className="p-3 rounded-[16px] bg-white/[0.04] border border-[#FF9F0A]/25 space-y-2.5">
                            <p className="text-[11px] font-semibold text-[#FFD60A]">
                              Update Server Admin Passcode
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <input
                                type="password"
                                value={currentPasscodeInput}
                                onChange={(e) =>
                                  setCurrentPasscodeInput(e.target.value)
                                }
                                placeholder="Current passcode"
                                className="ios-input min-h-[38px] px-3 text-xs"
                              />
                              <input
                                type="password"
                                value={newPasscodeInput}
                                onChange={(e) =>
                                  setNewPasscodeInput(e.target.value)
                                }
                                placeholder="New passcode (min 4 chars)"
                                className="ios-input min-h-[38px] px-3 text-xs"
                              />
                              <input
                                type="password"
                                value={confirmPasscodeInput}
                                onChange={(e) =>
                                  setConfirmPasscodeInput(e.target.value)
                                }
                                placeholder="Confirm new passcode"
                                className="ios-input min-h-[38px] px-3 text-xs"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={secretBusy}
                              onClick={() => void handleChangeAdminPasscode()}
                              className="min-h-[36px] px-4 py-1.5 rounded-full bg-[#FF9F0A] hover:bg-[#FFB340] text-neutral-950 text-xs font-bold cursor-pointer disabled:opacity-60"
                            >
                              Update Server Passcode
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {secretStatusMsg && (
                  <p className="text-[11px] text-[#30D158]">{secretStatusMsg}</p>
                )}
                {secretErrorMsg && (
                  <p className="text-[11px] text-[#FF6961]">{secretErrorMsg}</p>
                )}
              </div>
            )}
          </div>

          {/* Option 1 Config: Custom Payment QR */}
          <div
            className={`p-4 rounded-[18px] border space-y-3 ${
              event.activeOnlinePaymentMode === 'qr'
                ? 'bg-[#30D158]/[0.07] border-[#30D158]/35'
                : 'bg-white/[0.03] border-white/10'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <QrCode className="h-3.5 w-3.5 text-[#30D158]" />
                  <span>Option 1 Setup: Custom Payment QR Image</span>
                </p>
                <p className="text-[11px] text-white/60">
                  Upload any UPI / Bank QR screenshot to display on Submit &amp; Pay.
                </p>
              </div>
              {onlineAccess === 'edit' && (
                <div className="flex items-center gap-2">
                  <input
                    ref={qrFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePaymentQrUpload}
                    className="sr-only"
                  />
                  <button
                    type="button"
                    onClick={() => qrFileInputRef.current?.click()}
                    className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>
                      {event.customPaymentQrUrl
                        ? 'Change QR Image'
                        : 'Upload QR Image'}
                    </span>
                  </button>
                  {event.customPaymentQrUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setQrUploadStatus('');
                        onUpdateEvent((prev) => ({
                          ...prev,
                          customPaymentQrUrl: '',
                        }));
                      }}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-full border border-white/15 hover:bg-[#FF453A]/20 text-xs font-medium text-white/75 hover:text-[#FF6961] cursor-pointer"
                    >
                      Remove QR
                    </button>
                  )}
                </div>
              )}
            </div>

            {event.customPaymentQrUrl && (
              <div className="flex items-center gap-4 pt-1">
                <div className="p-2 rounded-[14px] bg-white inline-block shrink-0">
                  <img
                    src={event.customPaymentQrUrl}
                    alt="Uploaded payment QR preview"
                    className="h-20 w-20 object-contain"
                  />
                </div>
                <p className="text-xs text-[#30D158]">
                  QR image saved. Participants will scan this QR when Option 1 is active.
                </p>
              </div>
            )}
            {qrUploadStatus && (
              <p className="text-[11px] text-[#30D158]">{qrUploadStatus}</p>
            )}
          </div>

          {/* Option 3 Config: Admin UPI ID Redirect */}
          <div
            className={`p-4 rounded-[18px] border space-y-3 ${
              event.activeOnlinePaymentMode === 'upi_redirect'
                ? 'bg-[#30D158]/[0.07] border-[#30D158]/35'
                : 'bg-white/[0.03] border-white/10'
            }`}
          >
            <div>
              <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Smartphone className="h-3.5 w-3.5 text-[#30D158]" />
                <span>Option 3 Setup: Admin UPI ID Redirect &amp; Verification</span>
              </p>
              <p className="text-[11px] text-white/60">
                Redirects participant to their UPI app with a Unique Code. Submission enters Processing until confirmed.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <label className="block">
                <span className="text-xs font-medium text-[#30D158]">
                  Admin / Club UPI ID
                </span>
                <input
                  type="text"
                  value={event.upiId || ''}
                  onChange={(e) =>
                    onUpdateEvent((prev) => ({
                      ...prev,
                      upiId: e.target.value,
                    }))
                  }
                  placeholder="e.g. yourclub@upi"
                  className="ios-input mt-1 w-full min-h-[42px] px-3.5 text-sm font-mono"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-white/75">
                  UPI Payee Name
                </span>
                <input
                  type="text"
                  value={event.upiPayeeName || ''}
                  onChange={(e) =>
                    onUpdateEvent((prev) => ({
                      ...prev,
                      upiPayeeName: e.target.value,
                    }))
                  }
                  placeholder={event.title}
                  className="ios-input mt-1 w-full min-h-[42px] px-3.5 text-sm"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-white/75">
                  Option 3 Display Title
                </span>
                <input
                  type="text"
                  value={event.upiLabel}
                  onChange={(e) =>
                    onUpdateEvent((prev) => ({
                      ...prev,
                      upiLabel: e.target.value,
                    }))
                  }
                  placeholder="UPI App Redirect & Verify"
                  className="ios-input mt-1 w-full min-h-[42px] px-3.5 text-sm"
                />
              </label>

              <label className="block sm:col-span-2 lg:col-span-3">
                <span className="text-xs font-medium text-white/75">
                  Option 3 Subtitle
                </span>
                <input
                  type="text"
                  value={event.upiDescription}
                  onChange={(e) =>
                    onUpdateEvent((prev) => ({
                      ...prev,
                      upiDescription: e.target.value,
                    }))
                  }
                  placeholder="Redirect to your UPI app with a unique code for verification"
                  className="ios-input mt-1 w-full min-h-[42px] px-3.5 text-sm"
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-white/75">
                Payment Instructions / Note (Optional)
              </span>
              <input
                type="text"
                value={event.paymentInstructions || ''}
                onChange={(e) =>
                  onUpdateEvent((prev) => ({
                    ...prev,
                    paymentInstructions: e.target.value,
                  }))
                }
                placeholder="e.g. Complete payment and keep your Unique Code or UTR reference ready."
                className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
              />
            </label>

            <div className="flex items-end">
              <button
                type="button"
                role="switch"
                aria-checked={event.requireUtr}
                onClick={() =>
                  onUpdateEvent((prev) => ({
                    ...prev,
                    requireUtr: !prev.requireUtr,
                  }))
                }
                className={`w-full min-h-[44px] px-3.5 py-2 rounded-[14px] border text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
                  onlineAccess === 'edit' ? 'cursor-pointer' : 'cursor-not-allowed'
                } ${
                  event.requireUtr
                    ? 'bg-[#FF9F0A]/15 border-[#FF9F0A]/45 text-[#FFD60A]'
                    : 'bg-white/[0.04] border-white/15 text-white/75 hover:bg-white/[0.08]'
                }`}
              >
                <span>UTR / Ref Mandatory (QR/UPI)</span>
                <span>{event.requireUtr ? 'Yes' : 'Optional'}</span>
              </button>
            </div>
          </div>
        </fieldset>
      )}

      {showCashPreset && (
        <fieldset
          disabled={cashPresetAccess !== 'edit'}
          className="ios-glass-subcard rounded-[20px] p-5 space-y-4 disabled:opacity-90"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-sm sm:text-base font-semibold text-white flex items-center gap-2">
                  <Banknote className="h-4 w-4 text-[#FFD60A]" />
                  <span>03. Desk Cash Collection Preset (Admin &amp; Staff)</span>
                </h3>
                {cashPresetAccess === 'view' && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#FF9F0A]/15 border border-[#FF9F0A]/35 text-[10px] font-semibold text-[#FFD60A] inline-flex items-center gap-1">
                    <Lock className="h-3 w-3" />
                    <span>View Only</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-white/60 mt-1">
                Choose whether desk Cash registration auto-calculates from selected subjects or uses a fixed preset amount.
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={event.cashEnabled}
              onClick={() =>
                onUpdateEvent((prev) => ({
                  ...prev,
                  cashEnabled: !prev.cashEnabled,
                }))
              }
              className={`min-h-[42px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors shrink-0 ${
                cashPresetAccess === 'edit'
                  ? 'cursor-pointer'
                  : 'cursor-not-allowed'
              } ${
                event.cashEnabled
                  ? 'bg-[#30D158] hover:bg-[#34D85D] text-neutral-950'
                  : 'bg-[#FF453A]/20 hover:bg-[#FF453A]/30 text-[#FF6961] border border-[#FF453A]/35'
              }`}
            >
              <span>
                {event.cashEnabled
                  ? 'Cash Mode: Enabled'
                  : 'Cash Mode: Disabled'}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="flex items-end">
              <button
                type="button"
                role="switch"
                aria-checked={event.cashUseCalculatedFee !== false}
                onClick={() =>
                  onUpdateEvent((prev) => ({
                    ...prev,
                    cashUseCalculatedFee: prev.cashUseCalculatedFee === false,
                  }))
                }
                className={`w-full min-h-[44px] px-3.5 py-2 rounded-[14px] border text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
                  cashPresetAccess === 'edit'
                    ? 'cursor-pointer'
                    : 'cursor-not-allowed'
                } ${
                  event.cashUseCalculatedFee !== false
                    ? 'bg-[#30D158]/15 border-[#30D158]/40 text-[#30D158]'
                    : 'bg-white/[0.05] border-white/15 text-white/75'
                }`}
              >
                <span>Cash Amount Rule</span>
                <span>
                  {event.cashUseCalculatedFee !== false
                    ? 'Auto from Subjects'
                    : 'Fixed Preset'}
                </span>
              </button>
            </div>

            <label className="block">
              <span className="text-xs font-medium text-white/75">
                Fixed Cash Preset (₹)
              </span>
              <input
                type="number"
                min="0"
                value={event.defaultCashAmount ?? event.registrationFee ?? '100'}
                onChange={(e) =>
                  onUpdateEvent((prev) => ({
                    ...prev,
                    defaultCashAmount: e.target.value,
                  }))
                }
                placeholder="100"
                className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm font-mono"
              />
            </label>

            <div className="flex items-end">
              <button
                type="button"
                role="switch"
                aria-checked={event.allowCustomCashAmount}
                onClick={() =>
                  onUpdateEvent((prev) => ({
                    ...prev,
                    allowCustomCashAmount: !prev.allowCustomCashAmount,
                  }))
                }
                className={`w-full min-h-[44px] px-3.5 py-2 rounded-[14px] border text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
                  cashPresetAccess === 'edit'
                    ? 'cursor-pointer'
                    : 'cursor-not-allowed'
                } ${
                  event.allowCustomCashAmount
                    ? 'bg-[#30D158]/15 border-[#30D158]/40 text-[#30D158]'
                    : 'bg-[#FF9F0A]/15 border-[#FF9F0A]/40 text-[#FFD60A]'
                }`}
              >
                <span>Desk Edit</span>
                <span>
                  {event.allowCustomCashAmount ? 'Editable' : 'Locked'}
                </span>
              </button>
            </div>
          </div>
        </fieldset>
      )}

      {showFormStatus && (
        <fieldset
          disabled={formStatusAccess !== 'edit'}
          className="ios-glass-subcard rounded-[20px] p-5 space-y-4 disabled:opacity-90"
        >
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-sm sm:text-base font-semibold text-white flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#30D158]" />
                <span>04. Form Status Settings</span>
              </h3>
              {formStatusAccess === 'view' && (
                <span className="px-2.5 py-0.5 rounded-full bg-[#FF9F0A]/15 border border-[#FF9F0A]/35 text-[10px] font-semibold text-[#FFD60A] inline-flex items-center gap-1">
                  <Lock className="h-3 w-3" />
                  <span>View Only</span>
                </span>
              )}
            </div>
            <p className="text-xs text-white/60 mt-1">
              Customize the Form Status heading, default statuses, and status presets shown on participant passes.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="block">
              <span className="text-xs font-medium text-[#30D158]">
                Form Status Heading Label
              </span>
              <input
                type="text"
                value={event.formStatusLabel || ''}
                onChange={(e) =>
                  onUpdateEvent((prev) => ({
                    ...prev,
                    formStatusLabel: e.target.value,
                  }))
                }
                placeholder="Form Status"
                className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-[#FFD60A]">
                Default Status on New Submit
              </span>
              <input
                type="text"
                value={event.defaultSubmittedFormStatus || ''}
                onChange={(e) =>
                  onUpdateEvent((prev) => ({
                    ...prev,
                    defaultSubmittedFormStatus: e.target.value,
                  }))
                }
                placeholder="Processing"
                className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-[#30D158]">
                Status After Payment Confirm
              </span>
              <input
                type="text"
                value={event.defaultConfirmedFormStatus || ''}
                onChange={(e) =>
                  onUpdateEvent((prev) => ({
                    ...prev,
                    defaultConfirmedFormStatus: e.target.value,
                  }))
                }
                placeholder="Verified"
                className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
              />
            </label>
          </div>

          <div className="p-4 rounded-[18px] bg-white/[0.03] border border-white/10 space-y-3">
            <span className="text-xs font-medium text-white/80 block">
              Editable Form Status Options
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {event.formStatusPresets.map((preset, idx) => (
                <div key={`preset-${idx}`} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={preset}
                    onChange={(e) => {
                      const updatedVal = e.target.value;
                      onUpdateEvent((prev) => ({
                        ...prev,
                        formStatusPresets: prev.formStatusPresets.map(
                          (item, i) => (i === idx ? updatedVal : item)
                        ),
                      }));
                    }}
                    className="ios-input flex-1 min-h-[40px] px-3 text-xs"
                  />
                  {formStatusAccess === 'edit' &&
                    event.formStatusPresets.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove status ${preset}`}
                        onClick={() =>
                          onUpdateEvent((prev) => ({
                            ...prev,
                            formStatusPresets: prev.formStatusPresets.filter(
                              (_, i) => i !== idx
                            ),
                          }))
                        }
                        className="min-h-[40px] px-2.5 rounded-full border border-white/15 hover:bg-[#FF453A]/20 text-white/65 hover:text-[#FF6961] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                </div>
              ))}
            </div>

            {formStatusAccess === 'edit' && (
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <input
                  type="text"
                  value={newFormStatusOption}
                  onChange={(e) => setNewFormStatusOption(e.target.value)}
                  placeholder="Add new form status option (e.g. Verified & Scheduled)"
                  className="ios-input flex-1 min-h-[40px] px-3.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    const trimmed = newFormStatusOption.trim();
                    if (!trimmed) return;
                    onUpdateEvent((prev) => ({
                      ...prev,
                      formStatusPresets: prev.formStatusPresets.includes(trimmed)
                        ? prev.formStatusPresets
                        : [...prev.formStatusPresets, trimmed],
                    }));
                    setNewFormStatusOption('');
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  + Add Status Option
                </button>
              </div>
            )}
          </div>
        </fieldset>
      )}
    </div>
  );
};
