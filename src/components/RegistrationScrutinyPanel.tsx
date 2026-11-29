import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  Lock,
  MoreVertical,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  calculateSubjectFeeBreakdown,
  CLASS_DIVISION_OPTIONS,
  DIVISION_OPTIONS,
  formatSubmittedByLabel,
  getActiveSpecialSubjectOptions,
  getActiveSubjectOptions,
  getDivisionForClass,
  normalizeRegLookupInput,
  sanitizeRegPrefix,
} from '../data/eventDefaults';
import {
  AccessLevel,
  EventConfig,
  ParticipantRecord,
  PaymentStatus,
} from '../types/event';
import { transliterateEnglishNameToBengali } from '../utils/bengaliTransliterate';
import { exportParticipantsToExcel } from '../utils/exportParticipantsExcel';
import { downloadParticipantFormPdf } from '../utils/generateRegistrationPdf';

export type ScrutinyTab =
  | 'processing'
  | 'verified'
  | 'correction'
  | 'rejected'
  | 'all';

type ScrutinyActionType =
  | 'edit'
  | 'verify'
  | 'processing'
  | 'correction'
  | 'reject';

interface RegistrationScrutinyPanelProps {
  event: EventConfig;
  participants: ParticipantRecord[];
  adminUsername?: string;
  tabAccess?: Partial<Record<ScrutinyTab, AccessLevel>>;
  allowExcelExport?: boolean;
  focusedBucket?: ScrutinyTab | null;
  focusedPassCode?: string | null;
  onClearFocusFilter?: () => void;
  onConfirmPayment: (participantId: string) => void;
  onUpdateFormStatus: (participantId: string, nextFormStatus: string) => void;
  onUpdateParticipant: (
    participantId: string,
    updates: Partial<ParticipantRecord>
  ) => void;
  onDeleteParticipant?: (participantId: string) => void;
}

export function getScrutinyBucket(
  p: ParticipantRecord,
  event: EventConfig
): Exclude<ScrutinyTab, 'all'> {
  const statusText = (
    p.formStatus ||
    (p.paymentStatus === 'processing'
      ? event.defaultSubmittedFormStatus || 'Processing'
      : event.defaultConfirmedFormStatus || 'Verified')
  )
    .trim()
    .toLowerCase();

  if (statusText.includes('reject') || statusText.includes('cancel')) {
    return 'rejected';
  }
  if (statusText.includes('correct') || statusText.includes('hold')) {
    return 'correction';
  }
  if (
    p.paymentStatus === 'processing' ||
    statusText.includes('process') ||
    statusText.includes('pending')
  ) {
    return 'processing';
  }
  return 'verified';
}

export const RegistrationScrutinyPanel: React.FC<
  RegistrationScrutinyPanelProps
