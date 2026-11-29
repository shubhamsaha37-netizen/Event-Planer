import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  FileSpreadsheet,
  Home,
  ImagePlus,
  Lock,
  QrCode,
  RotateCcw,
  Search,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  BACKDROP_COLOR_SWATCHES,
  DEFAULT_EVENT_CONFIG,
  DEFAULT_HOME_TEXT_STYLES,
  formatSubmittedByLabel,
  incrementRegPrefixYear,
  POSTER_PRESETS,
  sanitizeRegPrefix,
} from '../data/eventDefaults';
import {
  AccessLevel,
  BackdropMode,
  EventConfig,
  FrontTextSize,
  HomeTextStyles,
  ParticipantRecord,
  PassTier,
} from '../types/event';
import { compressImageFile } from '../utils/compressImage';
import { exportParticipantsToExcel } from '../utils/exportParticipantsExcel';
import { QrCodeCanvas } from './QrCodeCanvas';
import { getScrutinyBucket } from './RegistrationScrutinyPanel';
import { sanitizeCommunityUrl } from './SupportMenu';

type SettingsSubTab =
  | 'appearance'
  | 'settings'
  | 'share'
  | 'reg_qr'
  | 'participants';

interface EventSettingsPanelProps {
  event: EventConfig;
  participants: ParticipantRecord[];
  section?: 'appearance' | 'live_whatsapp' | 'reg_qr' | 'participants';
  showEventVenueInLiveTab?: boolean;
  showRegPrefixInLiveTab?: boolean;
  switchBgAccess?: AccessLevel;
  liveWhatsappAccess?: AccessLevel;
  scanQrAccess?: AccessLevel;
  participantsAccess?: AccessLevel;
  allowAdminIdentityEdit?: boolean;
  allowExcelExport?: boolean;
  adminUsername?: string;
  onUpdateEvent: (updater: (prev: EventConfig) => EventConfig) => void;
  onConfirmPayment: (participantId: string) => void;
  onUpdateFormStatus: (participantId: string, formStatus: string) => void;
  onUpdateParticipant: (
    participantId: string,
    updates: Partial<ParticipantRecord>
  ) => void;
  onDeleteParticipant?: (participantId: string) => void;
  onAddWalkIn?: (
    fullName: string,
    phone: string,
    email: string,
    tier: PassTier
  ) => void;
  onBackHome: () => void;
}