> = ({
  event,
  participants,
  adminUsername,
  tabAccess,
  allowExcelExport = true,
  focusedBucket = null,
  focusedPassCode = null,
  onClearFocusFilter,
  onConfirmPayment,
  onUpdateFormStatus,
  onUpdateParticipant,
  onDeleteParticipant,
}) => {
  const getTabAccessLevel = (tab: ScrutinyTab): AccessLevel => {
    if (!tabAccess) return 'edit';
    return tabAccess[tab] ?? 'none';
  };

  const getEffectiveAccess = (p: ParticipantRecord): AccessLevel => {
    if (!tabAccess) return 'edit';
    const bucket = getScrutinyBucket(p, event);
    const bucketAccess = getTabAccessLevel(bucket);
    const allAccess = getTabAccessLevel('all');
    if (bucketAccess === 'edit' || allAccess === 'edit') return 'edit';
    if (bucketAccess === 'view' || allAccess === 'view') return 'view';
    return 'none';
  };

  const hasAnyEditPermission = !tabAccess
    ? true
    : (
        [
          'processing',
          'verified',
          'correction',
          'rejected',
          'all',
        ] as ScrutinyTab[]
      ).some((tab) => getTabAccessLevel(tab) === 'edit');

  const regPrefix = sanitizeRegPrefix(event.uniqueRegPrefix);
  const [searchQuery, setSearchQuery] = useState(() => `${regPrefix}-`);
  const [activeBucketFilter, setActiveBucketFilter] =
    useState<ScrutinyTab | null>(focusedBucket);
  const [selectedParticipantId, setSelectedParticipantId] = useState<
    string | null
  >(null);
  const [pdfBusyId, setPdfBusyId] = useState<string | null>(null);
  const [isActionMenuOpen, setIsActionMenuOpen] = useState(false);
  const actionMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setActiveBucketFilter(focusedBucket);
    if (focusedBucket) {
      setSelectedParticipantId(null);
      setSearchQuery(`${regPrefix}-`);
    }
  }, [focusedBucket, regPrefix]);

  useEffect(() => {
    if (!focusedPassCode) return;
    const targetLower = focusedPassCode.trim().toLowerCase();
    if (!targetLower) return;
    setSearchQuery(focusedPassCode.trim().toUpperCase());
    setActiveBucketFilter(null);
    const match = participants.find(
      (p) =>
        p.passCode.trim().toLowerCase() === targetLower ||
        (p.paymentUniqueCode || '').trim().toLowerCase() === targetLower
    );
    if (match && getEffectiveAccess(match) !== 'none') {
      setIsActionMenuOpen(false);
      setSelectedParticipantId(match.id);
    }
  }, [focusedPassCode, participants]);

  useEffect(() => {
    setSearchQuery((prev) => {
      const trimmed = prev.trim();
      if (!trimmed || /^[A-Z0-9]{1,8}-$/.test(trimmed.toUpperCase())) {
        return `${regPrefix}-`;
      }
      return prev;
    });
  }, [regPrefix]);

  useEffect(() => {
    if (!isActionMenuOpen) return;
    const handleOutsideClick = (event: MouseEvent | TouchEvent) => {
      if (
        actionMenuRef.current &&
        !actionMenuRef.current.contains(event.target as Node)
      ) {
        setIsActionMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, [isActionMenuOpen]);

  const [proofPreview, setProofPreview] = useState<ParticipantRecord | null>(
    null
  );

  // Double-confirmation state for non-Proof options (Edit, Verify, Processing, Hold/Correction, Reject)
  const [pendingAction, setPendingAction] = useState<{
    type: ScrutinyActionType;
    participant: ParticipantRecord;
  } | null>(null);
  const [pendingActionNote, setPendingActionNote] = useState('');

  // Admin-only Delete confirmation state (requires typing Admin username)
  const [deleteTarget, setDeleteTarget] = useState<ParticipantRecord | null>(
    null
  );
  const [deleteUsernameInput, setDeleteUsernameInput] = useState('');
  const [deleteError, setDeleteError] = useState('');

  // Full Form Correction Modal State
  const [editingRecord, setEditingRecord] = useState<ParticipantRecord | null>(
    null
  );
  const [draftEnglish, setDraftEnglish] = useState('');
  const [draftBengali, setDraftBengali] = useState('');
  const [draftFather, setDraftFather] = useState('');
  const [draftClass, setDraftClass] = useState('');
  const [draftSchool, setDraftSchool] = useState('');
  const [draftAddress, setDraftAddress] = useState('');
  const [draftPhone, setDraftPhone] = useState('');
  const [draftDivision, setDraftDivision] = useState('');
  const [draftSubjects, setDraftSubjects] = useState<string[]>([]);
  const [draftSpecialSubjects, setDraftSpecialSubjects] = useState<string[]>([]);
  const [draftSignature, setDraftSignature] = useState('');
  const [draftPaymentRef, setDraftPaymentRef] = useState('');
  const [draftPaymentStatus, setDraftPaymentStatus] =
    useState<PaymentStatus>('processing');
  const [draftFormStatus, setDraftFormStatus] = useState('Processing');
  const [draftScrutinyNote, setDraftScrutinyNote] = useState('');
  const [editError, setEditError] = useState('');

  const sortedParticipants = useMemo(
    () => [...participants].sort((a, b) => b.serialNo - a.serialNo),
    [participants]
  );

  const selectedParticipant = useMemo(
    () =>
      selectedParticipantId
        ? sortedParticipants.find((p) => p.id === selectedParticipantId) || null
        : null,
    [sortedParticipants, selectedParticipantId]
  );

  useEffect(() => {
    if (selectedParticipantId && !selectedParticipant) {
      setSelectedParticipantId(null);
      setIsActionMenuOpen(false);
    }
  }, [selectedParticipantId, selectedParticipant]);

  const normalizedBarePrefix = `${regPrefix.toLowerCase()}-`;
  const hasSearchSuffix = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return Boolean(q) && q !== normalizedBarePrefix && q !== regPrefix.toLowerCase();
  }, [searchQuery, normalizedBarePrefix, regPrefix]);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (hasSearchSuffix) {
      return sortedParticipants.filter((p) => {
        const matchesExactRegNo =
          p.passCode.trim().toLowerCase() === q ||
          (p.paymentUniqueCode
            ? p.paymentUniqueCode.trim().toLowerCase() === q
            : false);
        if (!matchesExactRegNo) return false;
        return getEffectiveAccess(p) !== 'none';
      });
    }
    if (activeBucketFilter) {
      return sortedParticipants.filter((p) => {
        if (getEffectiveAccess(p) === 'none') return false;
        if (activeBucketFilter === 'all') return true;
        return getScrutinyBucket(p, event) === activeBucketFilter;
      });
    }
    return [];
  }, [
    sortedParticipants,
    searchQuery,
    hasSearchSuffix,
    activeBucketFilter,
    event,
    tabAccess,
  ]);

  const openCorrectionModal = (p: ParticipantRecord) => {
    setEditingRecord(p);
    setDraftEnglish(p.nameEnglish || p.fullName || '');
    setDraftBengali(p.nameBengali || '');
    setDraftFather(p.fatherName || '');
    setDraftClass(p.studentClass || '');
    setDraftSchool(p.schoolName || '');
    setDraftAddress(p.address || '');
    setDraftPhone(p.phone || '');
    setDraftDivision(p.division || '');
    setDraftSubjects(Array.isArray(p.subjects) ? p.subjects : []);
    setDraftSpecialSubjects(
      Array.isArray(p.specialSubjects) ? p.specialSubjects : []
    );
    setDraftSignature(p.applicantSignature || '');
    setDraftPaymentRef(p.paymentRef || '');
    setDraftPaymentStatus(
      p.paymentStatus === 'processing' ? 'processing' : 'confirmed'
    );
    setDraftFormStatus(
      p.formStatus ||
        (p.paymentStatus === 'processing'
          ? event.defaultSubmittedFormStatus || 'Processing'
          : event.defaultConfirmedFormStatus || 'Verified')
    );
    setDraftScrutinyNote(p.scrutinyNote || '');
    setEditError('');
  };

  const activeSubjectOptions = getActiveSubjectOptions(event);
  const maxSubjectsLimit =
    event.maxSelectableSubjects && event.maxSelectableSubjects > 0
      ? event.maxSelectableSubjects
      : 0;
  const activeSpecialSubjectOptions = getActiveSpecialSubjectOptions(event);
  const maxSpecialLimit =
    event.maxSelectableSpecialSubjects &&
    event.maxSelectableSpecialSubjects > 0
      ? event.maxSelectableSpecialSubjects
      : 0;

  const handleToggleDraftSubject = (subj: string) => {
    setEditError('');
    setDraftSubjects((prev) => {
      if (prev.includes(subj)) {
        return prev.filter((item) => item !== subj);
      }
      if (maxSubjectsLimit > 0 && prev.length >= maxSubjectsLimit) {
        setEditError(
          `Maximum ${maxSubjectsLimit} subject${
            maxSubjectsLimit === 1 ? '' : 's'
          } allowed.`
        );
        return prev;
      }
      return [...prev, subj];
    });
  };

  const handleToggleDraftSpecialSubject = (subj: string) => {
    setEditError('');
    setDraftSpecialSubjects((prev) => {
      if (prev.includes(subj)) {
        return prev.filter((item) => item !== subj);
      }
      if (maxSpecialLimit > 0 && prev.length >= maxSpecialLimit) {
        setEditError(
          `Maximum ${maxSpecialLimit} special subject${
            maxSpecialLimit === 1 ? '' : 's'
          } allowed.`
        );
        return prev;
      }
      return [...prev, subj];
    });
  };

  const handleSaveCorrection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;
    if (!draftEnglish.trim()) {
      setEditError('Name in English is required.');
      return;
    }
    if (draftSubjects.length + draftSpecialSubjects.length === 0) {
      setEditError(
        'Select at least 1 item from ৯) অংশগ্রহণের বিষয় or ১০) বিশেষ বিষয়.'
      );
      return;
    }
    if (maxSubjectsLimit > 0 && draftSubjects.length > maxSubjectsLimit) {
      setEditError(`Select up to ${maxSubjectsLimit} subjects.`);
      return;
    }
    if (maxSpecialLimit > 0 && draftSpecialSubjects.length > maxSpecialLimit) {
      setEditError(`Select up to ${maxSpecialLimit} special subjects.`);
      return;
    }

    onUpdateParticipant(editingRecord.id, {
      fullName: draftEnglish.trim().toUpperCase(),
      nameEnglish: draftEnglish.trim().toUpperCase(),
      nameBengali: draftBengali.trim(),
      fatherName: draftFather.trim(),
      studentClass: draftClass.trim(),
      schoolName: draftSchool.trim(),
      address: draftAddress.trim(),
      phone: draftPhone.trim(),
      division: draftDivision || editingRecord.division,
      subjects: draftSubjects,
      specialSubjects: draftSpecialSubjects,
      applicantSignature: draftSignature.trim(),
      paymentRef: draftPaymentRef.trim() || undefined,
      paymentStatus: draftPaymentStatus,
      formStatus: draftFormStatus.trim() || event.defaultSubmittedFormStatus,
      scrutinyNote: draftScrutinyNote.trim() || undefined,
    });
    setEditingRecord(null);
  };

  const expectedAdminUsername = (
    adminUsername ||
    event.organizerUsername ||
    'admin'
  ).trim();

  const openPendingAction = (
    type: ScrutinyActionType,
    participant: ParticipantRecord
  ) => {
    setIsActionMenuOpen(false);
    setPendingActionNote(participant.scrutinyNote || '');
    setPendingAction({ type, participant });
  };

  const handleConfirmPendingAction = () => {
    if (!pendingAction) return;
    const { type, participant } = pendingAction;
    const trimmedNote = pendingActionNote.trim();
    setPendingAction(null);
    setPendingActionNote('');

    if (type === 'edit') {
      openCorrectionModal(participant);
    } else if (type === 'verify') {
      onConfirmPayment(participant.id);
      onUpdateFormStatus(
        participant.id,
        event.defaultConfirmedFormStatus || 'Verified'
      );
      if (trimmedNote !== (participant.scrutinyNote || '')) {
        onUpdateParticipant(participant.id, {
          scrutinyNote: trimmedNote || undefined,
        });
      }
    } else if (type === 'processing') {
      onUpdateFormStatus(
        participant.id,
        event.defaultSubmittedFormStatus || 'Processing'
      );
      if (trimmedNote !== (participant.scrutinyNote || '')) {
        onUpdateParticipant(participant.id, {
          scrutinyNote: trimmedNote || undefined,
        });
      }
    } else if (type === 'correction') {
      onUpdateParticipant(participant.id, {
        paymentStatus: 'processing',
        formStatus: 'On Hold',
        scrutinyNote: trimmedNote || undefined,
      });
    } else if (type === 'reject') {
      onUpdateParticipant(participant.id, {
        paymentStatus: 'processing',
        formStatus: 'Rejected',
        scrutinyNote: trimmedNote || undefined,
      });
    }
  };

  const handleConfirmDeleteForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTarget || !onDeleteParticipant) return;
    const typed = deleteUsernameInput.trim().replace(/^@/, '').toLowerCase();
    const expected = expectedAdminUsername.replace(/^@/, '').toLowerCase();
    if (!typed || typed !== expected) {
      setDeleteError(
        `Please type the exact Admin Username (${expectedAdminUsername}) to confirm deletion.`
      );
      return;
    }
    const deletedId = deleteTarget.id;
    onDeleteParticipant(deletedId);
    if (selectedParticipantId === deletedId) {
      setSelectedParticipantId(null);
    }
    setDeleteTarget(null);
    setDeleteUsernameInput('');
    setDeleteError('');
  };


  // Viewport-centered Modals via React Portal (prevents backdrop-filter containing-block blank screens)
  const renderModals = () => {
    if (typeof document === 'undefined') return null;

    return createPortal(
      <>
        {/* Payment Proof Lightbox Modal */}
        {proofPreview?.paymentProofUrl && (
          <div
            className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setProofPreview(null)}
          >
            <div
              className="ios-modal-sheet ios-sheet-pop w-full max-w-md rounded-[28px] p-5 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <p className="text-xs font-mono text-amber-300">
                    {proofPreview.passCode}
                  </p>
                  <h3 className="text-base font-bold text-white mt-0.5">
                    {proofPreview.nameEnglish || proofPreview.fullName}
                  </h3>
                  <p className="text-xs text-neutral-400 mt-0.5 tabular-nums">
                    {proofPreview.paymentUniqueCode
                      ? `Unique Code: ${proofPreview.paymentUniqueCode}`
                      : proofPreview.paymentChannel || 'Online Payment'}
                    {proofPreview.paymentRef
                      ? ` · UTR: ${proofPreview.paymentRef}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close proof preview"
                  onClick={() => setProofPreview(null)}
                  className="min-h-[36px] min-w-[36px] rounded-lg bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-xl bg-black border border-white/10 overflow-hidden flex items-center justify-center max-h-[55vh]">
                <img
                  src={proofPreview.paymentProofUrl}
                  alt={`Payment proof for ${proofPreview.fullName}`}
                  className="max-h-[55vh] w-auto object-contain"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setProofPreview(null)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-white/15 hover:bg-white/10 text-xs font-medium text-neutral-200 cursor-pointer"
                >
                  Close
                </button>
                {getEffectiveAccess(proofPreview) === 'edit' &&
                  proofPreview.paymentStatus === 'processing' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const target = proofPreview;
                        setProofPreview(null);
                        openPendingAction('reject', target);
                      }}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/50 text-rose-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <XCircle className="h-4 w-4" />
                      <span>Reject</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const target = proofPreview;
                        setProofPreview(null);
                        openPendingAction('correction', target);
                      }}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <AlertTriangle className="h-4 w-4" />
                      <span>Hold</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const target = proofPreview;
                        setProofPreview(null);
                        openPendingAction('verify', target);
                      }}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Verify</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Full Form Correction & Scrutiny Editor Modal */}
        {editingRecord && (
          <div
            className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setEditingRecord(null)}
          >
            <form
              onSubmit={handleSaveCorrection}
              onClick={(e) => e.stopPropagation()}
              className="ios-modal-sheet ios-sheet-pop w-full max-w-2xl rounded-[28px] p-5 sm:p-6 space-y-4 max-h-[88vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <p className="text-xs font-mono text-amber-300">
                    Scrutiny &amp; Form Correction · {editingRecord.passCode}
                  </p>
                  <h3 className="text-lg font-bold text-white mt-0.5">
                    Edit Registration Details
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Close editor"
                  onClick={() => setEditingRecord(null)}
                  className="min-h-[36px] min-w-[36px] rounded-lg bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-xs font-medium text-neutral-300">
                    ১) Name in English (Block Letter) *
                  </span>
                  <input
                    type="text"
                    required
                    value={draftEnglish}
                    onChange={(e) =>
                      setDraftEnglish(e.target.value.toUpperCase())
                    }
                    className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-white/5 border border-white/15 text-sm uppercase text-white focus:border-emerald-400 focus:outline-none"
                  />
                </label>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-neutral-300">
                      ২) আবেদনকারীর নাম (বাংলায়)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftBengali(
                          transliterateEnglishNameToBengali(draftEnglish)
                        )
                      }
                      className="text-[11px] text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Auto</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    value={draftBengali}
                    onChange={(e) => setDraftBengali(e.target.value)}
                    className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-white/5 border border-white/15 text-sm text-white focus:border-emerald-400 focus:outline-none"
                  />
                </div>

                <label className="block">
                  <span className="text-xs font-medium text-neutral-300">
                    ৩) বাবার নাম
                  </span>
                  <input
                    type="text"
                    value={draftFather}
                    onChange={(e) => setDraftFather(e.target.value)}
                    className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-white/5 border border-white/15 text-sm text-white focus:border-emerald-400 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-neutral-300">
                    ৪) শ্রেণী (Class — ২০২৭ নিয়ম অনুযায়ী)
                  </span>
                  <select
                    value={draftClass}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraftClass(val);
                      const mapped = getDivisionForClass(val);
                      if (mapped) setDraftDivision(mapped);
                    }}
                    className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-neutral-900 border border-white/15 text-sm text-white focus:border-emerald-400 focus:outline-none"
                  >
                    <option value="">Select Class</option>
                    {draftClass &&
                      !CLASS_DIVISION_OPTIONS.some(
                        (opt) => opt.value === draftClass
                      ) && <option value={draftClass}>{draftClass}</option>}
                    {CLASS_DIVISION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-neutral-300">
                    ৫) পাঠরত বিদ্যালয়
                  </span>
                  <input
                    type="text"
                    value={draftSchool}
                    onChange={(e) => setDraftSchool(e.target.value)}
                    className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-white/5 border border-white/15 text-sm text-white focus:border-emerald-400 focus:outline-none"
                  />
                </label>

                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-neutral-300">
                    ৬) ঠিকানা
                  </span>
                  <textarea
                    rows={2}
                    value={draftAddress}
                    onChange={(e) => setDraftAddress(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-xl bg-white/5 border border-white/15 text-sm text-white focus:border-emerald-400 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-neutral-300">
                    ৭) মোবাইল নম্বর
                  </span>
                  <input
                    type="tel"
                    value={draftPhone}
                    onChange={(e) => setDraftPhone(e.target.value)}
                    className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-white/5 border border-white/15 text-sm font-mono text-white focus:border-emerald-400 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-neutral-300">
                    ৮) অংশগ্রহণের বিভাগ (Auto from Class)
                  </span>
                  <select
                    value={draftDivision}
                    onChange={(e) => setDraftDivision(e.target.value)}
                    className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-neutral-900 border border-white/15 text-sm text-white focus:border-emerald-400 focus:outline-none"
                  >
                    <option value="">Select Division</option>
                    {DIVISION_OPTIONS.map((div) => (
                      <option key={div} value={div}>
                        {div}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="space-y-3">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-neutral-300">
                      ৯) অংশগ্রহণের বিষয় (
                      {maxSubjectsLimit > 0
                        ? `Up to ${maxSubjectsLimit}`
                        : 'Flexible'}
                      {' · '}
                      {draftSubjects.length} selected)
                    </span>
                    <span className="text-xs font-mono font-bold text-emerald-300 tabular-nums">
                      Calculated Fee (#9 + #10): ₹
                      {
                        calculateSubjectFeeBreakdown(
                          draftSubjects,
                          event,
                          draftSpecialSubjects
                        ).totalAmount
                      }
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeSubjectOptions.map((subj) => {
                      const selected = draftSubjects.includes(subj);
                      return (
                        <button
                          key={subj}
                          type="button"
                          onClick={() => handleToggleDraftSubject(subj)}
                          className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs text-left flex items-center justify-between gap-2 cursor-pointer ${
                            selected
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 font-semibold'
                              : 'bg-white/5 border-white/10 text-neutral-300 hover:bg-white/10'
                          }`}
                        >
                          <span>{subj}</span>
                          {selected && (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {activeSpecialSubjectOptions.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-white/10">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-amber-300">
                        ১০) বিশেষ বিষয় / Special Bishay (
                        {maxSpecialLimit > 0
                          ? `Up to ${maxSpecialLimit}`
                          : 'Flexible'}
                        {' · '}
                        {draftSpecialSubjects.length} selected)
                      </span>
                      <span className="text-[11px] font-mono text-amber-200 tabular-nums">
                        #10 Fee: ₹
                        {
                          calculateSubjectFeeBreakdown(
                            draftSubjects,
                            event,
                            draftSpecialSubjects
                          ).specialSubtotal
                        }
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {activeSpecialSubjectOptions.map((subj) => {
                        const selected = draftSpecialSubjects.includes(subj);
                        return (
                          <button
                            key={subj}
                            type="button"
                            onClick={() => handleToggleDraftSpecialSubject(subj)}
                            className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs text-left flex items-center justify-between gap-2 cursor-pointer ${
                              selected
                                ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-semibold'
                                : 'bg-white/5 border-white/10 text-neutral-300 hover:bg-white/10'
                            }`}
                          >
                            <span>{subj}</span>
                            {selected && (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/10">
                {Boolean(draftSignature.trim()) && (
                  <label className="block">
                    <span className="text-xs font-medium text-neutral-300">
                      আবেদনকারী / অভিভাবকের স্বাক্ষর
                    </span>
                    <input
                      type="text"
                      value={draftSignature}
                      onChange={(e) => setDraftSignature(e.target.value)}
                      className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-white/5 border border-white/15 text-sm text-white focus:border-emerald-400 focus:outline-none"
                    />
                  </label>
                )}

                <label className="block">
                  <span className="text-xs font-medium text-neutral-300">
                    UTR / Payment Reference
                  </span>
                  <input
                    type="text"
                    value={draftPaymentRef}
                    onChange={(e) => setDraftPaymentRef(e.target.value)}
                    className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-white/5 border border-white/15 text-sm font-mono text-white focus:border-emerald-400 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-amber-300">
                    Payment Verification State
                  </span>
                  <select
                    value={draftPaymentStatus}
                    onChange={(e) =>
                      setDraftPaymentStatus(e.target.value as PaymentStatus)
                    }
                    className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-neutral-900 border border-white/15 text-sm text-white focus:border-emerald-400 focus:outline-none"
                  >
                    <option value="processing">Processing (Red)</option>
                    <option value="confirmed">
                      Verified / Confirmed (Green)
                    </option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-emerald-300">
                    {event.formStatusLabel || 'Form Status'}
                  </span>
                  <select
                    value={draftFormStatus}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraftFormStatus(val);
                      const lower = val.toLowerCase();
                      if (
                        lower.includes('verif') ||
                        lower.includes('approv') ||
                        lower.includes('accept')
                      ) {
                        setDraftPaymentStatus('confirmed');
                      } else {
                        setDraftPaymentStatus('processing');
                      }
                    }}
                    className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-neutral-900 border border-white/15 text-sm text-white focus:border-emerald-400 focus:outline-none"
                  >
                    {Array.from(
                      new Set([...event.formStatusPresets, draftFormStatus])
                    )
                      .filter(Boolean)
                      .map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                  </select>
                </label>

                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-amber-300">
                    Scrutiny / Correction Remark (Optional — shown to participant)
                  </span>
                  <input
                    type="text"
                    value={draftScrutinyNote}
                    onChange={(e) => setDraftScrutinyNote(e.target.value)}
                    placeholder="e.g. Name spelling corrected / Re-upload clear screenshot"
                    className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-white/5 border border-white/15 text-sm text-white placeholder:text-neutral-500 focus:border-amber-400 focus:outline-none"
                  />
                </label>
              </div>

              {editError && (
                <p className="text-xs text-rose-400" role="alert">
                  {editError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setEditingRecord(null)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-white/15 hover:bg-white/10 text-xs font-medium text-neutral-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Save Correction &amp; Update</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Compact Double Confirmation Modal for Non-Proof Actions */}
        {pendingAction && (
          <div
            className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setPendingAction(null)}
          >
            <div
              className="ios-modal-sheet ios-sheet-pop w-full max-w-md rounded-[28px] p-5 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <p className="text-xs font-mono text-amber-300">
                    {pendingAction.participant.passCode}
                  </p>
                  <h3 className="text-base font-bold text-white mt-0.5">
                    Please Confirm Action
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Close confirmation"
                  onClick={() => setPendingAction(null)}
                  className="min-h-[36px] min-w-[36px] rounded-lg bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 space-y-1.5">
                <p className="text-sm font-semibold text-white">
                  {pendingAction.participant.nameEnglish ||
                    pendingAction.participant.fullName}
                  {pendingAction.participant.nameBengali
                    ? ` (${pendingAction.participant.nameBengali})`
                    : ''}
                </p>
                <p className="text-xs text-neutral-300 leading-relaxed">
                  {pendingAction.type === 'edit' &&
                    'Are you sure you want to open Edit / Correct mode for this registration form?'}
                  {pendingAction.type === 'verify' &&
                    'Are you sure you want to mark this registration as Verified & Payment Confirmed? The participant card will turn Green.'}
                  {pendingAction.type === 'processing' &&
                    'Are you sure you want to move this registration back to Processing? The participant card will turn Red.'}
                  {pendingAction.type === 'correction' &&
                    'Are you sure you want to put this registration On Hold / Correction Needed?'}
                  {pendingAction.type === 'reject' &&
                    'Are you sure you want to Reject this registration & payment?'}
                </p>
              </div>

              {pendingAction.type !== 'edit' && (
                <label className="block">
                  <span className="text-xs font-medium text-neutral-300">
                    {pendingAction.type === 'correction'
                      ? 'Hold / Correction Note (Optional)'
                      : pendingAction.type === 'reject'
                      ? 'Rejection Reason (Optional)'
                      : 'Scrutiny Note (Optional)'}
                  </span>
                  <input
                    type="text"
                    value={pendingActionNote}
                    onChange={(e) => setPendingActionNote(e.target.value)}
                    placeholder={
                      pendingAction.type === 'correction'
                        ? 'e.g. Payment on hold / UTR mismatch...'
                        : pendingAction.type === 'reject'
                        ? 'e.g. Invalid proof / Payment not received...'
                        : 'Optional note...'
                    }
                    className="mt-1.5 w-full min-h-[42px] px-3.5 rounded-xl bg-white/5 border border-white/15 text-xs text-white placeholder:text-neutral-500 focus:border-amber-400 focus:outline-none"
                  />
                </label>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingAction(null)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-white/15 hover:bg-white/10 text-xs font-medium text-neutral-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmPendingAction}
                  className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                    pendingAction.type === 'verify'
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-neutral-950'
                      : pendingAction.type === 'reject'
                      ? 'bg-rose-500 hover:bg-rose-400 text-white'
                      : 'bg-amber-500 hover:bg-amber-400 text-neutral-950'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Yes, Confirm</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Admin-Only Permanent Delete Confirmation Modal (Type Admin Username) */}
        {deleteTarget && onDeleteParticipant && (
          <div
            className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setDeleteTarget(null)}
          >
            <form
              onSubmit={handleConfirmDeleteForm}
              onClick={(e) => e.stopPropagation()}
              className="ios-modal-sheet ios-sheet-pop w-full max-w-md rounded-[28px] border-[#FF453A]/40 p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <p className="text-xs font-mono text-rose-300">
                    {deleteTarget.passCode}
                  </p>
                  <h3 className="text-base font-bold text-white mt-0.5 flex items-center gap-2">
                    <Trash2 className="h-4 w-4 text-rose-400" />
                    <span>Delete Registration Form</span>
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Close delete confirmation"
                  onClick={() => setDeleteTarget(null)}
                  className="min-h-[36px] min-w-[36px] rounded-lg bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-rose-950/50 border border-rose-500/35 space-y-1">
                <p className="text-sm font-semibold text-white">
                  {deleteTarget.nameEnglish || deleteTarget.fullName}
                </p>
                <p className="text-xs text-rose-200 leading-relaxed">
                  This action permanently deletes this registration form. Type Admin Username (
                  <strong className="font-mono text-white">
                    {expectedAdminUsername}
                  </strong>
                  ) below to confirm.
                </p>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-neutral-300">
                  Type Admin Username *
                </span>
                <input
                  type="text"
                  autoFocus
                  required
                  value={deleteUsernameInput}
                  onChange={(e) => {
                    setDeleteUsernameInput(e.target.value);
                    if (deleteError) setDeleteError('');
                  }}
                  placeholder={`Type "${expectedAdminUsername}"`}
                  className="mt-1.5 w-full min-h-[42px] px-3.5 rounded-xl bg-white/5 border border-white/15 text-sm font-mono text-white placeholder:text-neutral-500 focus:border-rose-400 focus:outline-none"
                />
              </label>

              {deleteError && (
                <p className="text-xs text-rose-400" role="alert">
                  {deleteError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-white/15 hover:bg-white/10 text-xs font-medium text-neutral-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Confirm Permanent Delete</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </>,
      document.body
    );
  };

  // Detail Card View when a specific participant row (>) is opened
  if (selectedParticipant) {
    const p = selectedParticipant;
    const bucket = getScrutinyBucket(p, event);
    const canEditSelected = getEffectiveAccess(p) === 'edit';
    const cardTone =
      bucket === 'verified'
        ? 'bg-emerald-950/55 border-emerald-500/45'
        : bucket === 'correction'
        ? 'bg-amber-950/45 border-amber-500/45'
        : 'bg-rose-950/55 border-rose-500/45';

    return (
      <div className="p-4 sm:p-6 space-y-4 settings-slide-in">
        {/* Top Bar: Back on Left + 3-Dot Action Menu on Right */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setIsActionMenuOpen(false);
              setSelectedParticipantId(null);
            }}
            className="ios-glass-pill min-h-[40px] px-4 py-1.5 rounded-full text-xs font-semibold text-[#389BFF] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to List</span>
          </button>

          {!canEditSelected && !p.paymentProofUrl ? (
            <span className="px-3 py-1.5 rounded-full bg-[#FF9F0A]/15 border border-[#FF9F0A]/35 text-xs font-semibold text-[#FFD60A] inline-flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5" />
              <span>View Only</span>
            </span>
          ) : (
            <div className="flex items-center gap-2">
              {!canEditSelected && (
                <span className="px-2.5 py-1 rounded-full bg-[#FF9F0A]/15 border border-[#FF9F0A]/35 text-[11px] font-semibold text-[#FFD60A] inline-flex items-center gap-1">
                  <Lock className="h-3 w-3" />
                  <span>View Only</span>
                </span>
              )}
              <div className="relative" ref={actionMenuRef}>
                <button
                  type="button"
                  aria-label="Open form actions menu"
                  aria-expanded={isActionMenuOpen}
                  onClick={() => setIsActionMenuOpen((prev) => !prev)}
                  className="ios-glass-pill min-h-[40px] min-w-[40px] px-3.5 py-1.5 rounded-full text-white inline-flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer"
                >
                  <MoreVertical className="h-4 w-4" />
                  <span className="hidden sm:inline">Options</span>
                </button>

                {isActionMenuOpen && (
                  <div className="ios-modal-sheet absolute right-0 mt-2 w-56 z-50 rounded-[20px] shadow-2xl divide-y divide-white/10 overflow-hidden">
                    {p.paymentProofUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsActionMenuOpen(false);
                          setProofPreview(p);
                        }}
                        className="w-full px-4 py-3 text-left text-xs font-semibold text-white hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Eye className="h-4 w-4 text-emerald-300 shrink-0" />
                        <span>View Payment Proof</span>
                      </button>
                    )}

                    {canEditSelected && (
                      <>
                        <button
                          type="button"
                          onClick={() => openPendingAction('edit', p)}
                          className="w-full px-4 py-3 text-left text-xs font-semibold text-white hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
                        >
                          <Edit3 className="h-4 w-4 text-amber-300 shrink-0" />
                          <span>Edit / Correct Form</span>
                        </button>

                        {bucket !== 'verified' && (
                          <button
                            type="button"
                            onClick={() => openPendingAction('verify', p)}
                            className="w-full px-4 py-3 text-left text-xs font-bold text-emerald-300 hover:bg-emerald-500/15 flex items-center gap-2.5 cursor-pointer"
                          >
                            <CheckCircle2 className="h-4 w-4 shrink-0" />
                            <span>Verify &amp; Confirm</span>
                          </button>
                        )}

                        {bucket !== 'processing' && (
                          <button
                            type="button"
                            onClick={() => openPendingAction('processing', p)}
                            className="w-full px-4 py-3 text-left text-xs font-semibold text-rose-200 hover:bg-rose-500/15 flex items-center gap-2.5 cursor-pointer"
                          >
                            <Clock className="h-4 w-4 shrink-0" />
                            <span>Move to Processing</span>
                          </button>
                        )}

                        {bucket !== 'correction' && (
                          <button
                            type="button"
                            onClick={() => openPendingAction('correction', p)}
                            className="w-full px-4 py-3 text-left text-xs font-semibold text-amber-200 hover:bg-amber-500/15 flex items-center gap-2.5 cursor-pointer"
                          >
                            <AlertTriangle className="h-4 w-4 shrink-0" />
                            <span>Hold / Correction</span>
                          </button>
                        )}

                        {bucket !== 'rejected' && (
                          <button
                            type="button"
                            onClick={() => openPendingAction('reject', p)}
                            className="w-full px-4 py-3 text-left text-xs font-semibold text-rose-300 hover:bg-rose-500/20 flex items-center gap-2.5 cursor-pointer"
                          >
                            <XCircle className="h-4 w-4 shrink-0" />
                            <span>Reject Form</span>
                          </button>
                        )}

                        {onDeleteParticipant && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsActionMenuOpen(false);
                              setDeleteTarget(p);
                              setDeleteUsernameInput('');
                              setDeleteError('');
                            }}
                            className="w-full px-4 py-3 text-left text-xs font-bold text-rose-400 hover:bg-rose-600/25 flex items-center gap-2.5 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4 shrink-0" />
                            <span>Delete Form (Admin)</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Full Registration Form in Card View Style */}
        <div className={`rounded-[22px] border p-5 sm:p-6 space-y-5 backdrop-blur-xl ${cardTone}`}>
          {/* Card Header Banner */}
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-white/15">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-amber-300 bg-black/35 px-2.5 py-0.5 rounded-md border border-white/15 tabular-nums">
                  {p.passCode}
                </span>
                {p.paymentUniqueCode && (
                  <span className="font-mono text-xs font-bold text-amber-200 bg-amber-500/20 px-2 py-0.5 rounded-md border border-amber-400/40 tabular-nums">
                    {p.paymentUniqueCode}
                  </span>
                )}
              </div>
              <h3 className="font-display text-lg sm:text-xl font-bold text-white">
                {p.nameEnglish || p.fullName}
                {p.nameBengali ? (
                  <span className="text-emerald-300 font-semibold ml-2 text-base">
                    ({p.nameBengali})
                  </span>
                ) : null}
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-3 py-1.5 rounded-full text-xs font-bold uppercase inline-flex items-center gap-1.5 border ${
                  bucket === 'verified'
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                    : bucket === 'correction'
                    ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                    : 'bg-rose-500/25 text-rose-200 border-rose-400/55'
                }`}
              >
                {bucket === 'verified' ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : bucket === 'correction' ? (
                  <AlertTriangle className="h-3.5 w-3.5" />
                ) : bucket === 'rejected' ? (
                  <XCircle className="h-3.5 w-3.5" />
                ) : (
                  <Clock className="h-3.5 w-3.5" />
                )}
                <span>
                  {p.formStatus ||
                    (bucket === 'verified' ? 'Verified' : 'Processing')}
                </span>
              </span>

              <button
                type="button"
                disabled={pdfBusyId === p.id}
                onClick={() => {
                  setPdfBusyId(p.id);
                  void downloadParticipantFormPdf(p, event).finally(() =>
                    setPdfBusyId(null)
                  );
                }}
                className="min-h-[34px] px-3.5 py-1.5 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{pdfBusyId === p.id ? 'Generating...' : 'Download PDF'}</span>
              </button>
            </div>
          </div>

          {p.scrutinyNote && (
            <div className="px-3.5 py-2.5 rounded-xl bg-black/40 border border-amber-400/35 text-xs text-amber-200 flex items-start gap-2">
              <ShieldAlert className="h-4 w-4 mt-0.5 shrink-0" />
              <span>
                <strong>Scrutiny Note:</strong> {p.scrutinyNote}
              </span>
            </div>
          )}

          {/* Full Form Fields Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/10">
              <span className="text-neutral-400 block">
                ১) Name in English (Block Letter)
              </span>
              <span className="text-sm font-semibold text-white mt-0.5 block">
                {p.nameEnglish || p.fullName}
              </span>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/10">
              <span className="text-neutral-400 block">
                ২) আবেদনকারীর নাম (বাংলায়)
              </span>
              <span className="text-sm font-medium text-white mt-0.5 block">
                {p.nameBengali || '—'}
              </span>
            </div>

            <div className="px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/10">
              <span className="text-neutral-400 block">৩) বাবার নাম</span>
              <span className="text-sm text-white mt-0.5 block">
                {p.fatherName || '—'}
              </span>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/10">
              <span className="text-neutral-400 block">
                {p.dob ? '৪) জন্ম তারিখ ও শ্রেণী' : '৪) শ্রেণী (Class)'}
              </span>
              <span className="text-sm text-white tabular-nums mt-0.5 block">
                {[p.dob, p.studentClass].filter(Boolean).join(' · ') || '—'}
              </span>
            </div>

            <div className="px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/10">
              <span className="text-neutral-400 block">৫) পাঠরত বিদ্যালয়</span>
              <span className="text-sm text-white mt-0.5 block">
                {p.schoolName || '—'}
              </span>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/10">
              <span className="text-neutral-400 block">৭) মোবাইল নম্বর</span>
              <span className="font-mono text-sm text-white tabular-nums mt-0.5 block">
                {p.phone}
              </span>
            </div>

            <div className="px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/10 sm:col-span-2">
              <span className="text-neutral-400 block">৬) ঠিকানা</span>
              <span className="text-sm text-neutral-200 mt-0.5 block">
                {p.address || '—'}
              </span>
            </div>

            <div
              className={`px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/10 ${
                p.applicantSignature ? '' : 'sm:col-span-2'
              }`}
            >
              <span className="text-neutral-400 block">৮) অংশগ্রহণের বিভাগ</span>
              <span className="text-sm font-semibold text-amber-300 mt-0.5 block">
                {p.division || p.tier}
              </span>
            </div>
            {p.applicantSignature && (
              <div className="px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/10">
                <span className="text-neutral-400 block">
                  আবেদনকারী / অভিভাবকের স্বাক্ষর
                </span>
                <span className="text-sm text-neutral-200 mt-0.5 block">
                  {p.applicantSignature}
                </span>
              </div>
            )}

            <div className="px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/10 sm:col-span-2">
              <span className="text-neutral-400 block">৯) অংশগ্রহণের বিষয়</span>
              <span className="text-sm font-medium text-white mt-0.5 block">
                {p.subjects && p.subjects.length > 0
                  ? p.subjects.join(' · ')
                  : '—'}
              </span>
            </div>

            <div className="px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/10 sm:col-span-2">
              <span className="text-neutral-400 block">
                ১০) বিশেষ বিষয়
              </span>
              <span className="text-sm font-medium text-amber-200 mt-0.5 block">
                {p.specialSubjects && p.specialSubjects.length > 0
                  ? p.specialSubjects.join(' · ')
                  : '—'}
              </span>
            </div>

            <div className="px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/10 sm:col-span-2">
              <span className="text-neutral-400 block">
                Payment Details &amp; Proof
              </span>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
                <span
                  className={`text-sm font-medium inline-flex items-center gap-1.5 ${
                    p.paymentStatus === 'processing'
                      ? 'text-rose-200'
                      : 'text-emerald-300'
                  }`}
                >
                  {p.paymentMethod === 'Cash' ? (
                    <>
                      <Banknote className="h-4 w-4" />
                      <span>
                        Cash {p.cashAmount ? `(₹${p.cashAmount})` : ''} · Verified
                      </span>
                    </>
                  ) : (
                    <>
                      <CreditCard className="h-4 w-4" />
                      <span>
                        {p.paymentChannel || 'Online'}
                        {p.paidAmount ? ` (₹${p.paidAmount})` : ''} ·{' '}
                        {p.paymentStatus === 'processing'
                          ? 'Processing'
                          : 'Verified'}
                        {p.razorpaySignatureVerified ? ' (HMAC ✓)' : ''}
                        {p.paymentRef ? ` · Ref: ${p.paymentRef}` : ''}
                      </span>
                    </>
                  )}
                </span>

                {p.paymentProofUrl && (
                  <button
                    type="button"
                    onClick={() => setProofPreview(p)}
                    className="ios-glass-pill min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer"
                  >
                    <img
                      src={p.paymentProofUrl}
                      alt="Proof thumbnail"
                      className="h-6 w-6 rounded-full object-cover border border-white/20"
                    />
                    <span>View Proof</span>
                  </button>
                )}
              </div>
            </div>

            <div className="px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/10 sm:col-span-2 flex flex-wrap items-center justify-between gap-2 text-neutral-300">
              <span>
                Submitted By:{' '}
                <strong className="text-amber-300">
                  {formatSubmittedByLabel(p, event)}
                </strong>
              </span>
              <span className="tabular-nums text-neutral-400">
                {new Date(p.registeredAt).toLocaleString()}
              </span>
            </div>
          </div>
        </div>

        {renderModals()}
      </div>
    );
  }

  // Compact List View (Only exact Unique Registration No match)
  return (
    <div className="p-4 sm:p-6 space-y-5 settings-slide-back">
      {!hasAnyEditPermission && (
        <div className="px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200 flex items-center gap-2">
          <Lock className="h-3.5 w-3.5 shrink-0" />
          <span>
            View Only Mode — You can view matched forms and payment proofs, but editing or status changes are locked.
          </span>
        </div>
      )}

      {/* Exact Unique Registration No Search Bar & Excel Download */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) =>
              setSearchQuery(
                normalizeRegLookupInput(e.target.value, regPrefix)
              )
            }
            placeholder={`Enter exact Unique Registration No. (e.g. ${regPrefix}-7K9M2PX)...`}
            className="ios-input w-full min-h-[44px] pl-10 pr-4 text-sm font-mono uppercase placeholder:font-sans"
          />
        </div>

        {allowExcelExport && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                exportParticipantsToExcel(participants, event, 'all')
              }
              disabled={participants.length === 0}
              className="min-h-[42px] px-4 py-2 rounded-full bg-[#30D158] hover:bg-[#34D85D] disabled:opacity-50 text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>Download Excel ({participants.length})</span>
            </button>
          </div>
        )}
      </div>

      {activeBucketFilter && !hasSearchSuffix && (
        <div className="px-4 py-2.5 rounded-[16px] bg-[#389BFF]/12 border border-[#389BFF]/35 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-white">
            Viewing{' '}
            <span className="text-[#8EC8FF] uppercase">
              {activeBucketFilter}
            </span>{' '}
            forms ({filteredList.length})
          </span>
          <button
            type="button"
            onClick={() => {
              setActiveBucketFilter(null);
              if (onClearFocusFilter) onClearFocusFilter();
            }}
            className="text-[11px] font-semibold text-[#8EC8FF] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            <span>Clear Bucket Filter</span>
          </button>
        </div>
      )}

      {/* Matched Row Only */}
      {filteredList.length === 0 ? (
        <div className="ios-glass-subcard py-10 px-4 text-center text-sm text-white/55 flex flex-col items-center gap-2 rounded-[22px]">
          <Users className="h-6 w-6 opacity-50" />
          <span>
            {hasSearchSuffix
              ? 'No registration matched this exact Unique Registration No.'
              : activeBucketFilter
              ? `No registrations found in ${activeBucketFilter} status.`
              : `Enter Unique Registration No. after ${regPrefix}- (e.g. ${regPrefix}-7K9M2PX) to view registration.`}
          </span>
        </div>
      ) : (
        <div className="ios-glass-subcard rounded-[22px] divide-y divide-white/10 overflow-hidden">
          {filteredList.map((p) => {
            const bucket = getScrutinyBucket(p, event);
            const dotColor =
              bucket === 'verified'
                ? 'bg-emerald-400'
                : bucket === 'correction'
                ? 'bg-amber-400'
                : 'bg-rose-400';

            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setIsActionMenuOpen(false);
                  setSelectedParticipantId(p.id);
                }}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.06] active:bg-white/10 transition-colors cursor-pointer group"
              >
                <div className="min-w-0 flex items-center gap-3">
                  <span
                    className={`h-2.5 w-2.5 rounded-full shrink-0 ${dotColor}`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-amber-300 tabular-nums">
                        {p.passCode}
                      </span>
                      {p.paymentUniqueCode && (
                        <span className="font-mono text-xs font-semibold text-neutral-300 tabular-nums">
                          {p.paymentUniqueCode}
                        </span>
                      )}
                    </div>
                    <p className="text-sm sm:text-base font-semibold text-white truncate mt-0.5">
                      {p.nameEnglish || p.fullName}
                    </p>
                    <p className="text-[11px] text-neutral-400 truncate mt-0.5">
                      Submitted by{' '}
                      <span className="text-amber-300/90 font-medium">
                        {formatSubmittedByLabel(p, event)}
                      </span>
                    </p>
                  </div>
                </div>

                <ChevronRight className="h-5 w-5 text-neutral-400 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0" />
              </button>
            );
          })}
        </div>
      )}

      {renderModals()}
    </div>
  );
};