export const EventSettingsPanel: React.FC<EventSettingsPanelProps> = ({
  event,
  participants,
  section,
  showEventVenueInLiveTab = true,
  showRegPrefixInLiveTab = true,
  switchBgAccess = 'edit',
  liveWhatsappAccess = 'edit',
  scanQrAccess = 'edit',
  participantsAccess = 'edit',
  allowAdminIdentityEdit = true,
  allowExcelExport = true,
  adminUsername,
  onUpdateEvent,
  onConfirmPayment,
  onUpdateFormStatus,
  onUpdateParticipant,
  onDeleteParticipant,
  onAddWalkIn,
  onBackHome,
}) => {
  const visibleTabs = useMemo(() => {
    if (section === 'appearance') {
      return switchBgAccess !== 'none'
        ? [
            {
              id: 'appearance' as SettingsSubTab,
              label: 'Home & Poster',
              access: switchBgAccess,
            },
          ]
        : [];
    }
    if (section === 'live_whatsapp') {
      return liveWhatsappAccess !== 'none'
        ? [
            {
              id: 'settings' as SettingsSubTab,
              label: 'Live & WhatsApp Community',
              access: liveWhatsappAccess,
            },
          ]
        : [];
    }
    if (section === 'reg_qr') {
      return scanQrAccess !== 'none'
        ? [
            {
              id: 'reg_qr' as SettingsSubTab,
              label: 'Reg. Prefix & Scan QR',
              access: scanQrAccess,
            },
          ]
        : [];
    }
    if (section === 'participants') {
      return participantsAccess !== 'none'
        ? [
            {
              id: 'participants' as SettingsSubTab,
              label: 'Participants',
              access: participantsAccess,
            },
          ]
        : [];
    }

    const list: { id: SettingsSubTab; label: string; access: AccessLevel }[] = [];
    if (switchBgAccess !== 'none') {
      list.push({
        id: 'appearance',
        label: 'Switch & Background',
        access: switchBgAccess,
      });
    }
    if (liveWhatsappAccess !== 'none') {
      list.push({
        id: 'settings',
        label: 'Live & WhatsApp',
        access: liveWhatsappAccess,
      });
    }
    if (scanQrAccess !== 'none') {
      list.push({ id: 'share', label: 'Scan Link QR', access: scanQrAccess });
    }
    if (participantsAccess !== 'none') {
      list.push({
        id: 'participants',
        label: 'Participants',
        access: participantsAccess,
      });
    }
    return list;
  }, [
    section,
    switchBgAccess,
    liveWhatsappAccess,
    scanQrAccess,
    participantsAccess,
  ]);

  const [activeTab, setActiveTab] = useState<SettingsSubTab>(
    visibleTabs[0]?.id || 'appearance'
  );

  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((t) => t.id === activeTab)) {
      setActiveTab(visibleTabs[0].id);
    }
  }, [activeTab, visibleTabs]);

  const [uploadStatus, setUploadStatus] = useState('');
  const [previewImgError, setPreviewImgError] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'processing' | 'verified'
  >('all');
  const [editingStatusParticipantId, setEditingStatusParticipantId] = useState<
    string | null
  >(null);
  const [customStatusDraft, setCustomStatusDraft] = useState('');
  const [walkInName, setWalkInName] = useState('');
  const [walkInPhone, setWalkInPhone] = useState('');
  const [walkInTier, setWalkInTier] = useState<PassTier>('General Entry');

  const [proofPreview, setProofPreview] = useState<ParticipantRecord | null>(
    null
  );
  const [pendingPaymentAction, setPendingPaymentAction] = useState<{
    type: 'confirm' | 'hold' | 'reject';
    participant: ParticipantRecord;
  } | null>(null);
  const [paymentActionNote, setPaymentActionNote] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<ParticipantRecord | null>(
    null
  );
  const [deleteUsernameInput, setDeleteUsernameInput] = useState('');
  const [deleteError, setDeleteError] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'https://event-link.app';
    const url = new URL(window.location.href);
    url.searchParams.set('role', 'participate');
    return url.toString();
  }, []);

  const currentHomeTextStyles: HomeTextStyles = {
    ...DEFAULT_HOME_TEXT_STYLES,
    ...(event.homeTextStyles || {}),
  };

  const updateHomeTextStyle = <K extends keyof HomeTextStyles>(
    key: K,
    value: HomeTextStyles[K]
  ) => {
    if (switchBgAccess !== 'edit') return;
    onUpdateEvent((prev) => ({
      ...prev,
      homeTextStyles: {
        ...DEFAULT_HOME_TEXT_STYLES,
        ...(prev.homeTextStyles || {}),
        [key]: value,
      },
    }));
  };

  const handlePosterUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (switchBgAccess !== 'edit') return;
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadStatus('Loading poster...');
    setPreviewImgError(false);
    try {
      const compressedDataUrl = await compressImageFile(file);
      onUpdateEvent((prev) => ({
        ...prev,
        backdropMode: 'poster',
        customPosterUrl: compressedDataUrl,
      }));
      setUploadStatus('Custom poster applied.');
    } catch {
      setUploadStatus('Could not load this image. Please try a JPG or PNG.');
    }
  };

  const handleResetHomeAppearance = () => {
    if (switchBgAccess !== 'edit') return;
    setPreviewImgError(false);
    setUploadStatus('');
    onUpdateEvent((prev) => ({
      ...prev,
      backdropMode: DEFAULT_EVENT_CONFIG.backdropMode,
      backdropColor: DEFAULT_EVENT_CONFIG.backdropColor,
      backdropScrimOpacity: DEFAULT_EVENT_CONFIG.backdropScrimOpacity,
      posterPresetId: DEFAULT_EVENT_CONFIG.posterPresetId,
      customPosterUrl: '',
      posterLandscapeUrl: DEFAULT_EVENT_CONFIG.posterLandscapeUrl,
      posterPortraitUrl: DEFAULT_EVENT_CONFIG.posterPortraitUrl,
      welcomeKicker: DEFAULT_EVENT_CONFIG.welcomeKicker,
      continueAsLabel: DEFAULT_EVENT_CONFIG.continueAsLabel,
      participantTabLabel: DEFAULT_EVENT_CONFIG.participantTabLabel,
      participantHintText: DEFAULT_EVENT_CONFIG.participantHintText,
      participantCtaLabel: DEFAULT_EVENT_CONFIG.participantCtaLabel,
      organizerTabLabel: DEFAULT_EVENT_CONFIG.organizerTabLabel,
      organizerHintText: DEFAULT_EVENT_CONFIG.organizerHintText,
      organizerCtaLabel: DEFAULT_EVENT_CONFIG.organizerCtaLabel,
      homeTextStyles: DEFAULT_HOME_TEXT_STYLES,
      liveButtonLabel: DEFAULT_EVENT_CONFIG.liveButtonLabel,
      whatsappButtonLabel: DEFAULT_EVENT_CONFIG.whatsappButtonLabel,
    }));
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const filteredParticipants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return participants.filter((p) => {
      if (
        statusFilter === 'processing' &&
        getScrutinyBucket(p, event) !== 'processing'
      ) {
        return false;
      }
      if (
        statusFilter === 'verified' &&
        getScrutinyBucket(p, event) !== 'verified'
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.fullName.toLowerCase().includes(q) ||
        (p.nameBengali || '').toLowerCase().includes(q) ||
        (p.nameEnglish || '').toLowerCase().includes(q) ||
        (p.fatherName || '').toLowerCase().includes(q) ||
        (p.schoolName || '').toLowerCase().includes(q) ||
        (p.division || '').toLowerCase().includes(q) ||
        (p.subjects || []).join(' ').toLowerCase().includes(q) ||
        (p.paymentUniqueCode || '').toLowerCase().includes(q) ||
        (p.paymentRef || '').toLowerCase().includes(q) ||
        p.passCode.toLowerCase().includes(q) ||
        p.phone.includes(q)
      );
    });
  }, [participants, searchQuery, statusFilter, event]);

  const expectedAdminUsername = (
    adminUsername ||
    event.organizerUsername ||
    'admin'
  ).trim();

  const handleWalkInSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (participantsAccess !== 'edit' || !onAddWalkIn) return;
    if (!walkInName.trim() || !walkInPhone.trim()) return;
    onAddWalkIn(walkInName.trim(), walkInPhone.trim(), '', walkInTier);
    setWalkInName('');
    setWalkInPhone('');
  };

  const openPaymentConfirmModal = (
    type: 'confirm' | 'hold' | 'reject',
    participant: ParticipantRecord
  ) => {
    if (participantsAccess !== 'edit') return;
    setPaymentActionNote(participant.scrutinyNote || '');
    setPendingPaymentAction({ type, participant });
  };

  const handleExecutePaymentAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingPaymentAction || participantsAccess !== 'edit') return;
    const { type, participant } = pendingPaymentAction;
    const trimmedNote = paymentActionNote.trim();
    setPendingPaymentAction(null);
    setPaymentActionNote('');

    if (type === 'confirm') {
      onConfirmPayment(participant.id);
      if (trimmedNote || participant.scrutinyNote) {
        onUpdateParticipant(participant.id, {
          scrutinyNote: trimmedNote || undefined,
        });
      }
    } else if (type === 'hold') {
      onUpdateParticipant(participant.id, {
        paymentStatus: 'processing',
        formStatus: 'On Hold',
        scrutinyNote: trimmedNote || undefined,
      });
    } else {
      onUpdateParticipant(participant.id, {
        paymentStatus: 'processing',
        formStatus: 'Rejected',
        scrutinyNote: trimmedNote || undefined,
      });
    }
  };

  const handleConfirmDeleteParticipant = (e: React.FormEvent) => {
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
    onDeleteParticipant(deleteTarget.id);
    setDeleteTarget(null);
    setDeleteUsernameInput('');
    setDeleteError('');
  };

  if (visibleTabs.length === 0) {
    return null;
  }

  return (
    <>
      {!section && (
        <div className="px-6 py-4 border-b border-white/10 bg-white/[0.02]">
          <div className="ios-segmented flex flex-wrap items-center gap-1 p-1 rounded-full w-fit">
            {visibleTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all active:scale-[0.97] inline-flex items-center gap-1.5 cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-white text-neutral-950 shadow-sm'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                <span>{tab.label}</span>
                {tab.access === 'view' && (
                  <Lock className="h-3 w-3 opacity-75" />
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Tab 1: Switch Text & Background Customization */}
      {activeTab === 'appearance' && switchBgAccess !== 'none' && (
        <fieldset
          disabled={switchBgAccess !== 'edit'}
          className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-8 disabled:opacity-90"
        >
          {switchBgAccess === 'view' && (
            <div className="lg:col-span-12 px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200 flex items-center gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>
                View Only Mode — You can preview background and text settings, but changes are locked.
              </span>
            </div>
          )}

          <div className="lg:col-span-5 space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                01. Background &amp; Poster
              </h2>
              <p className="text-xs text-neutral-400 mt-1">
                Change the full-screen poster image, background color, or overlay darkness.
              </p>
            </div>

            <div className="relative aspect-[16/10] w-full rounded-xl overflow-hidden border border-white/15 bg-neutral-900">
              <div
                className="absolute inset-0"
                style={
                  event.backdropMode === 'solid'
                    ? { backgroundColor: event.backdropColor || '#4A1228' }
                    : {
                        background: `radial-gradient(circle at 75% 18%, ${
                          event.backdropColor || '#4A1228'
                        } 0%, #09090b 85%)`,
                      }
                }
              />
              {event.backdropMode === 'poster' && !previewImgError && (
                <img
                  src={
                    event.customPosterUrl?.trim() ||
                    (POSTER_PRESETS.find((p) => p.id === event.posterPresetId) ||
                      POSTER_PRESETS[0]
                    ).landscape
                  }
                  alt="Live background preview"
                  referrerPolicy="no-referrer"
                  onError={() => setPreviewImgError(true)}
                  className="absolute inset-0 h-full w-full object-cover object-center"
                />
              )}
              <div
                className="absolute inset-0"
                style={{
                  backgroundColor:
                    event.backdropMode === 'solid'
                      ? `rgba(9, 9, 11, ${(
                          ((event.backdropScrimOpacity ?? 30) / 100) *
                          0.35
                        ).toFixed(2)})`
                      : `rgba(9, 9, 11, ${(
                          ((event.backdropScrimOpacity ?? 30) / 100) *
                          0.55
                        ).toFixed(2)})`,
                }}
              />
              <div className="relative z-10 h-full p-3.5 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2 text-[10px] font-semibold">
                  <span className="px-2 py-0.5 rounded-full bg-neutral-950/75 text-white border border-white/15">
                    ● {event.liveButtonLabel || 'Live'}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-neutral-950/75 text-white border border-white/15">
                    {event.whatsappButtonLabel || 'WhatsApp Community'}
                  </span>
                </div>
                <div className="space-y-1.5">
                  <p
                    className="text-[10px] font-semibold uppercase tracking-wider truncate"
                    style={{ color: currentHomeTextStyles.kickerColor }}
                  >
                    {event.welcomeKicker || 'Welcome to'}
                  </p>
                  <p
                    className="font-display text-sm font-bold uppercase truncate"
                    style={{ color: currentHomeTextStyles.titleColor }}
                  >
                    {event.title}
                  </p>
                  <p
                    className="text-[9px] truncate"
                    style={{ color: currentHomeTextStyles.metaColor }}
                  >
                    {event.dateLabel} · {event.timeLabel}
                  </p>
                  <div className="grid grid-cols-2 gap-1 p-0.5 rounded-full bg-neutral-950/75 border border-white/15 text-[10px] font-semibold text-center">
                    <span className="py-1 rounded-full bg-emerald-500 text-neutral-950 truncate px-1">
                      {event.participantTabLabel || 'Participant'}
                    </span>
                    <span className="py-1 text-neutral-300 truncate px-1">
                      {event.organizerTabLabel || 'Organizer'}
                    </span>
                  </div>
                  <p
                    className="text-[9px] truncate"
                    style={{ color: currentHomeTextStyles.hintColor }}
                  >
                    {event.participantHintText}
                  </p>
                </div>
              </div>
            </div>

            <div className="ios-segmented grid grid-cols-3 gap-1 p-1 rounded-full">
              {(
                [
                  { id: 'poster', label: 'Poster Image' },
                  { id: 'gradient', label: 'Gradient' },
                  { id: 'solid', label: 'Solid Color' },
                ] as { id: BackdropMode; label: string }[]
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() =>
                    onUpdateEvent((prev) => ({
                      ...prev,
                      backdropMode: mode.id,
                    }))
                  }
                  className={`min-h-[38px] px-2.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                    switchBgAccess === 'edit'
                      ? 'cursor-pointer active:scale-[0.97]'
                      : 'cursor-not-allowed'
                  } ${
                    event.backdropMode === mode.id
                      ? 'bg-white text-neutral-950 shadow-sm'
                      : 'text-white/75 hover:text-white'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            {event.backdropMode === 'poster' ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  {POSTER_PRESETS.map((preset) => {
                    const isActive =
                      !event.customPosterUrl &&
                      event.posterPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setPreviewImgError(false);
                          setUploadStatus('');
                          onUpdateEvent((prev) => ({
                            ...prev,
                            backdropMode: 'poster',
                            posterPresetId: preset.id,
                            customPosterUrl: '',
                            posterLandscapeUrl: preset.landscape,
                            posterPortraitUrl: preset.portrait,
                          }));
                        }}
                        className={`group text-left rounded-[18px] overflow-hidden border transition-all ${
                          switchBgAccess === 'edit'
                            ? 'cursor-pointer active:scale-[0.98]'
                            : 'cursor-not-allowed'
                        } ${
                          isActive
                            ? 'border-[#389BFF] ring-1 ring-[#389BFF]/50'
                            : 'border-white/15 hover:border-white/30'
                        }`}
                      >
                        <div className="aspect-video w-full overflow-hidden bg-black/40">
                          <img
                            src={preset.landscape}
                            alt={preset.label}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
                          />
                        </div>
                        <div className="px-3 py-2 bg-white/[0.06] backdrop-blur-md flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-white truncate">
                            {preset.label}
                          </span>
                          {isActive && (
                            <Check className="h-3.5 w-3.5 text-[#389BFF] shrink-0" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {switchBgAccess === 'edit' && (
                  <div className="space-y-2.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handlePosterUpload}
                      className="sr-only"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-full bg-white/[0.1] hover:bg-white/[0.16] border border-white/15 text-xs font-semibold text-white flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
                    >
                      <ImagePlus className="h-4 w-4 text-[#FFD60A]" />
                      <span>Upload Your Own Event Poster</span>
                    </button>

                    {uploadStatus && (
                      <p className="text-xs text-[#FFD60A]">{uploadStatus}</p>
                    )}

                    <label className="block">
                      <span className="text-xs font-medium text-white/75">
                        Or Paste Poster Image URL
                      </span>
                      <input
                        type="url"
                        value={
                          event.customPosterUrl.startsWith('data:')
                            ? ''
                            : event.customPosterUrl
                        }
                        onChange={(e) => {
                          setUploadStatus('');
                          setPreviewImgError(false);
                          onUpdateEvent((prev) => ({
                            ...prev,
                            backdropMode: 'poster',
                            customPosterUrl: e.target.value,
                          }));
                        }}
                        placeholder="https://example.com/poster.jpg"
                        className="ios-input mt-1.5 w-full min-h-[42px] px-3.5 text-xs font-mono"
                      />
                    </label>

                    {previewImgError && event.customPosterUrl && (
                      <p className="text-xs text-[#FF453A]" role="alert">
                        That image URL could not be loaded. Try uploading an image file from your device instead.
                      </p>
                    )}

                    {event.customPosterUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setUploadStatus('');
                          setPreviewImgError(false);
                          onUpdateEvent((prev) => ({
                            ...prev,
                            customPosterUrl: '',
                          }));
                        }}
                        className="w-full min-h-[40px] px-3 py-2 rounded-full border border-white/15 hover:bg-white/[0.08] text-xs text-white/75 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Remove Custom Poster</span>
                      </button>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-4">
                <div>
                  <span className="text-xs font-medium text-neutral-300 block mb-2.5">
                    Select Background Color
                  </span>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {BACKDROP_COLOR_SWATCHES.map((swatch) => {
                      const selected =
                        event.backdropColor.toLowerCase() ===
                        swatch.hex.toLowerCase();
                      return (
                        <button
                          key={swatch.hex}
                          type="button"
                          onClick={() =>
                            onUpdateEvent((prev) => ({
                              ...prev,
                              backdropColor: swatch.hex,
                            }))
                          }
                          title={swatch.label}
                          aria-label={swatch.label}
                          className={`h-10 w-10 rounded-full border-2 transition-transform cursor-pointer ${
                            selected
                              ? 'border-white scale-110'
                              : 'border-white/25 hover:scale-105'
                          }`}
                          style={{ backgroundColor: swatch.hex }}
                        />
                      );
                    })}

                    <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/5 border border-white/15 text-xs text-neutral-200 cursor-pointer">
                      <span>Custom</span>
                      <input
                        type="color"
                        value={event.backdropColor || '#4A1228'}
                        onChange={(e) =>
                          onUpdateEvent((prev) => ({
                            ...prev,
                            backdropColor: e.target.value,
                          }))
                        }
                        className="h-5 w-6 bg-transparent border-0 cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-white/10">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium text-neutral-300">
                  Background Overlay Darkness
                </span>
                <span className="font-mono text-amber-300 tabular-nums">
                  {event.backdropScrimOpacity}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={90}
                step={5}
                value={event.backdropScrimOpacity}
                onChange={(e) =>
                  onUpdateEvent((prev) => ({
                    ...prev,
                    backdropScrimOpacity: Number(e.target.value),
                  }))
                }
                className="w-full accent-amber-400 cursor-pointer"
              />
            </div>

            {switchBgAccess === 'edit' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onBackHome}
                  className="w-full min-h-[42px] px-4 py-2 rounded-full bg-[#FF9F0A] hover:bg-[#FFB340] text-xs font-bold text-neutral-950 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Home className="h-3.5 w-3.5" />
                  <span>View on Home</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetHomeAppearance}
                  className="w-full min-h-[42px] px-4 py-2 rounded-full border border-white/15 hover:bg-white/10 text-xs font-semibold text-white/80 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset Defaults</span>
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                02. Home &amp; Switch Text Labels, Color &amp; Size
              </h2>
              <p className="text-xs text-white/60 mt-1">
                Edit every heading, switch label, helper line, text color, and font size shown on the home page.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="ios-glass-subcard rounded-[18px] p-4 space-y-2.5">
                <label className="block">
                  <span className="text-xs font-medium text-white/75">
                    Top Kicker Text
                  </span>
                  <input
                    type="text"
                    value={event.welcomeKicker}
                    onChange={(e) =>
                      onUpdateEvent((prev) => ({
                        ...prev,
                        welcomeKicker: e.target.value,
                      }))
                    }
                    placeholder="Welcome to"
                    className="ios-input mt-1.5 w-full min-h-[42px] px-3.5 text-sm"
                  />
                </label>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-[11px] text-white/75 cursor-pointer">
                    <span>Color</span>
                    <input
                      type="color"
                      aria-label="Top Kicker Text Color"
                      value={currentHomeTextStyles.kickerColor}
                      onChange={(e) =>
                        updateHomeTextStyle('kickerColor', e.target.value)
                      }
                      className="h-6 w-8 rounded bg-transparent border border-white/15 cursor-pointer"
                    />
                  </label>
                  <div className="ios-segmented inline-flex items-center gap-0.5 rounded-full p-0.5">
                    {(['sm', 'md', 'lg', 'xl'] as FrontTextSize[]).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => updateHomeTextStyle('kickerSize', sz)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase transition-colors cursor-pointer ${
                          currentHomeTextStyles.kickerSize === sz
                            ? 'bg-white text-neutral-950'
                            : 'text-white/70 hover:text-white'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="ios-glass-subcard rounded-[18px] p-4 space-y-2.5">
                <label className="block">
                  <span className="text-xs font-medium text-white/75">
                    Switch Heading Label
                  </span>
                  <input
                    type="text"
                    value={event.continueAsLabel}
                    onChange={(e) =>
                      onUpdateEvent((prev) => ({
                        ...prev,
                        continueAsLabel: e.target.value,
                      }))
                    }
                    placeholder="Continue as"
                    className="ios-input mt-1.5 w-full min-h-[42px] px-3.5 text-sm"
                  />
                </label>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-[11px] text-white/75 cursor-pointer">
                    <span>Color</span>
                    <input
                      type="color"
                      aria-label="Switch Heading Color"
                      value={currentHomeTextStyles.switchLabelColor}
                      onChange={(e) =>
                        updateHomeTextStyle('switchLabelColor', e.target.value)
                      }
                      className="h-6 w-8 rounded bg-transparent border border-white/15 cursor-pointer"
                    />
                  </label>
                  <div className="ios-segmented inline-flex items-center gap-0.5 rounded-full p-0.5">
                    {(['sm', 'md', 'lg', 'xl'] as FrontTextSize[]).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() =>
                          updateHomeTextStyle('switchLabelSize', sz)
                        }
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase transition-colors cursor-pointer ${
                          currentHomeTextStyles.switchLabelSize === sz
                            ? 'bg-white text-neutral-950'
                            : 'text-white/70 hover:text-white'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="sm:col-span-2 ios-glass-subcard rounded-[18px] p-4 space-y-2.5">
                <label className="block">
                  <span className="text-xs font-medium text-white/75">
                    Main Event Title
                  </span>
                  <input
                    type="text"
                    value={event.title}
                    onChange={(e) =>
                      onUpdateEvent((prev) => ({
                        ...prev,
                        title: e.target.value,
                      }))
                    }
                    className="ios-input mt-1.5 w-full min-h-[42px] px-3.5 text-sm"
                  />
                </label>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-white/75 cursor-pointer">
                    <span>Title Color</span>
                    <input
                      type="color"
                      aria-label="Main Event Title Color"
                      value={currentHomeTextStyles.titleColor}
                      onChange={(e) =>
                        updateHomeTextStyle('titleColor', e.target.value)
                      }
                      className="h-6 w-8 rounded bg-transparent border border-white/15 cursor-pointer"
                    />
                    <span className="font-mono text-[11px] text-white/55">
                      {currentHomeTextStyles.titleColor}
                    </span>
                  </label>
                  <div className="ios-segmented inline-flex items-center gap-0.5 rounded-full p-0.5">
                    {(
                      [
                        { id: 'sm', label: 'Small' },
                        { id: 'md', label: 'Medium' },
                        { id: 'lg', label: 'Large' },
                        { id: 'xl', label: 'XL' },
                      ] as { id: FrontTextSize; label: string }[]
                    ).map((sz) => (
                      <button
                        key={sz.id}
                        type="button"
                        onClick={() => updateHomeTextStyle('titleSize', sz.id)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                          currentHomeTextStyles.titleSize === sz.id
                            ? 'bg-white text-neutral-950'
                            : 'text-white/70 hover:text-white'
                        }`}
                      >
                        {sz.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="ios-glass-subcard rounded-[18px] p-4 space-y-2">
                <span className="text-xs font-medium text-white block">
                  Date, Time &amp; Venue Line Style
                </span>
                <p className="text-[11px] text-white/55">
                  Controls color &amp; size of the event date/venue line on Home.
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-[11px] text-white/75 cursor-pointer">
                    <span>Color</span>
                    <input
                      type="color"
                      aria-label="Date Time Venue Color"
                      value={currentHomeTextStyles.metaColor}
                      onChange={(e) =>
                        updateHomeTextStyle('metaColor', e.target.value)
                      }
                      className="h-6 w-8 rounded bg-transparent border border-white/15 cursor-pointer"
                    />
                  </label>
                  <div className="ios-segmented inline-flex items-center gap-0.5 rounded-full p-0.5">
                    {(['sm', 'md', 'lg', 'xl'] as FrontTextSize[]).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => updateHomeTextStyle('metaSize', sz)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase transition-colors cursor-pointer ${
                          currentHomeTextStyles.metaSize === sz
                            ? 'bg-white text-neutral-950'
                            : 'text-white/70 hover:text-white'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="ios-glass-subcard rounded-[18px] p-4 space-y-2">
                <span className="text-xs font-medium text-white block">
                  Description / Hint Text Style
                </span>
                <p className="text-[11px] text-white/55">
                  Controls color &amp; size of the switch description text on Home.
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-[11px] text-white/75 cursor-pointer">
                    <span>Color</span>
                    <input
                      type="color"
                      aria-label="Home Description Text Color"
                      value={currentHomeTextStyles.hintColor}
                      onChange={(e) =>
                        updateHomeTextStyle('hintColor', e.target.value)
                      }
                      className="h-6 w-8 rounded bg-transparent border border-white/15 cursor-pointer"
                    />
                  </label>
                  <div className="ios-segmented inline-flex items-center gap-0.5 rounded-full p-0.5">
                    {(['sm', 'md', 'lg', 'xl'] as FrontTextSize[]).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => updateHomeTextStyle('hintSize', sz)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase transition-colors cursor-pointer ${
                          currentHomeTextStyles.hintSize === sz
                            ? 'bg-white text-neutral-950'
                            : 'text-white/70 hover:text-white'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="sm:col-span-2 ios-glass-subcard rounded-[18px] p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-xs font-medium text-[#30D158]">
                    Switch 1 Label (Left)
                  </span>
                  <input
                    type="text"
                    value={event.participantTabLabel}
                    onChange={(e) =>
                      onUpdateEvent((prev) => ({
                        ...prev,
                        participantTabLabel: e.target.value,
                      }))
                    }
                    className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-[#30D158]">
                    Switch 1 Button Text
                  </span>
                  <input
                    type="text"
                    value={event.participantCtaLabel}
                    onChange={(e) =>
                      onUpdateEvent((prev) => ({
                        ...prev,
                        participantCtaLabel: e.target.value,
                      }))
                    }
                    className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
                  />
                </label>

                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-white/75">
                    Switch 1 Description Text
                  </span>
                  <input
                    type="text"
                    value={event.participantHintText}
                    onChange={(e) =>
                      onUpdateEvent((prev) => ({
                        ...prev,
                        participantHintText: e.target.value,
                      }))
                    }
                    className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
                  />
                </label>
              </div>

              <div className="sm:col-span-2 ios-glass-subcard rounded-[18px] p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-xs font-medium text-[#FFD60A]">
                    Switch 2 Label (Right)
                  </span>
                  <input
                    type="text"
                    value={event.organizerTabLabel}
                    onChange={(e) =>
                      onUpdateEvent((prev) => ({
                        ...prev,
                        organizerTabLabel: e.target.value,
                      }))
                    }
                    className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-[#FFD60A]">
                    Switch 2 Button Text
                  </span>
                  <input
                    type="text"
                    value={event.organizerCtaLabel}
                    onChange={(e) =>
                      onUpdateEvent((prev) => ({
                        ...prev,
                        organizerCtaLabel: e.target.value,
                      }))
                    }
                    className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
                  />
                </label>

                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-white/75">
                    Switch 2 Description Text
                  </span>
                  <input
                    type="text"
                    value={event.organizerHintText}
                    onChange={(e) =>
                      onUpdateEvent((prev) => ({
                        ...prev,
                        organizerHintText: e.target.value,
                      }))
                    }
                    className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
                  />
                </label>
              </div>

              <div className="sm:col-span-2 ios-glass-subcard rounded-[18px] p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-xs font-medium text-[#FF6961]">
                    Top-Left Button Label
                  </span>
                  <input
                    type="text"
                    value={event.liveButtonLabel}
                    onChange={(e) =>
                      onUpdateEvent((prev) => ({
                        ...prev,
                        liveButtonLabel: e.target.value,
                      }))
                    }
                    className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-[#30D158]">
                    Top-Right Button Label
                  </span>
                  <input
                    type="text"
                    value={event.whatsappButtonLabel}
                    onChange={(e) =>
                      onUpdateEvent((prev) => ({
                        ...prev,
                        whatsappButtonLabel: e.target.value,
                      }))
                    }
                    placeholder="WhatsApp Community"
                    className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
                  />
                </label>
              </div>
            </div>
          </div>
        </fieldset>
      )}

      {/* Tab 2: Event Details (when shown for Staff), Facebook Live & WhatsApp Community */}
      {activeTab === 'settings' && liveWhatsappAccess !== 'none' && (
        <fieldset
          disabled={liveWhatsappAccess !== 'edit'}
          className="p-5 sm:p-6 space-y-6 disabled:opacity-90"
        >
          {liveWhatsappAccess === 'view' && (
            <div className="px-4 py-2.5 rounded-[16px] bg-[#FF9F0A]/12 border border-[#FF9F0A]/30 text-xs text-[#FFD60A] flex items-center gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>
                View Only Mode — WhatsApp Community link and Facebook Live settings are read-only.
              </span>
            </div>
          )}

          <div
            className={`grid grid-cols-1 ${
              showEventVenueInLiveTab || (allowAdminIdentityEdit && showRegPrefixInLiveTab)
                ? 'lg:grid-cols-12'
                : 'lg:grid-cols-2'
            } gap-6`}
          >
            {(showEventVenueInLiveTab ||
              (allowAdminIdentityEdit && showRegPrefixInLiveTab)) && (
              <div className="lg:col-span-6 space-y-4 ios-glass-subcard rounded-[20px] p-5">
                {showEventVenueInLiveTab && (
                  <>
                    <div>
                      <h2 className="font-display text-base font-semibold text-white">
                        Event Date &amp; Venue
                      </h2>
                      <p className="text-xs text-white/60 mt-1">
                        Shown on the home screen and participant digital pass.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <label className="block sm:col-span-2">
                        <span className="text-xs font-medium text-white/75">
                          Event Description
                        </span>
                        <input
                          type="text"
                          value={event.subtitle}
                          onChange={(e) =>
                            onUpdateEvent((prev) => ({
                              ...prev,
                              subtitle: e.target.value,
                            }))
                          }
                          className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
                        />
                      </label>

                      <label className="block">
                        <span className="text-xs font-medium text-white/75">
                          Event Date
                        </span>
                        <input
                          type="text"
                          value={event.dateLabel}
                          onChange={(e) =>
                            onUpdateEvent((prev) => ({
                              ...prev,
                              dateLabel: e.target.value,
                            }))
                          }
                          className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
                        />
                      </label>

                      <label className="block">
                        <span className="text-xs font-medium text-white/75">
                          Gates / Timing
                        </span>
                        <input
                          type="text"
                          value={event.timeLabel}
                          onChange={(e) =>
                            onUpdateEvent((prev) => ({
                              ...prev,
                              timeLabel: e.target.value,
                            }))
                          }
                          className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
                        />
                      </label>

                      <label className="block">
                        <span className="text-xs font-medium text-white/75">
                          Venue
                        </span>
                        <input
                          type="text"
                          value={event.venue}
                          onChange={(e) =>
                            onUpdateEvent((prev) => ({
                              ...prev,
                              venue: e.target.value,
                            }))
                          }
                          className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
                        />
                      </label>

                      <label className="block">
                        <span className="text-xs font-medium text-white/75">
                          City
                        </span>
                        <input
                          type="text"
                          value={event.city}
                          onChange={(e) =>
                            onUpdateEvent((prev) => ({
                              ...prev,
                              city: e.target.value,
                            }))
                          }
                          className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
                        />
                      </label>
                    </div>
                  </>
                )}

                {allowAdminIdentityEdit && showRegPrefixInLiveTab && (
                  <div className="p-4 rounded-[16px] bg-[#FF9F0A]/10 border border-[#FF9F0A]/30 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-semibold text-[#FFD60A] block">
                          Unique Registration No. Starting Prefix (Yearly)
                        </span>
                        <span className="text-[11px] text-white/70">
                          Change this starting code every year (e.g.{' '}
                          <span className="font-mono text-white">SU27</span> →{' '}
                          <span className="font-mono text-white">SU28</span>).
                        </span>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-black/45 border border-[#FF9F0A]/40 font-mono text-xs font-bold text-[#FFD60A] tabular-nums">
                        Preview: {sanitizeRegPrefix(event.uniqueRegPrefix)}-4812
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <input
                        type="text"
                        maxLength={12}
                        value={event.uniqueRegPrefix ?? 'SU27'}
                        onChange={(e) => {
                          const raw = e.target.value
                            .toUpperCase()
                            .replace(/[^A-Z0-9-]/g, '')
                            .slice(0, 12);
                          onUpdateEvent((prev) => ({
                            ...prev,
                            uniqueRegPrefix: raw,
                          }));
                        }}
                        onBlur={(e) =>
                          onUpdateEvent((prev) => ({
                            ...prev,
                            uniqueRegPrefix: sanitizeRegPrefix(e.target.value),
                          }))
                        }
                        placeholder="SU27"
                        className="ios-input flex-1 min-w-[140px] min-h-[44px] px-3.5 text-sm font-mono font-bold uppercase tracking-wider"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateEvent((prev) => ({
                            ...prev,
                            uniqueRegPrefix: incrementRegPrefixYear(
                              prev.uniqueRegPrefix
                            ),
                          }))
                        }
                        className="min-h-[44px] px-4 py-2 rounded-full bg-[#FF9F0A] hover:bg-[#FFB340] text-neutral-950 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors"
                      >
                        +1 Next Year ({incrementRegPrefixYear(event.uniqueRegPrefix)})
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* WhatsApp Community Link Card */}
            <div
              className={`${
                showEventVenueInLiveTab || (allowAdminIdentityEdit && showRegPrefixInLiveTab)
                  ? 'lg:col-span-6'
                  : ''
              } ios-glass-subcard rounded-[20px] p-5 space-y-4`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-semibold text-white">
                    WhatsApp Community Link
                  </h2>
                  <p className="text-xs text-white/60 mt-1">
                    Clicking the top-right{' '}
                    <span className="text-[#30D158] font-medium">
                      {event.whatsappButtonLabel?.trim() || 'WhatsApp Community'}
                    </span>{' '}
                    button opens this community invite link directly.
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap border ${
                    sanitizeCommunityUrl(event.whatsappCommunityUrl)
                      ? 'bg-[#30D158]/15 border-[#30D158]/40 text-[#30D158]'
                      : 'bg-white/[0.06] border-white/15 text-white/55'
                  }`}
                >
                  {sanitizeCommunityUrl(event.whatsappCommunityUrl)
                    ? 'Link Active'
                    : 'Not Set'}
                </span>
              </div>

              <div className="space-y-3.5">
                <label className="block">
                  <span className="text-xs font-medium text-[#30D158]">
                    WhatsApp Community Invite Link
                  </span>
                  <input
                    type="url"
                    value={event.whatsappCommunityUrl || ''}
                    onChange={(e) =>
                      onUpdateEvent((prev) => ({
                        ...prev,
                        whatsappCommunityUrl: e.target.value,
                      }))
                    }
                    placeholder="https://chat.whatsapp.com/..."
                    className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm font-mono"
                  />
                  {event.whatsappCommunityUrl?.trim() &&
                    !sanitizeCommunityUrl(event.whatsappCommunityUrl) && (
                      <span className="mt-1.5 block text-[11px] text-[#FFD60A]">
                        Please enter a valid link starting with https:// (e.g. https://chat.whatsapp.com/...).
                      </span>
                    )}
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-[#30D158]">
                    Community Name
                  </span>
                  <input
                    type="text"
                    value={event.whatsappTeamName}
                    onChange={(e) =>
                      onUpdateEvent((prev) => ({
                        ...prev,
                        whatsappTeamName: e.target.value,
                      }))
                    }
                    placeholder="Official WhatsApp Community"
                    className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
                  />
                </label>
              </div>
            </div>

            {/* Facebook Live Stream Card */}
            <div
              className={`${
                showEventVenueInLiveTab || (allowAdminIdentityEdit && showRegPrefixInLiveTab)
                  ? 'lg:col-span-6 lg:col-start-7'
                  : ''
              } ios-glass-subcard rounded-[20px] p-5 space-y-4`}
            >
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-white">
                    Facebook Live Stream
                  </h2>
                  <p className="text-xs text-white/60 mt-0.5">
                    Top-left Live dot blinks red when a link is added, and turns grey when empty.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={event.isLiveActive}
                  onClick={() =>
                    onUpdateEvent((prev) => ({
                      ...prev,
                      isLiveActive: !prev.isLiveActive,
                    }))
                  }
                  className={`min-h-[38px] pl-3 pr-1.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap inline-flex items-center gap-2 transition-all border ${
                    liveWhatsappAccess === 'edit'
                      ? 'cursor-pointer active:scale-[0.97]'
                      : 'cursor-not-allowed'
                  } ${
                    event.isLiveActive
                      ? 'bg-[#FF453A]/20 border-[#FF453A]/45 text-white'
                      : 'bg-white/[0.08] border-white/15 text-white/70'
                  }`}
                >
                  <span>{event.isLiveActive ? 'Visible' : 'Hidden'}</span>
                  <span
                    aria-hidden="true"
                    className={`w-[38px] h-[22px] rounded-full p-[2px] flex items-center transition-colors ${
                      event.isLiveActive ? 'bg-[#30D158]' : 'bg-white/20'
                    }`}
                  >
                    <span
                      className={`h-[18px] w-[18px] rounded-full bg-white shadow transition-transform ${
                        event.isLiveActive ? 'translate-x-[16px]' : 'translate-x-0'
                      }`}
                    />
                  </span>
                </button>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-[#FF6961]">
                  Facebook Live Link
                </span>
                <input
                  type="url"
                  value={event.facebookLiveUrl}
                  onChange={(e) =>
                    onUpdateEvent((prev) => ({
                      ...prev,
                      facebookLiveUrl: e.target.value,
                    }))
                  }
                  placeholder="https://www.facebook.com/yourpage/live"
                  className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm font-mono"
                />
              </label>
            </div>
          </div>
        </fieldset>
      )}

      {/* Tab 3 / Section reg_qr: Unique Reg Prefix (when section === 'reg_qr') + QR Share Link */}
      {(activeTab === 'share' || activeTab === 'reg_qr') &&
        scanQrAccess !== 'none' && (
          <div className="p-5 sm:p-6 space-y-6">
            {activeTab === 'reg_qr' && allowAdminIdentityEdit && (
              <div className="ios-glass-subcard rounded-[20px] p-5 space-y-3 border border-[#FF9F0A]/30 bg-[#FF9F0A]/[0.07]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-semibold text-white">
                      Unique Registration No. Starting Prefix (Yearly)
                    </h2>
                    <p className="text-xs text-white/65 mt-0.5">
                      Update this yearly prefix (e.g.{' '}
                      <span className="font-mono text-white">SU27</span> →{' '}
                      <span className="font-mono text-white">SU28</span>). Every new registration and auto-filled PDF gets this prefix.
                    </p>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-black/45 border border-[#FF9F0A]/40 font-mono text-xs font-bold text-[#FFD60A] tabular-nums">
                    Preview: {sanitizeRegPrefix(event.uniqueRegPrefix)}-4812
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    type="text"
                    maxLength={12}
                    disabled={scanQrAccess !== 'edit'}
                    value={event.uniqueRegPrefix ?? 'SU27'}
                    onChange={(e) => {
                      const raw = e.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9-]/g, '')
                        .slice(0, 12);
                      onUpdateEvent((prev) => ({
                        ...prev,
                        uniqueRegPrefix: raw,
                      }));
                    }}
                    onBlur={(e) =>
                      onUpdateEvent((prev) => ({
                        ...prev,
                        uniqueRegPrefix: sanitizeRegPrefix(e.target.value),
                      }))
                    }
                    placeholder="SU27"
                    className="ios-input flex-1 min-w-[140px] min-h-[44px] px-3.5 text-sm font-mono font-bold uppercase tracking-wider"
                  />
                  {scanQrAccess === 'edit' && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateEvent((prev) => ({
                          ...prev,
                          uniqueRegPrefix: incrementRegPrefixYear(
                            prev.uniqueRegPrefix
                          ),
                        }))
                      }
                      className="min-h-[44px] px-4 py-2 rounded-full bg-[#FF9F0A] hover:bg-[#FFB340] text-neutral-950 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors"
                    >
                      +1 Next Year ({incrementRegPrefixYear(event.uniqueRegPrefix)})
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="ios-glass-subcard rounded-[22px] p-5 sm:p-6 flex flex-col md:flex-row items-center gap-7">
              <div className="shrink-0">
                <QrCodeCanvas
                  value={shareUrl}
                  size={210}
                  label="Event Scan Link QR"
                  downloadFilename={`${event.id}-scan-qr.png`}
                />
              </div>

              <div className="flex-1 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-2 text-[#FFD60A] text-xs font-medium">
                    <QrCode className="h-4 w-4" />
                    <span>Participant Scan-to-Open Link</span>
                  </div>
                  {scanQrAccess === 'view' && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#FF9F0A]/15 border border-[#FF9F0A]/35 text-[10px] font-semibold text-[#FFD60A] inline-flex items-center gap-1">
                      <Lock className="h-3 w-3" />
                      <span>View Only</span>
                    </span>
                  )}
                </div>
                <h2 className="font-display text-xl font-bold text-white">
                  Print or display this QR at the venue entrance
                </h2>
                <p className="text-sm text-white/70 leading-relaxed max-w-xl">
                  When a participant scans this QR code, it opens the full-screen event poster home page with your customized switch labels, Live link, and WhatsApp Community link.
                </p>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                  <div className="flex-1 min-h-[44px] px-3.5 py-2.5 rounded-[14px] bg-white/[0.06] border border-white/15 font-mono text-xs text-white/80 truncate flex items-center">
                    {shareUrl}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyShareLink}
                    className="min-h-[44px] px-5 py-2.5 rounded-full bg-[#FF9F0A] hover:bg-[#FFB340] text-neutral-950 text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors cursor-pointer"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="h-4 w-4" />
                        <span>Link Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" />
                        <span>Copy Event Link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

      {/* Tab 4: Participant Roster */}
      {activeTab === 'participants' && participantsAccess !== 'none' && (
        <div className="p-6 space-y-6">
          {participantsAccess === 'view' && (
            <div className="px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200 flex items-center gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>
                View Only Mode — Search and inspect participant status &amp; proofs; edits and status actions are locked.
              </span>
            </div>
          )}

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, phone, or pass code..."
                className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-white/5 border border-white/15 text-sm text-white placeholder:text-neutral-500 focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-white/5 rounded-xl border border-white/10">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'processing', label: 'Processing' },
                    { id: 'verified', label: 'Verified' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setStatusFilter(item.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      statusFilter === item.id
                        ? 'bg-white/15 text-white'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {allowExcelExport && (
                <button
                  type="button"
                  onClick={() =>
                    exportParticipantsToExcel(participants, event, 'all')
                  }
                  disabled={participants.length === 0}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-xs font-bold text-neutral-950 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>Download Excel (.xlsx)</span>
                </button>
              )}
            </div>
          </div>

          {participantsAccess === 'edit' && onAddWalkIn && (
            <form
              onSubmit={handleWalkInSubmit}
              className="p-4 rounded-xl bg-white/5 border border-white/10 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
            >
              <label className="sm:col-span-4 block">
                <span className="text-xs text-neutral-400">Walk-in Name</span>
                <input
                  type="text"
                  required
                  value={walkInName}
                  onChange={(e) => setWalkInName(e.target.value)}
                  placeholder="Participant full name"
                  className="mt-1 w-full min-h-[40px] px-3 rounded-lg bg-neutral-900 border border-white/15 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </label>
              <label className="sm:col-span-3 block">
                <span className="text-xs text-neutral-400">Phone</span>
                <input
                  type="tel"
                  required
                  value={walkInPhone}
                  onChange={(e) => setWalkInPhone(e.target.value)}
                  placeholder="9876543210"
                  className="mt-1 w-full min-h-[40px] px-3 rounded-lg bg-neutral-900 border border-white/15 text-xs font-mono text-white focus:border-amber-400 focus:outline-none"
                />
              </label>
              <label className="sm:col-span-3 block">
                <span className="text-xs text-neutral-400">Pass Tier</span>
                <select
                  value={walkInTier}
                  onChange={(e) => setWalkInTier(e.target.value as PassTier)}
                  className="mt-1 w-full min-h-[40px] px-3 rounded-lg bg-neutral-900 border border-white/15 text-xs text-white focus:border-amber-400 focus:outline-none"
                >
                  <option value="General Entry">General Entry</option>
                  <option value="VIP Lounge">VIP Lounge</option>
                  <option value="Workshop Access">Workshop Access</option>
                </select>
              </label>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  className="w-full min-h-[40px] px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-neutral-950 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
                >
                  Add Pass
                </button>
              </div>
            </form>
          )}

          {filteredParticipants.length === 0 ? (
            <div className="py-10 text-center text-sm text-neutral-400 flex flex-col items-center gap-2">
              <Users className="h-6 w-6 opacity-50" />
              <span>No matching participants found.</span>
            </div>
          ) : (
            <div className="divide-y divide-white/10 border-t border-white/10">
              {filteredParticipants.map((p) => (
                <div
                  key={p.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-xs font-bold text-amber-300 tabular-nums">
                        {p.passCode}
                      </span>
                      <span className="text-sm font-semibold text-white truncate">
                        {p.fullName}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-400 mt-0.5 tabular-nums">
                      {p.division || p.tier}
                      {p.studentClass ? ` · ${p.studentClass}` : ''} · {p.phone}
                      {p.schoolName ? ` · ${p.schoolName}` : ''} ·{' '}
                      <span
                        className={
                          p.paymentStatus === 'processing'
                            ? 'text-amber-300 font-semibold'
                            : 'text-emerald-300'
                        }
                      >
                        {p.paymentMethod === 'Cash'
                          ? `Cash ₹${p.cashAmount || '0'}`
                          : p.paymentStatus === 'processing'
                          ? `Processing${
                              p.paymentUniqueCode ? ` (${p.paymentUniqueCode})` : ''
                            }`
                          : `${p.paymentChannel || 'Online'} · Successful`}
                      </span>
                      {' · '}
                      <span className="text-amber-200/90">
                        Submitted by {formatSubmittedByLabel(p, event)}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {participantsAccess === 'edit' ? (
                      editingStatusParticipantId === p.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={customStatusDraft}
                            onChange={(e) => setCustomStatusDraft(e.target.value)}
                            placeholder="Custom form status..."
                            className="min-h-[38px] w-40 px-2.5 rounded-lg bg-neutral-900 border border-amber-400 text-xs text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (customStatusDraft.trim()) {
                                onUpdateFormStatus(
                                  p.id,
                                  customStatusDraft.trim()
                                );
                              }
                              setEditingStatusParticipantId(null);
                            }}
                            className="min-h-[38px] px-2.5 rounded-lg bg-emerald-500 text-neutral-950 text-xs font-bold cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1">
                          <select
                            aria-label={`${
                              event.formStatusLabel || 'Form Status'
                            } for ${p.fullName}`}
                            value={
                              p.formStatus ||
                              (p.paymentStatus === 'processing'
                                ? event.defaultSubmittedFormStatus
                                : event.defaultConfirmedFormStatus)
                            }
                            onChange={(e) =>
                              onUpdateFormStatus(p.id, e.target.value)
                            }
                            className="min-h-[40px] px-2.5 rounded-xl bg-neutral-900 border border-white/15 text-xs font-medium text-white focus:border-amber-400 focus:outline-none"
                          >
                            {Array.from(
                              new Set([
                                ...event.formStatusPresets,
                                ...(p.formStatus ? [p.formStatus] : []),
                              ])
                            )
                              .filter(Boolean)
                              .map((statusOption) => (
                                <option key={statusOption} value={statusOption}>
                                  {statusOption}
                                </option>
                              ))}
                          </select>
                          <button
                            type="button"
                            aria-label={`Edit custom form status for ${p.fullName}`}
                            onClick={() => {
                              setEditingStatusParticipantId(p.id);
                              setCustomStatusDraft(
                                p.formStatus ||
                                  (p.paymentStatus === 'processing'
                                    ? event.defaultSubmittedFormStatus
                                    : event.defaultConfirmedFormStatus)
                              );
                            }}
                            className="min-h-[40px] px-2.5 rounded-xl bg-white/5 hover:bg-white/15 border border-white/15 text-neutral-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )
                    ) : (
                      <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-xs font-medium text-neutral-200">
                        {p.formStatus ||
                          (p.paymentStatus === 'processing'
                            ? event.defaultSubmittedFormStatus
                            : event.defaultConfirmedFormStatus)}
                      </span>
                    )}

                    {p.paymentProofUrl && (
                      <button
                        type="button"
                        onClick={() => setProofPreview(p)}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-medium text-white inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5 text-emerald-300" />
                        <span>Proof</span>
                      </button>
                    )}

                    {participantsAccess === 'edit' &&
                      p.paymentStatus === 'processing' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              openPaymentConfirmModal('confirm', p)
                            }
                            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Confirm Payment</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openPaymentConfirmModal('hold', p)}
                            className="min-h-[40px] px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                          >
                            <AlertTriangle className="h-3.5 w-3.5" />
                            <span>Hold</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openPaymentConfirmModal('reject', p)}
                            className="min-h-[40px] px-3 py-2 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/50 text-rose-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Reject</span>
                          </button>
                        </>
                      )}

                    {participantsAccess === 'edit' && onDeleteParticipant && (
                      <button
                        type="button"
                        aria-label={`Delete ${p.fullName}`}
                        onClick={() => {
                          setDeleteTarget(p);
                          setDeleteUsernameInput('');
                          setDeleteError('');
                        }}
                        className="min-h-[40px] px-3 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/45 text-xs font-semibold text-rose-200 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Portaled Modals for Proof / Confirm / Delete inside Settings -> Participants */}
      {typeof document !== 'undefined' &&
        createPortal(
          <>
            {proofPreview?.paymentProofUrl && (
              <div
                className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
                onClick={() => setProofPreview(null)}
              >
                <div
                  className="ios-modal-sheet ios-sheet-pop w-full max-w-lg rounded-[28px] p-5 space-y-4"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
                    <div>
                      <p className="text-xs font-mono text-amber-300">
                        {proofPreview.passCode}
                      </p>
                      <h3 className="text-base font-bold text-white mt-0.5">
                        {proofPreview.fullName}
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

                  <div className="rounded-xl bg-black border border-white/10 overflow-hidden flex items-center justify-center max-h-[60vh]">
                    <img
                      src={proofPreview.paymentProofUrl}
                      alt={`Payment proof for ${proofPreview.fullName}`}
                      className="max-h-[60vh] w-auto object-contain"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setProofPreview(null)}
                      className="min-h-[42px] px-4 py-2 rounded-xl border border-white/15 hover:bg-white/10 text-xs font-medium text-neutral-200 cursor-pointer"
                    >
                      Close
                    </button>
                    {participantsAccess === 'edit' &&
                      proofPreview.paymentStatus === 'processing' && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              const target = proofPreview;
                              setProofPreview(null);
                              openPaymentConfirmModal('reject', target);
                            }}
                            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/50 text-rose-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <XCircle className="h-4 w-4" />
                            <span>Reject</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const target = proofPreview;
                              setProofPreview(null);
                              openPaymentConfirmModal('hold', target);
                            }}
                            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <AlertTriangle className="h-4 w-4" />
                            <span>Hold</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const target = proofPreview;
                              setProofPreview(null);
                              openPaymentConfirmModal('confirm', target);
                            }}
                            className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            <span>Confirm Payment</span>
                          </button>
                        </>
                      )}
                  </div>
                </div>
              </div>
            )}

            {pendingPaymentAction && participantsAccess === 'edit' && (
              <div
                className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
                onClick={() => setPendingPaymentAction(null)}
              >
                <form
                  onSubmit={handleExecutePaymentAction}
                  onClick={(e) => e.stopPropagation()}
                  className={`ios-modal-sheet ios-sheet-pop w-full max-w-md rounded-[28px] p-6 space-y-4 ${
                    pendingPaymentAction.type === 'confirm'
                      ? 'border-[#30D158]/40'
                      : pendingPaymentAction.type === 'hold'
                      ? 'border-[#FF9F0A]/40'
                      : 'border-[#FF453A]/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
                    <div>
                      <p className="text-xs font-mono text-amber-300">
                        {pendingPaymentAction.participant.passCode}
                      </p>
                      <h3 className="text-base font-bold text-white mt-0.5 flex items-center gap-2">
                        {pendingPaymentAction.type === 'confirm' ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        ) : pendingPaymentAction.type === 'hold' ? (
                          <AlertTriangle className="h-4 w-4 text-amber-400" />
                        ) : (
                          <XCircle className="h-4 w-4 text-rose-400" />
                        )}
                        <span>
                          {pendingPaymentAction.type === 'confirm'
                            ? 'Confirm Payment'
                            : pendingPaymentAction.type === 'hold'
                            ? 'Put Payment On Hold'
                            : 'Reject Payment'}
                        </span>
                      </h3>
                    </div>
                    <button
                      type="button"
                      aria-label="Close payment action confirmation"
                      onClick={() => setPendingPaymentAction(null)}
                      className="min-h-[36px] min-w-[36px] rounded-lg bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 space-y-1.5">
                    <p className="text-sm font-semibold text-white">
                      {pendingPaymentAction.participant.nameEnglish ||
                        pendingPaymentAction.participant.fullName}
                    </p>
                    <p className="text-xs text-neutral-300 leading-relaxed">
                      {pendingPaymentAction.type === 'confirm' &&
                        'Are you sure you want to confirm this payment? Status will change from Processing (Red) to Verified (Green).'}
                      {pendingPaymentAction.type === 'hold' &&
                        'Are you sure you want to put this payment On Hold? It will remain in Hold / Correction until resolved.'}
                      {pendingPaymentAction.type === 'reject' &&
                        'Are you sure you want to reject this payment? It will move to Rejected.'}
                    </p>
                  </div>

                  <label className="block">
                    <span className="text-xs font-medium text-neutral-300">
                      {pendingPaymentAction.type === 'confirm'
                        ? 'Verification Note (Optional)'
                        : pendingPaymentAction.type === 'hold'
                        ? 'Hold Reason / Note (Optional)'
                        : 'Rejection Reason / Note (Optional)'}
                    </span>
                    <input
                      type="text"
                      value={paymentActionNote}
                      onChange={(e) => setPaymentActionNote(e.target.value)}
                      placeholder="Optional note..."
                      className="mt-1.5 w-full min-h-[42px] px-3.5 rounded-xl bg-white/5 border border-white/15 text-xs text-white placeholder:text-neutral-500 focus:border-amber-400 focus:outline-none"
                    />
                  </label>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setPendingPaymentAction(null)}
                      className="min-h-[42px] px-4 py-2 rounded-xl border border-white/15 hover:bg-white/10 text-xs font-medium text-neutral-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                        pendingPaymentAction.type === 'confirm'
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-neutral-950'
                          : pendingPaymentAction.type === 'hold'
                          ? 'bg-amber-500 hover:bg-amber-400 text-neutral-950'
                          : 'bg-rose-600 hover:bg-rose-500 text-white'
                      }`}
                    >
                      <span>Yes, Confirm</span>
                    </button>
                  </div>
                </form>
              </div>
            )}

            {deleteTarget && onDeleteParticipant && (
              <div
                className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
                onClick={() => setDeleteTarget(null)}
              >
                <form
                  onSubmit={handleConfirmDeleteParticipant}
                  onClick={(e) => e.stopPropagation()}
                  className="ios-modal-sheet ios-sheet-pop w-full max-w-md rounded-[28px] border-[#FF453A]/40 p-6 space-y-4"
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
                      This permanently deletes the registration form. Type Admin Username (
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
                      className="mt-1.5 w-full min-h-[44px] px-3.5 rounded-xl bg-white/5 border border-white/15 text-sm font-mono text-white placeholder:text-neutral-500 focus:border-rose-400 focus:outline-none"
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
                      className="min-h-[42px] px-4 py-2 rounded-xl border border-white/15 hover:bg-white/10 text-xs font-medium text-neutral-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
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
        )}
    </>
  );
};
