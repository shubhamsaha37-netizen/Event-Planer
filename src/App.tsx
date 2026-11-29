import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Home,
  KeyRound,
  Lock,
  ShieldCheck,
  Ticket,
  User,
} from 'lucide-react';
import {
  auth,
  isBootstrappedAdminUser,
  isOfflineOrUnavailableError,
} from './firebase';
import type { CloudSyncStatus } from './components/CloudSyncBadge';
import { LiveStreamButton } from './components/LiveStreamButton';
import { OrganizerConsole } from './components/OrganizerConsole';
import { ParticipantEntryView } from './components/ParticipantEntryView';
import { ParticipantPortal } from './components/ParticipantPortal';
import { PosterBackdrop } from './components/PosterBackdrop';
import { RegistrationSubmission } from './components/RegistrationForm';
import { RoleUserConsole } from './components/RoleUserConsole';
import { SupportMenu } from './components/SupportMenu';
import {
  showToast,
  ToastNotificationViewport,
} from './components/ToastNotification';
import {
  checkOperatorCloudStatus,
  deleteRegistrationDoc,
  extractPublicSectionFingerprints,
  extractStablePrivateEventFingerprint,
  extractStableRegistrationFingerprint,
  PUBLIC_EVENT_SECTION_KEYS,
  type PublicEventSectionKey,
  sanitizeFirestoreId,
  subscribeMyOperatorRequest,
  subscribeMyOperatorStatus,
  subscribePrivateEventState,
  subscribePublicEventConfig,
  subscribeRegistrations,
  subscribeStageAwards,
  subscribeStageConfig,
  subscribeStageLineup,
  subscribeStageScores,
  syncStageStateToFirestore,
  upsertPrivateEventState,
  upsertPublicEventConfig,
  upsertRegistrationDoc,
} from './services/firestoreSync';
import {
  calculateSubjectFeeBreakdown,
  DEFAULT_EVENT_CONFIG,
  DEFAULT_EXTRA_SUBJECT_ABOVE_6_FEE,
  DEFAULT_HOME_TEXT_STYLES,
  DEFAULT_PAIRED_SLAB_TIERS,
  DEFAULT_STAGE_STATE,
  deriveCategoryAccessFromLegacy,
  deriveLegacyPermissionsFromCategoryAccess,
  generateRandomUniquePassCode,
  getDivisionForClass,
  HOME_TEXT_SIZE_CLASSES,
  INITIAL_PARTICIPANTS,
  isValidIndianMobile10,
  normalizeIndianMobile10,
  POSTER_PRESETS,
  ROLE_CATEGORY_PRESETS,
  ROLE_PRESETS,
  sanitizeRegPrefix,
} from './data/eventDefaults';
import { getUiText } from './data/uiTextCatalog';
import {
  AccountLedgerEntry,
  CashHandoverRecord,
  EntryRole,
  EventConfig,
  OnlineSettlementRecord,
  ParticipantRecord,
  PassTier,
  RolePermission,
  StaffRolePreset,
  StageState,
  TeamUser,
  UserRole,
} from './types/event';

const STORAGE_KEY_EVENT = 'pulsegate_event_v1';
const STORAGE_KEY_PARTICIPANTS = 'pulsegate_participants_v1';

function generatePassCode(
  prefix?: string,
  existingCodes?: Iterable<string>
): string {
  return generateRandomUniquePassCode(prefix, existingCodes);
}

interface ServerStaffUserShape {
  id: string;
  username: string;
  fullName?: string;
  role?: string;
  roleLabel?: string;
  permissions?: string[];
  categoryAccess?: Record<string, string>;
  active?: boolean;
}

function normalizeTeamUserFromServer(
  srv: ServerStaffUserShape,
  localMatch?: TeamUser
): TeamUser {
  const rawRole = srv.role || localMatch?.role || 'front_office';
  const presetKey: StaffRolePreset =
    rawRole in ROLE_PRESETS ? (rawRole as StaffRolePreset) : 'front_office';
  const categoryAccess =
    srv.categoryAccess && typeof srv.categoryAccess === 'object'
      ? (srv.categoryAccess as TeamUser['categoryAccess'])
      : localMatch?.categoryAccess || { ...ROLE_CATEGORY_PRESETS[presetKey] };
  const permissions: RolePermission[] = categoryAccess
    ? deriveLegacyPermissionsFromCategoryAccess(categoryAccess)
    : localMatch?.permissions || [...ROLE_PRESETS[presetKey].permissions];

  return {
    id: srv.id || localMatch?.id || `staff-${srv.username}`,
    username: srv.username.trim().toLowerCase(),
    fullName:
      srv.fullName?.trim() ||
      localMatch?.fullName ||
      srv.roleLabel?.trim() ||
      ROLE_PRESETS[presetKey].label,
    role: presetKey,
    roleLabel:
      srv.roleLabel?.trim() ||
      localMatch?.roleLabel ||
      ROLE_PRESETS[presetKey].label,
    permissions,
    categoryAccess,
    pinConfigured: localMatch?.pinConfigured ?? true,
    active: srv.active !== false,
    createdAt: localMatch?.createdAt || Date.now(),
  };
}

function deduplicateTeamUsers(users: TeamUser[]): TeamUser[] {
  const result: TeamUser[] = [];
  const seenUsernames = new Set<string>();
  const seenIds = new Set<string>();

  for (const u of users) {
    const uname = (u.username || '').trim().toLowerCase();
    if (!uname || seenUsernames.has(uname)) continue;
    seenUsernames.add(uname);

    let nextId = (u.id || '').trim() || `staff-${uname}`;
    if (seenIds.has(nextId)) {
      const base = `staff-${uname}`;
      nextId = base;
      let counter = 2;
      while (seenIds.has(nextId)) {
        nextId = `${base}-${counter}`;
        counter += 1;
      }
    }
    seenIds.add(nextId);

    result.push({
      ...u,
      id: nextId,
      username: uname,
    });
  }

  return result;
}

function mergeServerStaffUsers(
  prevUsers: TeamUser[],
  serverUsers: ServerStaffUserShape[]
): TeamUser[] {
  const byUsername = new Map<string, TeamUser>();
  for (const u of prevUsers) {
    byUsername.set(u.username.trim().toLowerCase(), u);
  }
  const merged: TeamUser[] = [];
  const seen = new Set<string>();
  for (const srv of serverUsers) {
    const uname = (srv.username || '').trim().toLowerCase();
    if (!uname || seen.has(uname)) continue;
    seen.add(uname);
    merged.push(normalizeTeamUserFromServer(srv, byUsername.get(uname)));
  }
  for (const u of prevUsers) {
    const uname = u.username.trim().toLowerCase();
    if (!uname || seen.has(uname)) continue;
    seen.add(uname);
    merged.push(u);
  }
  return deduplicateTeamUsers(merged);
}

function normalizeStoredEvent(raw: Partial<EventConfig>): EventConfig {
  const merged: EventConfig = {
    ...DEFAULT_EVENT_CONFIG,
    ...raw,
    uniqueRegPrefix: sanitizeRegPrefix(raw.uniqueRegPrefix),
  };
  delete merged.organizerPin;

  if (
    merged.posterPresetId === 'amphitheater-dusk' ||
    merged.posterLandscapeUrl?.includes('event_poster_alt')
  ) {
    merged.posterPresetId = 'amphitheater-dusk';
    merged.posterLandscapeUrl = POSTER_PRESETS[1].landscape;
    merged.posterPortraitUrl = POSTER_PRESETS[1].portrait;
  } else {
    merged.posterPresetId = 'summit-amber';
    merged.posterLandscapeUrl = POSTER_PRESETS[0].landscape;
    merged.posterPortraitUrl = POSTER_PRESETS[0].portrait;
  }

  if (merged.customPosterUrl?.startsWith('/src/assets/')) {
    merged.customPosterUrl = '';
  }

  if (
    merged.backdropMode !== 'poster' &&
    merged.backdropMode !== 'gradient' &&
    merged.backdropMode !== 'solid'
  ) {
    merged.backdropMode = 'poster';
  }

  if (!Array.isArray(merged.teamUsers) || merged.teamUsers.length === 0) {
    merged.teamUsers = DEFAULT_EVENT_CONFIG.teamUsers;
  } else {
    merged.teamUsers = deduplicateTeamUsers(
      merged.teamUsers.map((u) => {
        const rawRole = u.role as string;
        const presetKey: StaffRolePreset =
          rawRole && rawRole in ROLE_PRESETS
            ? (rawRole as StaffRolePreset)
            : 'front_office';
        let perms: RolePermission[] = (
          Array.isArray(u.permissions) && u.permissions.length > 0
            ? u.permissions
            : ROLE_PRESETS[presetKey].permissions
        ).filter((p): p is RolePermission => (p as string) !== 'gate_checkin');
        if (
          presetKey === 'event_manager' &&
          !perms.includes('program_schedule') &&
          perms.includes('event_settings')
        ) {
          perms = ['program_schedule', ...perms];
        }
        if (
          presetKey === 'event_manager' &&
          !perms.includes('form_scrutiny')
        ) {
          perms = ['form_scrutiny', ...perms];
        }
        if (perms.length === 0) {
          perms = ['view_forms'];
        }
        const categoryAccess =
          u.categoryAccess && typeof u.categoryAccess === 'object'
            ? u.categoryAccess
            : deriveCategoryAccessFromLegacy(perms, presetKey);
        const syncedPerms =
          u.categoryAccess && typeof u.categoryAccess === 'object'
            ? deriveLegacyPermissionsFromCategoryAccess(categoryAccess)
            : perms;
        return {
          ...u,
          role: presetKey,
          roleLabel: u.roleLabel || ROLE_PRESETS[presetKey].label,
          permissions: syncedPerms.length > 0 ? syncedPerms : perms,
          categoryAccess,
        };
      })
    );
  }

  merged.homeTextStyles = {
    ...DEFAULT_HOME_TEXT_STYLES,
    ...(raw.homeTextStyles || {}),
  };
  if (!merged.organizerDeskName?.trim()) {
    merged.organizerDeskName = DEFAULT_EVENT_CONFIG.organizerDeskName;
  }
  if (
    !merged.whatsappButtonLabel?.trim() ||
    merged.whatsappButtonLabel.trim() === 'WhatsApp Support'
  ) {
    merged.whatsappButtonLabel = DEFAULT_EVENT_CONFIG.whatsappButtonLabel;
  }
  merged.whatsappCommunityUrl = (merged.whatsappCommunityUrl || '').trim();
  if (
    !merged.whatsappTeamName?.trim() ||
    merged.whatsappTeamName.trim() === 'Event Helpdesk Team'
  ) {
    merged.whatsappTeamName = DEFAULT_EVENT_CONFIG.whatsappTeamName;
  }

  if (typeof merged.upiEnabled !== 'boolean') merged.upiEnabled = true;
  if (
    merged.activeOnlinePaymentMode !== 'qr' &&
    merged.activeOnlinePaymentMode !== 'gateway' &&
    merged.activeOnlinePaymentMode !== 'upi_redirect'
  ) {
    merged.activeOnlinePaymentMode = DEFAULT_EVENT_CONFIG.activeOnlinePaymentMode;
  }
  if (!Array.isArray(merged.subjectOptions) || merged.subjectOptions.length === 0) {
    merged.subjectOptions = DEFAULT_EVENT_CONFIG.subjectOptions;
  }
  if (
    typeof merged.maxSelectableSubjects !== 'number' ||
    merged.maxSelectableSubjects < 0
  ) {
    merged.maxSelectableSubjects = 0;
  }
  if ((raw.pricingSchemaVersion ?? 1) < 2) {
    merged.subjectPricingMode = 'paired_slab';
    merged.pricingSchemaVersion = 2;
  } else if (
    merged.subjectPricingMode !== 'paired_slab' &&
    merged.subjectPricingMode !== 'per_subject' &&
    merged.subjectPricingMode !== 'count_tier'
  ) {
    merged.subjectPricingMode = 'paired_slab';
  }
  merged.pairedSlabTiers = {
    ...DEFAULT_PAIRED_SLAB_TIERS,
    ...(raw.pairedSlabTiers || {}),
  };
  if (
    typeof merged.extraSubjectAbove6Fee !== 'number' ||
    merged.extraSubjectAbove6Fee < 0
  ) {
    merged.extraSubjectAbove6Fee = DEFAULT_EXTRA_SUBJECT_ABOVE_6_FEE;
  }
  merged.subjectFees = {
    ...(DEFAULT_EVENT_CONFIG.subjectFees || {}),
    ...(raw.subjectFees || {}),
  };
  merged.subjectCountTiers = {
    ...(DEFAULT_EVENT_CONFIG.subjectCountTiers || {}),
    ...(raw.subjectCountTiers || {}),
  };
  if (typeof merged.allSubjectsUseSum !== 'boolean') {
    merged.allSubjectsUseSum = true;
  }
  if (!Array.isArray(raw.specialSubjectOptions)) {
    merged.specialSubjectOptions = DEFAULT_EVENT_CONFIG.specialSubjectOptions;
  }
  if (
    typeof merged.maxSelectableSpecialSubjects !== 'number' ||
    merged.maxSelectableSpecialSubjects < 0
  ) {
    merged.maxSelectableSpecialSubjects = 0;
  }
  if (
    merged.specialSubjectPricingMode !== 'per_subject' &&
    merged.specialSubjectPricingMode !== 'paired_slab' &&
    merged.specialSubjectPricingMode !== 'count_tier'
  ) {
    merged.specialSubjectPricingMode = 'per_subject';
  }
  merged.specialPairedSlabTiers = {
    ...DEFAULT_PAIRED_SLAB_TIERS,
    ...(raw.specialPairedSlabTiers || {}),
  };
  if (
    typeof merged.specialExtraSubjectAbove6Fee !== 'number' ||
    merged.specialExtraSubjectAbove6Fee < 0
  ) {
    merged.specialExtraSubjectAbove6Fee = DEFAULT_EXTRA_SUBJECT_ABOVE_6_FEE;
  }
  merged.specialSubjectFees = {
    ...(DEFAULT_EVENT_CONFIG.specialSubjectFees || {}),
    ...(raw.specialSubjectFees || {}),
  };
  merged.specialSubjectCountTiers = {
    ...(DEFAULT_EVENT_CONFIG.specialSubjectCountTiers || {}),
    ...(raw.specialSubjectCountTiers || {}),
  };
  if (typeof merged.specialAllSubjectsUseSum !== 'boolean') {
    merged.specialAllSubjectsUseSum = true;
  }
  merged.uiTexts =
    raw.uiTexts && typeof raw.uiTexts === 'object' ? { ...raw.uiTexts } : {};
  if (
    typeof merged.baseRegistrationFee !== 'number' ||
    merged.baseRegistrationFee < 0
  ) {
    merged.baseRegistrationFee = 0;
  }
  if (typeof merged.onlineProcessingFeeEnabled !== 'boolean') {
    merged.onlineProcessingFeeEnabled = false;
  }
  if (
    merged.onlineProcessingFeeMode !== 'flat' &&
    merged.onlineProcessingFeeMode !== 'percent'
  ) {
    merged.onlineProcessingFeeMode = 'flat';
  }
  if (
    typeof merged.onlineProcessingFeeValue !== 'number' ||
    merged.onlineProcessingFeeValue < 0
  ) {
    merged.onlineProcessingFeeValue = 0;
  }
  if (!merged.onlineProcessingFeeLabel?.trim()) {
    merged.onlineProcessingFeeLabel = 'Processing & Handling Fee';
  }
  if (typeof merged.cashUseCalculatedFee !== 'boolean') {
    merged.cashUseCalculatedFee = true;
  }
  if (merged.razorpayMode !== 'test' && merged.razorpayMode !== 'live') {
    merged.razorpayMode =
      merged.razorpayKeyId?.trim().toLowerCase().startsWith('rzp_live_')
        ? 'live'
        : 'test';
  }
  if (!merged.razorpayTestKeyId && merged.razorpayKeyId?.trim().toLowerCase().startsWith('rzp_test_')) {
    merged.razorpayTestKeyId = merged.razorpayKeyId.trim();
  }
  if (!merged.razorpayLiveKeyId && merged.razorpayKeyId?.trim().toLowerCase().startsWith('rzp_live_')) {
    merged.razorpayLiveKeyId = merged.razorpayKeyId.trim();
  }
  if (typeof merged.autoConfirmRazorpay !== 'boolean') {
    merged.autoConfirmRazorpay = true;
  }
  if (typeof merged.autoVerifyRazorpay !== 'boolean') {
    merged.autoVerifyRazorpay = true;
  }
  if (!merged.razorpayThemeColor?.trim()) {
    merged.razorpayThemeColor = DEFAULT_EVENT_CONFIG.razorpayThemeColor;
  }
  if (typeof merged.requireUtr !== 'boolean') merged.requireUtr = false;
  if (typeof merged.cashEnabled !== 'boolean') merged.cashEnabled = true;
  if (typeof merged.allowCustomCashAmount !== 'boolean') {
    merged.allowCustomCashAmount = false;
  }
  if (!merged.formStatusLabel?.trim()) {
    merged.formStatusLabel = DEFAULT_EVENT_CONFIG.formStatusLabel;
  }
  if (!Array.isArray(merged.formStatusPresets) || merged.formStatusPresets.length === 0) {
    merged.formStatusPresets = DEFAULT_EVENT_CONFIG.formStatusPresets;
  }
  if (!merged.defaultSubmittedFormStatus?.trim()) {
    merged.defaultSubmittedFormStatus = DEFAULT_EVENT_CONFIG.defaultSubmittedFormStatus;
  }
  if (!merged.defaultConfirmedFormStatus?.trim()) {
    merged.defaultConfirmedFormStatus = DEFAULT_EVENT_CONFIG.defaultConfirmedFormStatus;
  }
  merged.cashHandovers = Array.isArray(raw.cashHandovers)
    ? raw.cashHandovers.filter(
        (h) =>
          h &&
          typeof h.id === 'string' &&
          typeof h.collectorKey === 'string' &&
          Number.isFinite(Number(h.amount)) &&
          Number(h.amount) > 0
      )
    : [];
  merged.onlineSettlements = Array.isArray(raw.onlineSettlements)
    ? raw.onlineSettlements.filter(
        (s) =>
          s &&
          typeof s.id === 'string' &&
          Number.isFinite(Number(s.amount)) &&
          Number(s.amount) > 0
      )
    : [];
  merged.accountLedgerEntries = Array.isArray(raw.accountLedgerEntries)
    ? raw.accountLedgerEntries.filter(
        (e) =>
          e &&
          typeof e.id === 'string' &&
          (e.kind === 'income' || e.kind === 'expense') &&
          typeof e.title === 'string' &&
          Number.isFinite(Number(e.amount)) &&
          Number(e.amount) > 0
      )
    : [];

  return merged;
}

function normalizeStoredParticipants(
  rawList: Partial<ParticipantRecord>[]
): ParticipantRecord[] {
  // Sort oldest-first to backfill continuous serial numbers cleanly if missing
  const sorted = [...rawList].sort(
    (a, b) => (a.registeredAt || 0) - (b.registeredAt || 0)
  );
  let nextSl = 1;
  const seenCodes = new Set<string>(
    sorted.map((i) => (i.passCode || '').trim().toUpperCase()).filter(Boolean)
  );
  const normalized = sorted.map((item) => {
    const serialNo =
      typeof item.serialNo === 'number' && item.serialNo > 0
        ? item.serialNo
        : nextSl;
    nextSl = Math.max(nextSl, serialNo + 1);
    const resolvedPassCode = item.passCode
      ? item.passCode.replace(/^KC/i, 'SU')
      : generatePassCode(undefined, seenCodes);
    seenCodes.add(resolvedPassCode.toUpperCase());
    return {
      id: item.id || `part-${Date.now()}-${serialNo}`,
      serialNo,
      passCode: resolvedPassCode,
      fullName: item.fullName || item.nameEnglish || 'Participant',
      nameBengali: item.nameBengali,
      nameEnglish: item.nameEnglish,
      fatherName: item.fatherName,
      dob: item.dob,
      studentClass: item.studentClass,
      schoolName: item.schoolName,
      address: item.address,
      phone: item.phone || '',
      email: item.email || '',
      division: item.division,
      subjects: Array.isArray(item.subjects) ? item.subjects : undefined,
      specialSubjects: Array.isArray(item.specialSubjects)
        ? item.specialSubjects
        : undefined,
      applicantSignature: item.applicantSignature,
      tier: item.tier || 'General Entry',
      paymentMethod: item.paymentMethod === 'Cash' ? 'Cash' : 'Online',
      paymentStatus:
        item.paymentStatus === 'processing' ? 'processing' : 'confirmed',
      paymentUniqueCode: item.paymentUniqueCode,
      paymentChannel: item.paymentChannel,
      paymentRef: item.paymentRef,
      paymentProofUrl: item.paymentProofUrl,
      paidAmount: item.paidAmount,
      razorpayOrderId: item.razorpayOrderId,
      razorpayPaymentId: item.razorpayPaymentId,
      razorpaySignatureVerified: item.razorpaySignatureVerified,
      cashAmount: item.cashAmount,
      collectedBy: item.collectedBy,
      registeredByRole: item.registeredByRole,
      submittedByName: item.submittedByName,
      formStatus:
        item.formStatus ||
        (item.paymentStatus === 'processing'
          ? DEFAULT_EVENT_CONFIG.defaultSubmittedFormStatus
          : DEFAULT_EVENT_CONFIG.defaultConfirmedFormStatus),
      scrutinyNote: item.scrutinyNote,
      registeredAt: item.registeredAt || Date.now(),
    } as ParticipantRecord;
  });
  return normalized.sort((a, b) => b.serialNo - a.serialNo);
}

export default function App() {
  const [event, setEvent] = useState<EventConfig>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_EVENT);
      if (raw) {
        return normalizeStoredEvent(JSON.parse(raw) as Partial<EventConfig>);
      }
    } catch {
      // Fallback to default config
    }
    return DEFAULT_EVENT_CONFIG;
  });

  const [participants, setParticipants] = useState<ParticipantRecord[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_PARTICIPANTS);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ParticipantRecord>[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return normalizeStoredParticipants(parsed);
        }
      }
    } catch {
      // Fallback to seeded participants
    }
    return normalizeStoredParticipants(INITIAL_PARTICIPANTS);
  });

  const [selectedRole, setSelectedRole] = useState<EntryRole>(() => {
    if (typeof window !== 'undefined') {
      const param = new URLSearchParams(window.location.search).get('role');
      if (param === 'organizer') return 'organizer';
    }
    return 'participate';
  });

  const [activeView, setActiveView] = useState<
    | 'home'
    | 'participant-entry'
    | 'participant'
    | 'organizer-login'
    | 'organizer'
    | 'role-console'
  >('home');
  const [activeParticipantId, setActiveParticipantId] = useState<string | null>(
    null
  );

  // Organizer & Role login state (session tokens kept in memory only — never localStorage)
  const [usernameInput, setUsernameInput] = useState('');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmPasscodeInput, setConfirmPasscodeInput] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [organizerUnlocked, setOrganizerUnlocked] = useState(false);
  const [loggedInUsername, setLoggedInUsername] = useState('');
  const [loggedInRole, setLoggedInRole] = useState<UserRole | null>(null);
  const [loggedInStaffId, setLoggedInStaffId] = useState<string | null>(null);
  const [adminSessionToken, setAdminSessionToken] = useState<string | null>(
    null
  );
  const [staffSessionToken, setStaffSessionToken] = useState<string | null>(
    null
  );
  const lastSyncedLedgerJsonRef = useRef<string | null>(null);
  const pendingLedgerSyncRef = useRef<boolean>(false);
  const [stageState, setStageState] = useState<StageState>(DEFAULT_STAGE_STATE);
  const [stageServerNow, setStageServerNow] = useState<number>(() => Date.now());
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>({
    authReady: false,
    user: null,
    isAdmin: false,
    isOperator: false,
    requestStatus: 'none',
    checking: false,
  });

  // Cloud Firestore loop-prevention & diff-tracking refs
  const cloudPublicDocExistsRef = useRef<boolean | null>(null);
  const cloudPublicSectionsExistsRef = useRef<Record<PublicEventSectionKey, boolean>>({
    config: false,
    display: false,
    payment: false,
    pricing: false,
  });
  const lastCloudPublicSectionFpsRef = useRef<Record<PublicEventSectionKey, string> | null>(null);
  const [publicCloudReady, setPublicCloudReady] = useState(false);
  const cloudPrivateDocExistsRef = useRef<boolean | null>(null);
  const lastCloudPrivateFpRef = useRef<string | null>(null);
  const cloudRegFpMapRef = useRef<Map<string, string>>(new Map());
  const cloudRegIdsRef = useRef<Set<string>>(new Set());
  const cloudRegInitialLoadedRef = useRef<boolean>(false);
  const cloudStageConfigExistsRef = useRef<boolean | null>(null);
  const cloudStageLineupLoadedRef = useRef<boolean>(false);
  const cloudStageScoresLoadedRef = useRef<boolean>(false);
  const cloudStageAwardsLoadedRef = useRef<boolean>(false);
  const cloudStageLineupIdsRef = useRef<Set<string>>(new Set());
  const cloudStageScoreMapRef = useRef<
    Map<string, StageState['scores'][number]>
  >(new Map());
  const cloudStageAwardIdsRef = useRef<Set<string>>(new Set());
  const lastCloudStageFpRef = useRef<string | null>(null);
  const lastAdminServerStageFpRef = useRef<string | null>(null);
  const cloudStatusRef = useRef<CloudSyncStatus>(cloudStatus);
  cloudStatusRef.current = cloudStatus;
  const latestEventRef = useRef<EventConfig>(event);
  const latestParticipantsRef = useRef<ParticipantRecord[]>(participants);
  const latestStageStateRef = useRef<StageState>(stageState);
  latestEventRef.current = event;
  latestParticipantsRef.current = participants;
  latestStageStateRef.current = stageState;
  const [serverAuthMeta, setServerAuthMeta] = useState<{
    envPasscodeActive: boolean;
    adminPasscodeClaimed: boolean;
    masterKeyConfigured: boolean;
  }>({
    envPasscodeActive: false,
    adminPasscodeClaimed: true,
    masterKeyConfigured: false,
  });
  const [useMasterKeyRecovery, setUseMasterKeyRecovery] = useState(false);
  const [masterKeyInput, setMasterKeyInput] = useState('');
  const [recoveryNewPasscodeInput, setRecoveryNewPasscodeInput] = useState('');
  const [recoveryConfirmPasscodeInput, setRecoveryConfirmPasscodeInput] =
    useState('');
  const [loginGuardByUser, setLoginGuardByUser] = useState<
    Record<
      string,
      {
        cooldownUntil: number;
        locked: boolean;
        isAdmin: boolean;
        failedAttempts: number;
        attemptsRemaining: number;
        maxAttempts: number;
      }
    >
  >({});
  const [loginClockMs, setLoginClockMs] = useState<number>(() => Date.now());

  const hasActiveLoginCooldown = useMemo(() => {
    return Object.values(loginGuardByUser).some(
      (g) => !g.locked && g.cooldownUntil > loginClockMs
    );
  }, [loginGuardByUser, loginClockMs]);

  useEffect(() => {
    if (!hasActiveLoginCooldown) return;
    const timer = window.setInterval(() => {
      setLoginClockMs(Date.now());
    }, 500);
    return () => window.clearInterval(timer);
  }, [hasActiveLoginCooldown]);

  const activeLoginUserKey = usernameInput.trim().toLowerCase();
  const activeLoginGuard = activeLoginUserKey
    ? loginGuardByUser[activeLoginUserKey] || null
    : null;
  const activeLoginCooldownSeconds =
    activeLoginGuard && !activeLoginGuard.locked
      ? Math.max(0, Math.ceil((activeLoginGuard.cooldownUntil - loginClockMs) / 1000))
      : 0;

  const refreshPublicServerState = async () => {
    try {
      const [cfgRes, polRes] = await Promise.all([
        fetch('/api/razorpay/public-config', { cache: 'no-store' }),
        fetch('/api/public-policy', { cache: 'no-store' }),
      ]);
      if (cfgRes.ok) {
        const cfg = (await cfgRes.json()) as {
          envPasscodeActive?: boolean;
          adminPasscodeClaimed?: boolean;
          masterKeyConfigured?: boolean;
        };
        setServerAuthMeta({
          envPasscodeActive: Boolean(cfg.envPasscodeActive),
          adminPasscodeClaimed: Boolean(cfg.adminPasscodeClaimed),
          masterKeyConfigured: Boolean(cfg.masterKeyConfigured),
        });
      }
      if (polRes.ok && cloudPublicDocExistsRef.current !== true) {
        const pol = (await polRes.json()) as Partial<EventConfig>;
        setEvent((prev) => ({
          ...prev,
          organizerUsername:
            typeof pol.organizerUsername === 'string' &&
            pol.organizerUsername.trim()
              ? pol.organizerUsername.trim()
              : prev.organizerUsername,
          organizerDeskName:
            typeof pol.organizerDeskName === 'string' &&
            pol.organizerDeskName.trim()
              ? pol.organizerDeskName.trim()
              : prev.organizerDeskName,
          registrationOpen:
            typeof pol.registrationOpen === 'boolean'
              ? pol.registrationOpen
              : prev.registrationOpen,
          uniqueRegPrefix: pol.uniqueRegPrefix
            ? sanitizeRegPrefix(pol.uniqueRegPrefix)
            : prev.uniqueRegPrefix,
          upiEnabled:
            typeof pol.upiEnabled === 'boolean'
              ? pol.upiEnabled
              : prev.upiEnabled,
          activeOnlinePaymentMode:
            pol.activeOnlinePaymentMode || prev.activeOnlinePaymentMode,
          razorpayMode: pol.razorpayMode || prev.razorpayMode,
          autoConfirmRazorpay:
            typeof pol.autoConfirmRazorpay === 'boolean'
              ? pol.autoConfirmRazorpay
              : prev.autoConfirmRazorpay,
          autoVerifyRazorpay:
            typeof pol.autoVerifyRazorpay === 'boolean'
              ? pol.autoVerifyRazorpay
              : prev.autoVerifyRazorpay,
          requireUtr:
            typeof pol.requireUtr === 'boolean'
              ? pol.requireUtr
              : prev.requireUtr,
          subjectOptions:
            Array.isArray(pol.subjectOptions) && pol.subjectOptions.length > 0
              ? pol.subjectOptions
              : prev.subjectOptions,
          maxSelectableSubjects:
            typeof pol.maxSelectableSubjects === 'number'
              ? pol.maxSelectableSubjects
              : prev.maxSelectableSubjects,
          subjectPricingMode: pol.subjectPricingMode || prev.subjectPricingMode,
          pairedSlabTiers: pol.pairedSlabTiers || prev.pairedSlabTiers,
          extraSubjectAbove6Fee:
            typeof pol.extraSubjectAbove6Fee === 'number'
              ? pol.extraSubjectAbove6Fee
              : prev.extraSubjectAbove6Fee,
          subjectFees: pol.subjectFees || prev.subjectFees,
          subjectCountTiers: pol.subjectCountTiers || prev.subjectCountTiers,
          allSubjectsUseSum:
            typeof pol.allSubjectsUseSum === 'boolean'
              ? pol.allSubjectsUseSum
              : prev.allSubjectsUseSum,
          specialSubjectOptions: Array.isArray(pol.specialSubjectOptions)
            ? pol.specialSubjectOptions
            : prev.specialSubjectOptions,
          maxSelectableSpecialSubjects:
            typeof pol.maxSelectableSpecialSubjects === 'number'
              ? pol.maxSelectableSpecialSubjects
              : prev.maxSelectableSpecialSubjects,
          specialSubjectPricingMode:
            pol.specialSubjectPricingMode || prev.specialSubjectPricingMode,
          specialPairedSlabTiers:
            pol.specialPairedSlabTiers || prev.specialPairedSlabTiers,
          specialExtraSubjectAbove6Fee:
            typeof pol.specialExtraSubjectAbove6Fee === 'number'
              ? pol.specialExtraSubjectAbove6Fee
              : prev.specialExtraSubjectAbove6Fee,
          specialSubjectFees: pol.specialSubjectFees || prev.specialSubjectFees,
          specialSubjectCountTiers:
            pol.specialSubjectCountTiers || prev.specialSubjectCountTiers,
          specialAllSubjectsUseSum:
            typeof pol.specialAllSubjectsUseSum === 'boolean'
              ? pol.specialAllSubjectsUseSum
              : prev.specialAllSubjectsUseSum,
          uiTexts:
            pol.uiTexts && typeof pol.uiTexts === 'object'
              ? pol.uiTexts
              : prev.uiTexts,
          baseRegistrationFee:
            typeof pol.baseRegistrationFee === 'number'
              ? pol.baseRegistrationFee
              : prev.baseRegistrationFee,
          onlineProcessingFeeEnabled:
            typeof pol.onlineProcessingFeeEnabled === 'boolean'
              ? pol.onlineProcessingFeeEnabled
              : prev.onlineProcessingFeeEnabled,
          onlineProcessingFeeMode:
            pol.onlineProcessingFeeMode === 'percent' ||
            pol.onlineProcessingFeeMode === 'flat'
              ? pol.onlineProcessingFeeMode
              : prev.onlineProcessingFeeMode,
          onlineProcessingFeeValue:
            typeof pol.onlineProcessingFeeValue === 'number'
              ? pol.onlineProcessingFeeValue
              : prev.onlineProcessingFeeValue,
          onlineProcessingFeeLabel:
            typeof pol.onlineProcessingFeeLabel === 'string' &&
            pol.onlineProcessingFeeLabel.trim()
              ? pol.onlineProcessingFeeLabel.trim()
              : prev.onlineProcessingFeeLabel,
          defaultSubmittedFormStatus:
            pol.defaultSubmittedFormStatus || prev.defaultSubmittedFormStatus,
          defaultConfirmedFormStatus:
            pol.defaultConfirmedFormStatus || prev.defaultConfirmedFormStatus,
          whatsappButtonLabel:
            typeof pol.whatsappButtonLabel === 'string' &&
            pol.whatsappButtonLabel.trim()
              ? pol.whatsappButtonLabel.trim()
              : prev.whatsappButtonLabel,
          whatsappCommunityUrl:
            typeof pol.whatsappCommunityUrl === 'string'
              ? pol.whatsappCommunityUrl
              : prev.whatsappCommunityUrl,
          whatsappTeamName:
            typeof pol.whatsappTeamName === 'string' &&
            pol.whatsappTeamName.trim()
              ? pol.whatsappTeamName.trim()
              : prev.whatsappTeamName,
        }));
      }
    } catch {
      showToast({
        title: 'Server Unreachable',
        message:
          'Could not reach the server to refresh latest event settings. Showing cached data.',
        variant: 'warning',
        dedupeKey: 'public-policy-refresh',
        cooldownMs: 30000,
      });
    }
  };

  useEffect(() => {
    void refreshPublicServerState();
  }, []);

  // 1. Firebase Auth state + automatic live operator role listener
  useEffect(() => {
    let unsubOpDoc: (() => void) | null = null;
    let unsubReqDoc: (() => void) | null = null;
    let activeAuthToken = 0;

    const cleanupSubDocs = () => {
      if (unsubOpDoc) {
        unsubOpDoc();
        unsubOpDoc = null;
      }
      if (unsubReqDoc) {
        unsubReqDoc();
        unsubReqDoc = null;
      }
    };

    const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
      activeAuthToken += 1;
      const myToken = activeAuthToken;
      cleanupSubDocs();

      if (!fbUser) {
        cloudRegInitialLoadedRef.current = false;
        cloudStageConfigExistsRef.current = null;
        cloudStageLineupLoadedRef.current = false;
        cloudStageScoresLoadedRef.current = false;
        cloudStageAwardsLoadedRef.current = false;
        setCloudStatus({
          authReady: true,
          user: null,
          isAdmin: false,
          isOperator: false,
          requestStatus: 'none',
          checking: false,
        });
        return;
      }

      setCloudStatus((prev) => ({
        ...prev,
        authReady: true,
        user: fbUser,
        checking: true,
      }));

      const attachOperatorListeners = (uid: string) => {
        unsubOpDoc = subscribeMyOperatorStatus(
          uid,
          (opRec) => {
            if (myToken !== activeAuthToken) return;
            const active = Boolean(opRec && opRec.active);
            setCloudStatus((prev) => ({
              ...prev,
              isOperator: active,
              requestStatus: active
                ? 'approved'
                : prev.requestStatus === 'approved'
                ? 'none'
                : prev.requestStatus,
            }));
          },
          () => {
            // Ignore transient listener shutdown during sign-out
          }
        );
        unsubReqDoc = subscribeMyOperatorRequest(
          uid,
          (reqRec) => {
            if (myToken !== activeAuthToken) return;
            const nextReqStatus = reqRec?.status || 'none';
            setCloudStatus((prev) => ({
              ...prev,
              requestStatus: prev.isOperator ? 'approved' : nextReqStatus,
            }));
          },
          () => {
            // Ignore transient listener shutdown during sign-out
          }
        );
      };

      void checkOperatorCloudStatus(fbUser)
        .then((res) => {
          if (myToken !== activeAuthToken) return;
          setCloudStatus({
            authReady: true,
            user: fbUser,
            isAdmin: res.isAdmin,
            isOperator: res.isOperator,
            requestStatus: res.requestStatus,
            checking: false,
          });
          if (!res.isAdmin) {
            attachOperatorListeners(fbUser.uid);
          }
        })
        .catch(() => {
          if (myToken !== activeAuthToken) return;
          const bootstrappedAdmin = isBootstrappedAdminUser(fbUser);
          setCloudStatus({
            authReady: true,
            user: fbUser,
            isAdmin: bootstrappedAdmin,
            isOperator: bootstrappedAdmin,
            requestStatus: bootstrappedAdmin ? 'approved' : 'none',
            checking: false,
          });
          if (!bootstrappedAdmin) {
            attachOperatorListeners(fbUser.uid);
          }
        });
    });

    return () => {
      activeAuthToken += 1;
      cleanupSubDocs();
      unsubAuth();
    };
  }, []);

  // 2. Real-time Public Event Config listener (instant updates for all visitors)
  useEffect(() => {
    const unsub = subscribePublicEventConfig(
      (cloudPublic, existsMap) => {
        cloudPublicSectionsExistsRef.current = existsMap;
        const allExist = PUBLIC_EVENT_SECTION_KEYS.every((k) => existsMap[k]);
        if (!cloudPublic) {
          cloudPublicDocExistsRef.current = false;
          setPublicCloudReady(true);
          return;
        }
        cloudPublicDocExistsRef.current = allExist;
        setEvent((prev) => {
          const merged = normalizeStoredEvent({
            ...prev,
            ...cloudPublic,
            customPosterUrl:
              cloudPublic.customPosterUrl || prev.customPosterUrl || '',
            customPaymentQrUrl:
              cloudPublic.customPaymentQrUrl || prev.customPaymentQrUrl || '',
            teamUsers: prev.teamUsers,
            cashHandovers: prev.cashHandovers,
            onlineSettlements: prev.onlineSettlements,
            accountLedgerEntries: prev.accountLedgerEntries,
            formStatusLabel: prev.formStatusLabel,
            formStatusPresets: prev.formStatusPresets,
            defaultSubmittedFormStatus: prev.defaultSubmittedFormStatus,
            defaultConfirmedFormStatus: prev.defaultConfirmedFormStatus,
          });
          lastCloudPublicSectionFpsRef.current =
            extractPublicSectionFingerprints(merged);
          return merged;
        });
        setPublicCloudReady(true);
      },
      () => {
        setPublicCloudReady(true);
        // Offline or unreachable — keep server/local cached config
      }
    );
    return () => unsub();
  }, []);

  // 3. Outbound Public Event Config sync to Firestore (for authorized cloud operators)
  useEffect(() => {
    if (
      !cloudStatus.authReady ||
      !cloudStatus.user ||
      !cloudStatus.isOperator ||
      !publicCloudReady
    ) {
      return;
    }
    const uid = cloudStatus.user.uid;
    const sectionFps = extractPublicSectionFingerprints(event);
    const prevFps = lastCloudPublicSectionFpsRef.current;
    const existsMap = cloudPublicSectionsExistsRef.current;
    const sectionsToSync = PUBLIC_EVENT_SECTION_KEYS.filter(
      (section) => !existsMap[section] || prevFps?.[section] !== sectionFps[section]
    );
    if (sectionsToSync.length === 0) {
      return;
    }
    const knownSnapshot = { ...existsMap };
    const timer = window.setTimeout(() => {
      lastCloudPublicSectionFpsRef.current = sectionFps;
      for (const s of sectionsToSync) {
        cloudPublicSectionsExistsRef.current[s] = true;
      }
      cloudPublicDocExistsRef.current = PUBLIC_EVENT_SECTION_KEYS.every(
        (s) => cloudPublicSectionsExistsRef.current[s]
      );
      void upsertPublicEventConfig(event, uid, sectionsToSync, knownSnapshot).catch(() => {
        showToast({
          title: 'Cloud Config Sync Warning',
          message:
            'Could not sync event settings to Firebase. Will retry on next change.',
          variant: 'warning',
          dedupeKey: 'cloud-public-sync',
        });
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    cloudStatus.authReady,
    cloudStatus.user,
    cloudStatus.isOperator,
    publicCloudReady,
    event,
  ]);

  // 4. Operator-only Real-Time Cloud Sync Listeners (Private State, Registrations, Stage)
  useEffect(() => {
    if (
      !cloudStatus.authReady ||
      !cloudStatus.user ||
      !cloudStatus.isOperator
    ) {
      cloudRegInitialLoadedRef.current = false;
      cloudStageConfigExistsRef.current = null;
      cloudStageLineupLoadedRef.current = false;
      cloudStageScoresLoadedRef.current = false;
      cloudStageAwardsLoadedRef.current = false;
      return;
    }

    const uid = cloudStatus.user.uid;
    const isAdminCloud = cloudStatus.isAdmin;

    const unsubPrivate = subscribePrivateEventState(
      (cloudPrivate) => {
        if (!cloudPrivate) {
          cloudPrivateDocExistsRef.current = false;
          if (isAdminCloud) {
            const cur = latestEventRef.current;
            lastCloudPrivateFpRef.current =
              extractStablePrivateEventFingerprint(cur);
            void upsertPrivateEventState(cur, uid, true).catch(() => {
              showToast({
                title: 'Cloud Ledger Sync Warning',
                message: 'Could not initialize ledger state in Firebase.',
                variant: 'warning',
                dedupeKey: 'cloud-private-init',
              });
            });
          }
          return;
        }
        cloudPrivateDocExistsRef.current = true;
        setEvent((prev) => {
          const merged = normalizeStoredEvent({
            ...prev,
            teamUsers: Array.isArray(cloudPrivate.teamUsers)
              ? cloudPrivate.teamUsers
              : prev.teamUsers,
            cashHandovers: Array.isArray(cloudPrivate.cashHandovers)
              ? cloudPrivate.cashHandovers
              : prev.cashHandovers,
            onlineSettlements: Array.isArray(cloudPrivate.onlineSettlements)
              ? cloudPrivate.onlineSettlements
              : prev.onlineSettlements,
            accountLedgerEntries: Array.isArray(
              cloudPrivate.accountLedgerEntries
            )
              ? cloudPrivate.accountLedgerEntries
              : prev.accountLedgerEntries,
            formStatusLabel:
              cloudPrivate.formStatusLabel || prev.formStatusLabel,
            formStatusPresets: Array.isArray(cloudPrivate.formStatusPresets)
              ? cloudPrivate.formStatusPresets
              : prev.formStatusPresets,
            defaultSubmittedFormStatus:
              cloudPrivate.defaultSubmittedFormStatus ||
              prev.defaultSubmittedFormStatus,
            defaultConfirmedFormStatus:
              cloudPrivate.defaultConfirmedFormStatus ||
              prev.defaultConfirmedFormStatus,
          });
          lastSyncedLedgerJsonRef.current = JSON.stringify({
            cashHandovers: merged.cashHandovers || [],
            onlineSettlements: merged.onlineSettlements || [],
            accountLedgerEntries: merged.accountLedgerEntries || [],
          });
          lastCloudPrivateFpRef.current =
            extractStablePrivateEventFingerprint(merged);
          return merged;
        });
      },
      () => {
        // Handled by error boundary if critical
      }
    );

    const unsubRegistrations = subscribeRegistrations(
      (cloudRegs) => {
        if (cloudRegs.length === 0) {
          if (
            !cloudRegInitialLoadedRef.current &&
            isAdminCloud &&
            latestParticipantsRef.current.length > 0
          ) {
            cloudRegInitialLoadedRef.current = true;
            for (const rec of latestParticipantsRef.current) {
              const docId = sanitizeFirestoreId(rec.id || rec.passCode);
              cloudRegFpMapRef.current.set(
                docId,
                extractStableRegistrationFingerprint(rec)
              );
              void upsertRegistrationDoc(rec, uid, false).catch(() => {});
            }
          }
          cloudRegInitialLoadedRef.current = true;
          return;
        }

        cloudRegInitialLoadedRef.current = true;
        const nextIds = new Set<string>();
        const nextFpMap = new Map<string, string>();
        for (const rec of cloudRegs) {
          const docId = sanitizeFirestoreId(rec.id || rec.passCode);
          nextIds.add(docId);
          nextFpMap.set(docId, extractStableRegistrationFingerprint(rec));
        }
        cloudRegIdsRef.current = nextIds;
        cloudRegFpMapRef.current = nextFpMap;

        setParticipants((prev) => {
          const prevByDocId = new Map<string, ParticipantRecord>();
          for (const p of prev) {
            prevByDocId.set(sanitizeFirestoreId(p.id || p.passCode), p);
          }
          const mergedList: ParticipantRecord[] = cloudRegs.map((c) => {
            const docId = sanitizeFirestoreId(c.id || c.passCode);
            const localMatch = prevByDocId.get(docId);
            return {
              ...c,
              paymentProofUrl:
                c.paymentProofUrl || localMatch?.paymentProofUrl,
            };
          });
          // Keep brand-new local/server records that haven't synced to cloud yet
          for (const p of prev) {
            const docId = sanitizeFirestoreId(p.id || p.passCode);
            if (!nextIds.has(docId) && Date.now() - (p.registeredAt || 0) < 30000) {
              mergedList.push(p);
            }
          }
          return normalizeStoredParticipants(mergedList);
        });
      },
      () => {
        // Ignore transient disconnect
      }
    );

    const updateStageFingerprint = (next: StageState) => {
      lastCloudStageFpRef.current = JSON.stringify({
        config: next.config,
        activeLineupId: next.activeLineupId,
        lineup: next.lineup,
        scores: next.scores,
        judgeHeartbeats: next.judgeHeartbeats,
        prizeAwards: next.prizeAwards || {},
      });
    };

    const surfaceStageListenerError = (label: string, err: unknown) => {
      if (isOfflineOrUnavailableError(err)) return;
      showToast({
        title: `Cloud ${label} Sync Error`,
        message:
          err instanceof Error
            ? err.message
            : `Could not read ${label.toLowerCase()} from Firebase.`,
        variant: 'warning',
        dedupeKey: `cloud-stage-read-${label}`,
        cooldownMs: 30000,
      });
    };

    const unsubStageCfg = subscribeStageConfig(
      (cfgDoc) => {
        if (!cfgDoc) {
          cloudStageConfigExistsRef.current = false;
          if (isAdminCloud) {
            const cur = latestStageStateRef.current;
            updateStageFingerprint(cur);
            void syncStageStateToFirestore(
              cur,
              uid,
              true,
              cloudStageLineupIdsRef.current,
              cloudStageScoreMapRef.current,
              cloudStageAwardIdsRef.current,
              {
                syncConfig: true,
                syncCollections: true,
                canDeleteLineup: cloudStageLineupLoadedRef.current,
                canDeleteAwards: cloudStageAwardsLoadedRef.current,
              }
            ).catch(() => {});
          }
          return;
        }
        cloudStageConfigExistsRef.current = true;
        setStageState((prev) => {
          const next: StageState = {
            ...prev,
            config: cfgDoc.config ? { ...prev.config, ...cfgDoc.config } : prev.config,
            activeLineupId:
              cfgDoc.activeLineupId !== undefined
                ? cfgDoc.activeLineupId
                : prev.activeLineupId,
            judgeHeartbeats:
              cfgDoc.judgeHeartbeats || prev.judgeHeartbeats,
            updatedAt: cfgDoc.stageUpdatedAt || prev.updatedAt,
          };
          updateStageFingerprint(next);
          return next;
        });
      },
      (err) => surfaceStageListenerError('Stage Config', err)
    );

    const unsubStageLineup = subscribeStageLineup(
      (items) => {
        cloudStageLineupLoadedRef.current = true;
        cloudStageLineupIdsRef.current = new Set(
          items.map((i) => sanitizeFirestoreId(i.id))
        );
        setStageState((prev) => {
          const next: StageState = {
            ...prev,
            lineup: items,
            updatedAt: Date.now(),
          };
          updateStageFingerprint(next);
          return next;
        });
      },
      (err) => surfaceStageListenerError('Stage Lineup', err)
    );

    const unsubStageScores = subscribeStageScores(
      (scores) => {
        cloudStageScoresLoadedRef.current = true;
        const scoreMap = new Map<string, StageState['scores'][number]>();
        for (const s of scores) {
          scoreMap.set(sanitizeFirestoreId(s.id), s);
        }
        cloudStageScoreMapRef.current = scoreMap;
        setStageState((prev) => {
          const next: StageState = {
            ...prev,
            scores,
            updatedAt: Date.now(),
          };
          updateStageFingerprint(next);
          return next;
        });
      },
      (err) => surfaceStageListenerError('Stage Scores', err)
    );

    const unsubStageAwards = subscribeStageAwards(
      (awards) => {
        cloudStageAwardsLoadedRef.current = true;
        cloudStageAwardIdsRef.current = new Set(
          Object.keys(awards).map((id) => sanitizeFirestoreId(id))
        );
        setStageState((prev) => {
          const next: StageState = {
            ...prev,
            prizeAwards: awards,
            updatedAt: Date.now(),
          };
          updateStageFingerprint(next);
          return next;
        });
      },
      (err) => surfaceStageListenerError('Prize Awards', err)
    );

    return () => {
      unsubPrivate();
      unsubRegistrations();
      unsubStageCfg();
      unsubStageLineup();
      unsubStageScores();
      unsubStageAwards();
    };
  }, [
    cloudStatus.authReady,
    cloudStatus.user,
    cloudStatus.isOperator,
    cloudStatus.isAdmin,
  ]);

  // 5. Outbound Private Event State sync (Team Roles + Financial Ledger)
  useEffect(() => {
    if (
      !cloudStatus.authReady ||
      !cloudStatus.user ||
      !cloudStatus.isOperator
    ) {
      return;
    }
    if (cloudPrivateDocExistsRef.current === null) return;
    if (cloudPrivateDocExistsRef.current === false && !cloudStatus.isAdmin) {
      return;
    }
    const uid = cloudStatus.user.uid;
    const fp = extractStablePrivateEventFingerprint(event);
    if (
      cloudPrivateDocExistsRef.current === true &&
      lastCloudPrivateFpRef.current === fp
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      lastCloudPrivateFpRef.current = fp;
      cloudPrivateDocExistsRef.current = true;
      void upsertPrivateEventState(event, uid, cloudStatus.isAdmin).catch(
        () => {
          showToast({
            title: 'Cloud Ledger Sync Warning',
            message:
              'Could not sync ledger or team updates to Firebase.',
            variant: 'warning',
            dedupeKey: 'cloud-private-sync',
          });
        }
      );
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    cloudStatus.authReady,
    cloudStatus.user,
    cloudStatus.isOperator,
    cloudStatus.isAdmin,
    event,
  ]);

  // 6. Outbound Registrations diff-sync to Firestore + Admin bridge to server Pass Lookup
  useEffect(() => {
    if (
      !cloudStatus.authReady ||
      !cloudStatus.user ||
      !cloudStatus.isOperator ||
      !cloudRegInitialLoadedRef.current
    ) {
      return;
    }
    const uid = cloudStatus.user.uid;
    const toSync: { rec: ParticipantRecord; docId: string; fp: string; exists: boolean }[] = [];
    for (const rec of participants) {
      const docId = sanitizeFirestoreId(rec.id || rec.passCode);
      const fp = extractStableRegistrationFingerprint(rec);
      if (cloudRegFpMapRef.current.get(docId) !== fp) {
        toSync.push({
          rec,
          docId,
          fp,
          exists: cloudRegIdsRef.current.has(docId),
        });
      }
    }
    if (toSync.length === 0) return;

    const timer = window.setTimeout(() => {
      for (const item of toSync) {
        cloudRegFpMapRef.current.set(item.docId, item.fp);
        cloudRegIdsRef.current.add(item.docId);
        void upsertRegistrationDoc(item.rec, uid, item.exists).catch(() => {
          showToast({
            title: 'Cloud Registration Sync Warning',
            message: 'Some participant changes could not sync to Firebase.',
            variant: 'warning',
            dedupeKey: 'cloud-reg-sync',
          });
        });
      }
    }, 300);

    return () => window.clearTimeout(timer);
  }, [
    cloudStatus.authReady,
    cloudStatus.user,
    cloudStatus.isOperator,
    participants,
  ]);

  // Keep server Pass Lookup & Razorpay check aligned with cloud registrations when Admin is logged in
  useEffect(() => {
    if (
      !adminSessionToken ||
      loggedInRole !== 'admin' ||
      !cloudStatus.isOperator ||
      participants.length === 0
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      void fetch('/api/admin/sync-registrations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminSessionToken}`,
        },
        body: JSON.stringify({ registrations: participants }),
      }).catch(() => {
        // Ignore transient background server bridge error
      });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [adminSessionToken, loggedInRole, cloudStatus.isOperator, participants]);

  // Keep Express server stage state aligned with Admin / Firestore stage state
  useEffect(() => {
    if (!adminSessionToken || loggedInRole !== 'admin') {
      lastAdminServerStageFpRef.current = null;
      return;
    }
    const hasStageContent =
      stageState.lineup.length > 0 ||
      stageState.scores.length > 0 ||
      Object.keys(stageState.prizeAwards || {}).length > 0 ||
      cloudStageConfigExistsRef.current === true;
    if (!hasStageContent) return;

    const fp = JSON.stringify({
      config: stageState.config,
      activeLineupId: stageState.activeLineupId,
      lineup: stageState.lineup,
      scores: stageState.scores,
      prizeAwards: stageState.prizeAwards || {},
    });
    if (lastAdminServerStageFpRef.current === fp) return;

    const timer = window.setTimeout(() => {
      lastAdminServerStageFpRef.current = fp;
      void fetch('/api/admin/sync-stage', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminSessionToken}`,
        },
        body: JSON.stringify({ stageState }),
      }).catch(() => {
        lastAdminServerStageFpRef.current = null;
      });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [adminSessionToken, loggedInRole, stageState]);

  // 7. Outbound Live Stage State sync to Firestore
  useEffect(() => {
    if (
      !cloudStatus.authReady ||
      !cloudStatus.user ||
      !cloudStatus.isOperator
    ) {
      return;
    }
    if (
      cloudStageConfigExistsRef.current === null ||
      !cloudStageLineupLoadedRef.current ||
      !cloudStageScoresLoadedRef.current ||
      !cloudStageAwardsLoadedRef.current
    ) {
      return;
    }
    const fp = JSON.stringify({
      config: stageState.config,
      activeLineupId: stageState.activeLineupId,
      lineup: stageState.lineup,
      scores: stageState.scores,
      judgeHeartbeats: stageState.judgeHeartbeats,
      prizeAwards: stageState.prizeAwards || {},
    });
    if (
      cloudStageConfigExistsRef.current === true &&
      lastCloudStageFpRef.current === fp
    ) {
      return;
    }
    const uid = cloudStatus.user.uid;
    const isAdminCloud = cloudStatus.isAdmin;
    const timer = window.setTimeout(() => {
      lastCloudStageFpRef.current = fp;
      cloudStageConfigExistsRef.current = true;
      void syncStageStateToFirestore(
        stageState,
        uid,
        isAdminCloud,
        cloudStageLineupIdsRef.current,
        cloudStageScoreMapRef.current,
        cloudStageAwardIdsRef.current,
        {
          syncConfig: true,
          syncCollections: true,
          canDeleteLineup: cloudStageLineupLoadedRef.current,
          canDeleteAwards: cloudStageAwardsLoadedRef.current,
        }
      ).catch((err) => {
        if (!isOfflineOrUnavailableError(err)) {
          showToast({
            title: 'Cloud Stage Sync Warning',
            message: 'Could not save recent stage or score changes to Firebase.',
            variant: 'warning',
            dedupeKey: 'cloud-stage-write-warn',
            cooldownMs: 25000,
          });
        }
      });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [
    cloudStatus.authReady,
    cloudStatus.user,
    cloudStatus.isOperator,
    cloudStatus.isAdmin,
    stageState,
  ]);

  useEffect(() => {
    try {
      const { organizerPin: _strippedPin, ...safeEvent } = event;
      localStorage.setItem(STORAGE_KEY_EVENT, JSON.stringify(safeEvent));
    } catch {
      // Ignore storage quota errors
    }
  }, [event]);

  // Whenever Admin is authenticated in memory, keep authoritative server policy synced
  useEffect(() => {
    if (!adminSessionToken || loggedInRole !== 'admin') return;
    const timer = setTimeout(() => {
      void fetch('/api/admin/event-policy', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminSessionToken}`,
        },
        body: JSON.stringify({
          registrationOpen: event.registrationOpen,
          uniqueRegPrefix: sanitizeRegPrefix(event.uniqueRegPrefix),
          upiEnabled: event.upiEnabled,
          activeOnlinePaymentMode: event.activeOnlinePaymentMode,
          razorpayMode: event.razorpayMode || 'test',
          autoConfirmRazorpay: event.autoConfirmRazorpay !== false,
          autoVerifyRazorpay: event.autoVerifyRazorpay !== false,
          requireUtr: Boolean(event.requireUtr),
          subjectOptions: event.subjectOptions,
          maxSelectableSubjects: event.maxSelectableSubjects || 0,
          subjectPricingMode: event.subjectPricingMode || 'paired_slab',
          pairedSlabTiers: event.pairedSlabTiers,
          extraSubjectAbove6Fee: event.extraSubjectAbove6Fee ?? 50,
          subjectFees: event.subjectFees,
          subjectCountTiers: event.subjectCountTiers,
          allSubjectsUseSum: event.allSubjectsUseSum !== false,
          specialSubjectOptions: event.specialSubjectOptions,
          maxSelectableSpecialSubjects: event.maxSelectableSpecialSubjects || 0,
          specialSubjectPricingMode:
            event.specialSubjectPricingMode || 'per_subject',
          specialPairedSlabTiers: event.specialPairedSlabTiers,
          specialExtraSubjectAbove6Fee: event.specialExtraSubjectAbove6Fee ?? 50,
          specialSubjectFees: event.specialSubjectFees,
          specialSubjectCountTiers: event.specialSubjectCountTiers,
          specialAllSubjectsUseSum: event.specialAllSubjectsUseSum !== false,
          uiTexts: event.uiTexts || {},
          baseRegistrationFee: event.baseRegistrationFee ?? 0,
          onlineProcessingFeeEnabled: Boolean(event.onlineProcessingFeeEnabled),
          onlineProcessingFeeMode: event.onlineProcessingFeeMode || 'flat',
          onlineProcessingFeeValue: event.onlineProcessingFeeValue ?? 0,
          onlineProcessingFeeLabel:
            event.onlineProcessingFeeLabel || 'Processing & Handling Fee',
          defaultSubmittedFormStatus: event.defaultSubmittedFormStatus,
          defaultConfirmedFormStatus: event.defaultConfirmedFormStatus,
          organizerUsername: event.organizerUsername,
          organizerDeskName: event.organizerDeskName,
          whatsappButtonLabel: event.whatsappButtonLabel,
          whatsappCommunityUrl: event.whatsappCommunityUrl || '',
          whatsappTeamName: event.whatsappTeamName,
          staffUsers: event.teamUsers.map((u) => ({
            id: u.id,
            username: u.username,
            fullName: u.fullName,
            role: u.role,
            roleLabel: u.roleLabel,
            permissions: u.permissions,
            categoryAccess: u.categoryAccess,
            active: u.active,
          })),
          cashHandovers: event.cashHandovers || [],
          onlineSettlements: event.onlineSettlements || [],
          accountLedgerEntries: event.accountLedgerEntries || [],
        }),
      })
        .then((res) => {
          if (!res.ok && res.status !== 401) {
            showToast({
              title: 'Ledger & Policy Sync Error',
              message:
                'Could not save recent ledger or event updates to the server.',
              variant: 'warning',
              dedupeKey: 'admin-policy-ledger-sync',
            });
          }
        })
        .catch(() => {
          showToast({
            title: 'Server Unreachable',
            message:
              'Network error while syncing ledger and event updates. Changes are saved locally.',
            variant: 'error',
            dedupeKey: 'admin-policy-ledger-sync',
          });
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [adminSessionToken, loggedInRole, event]);

  // Sync Cash Handovers, Online Settlements & Account Ledger edits/deletes for Staff Operators as well
  useEffect(() => {
    const ledgerJson = JSON.stringify({
      cashHandovers: event.cashHandovers || [],
      onlineSettlements: event.onlineSettlements || [],
      accountLedgerEntries: event.accountLedgerEntries || [],
    });
    if (lastSyncedLedgerJsonRef.current === null) {
      lastSyncedLedgerJsonRef.current = ledgerJson;
      return;
    }
    if (lastSyncedLedgerJsonRef.current === ledgerJson) {
      return;
    }
    lastSyncedLedgerJsonRef.current = ledgerJson;
    if (!staffSessionToken || loggedInRole === 'admin') {
      return;
    }
    pendingLedgerSyncRef.current = true;
    const timer = setTimeout(() => {
      void fetch('/api/operator/ledger', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffSessionToken}`,
        },
        body: ledgerJson,
      })
        .then((res) => {
          if (!res.ok && res.status !== 401) {
            showToast({
              title: 'Ledger Sync Error',
              message:
                'Could not save ledger updates to the server. Please check your connection.',
              variant: 'warning',
              dedupeKey: 'operator-ledger-sync',
            });
          }
        })
        .catch(() => {
          showToast({
            title: 'Server Unreachable',
            message:
              'Network error while syncing ledger records. Changes remain saved locally.',
            variant: 'error',
            dedupeKey: 'operator-ledger-sync',
          });
        })
        .finally(() => {
          pendingLedgerSyncRef.current = false;
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [
    staffSessionToken,
    loggedInRole,
    event.cashHandovers,
    event.onlineSettlements,
    event.accountLedgerEntries,
  ]);

  // Poll live stage & active/offline judges state while logged into Admin or Staff console
  useEffect(() => {
    const opToken = adminSessionToken || staffSessionToken;
    if (!organizerUnlocked || !opToken) return;
    let cancelled = false;

    const pullStageState = async () => {
      try {
        const res = await fetch('/api/stage/state', {
          headers: { Authorization: `Bearer ${opToken}` },
          cache: 'no-store',
        });
        if (cancelled) return;
        if (res.status === 403 && loggedInRole === 'staff') {
          setStaffSessionToken(null);
          setOrganizerUnlocked(false);
          setLoggedInStaffId(null);
          setLoginError(
            'This user ID is currently disabled. Please contact Admin.'
          );
          setActiveView('organizer-login');
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          stageState?: StageState;
          staffUsers?: ServerStaffUserShape[];
          serverNow?: number;
        };
        if (cancelled || !data.ok) return;
        if (data.stageState) {
          const srv = data.stageState;
          setStageState((prev) => {
            const isCloudOp = cloudStatusRef.current.isOperator;
            const prevHasData =
              prev.lineup.length > 0 ||
              prev.scores.length > 0 ||
              Object.keys(prev.prizeAwards || {}).length > 0;
            const srvHasData =
              srv.lineup.length > 0 ||
              srv.scores.length > 0 ||
              Object.keys(srv.prizeAwards || {}).length > 0;

            // Never wipe populated Firestore/local stage state with an empty server restart state
            if (prevHasData && !srvHasData) {
              const mergedBeats = { ...prev.judgeHeartbeats };
              let beatsChanged = false;
              for (const [k, v] of Object.entries(srv.judgeHeartbeats || {})) {
                const lower = k.trim().toLowerCase();
                if ((v || 0) > (mergedBeats[lower] || 0)) {
                  mergedBeats[lower] = v;
                  beatsChanged = true;
                }
              }
              return beatsChanged
                ? { ...prev, judgeHeartbeats: mergedBeats }
                : prev;
            }

            if (isCloudOp && cloudStageConfigExistsRef.current === true) {
              // Merge fresh server judge heartbeats & any newer judge scores without overwriting Firestore lineup/config
              const mergedBeats = { ...prev.judgeHeartbeats };
              let changed = false;
              for (const [k, v] of Object.entries(srv.judgeHeartbeats || {})) {
                const lower = k.trim().toLowerCase();
                if ((v || 0) > (mergedBeats[lower] || 0)) {
                  mergedBeats[lower] = v;
                  changed = true;
                }
              }

              const prevByKey = new Map<string, StageState['scores'][number]>();
              const getScoreTs = (s: StageState['scores'][number]) =>
                Math.max(s.submittedAt || 0, s.adminEditedAt || 0, s.reopenedAt || 0);
              for (const s of prev.scores) {
                prevByKey.set(
                  `${s.lineupItemId}::${s.judgeUsername.trim().toLowerCase()}`,
                  s
                );
              }
              let nextScores = prev.scores;
              for (const s of srv.scores) {
                const key = `${s.lineupItemId}::${s.judgeUsername.trim().toLowerCase()}`;
                const existing = prevByKey.get(key);
                if (!existing || getScoreTs(s) > getScoreTs(existing)) {
                  prevByKey.set(key, s);
                  changed = true;
                }
              }
              if (changed) {
                nextScores = Array.from(prevByKey.values());
                return {
                  ...prev,
                  lineup: prev.lineup.length > 0 ? prev.lineup : srv.lineup,
                  scores: nextScores,
                  judgeHeartbeats: mergedBeats,
                };
              }
              return prev;
            }

            return srv;
          });
        }
        if (typeof data.serverNow === 'number') {
          setStageServerNow(data.serverNow);
        }
        if (
          loggedInRole !== 'admin' &&
          Array.isArray(data.staffUsers) &&
          data.staffUsers.length > 0
        ) {
          const myRec = data.staffUsers.find(
            (u) => u.username.toLowerCase() === loggedInUsername.toLowerCase()
          );
          if (myRec && myRec.active === false) {
            setStaffSessionToken(null);
            setOrganizerUnlocked(false);
            setLoggedInStaffId(null);
            setLoginError(
              'This user ID is currently disabled. Please contact Admin.'
            );
            setActiveView('organizer-login');
            return;
          }
          setEvent((prev) => ({
            ...prev,
            teamUsers: mergeServerStaffUsers(prev.teamUsers, data.staffUsers!),
          }));
        }
      } catch {
        // Ignore transient polling error
      }
    };

    void pullStageState();
    const timer = window.setInterval(() => {
      void pullStageState();
    }, 2500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [
    organizerUnlocked,
    adminSessionToken,
    staffSessionToken,
    loggedInRole,
    loggedInUsername,
    cloudStatus.isOperator,
  ]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY_PARTICIPANTS,
        JSON.stringify(participants)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [participants]);

  const nextSerialNo = useMemo(
    () => Math.max(0, ...participants.map((p) => p.serialNo)) + 1,
    [participants]
  );

  const activeParticipant = useMemo(
    () =>
      participants.find((p) => p.id === activeParticipantId) || participants[0],
    [participants, activeParticipantId]
  );

  const activeStaffUser = useMemo(
    () => event.teamUsers.find((u) => u.id === loggedInStaffId) || null,
    [event.teamUsers, loggedInStaffId]
  );

  const handleHomeAction = () => {
    if (selectedRole === 'participate') {
      if (!event.registrationOpen) return;
      setActiveView('participant-entry');
    } else if (
      organizerUnlocked &&
      ((loggedInRole === 'admin' && Boolean(adminSessionToken)) ||
        (loggedInRole === 'staff' &&
          Boolean(staffSessionToken) &&
          Boolean(activeStaffUser)))
    ) {
      setActiveView(
        loggedInRole === 'staff' && activeStaffUser ? 'role-console' : 'organizer'
      );
    } else {
      setOrganizerUnlocked(false);
      setLoginError('');
      setPasscodeInput('');
      setConfirmPasscodeInput('');
      setUseMasterKeyRecovery(false);
      setMasterKeyInput('');
      setRecoveryNewPasscodeInput('');
      setRecoveryConfirmPasscodeInput('');
      void refreshPublicServerState();
      setActiveView('organizer-login');
    }
  };

  const handleRegisterParticipant = (
    data: RegistrationSubmission,
    serverRecord?: ParticipantRecord
  ): { ok: true; record: ParticipantRecord } | { ok: false; error: string } => {
    if (!event.registrationOpen) {
      return { ok: false, error: 'Registration is currently closed.' };
    }
    if (serverRecord) {
      setParticipants((prev) => {
        const withoutDup = prev.filter(
          (p) => p.id !== serverRecord.id && p.passCode !== serverRecord.passCode
        );
        return [serverRecord, ...withoutDup];
      });
      return { ok: true, record: serverRecord };
    }

    const cleanPhone = normalizeIndianMobile10(data.phone);
    if (!isValidIndianMobile10(cleanPhone)) {
      return {
        ok: false,
        error: 'Enter a valid 10-digit Indian mobile number.',
      };
    }
    const cleanName = (data.nameEnglish || data.fullName).trim().toLowerCase();
    const existing = participants.find(
      (p) =>
        normalizeIndianMobile10(p.phone) === cleanPhone &&
        (p.nameEnglish || p.fullName).trim().toLowerCase() === cleanName
    );
    if (existing) {
      return {
        ok: false,
        error: `This participant is already registered (${existing.passCode}). Use Find Pass with your Unique Registration No.`,
      };
    }

    const recalcFee = calculateSubjectFeeBreakdown(
      data.subjects || [],
      event,
      data.specialSubjects || []
    ).totalAmount;
    const derivedDiv = getDivisionForClass(data.studentClass) || data.division;

    const newParticipant: ParticipantRecord = {
      id: `part-${Date.now()}`,
      serialNo: nextSerialNo,
      passCode: generatePassCode(
        event.uniqueRegPrefix,
        participants.map((p) => p.passCode)
      ),
      fullName: data.fullName,
      nameBengali: data.nameBengali,
      nameEnglish: data.nameEnglish,
      fatherName: data.fatherName,
      dob: data.dob,
      studentClass: data.studentClass,
      schoolName: data.schoolName,
      address: data.address,
      phone: cleanPhone,
      email: data.email,
      division: derivedDiv,
      subjects: data.subjects,
      specialSubjects: data.specialSubjects,
      applicantSignature: data.applicantSignature,
      tier: data.tier,
      paymentMethod: 'Online',
      paymentStatus: data.paymentStatus || 'processing',
      paymentUniqueCode: data.paymentUniqueCode,
      paymentChannel: data.paymentChannel,
      paymentRef: data.paymentRef,
      paymentProofUrl: data.paymentProofUrl,
      paidAmount: String(recalcFee),
      razorpayOrderId: data.razorpayOrderId,
      razorpayPaymentId: data.razorpayPaymentId,
      razorpaySignatureVerified: data.razorpaySignatureVerified,
      registeredByRole: 'participant',
      submittedByName: 'Self (Participant)',
      formStatus:
        data.formStatus ||
        (data.paymentStatus === 'confirmed'
          ? event.defaultConfirmedFormStatus || 'Verified'
          : event.defaultSubmittedFormStatus || 'Processing'),
      registeredAt: Date.now(),
    };

    setParticipants((prev) => [newParticipant, ...prev]);
    return { ok: true, record: newParticipant };
  };

  const handleRegisterByFrontOffice = (
    data: RegistrationSubmission,
    collectedByUsername: string,
    role: UserRole | StaffRolePreset = 'front_office',
    submittedByName?: string
  ): { ok: true; record: ParticipantRecord } | { ok: false; error: string } => {
    const cleanPhone = normalizeIndianMobile10(data.phone);
    if (!isValidIndianMobile10(cleanPhone)) {
      return {
        ok: false,
        error: 'Enter a valid 10-digit Indian mobile number.',
      };
    }
    const cleanName = (data.nameEnglish || data.fullName).trim().toLowerCase();
    const existing = participants.find(
      (p) =>
        normalizeIndianMobile10(p.phone) === cleanPhone &&
        (p.nameEnglish || p.fullName).trim().toLowerCase() === cleanName
    );
    if (existing) {
      return {
        ok: false,
        error: `This participant is already registered (${existing.passCode}). Check Registration forms.`,
      };
    }

    const derivedDiv = getDivisionForClass(data.studentClass) || data.division;
    const matchedStaff =
      role !== 'admin'
        ? event.teamUsers.find(
            (u) =>
              u.username.trim().toLowerCase() ===
              collectedByUsername.trim().toLowerCase()
          )
        : undefined;
    const resolvedSubmittedByName =
      role === 'admin'
        ? submittedByName?.trim() ||
          event.organizerDeskName?.trim() ||
          'Admin Control Desk'
        : submittedByName?.trim() ||
          matchedStaff?.fullName?.trim() ||
          matchedStaff?.roleLabel?.trim() ||
          collectedByUsername;

    const newParticipant: ParticipantRecord = {
      id: `part-${Date.now()}`,
      serialNo: nextSerialNo,
      passCode: generatePassCode(
        event.uniqueRegPrefix,
        participants.map((p) => p.passCode)
      ),
      fullName: data.fullName,
      nameBengali: data.nameBengali,
      nameEnglish: data.nameEnglish,
      fatherName: data.fatherName,
      dob: data.dob,
      studentClass: data.studentClass,
      schoolName: data.schoolName,
      address: data.address,
      phone: cleanPhone,
      email: data.email,
      division: derivedDiv,
      subjects: data.subjects,
      specialSubjects: data.specialSubjects,
      applicantSignature: data.applicantSignature,
      tier: data.tier,
      paymentMethod: data.paymentMethod,
      paymentStatus: data.paymentStatus || 'confirmed',
      paymentUniqueCode: data.paymentUniqueCode,
      paymentChannel: data.paymentChannel,
      paymentRef: data.paymentRef,
      paymentProofUrl: data.paymentProofUrl,
      paidAmount: data.paidAmount,
      razorpayOrderId: data.razorpayOrderId,
      razorpayPaymentId: data.razorpayPaymentId,
      razorpaySignatureVerified: data.razorpaySignatureVerified,
      cashAmount: data.paymentMethod === 'Cash' ? data.cashAmount : undefined,
      collectedBy: role === 'admin' ? undefined : collectedByUsername,
      registeredByRole: role,
      submittedByName: resolvedSubmittedByName,
      formStatus:
        data.formStatus || event.defaultConfirmedFormStatus || 'Verified',
      registeredAt: Date.now(),
    };

    const opToken = adminSessionToken || staffSessionToken;
    if (opToken) {
      void fetch('/api/operator/registrations/cash', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${opToken}`,
        },
        body: JSON.stringify(newParticipant),
      })
        .then(async (r) => {
          if (!r.ok) {
            showToast({
              title: 'Registration Sync Warning',
              message:
                'Registration was saved locally, but the server could not confirm sync.',
              variant: 'warning',
              dedupeKey: 'cash-registration-sync',
            });
            return null;
          }
          return r.json();
        })
        .then((resData: { ok?: boolean; record?: ParticipantRecord } | null) => {
          if (resData?.ok && resData.record) {
            setParticipants((prev) => [
              resData.record!,
              ...prev.filter(
                (p) =>
                  p.id !== newParticipant.id &&
                  p.id !== resData.record!.id &&
                  p.passCode !== resData.record!.passCode
              ),
            ]);
          }
        })
        .catch(() => {
          showToast({
            title: 'Server Unreachable',
            message:
              'Network error while syncing this registration to the server. Saved locally for now.',
            variant: 'error',
            dedupeKey: 'cash-registration-sync',
          });
        });
    }

    setParticipants((prev) => [newParticipant, ...prev]);
    return { ok: true, record: newParticipant };
  };

  const hydrateOperatorRegistrations = async (
    token: string,
    isAdminUser: boolean
  ) => {
    try {
      const res = await fetch('/api/operator/registrations', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        if (res.status !== 401) {
          showToast({
            title: 'Sync Error',
            message:
              'Could not load latest registrations and ledger records from the server.',
            variant: 'warning',
            dedupeKey: 'hydrate-registrations',
          });
        }
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        registrations?: ParticipantRecord[];
        staffUsers?: ServerStaffUserShape[];
        cashHandovers?: CashHandoverRecord[];
        onlineSettlements?: OnlineSettlementRecord[];
        accountLedgerEntries?: AccountLedgerEntry[];
      };
      if (
        data.ok &&
        !pendingLedgerSyncRef.current &&
        ((Array.isArray(data.cashHandovers) && data.cashHandovers.length > 0) ||
          (Array.isArray(data.onlineSettlements) &&
            data.onlineSettlements.length > 0) ||
          (Array.isArray(data.accountLedgerEntries) &&
            data.accountLedgerEntries.length > 0) ||
          (!isAdminUser &&
            Array.isArray(data.staffUsers) &&
            data.staffUsers.length > 0))
      ) {
        const nextHandovers = Array.isArray(data.cashHandovers)
          ? [...data.cashHandovers].sort((a, b) => b.receivedAt - a.receivedAt)
          : undefined;
        const nextSettlements = Array.isArray(data.onlineSettlements)
          ? [...data.onlineSettlements].sort(
              (a, b) => b.receivedAt - a.receivedAt
            )
          : undefined;
        const nextEntries = Array.isArray(data.accountLedgerEntries)
          ? [...data.accountLedgerEntries].sort(
              (a, b) => b.occurredAt - a.occurredAt
            )
          : undefined;

        setEvent((prev) => {
          const updatedHandovers = nextHandovers ?? prev.cashHandovers ?? [];
          const updatedSettlements =
            nextSettlements ?? prev.onlineSettlements ?? [];
          const updatedEntries =
            nextEntries ?? prev.accountLedgerEntries ?? [];

          lastSyncedLedgerJsonRef.current = JSON.stringify({
            cashHandovers: updatedHandovers,
            onlineSettlements: updatedSettlements,
            accountLedgerEntries: updatedEntries,
          });

          return {
            ...prev,
            teamUsers:
              !isAdminUser &&
              Array.isArray(data.staffUsers) &&
              data.staffUsers.length > 0
                ? mergeServerStaffUsers(prev.teamUsers, data.staffUsers)
                : prev.teamUsers,
            cashHandovers: updatedHandovers,
            onlineSettlements: updatedSettlements,
            accountLedgerEntries: updatedEntries,
          };
        });
      }
      if (data.ok && Array.isArray(data.registrations)) {
        if (data.registrations.length === 0 && isAdminUser && participants.length > 0) {
          const syncRes = await fetch('/api/admin/sync-registrations', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ registrations: participants }),
          });
          if (!syncRes.ok) {
            showToast({
              title: 'Registration Sync Error',
              message:
                'Could not upload local registrations to the server.',
              variant: 'warning',
              dedupeKey: 'admin-sync-registrations',
            });
          }
        } else if (data.registrations.length > 0) {
          setParticipants((prev) => {
            const byId = new Map<string, ParticipantRecord>();
            for (const p of prev) byId.set(p.id, p);
            for (const srv of data.registrations!) byId.set(srv.id, srv);
            return Array.from(byId.values()).sort(
              (a, b) => (b.serialNo || 0) - (a.serialNo || 0)
            );
          });
        }
      }
    } catch {
      showToast({
        title: 'Server Unreachable',
        message:
          'Could not reach the server to sync registrations and ledger records.',
        variant: 'error',
        dedupeKey: 'hydrate-registrations',
      });
    }
  };

  const handleOrganizerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginBusy) return;
    setLoginError('');
    const expectedAdmin = (event.organizerUsername || 'admin').trim().toLowerCase();
    const enteredUser = usernameInput.trim().toLowerCase();
    const trimmedPass = passcodeInput.trim();

    if (!enteredUser) {
      setLoginError('Please enter your user ID.');
      return;
    }
    if (!trimmedPass) {
      setLoginError('Please enter your Passcode / PIN.');
      return;
    }

    if (activeLoginGuard?.locked) {
      setLoginError(
        activeLoginGuard.isAdmin
          ? 'Admin login is locked after 5 wrong attempts. Use Master Recovery Key below to reset & unlock.'
          : 'This user ID is locked after 5 wrong attempts. Contact Admin to reset & unlock it.'
      );
      return;
    }
    if (activeLoginCooldownSeconds > 0) {
      setLoginError(
        `Please wait ${activeLoginCooldownSeconds}s before trying again.`
      );
      return;
    }

    const recordGuardFromResponse = (
      userKey: string,
      data: {
        locked?: boolean;
        isAdmin?: boolean;
        retryAfterSeconds?: number;
        cooldownUntil?: number;
        failedAttempts?: number;
        attemptsRemaining?: number;
        maxAttempts?: number;
      },
      fallbackIsAdmin: boolean
    ) => {
      const now = Date.now();
      const cooldownUntil =
        typeof data.cooldownUntil === 'number' && data.cooldownUntil > now
          ? data.cooldownUntil
          : typeof data.retryAfterSeconds === 'number' &&
            data.retryAfterSeconds > 0
          ? now + data.retryAfterSeconds * 1000
          : 0;
      const locked = Boolean(data.locked);
      if (
        locked ||
        cooldownUntil > now ||
        typeof data.failedAttempts === 'number'
      ) {
        setLoginClockMs(now);
        setLoginGuardByUser((prev) => ({
          ...prev,
          [userKey]: {
            cooldownUntil,
            locked,
            isAdmin:
              typeof data.isAdmin === 'boolean'
                ? data.isAdmin
                : fallbackIsAdmin,
            failedAttempts: data.failedAttempts ?? prev[userKey]?.failedAttempts ?? 0,
            attemptsRemaining:
              data.attemptsRemaining ?? prev[userKey]?.attemptsRemaining ?? 5,
            maxAttempts: data.maxAttempts ?? 5,
          },
        }));
      }
    };

    const clearGuardForUser = (userKey: string) => {
      setLoginGuardByUser((prev) => {
        if (!prev[userKey]) return prev;
        const next = { ...prev };
        delete next[userKey];
        return next;
      });
    };

    if (enteredUser === expectedAdmin) {
      const isFirstClaim =
        !serverAuthMeta.envPasscodeActive && !serverAuthMeta.adminPasscodeClaimed;
      if (isFirstClaim) {
        if (trimmedPass.length < 4) {
          setLoginError('Passcode must be at least 4 characters long.');
          return;
        }
        if (trimmedPass !== confirmPasscodeInput.trim()) {
          setLoginError('Passcode and Confirm Passcode do not match.');
          return;
        }
      }

      setLoginBusy(true);
      try {
        const endpoint = isFirstClaim
          ? '/api/admin/claim-passcode'
          : '/api/admin/unlock';
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: enteredUser,
            passcode: trimmedPass,
          }),
        });
        const data = (await res.json()) as {
          token?: string;
          error?: string;
          locked?: boolean;
          isAdmin?: boolean;
          retryAfterSeconds?: number;
          cooldownUntil?: number;
          failedAttempts?: number;
          attemptsRemaining?: number;
          maxAttempts?: number;
        };
        if (!res.ok || !data.token) {
          recordGuardFromResponse(enteredUser, data, true);
          setLoginError(
            data.error ||
              (res.status === 401
                ? 'Wrong PIN. Contact Administration.'
                : 'Login failed. Contact Administration.')
          );
          setLoginBusy(false);
          return;
        }

        clearGuardForUser(enteredUser);
        setServerAuthMeta((prev) => ({
          ...prev,
          adminPasscodeClaimed: true,
        }));
        setAdminSessionToken(data.token);
        setStaffSessionToken(null);
        setOrganizerUnlocked(true);
        setLoggedInUsername(usernameInput.trim());
        setLoggedInRole('admin');
        setLoggedInStaffId(null);
        setPasscodeInput('');
        setConfirmPasscodeInput('');
        setActiveView('organizer');
        void hydrateOperatorRegistrations(data.token, true);
      } catch {
        setLoginError('Could not reach authentication server. Please retry.');
      } finally {
        setLoginBusy(false);
      }
      return;
    }

    const teamMatch = event.teamUsers.find(
      (u) => u.username.trim().toLowerCase() === enteredUser
    );
    if (teamMatch && !teamMatch.active) {
      setLoginError(
        'This user ID is currently disabled. Please check with the Admin.'
      );
      return;
    }

    setLoginBusy(true);
    try {
      const targetUsername = teamMatch?.username || enteredUser;
      const res = await fetch('/api/staff/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: targetUsername,
          passcode: trimmedPass,
        }),
      });
      const data = (await res.json()) as {
        token?: string;
        error?: string;
        staffUser?: ServerStaffUserShape | null;
        locked?: boolean;
        isAdmin?: boolean;
        retryAfterSeconds?: number;
        cooldownUntil?: number;
        failedAttempts?: number;
        attemptsRemaining?: number;
        maxAttempts?: number;
      };
      if (!res.ok || !data.token) {
        recordGuardFromResponse(enteredUser, data, false);
        setLoginError(
          data.error ||
            (res.status === 401
              ? 'Wrong PIN. Contact Administration.'
              : 'Login failed. Contact Administration.')
        );
        setLoginBusy(false);
        return;
      }

      const resolvedStaff = data.staffUser
        ? normalizeTeamUserFromServer(data.staffUser, teamMatch)
        : teamMatch;

      if (!resolvedStaff) {
        setLoginError('User profile not found. Please ask Admin to sync Team Roles.');
        setLoginBusy(false);
        return;
      }

      clearGuardForUser(enteredUser);
      setEvent((prev) => ({
        ...prev,
        teamUsers: mergeServerStaffUsers(prev.teamUsers, [resolvedStaff]),
      }));
      setStaffSessionToken(data.token);
      setAdminSessionToken(null);
      setOrganizerUnlocked(true);
      setLoggedInUsername(resolvedStaff.username);
      setLoggedInRole('staff');
      setLoggedInStaffId(resolvedStaff.id);
      setPasscodeInput('');
      setConfirmPasscodeInput('');
      setActiveView('role-console');
      void hydrateOperatorRegistrations(data.token, false);
    } catch {
      setLoginError('Could not reach authentication server. Please retry.');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleMasterKeyRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginBusy) return;
    setLoginError('');

    const cleanMasterKey = masterKeyInput.trim();
    const cleanNewPass = recoveryNewPasscodeInput.trim();
    const cleanConfirmPass = recoveryConfirmPasscodeInput.trim();

    if (!cleanMasterKey) {
      setLoginError('Please enter your Master Recovery Key.');
      return;
    }
    if (cleanNewPass || cleanConfirmPass) {
      if (cleanNewPass.length < 4) {
        setLoginError('New passcode must be at least 4 characters long.');
        return;
      }
      if (cleanNewPass !== cleanConfirmPass) {
        setLoginError('New passcode and Confirm passcode do not match.');
        return;
      }
    }

    setLoginBusy(true);
    try {
      const res = await fetch('/api/admin/recover-with-master-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          masterKey: cleanMasterKey,
          newPasscode: cleanNewPass || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        token?: string;
        username?: string;
        deskName?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.token) {
        setLoginError(data.error || 'Invalid Master Recovery Key.');
        return;
      }

      const resolvedUsername =
        data.username?.trim() || event.organizerUsername || 'admin';
      const resolvedDeskName =
        data.deskName?.trim() || event.organizerDeskName || 'Admin Control Desk';

      setServerAuthMeta((prev) => ({
        ...prev,
        adminPasscodeClaimed: true,
      }));
      setEvent((prev) => ({
        ...prev,
        organizerUsername: resolvedUsername,
        organizerDeskName: resolvedDeskName,
      }));
      setLoginGuardByUser((prev) => {
        const next = { ...prev };
        delete next[resolvedUsername.toLowerCase()];
        delete next[(event.organizerUsername || 'admin').trim().toLowerCase()];
        return next;
      });
      setAdminSessionToken(data.token);
      setStaffSessionToken(null);
      setOrganizerUnlocked(true);
      setLoggedInUsername(resolvedUsername);
      setLoggedInRole('admin');
      setLoggedInStaffId(null);
      setUseMasterKeyRecovery(false);
      setMasterKeyInput('');
      setRecoveryNewPasscodeInput('');
      setRecoveryConfirmPasscodeInput('');
      setPasscodeInput('');
      setConfirmPasscodeInput('');
      setActiveView('organizer');
      void refreshPublicServerState();
      void hydrateOperatorRegistrations(data.token, true);
    } catch {
      setLoginError('Could not reach authentication server. Please retry.');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleOrganizerSignOut = () => {
    const activeToken = staffSessionToken || adminSessionToken;
    if (activeToken) {
      void fetch('/api/operator/stage/heartbeat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify({ offline: true }),
      }).catch(() => {
        // Ignore offline cleanup error
      });
    }
    setOrganizerUnlocked(false);
    setLoggedInUsername('');
    setLoggedInRole(null);
    setLoggedInStaffId(null);
    setAdminSessionToken(null);
    setStaffSessionToken(null);
    setUsernameInput('');
    setPasscodeInput('');
    setConfirmPasscodeInput('');
    setUseMasterKeyRecovery(false);
    setMasterKeyInput('');
    setRecoveryNewPasscodeInput('');
    setRecoveryConfirmPasscodeInput('');
    setLoginError('');
    setActiveView('home');
  };

  const handleStaffEventUpdate = (
    updater: (prev: EventConfig) => EventConfig
  ) => {
    setEvent((prev) => {
      const next = updater(prev);
      if (
        staffSessionToken &&
        next.registrationOpen !== prev.registrationOpen
      ) {
        void fetch('/api/operator/kill-switch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${staffSessionToken}`,
          },
          body: JSON.stringify({ registrationOpen: next.registrationOpen }),
        }).catch(() => {
          // Ignore network error
        });
      }
      return next;
    });
  };

  const syncParticipantPatchToServer = (
    participantId: string,
    updates: Partial<ParticipantRecord>
  ) => {
    const opToken = adminSessionToken || staffSessionToken;
    if (!opToken) return;
    void fetch(`/api/operator/registrations/${encodeURIComponent(participantId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${opToken}`,
      },
      body: JSON.stringify(updates),
    })
      .then((res) => {
        if (!res.ok && res.status !== 401) {
          showToast({
            title: 'Registration Update Not Synced',
            message:
              'Server returned an error while syncing registration changes.',
            variant: 'warning',
            dedupeKey: 'registration-patch-sync',
          });
        }
      })
      .catch(() => {
        showToast({
          title: 'Server Unreachable',
          message:
            'Network error while syncing registration updates to the server.',
          variant: 'error',
          dedupeKey: 'registration-patch-sync',
        });
      });
  };

  const handleConfirmPayment = (participantId: string) => {
    setParticipants((prev) =>
      prev.map((p) => {
        if (p.id !== participantId) return p;
        const lower = (p.formStatus || '').toLowerCase();
        const isPending =
          !p.formStatus ||
          p.formStatus === event.defaultSubmittedFormStatus ||
          lower.includes('pending') ||
          lower.includes('process');
        const nextStatus = isPending
          ? event.defaultConfirmedFormStatus || 'Verified'
          : p.formStatus;
        syncParticipantPatchToServer(participantId, {
          paymentStatus: 'confirmed',
          formStatus: nextStatus,
        });
        return {
          ...p,
          paymentStatus: 'confirmed',
          formStatus: nextStatus,
        };
      })
    );
  };

  const handleUpdateFormStatus = (
    participantId: string,
    nextFormStatus: string
  ) => {
    const lower = nextFormStatus.toLowerCase();
    const isPendingOrRejected =
      lower.includes('pending') ||
      lower.includes('process') ||
      lower.includes('reject') ||
      lower.includes('correction') ||
      lower.includes('hold');
    const nextPaymentStatus = isPendingOrRejected ? 'processing' : 'confirmed';
    syncParticipantPatchToServer(participantId, {
      formStatus: nextFormStatus,
      paymentStatus: nextPaymentStatus,
    });
    setParticipants((prev) =>
      prev.map((p) =>
        p.id === participantId
          ? {
              ...p,
              formStatus: nextFormStatus,
              paymentStatus: nextPaymentStatus,
            }
          : p
      )
    );
  };

  const handleUpdateParticipant = (
    participantId: string,
    updates: Partial<ParticipantRecord>
  ) => {
    syncParticipantPatchToServer(participantId, updates);
    setParticipants((prev) =>
      prev.map((p) =>
        p.id === participantId
          ? {
              ...p,
              ...updates,
            }
          : p
      )
    );
  };

  const handleDeleteParticipant = (participantId: string) => {
    if (adminSessionToken) {
      void fetch(`/api/admin/registrations/${encodeURIComponent(participantId)}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${adminSessionToken}`,
        },
      })
        .then((res) => {
          if (!res.ok && res.status !== 401) {
            showToast({
              title: 'Delete Sync Warning',
              message:
                'Removed locally, but server could not sync registration deletion.',
              variant: 'warning',
              dedupeKey: 'registration-delete-sync',
            });
          }
        })
        .catch(() => {
          showToast({
            title: 'Server Unreachable',
            message:
              'Network error while removing registration on the server.',
            variant: 'error',
            dedupeKey: 'registration-delete-sync',
          });
        });
    }
    if (cloudStatus.isAdmin && cloudStatus.user) {
      const docId = sanitizeFirestoreId(participantId);
      cloudRegIdsRef.current.delete(docId);
      cloudRegFpMapRef.current.delete(docId);
      void deleteRegistrationDoc(participantId).catch(() => {
        // Non-fatal cleanup error
      });
    }
    setParticipants((prev) => prev.filter((p) => p.id !== participantId));
  };

  const handleAddWalkIn = (
    name: string,
    phoneVal: string,
    emailVal: string,
    tierVal: PassTier
  ) => {
    const newRec: ParticipantRecord = {
      id: `part-${Date.now()}`,
      serialNo: nextSerialNo,
      passCode: generatePassCode(
        event.uniqueRegPrefix,
        participants.map((p) => p.passCode)
      ),
      fullName: name,
      phone: phoneVal,
      email: emailVal,
      tier: tierVal,
      paymentMethod: 'Online',
      registeredByRole: 'admin',
      submittedByName: event.organizerDeskName?.trim() || 'Admin Control Desk',
      formStatus: event.defaultConfirmedFormStatus || 'Approved',
      registeredAt: Date.now(),
    };
    setParticipants((prev) => [newRec, ...prev]);
  };

  const homeTextStyles = {
    ...DEFAULT_HOME_TEXT_STYLES,
    ...(event.homeTextStyles || {}),
  };

  return (
    <div className="relative isolate min-h-screen flex flex-col text-neutral-100 overflow-x-hidden">
      {/* Full-Screen Event Poster Background */}
      <PosterBackdrop event={event} dimmed={activeView !== 'home'} />

      {/* Top Bar: Hidden after Organizer/Staff login for a clean console top bar */}
      {activeView !== 'organizer' && activeView !== 'role-console' && (
        <header className="relative z-30 w-full px-4 sm:px-8 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <LiveStreamButton event={event} />

            {activeView !== 'home' && (
              <button
                type="button"
                onClick={() => setActiveView('home')}
                className="font-display text-sm sm:text-base font-bold tracking-tight text-white hover:text-amber-300 transition-colors whitespace-nowrap truncate cursor-pointer text-left"
              >
                {getUiText(event, 'brand.headerTitle', event.title)}
              </button>
            )}
          </div>

          {/* Top-Right WhatsApp Community Link Button */}
          <div className="shrink-0">
            <SupportMenu event={event} />
          </div>
        </header>
      )}

      {/* Main Content Area */}
      <main
        className={`relative z-20 flex-1 flex flex-col ${
          activeView === 'organizer' || activeView === 'role-console'
            ? 'justify-start'
            : 'justify-end sm:justify-center'
        }`}
      >
        {activeView === 'home' && (
          <div className="w-full max-w-xl mx-auto px-5 sm:px-8 pb-10 sm:pb-14 pt-8">
            <div className="space-y-6">
              {/* Welcome & Event Title directly over the Event Poster */}
              <div className="space-y-1.5">
                {event.welcomeKicker && (
                  <p
                    className={`${
                      HOME_TEXT_SIZE_CLASSES.kicker[homeTextStyles.kickerSize]
                    } font-semibold tracking-[0.18em] uppercase`}
                    style={{ color: homeTextStyles.kickerColor }}
                  >
                    {event.welcomeKicker}
                  </p>
                )}
                <h1
                  className={`font-display ${
                    HOME_TEXT_SIZE_CLASSES.title[homeTextStyles.titleSize]
                  } font-bold tracking-tight uppercase leading-[1.05] text-balance`}
                  style={{ color: homeTextStyles.titleColor }}
                >
                  {event.title}
                </h1>
                <p
                  className={`${
                    HOME_TEXT_SIZE_CLASSES.meta[homeTextStyles.metaSize]
                  } pt-1`}
                  style={{ color: homeTextStyles.metaColor }}
                >
                  {event.dateLabel} · {event.timeLabel} · {event.venue}
                </p>
              </div>

              {/* 2-Option Switch: Participant & Organizer */}
              <div className="space-y-3">
                {event.continueAsLabel && (
                  <p
                    className={`${
                      HOME_TEXT_SIZE_CLASSES.switchLabel[
                        homeTextStyles.switchLabelSize
                      ]
                    } font-medium tracking-[0.18em] uppercase`}
                    style={{ color: homeTextStyles.switchLabelColor }}
                  >
                    {event.continueAsLabel}
                  </p>
                )}

                <div
                  role="tablist"
                  aria-label="Continue as Participant or Organizer"
                  className="ios-segmented grid grid-cols-2 gap-1.5 p-1.5 rounded-full"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selectedRole === 'participate'}
                    onClick={() => setSelectedRole('participate')}
                    className={`min-h-[48px] px-4 py-2.5 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all duration-200 active:scale-[0.97] cursor-pointer ${
                      selectedRole === 'participate'
                        ? 'bg-[#30D158] text-neutral-950 shadow-[0_6px_18px_rgba(48,209,88,0.35),inset_0_1px_0_rgba(255,255,255,0.65)]'
                        : 'text-white/80 hover:text-white hover:bg-white/[0.06]'
                    }`}
                  >
                    <Ticket className="h-4 w-4 shrink-0" />
                    <span className="truncate">
                      {event.participantTabLabel || 'Participant'}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={selectedRole === 'organizer'}
                    onClick={() => setSelectedRole('organizer')}
                    className={`min-h-[48px] px-4 py-2.5 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all duration-200 active:scale-[0.97] cursor-pointer ${
                      selectedRole === 'organizer'
                        ? 'bg-[#FF9F0A] text-neutral-950 shadow-[0_6px_18px_rgba(255,159,10,0.35),inset_0_1px_0_rgba(255,255,255,0.65)]'
                        : 'text-white/80 hover:text-white hover:bg-white/[0.06]'
                    }`}
                  >
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    <span className="truncate">
                      {event.organizerTabLabel || 'Organizer'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Contextual 1-Line Prompt + Single Crisp iOS Liquid Glass Capsule Action */}
              <div className="space-y-4">
                <p
                  className={
                    HOME_TEXT_SIZE_CLASSES.hint[homeTextStyles.hintSize]
                  }
                  style={{ color: homeTextStyles.hintColor }}
                >
                  {selectedRole === 'participate'
                    ? event.registrationOpen
                      ? event.participantHintText
                      : event.registrationClosedMessage ||
                        'Registration timeline has ended. New entries are no longer accepted.'
                    : event.organizerHintText}
                </p>

                {selectedRole === 'participate' && !event.registrationOpen ? (
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    className="ios-glass-pill w-full min-h-[54px] px-6 py-3.5 rounded-full text-white/50 text-base font-semibold inline-flex items-center justify-center gap-2 cursor-not-allowed select-none"
                  >
                    <Lock className="h-4 w-4" />
                    <span>
                      {event.registrationClosedLabel || 'Registration Closed'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleHomeAction}
                    className="ios-primary-cta w-full min-h-[54px] px-6 py-3.5 rounded-full text-base font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>
                      {selectedRole === 'participate'
                        ? event.participantCtaLabel || 'Register now'
                        : event.organizerCtaLabel || 'Organizer login'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {activeView === 'participant-entry' && (
          <ParticipantEntryView
            event={event}
            participants={participants}
            nextSerialNo={nextSerialNo}
            onRegister={handleRegisterParticipant}
            onSelectExisting={(id, serverRec) => {
              if (serverRec) {
                setParticipants((prev) => [
                  serverRec,
                  ...prev.filter(
                    (p) => p.id !== serverRec.id && p.passCode !== serverRec.passCode
                  ),
                ]);
              }
              setActiveParticipantId(id);
              setActiveView('participant');
            }}
            onBackHome={() => setActiveView('home')}
          />
        )}

        {activeView === 'participant' && (
          activeParticipant ? (
            <ParticipantPortal
              event={event}
              participant={activeParticipant}
              onBackHome={() => setActiveView('home')}
            />
          ) : (
            <div className="w-full max-w-md mx-auto px-4 py-12 text-center">
              <div className="ios-glass-card rounded-[26px] p-6 space-y-4">
                <p className="text-sm text-white/75">
                  This participant pass could not be found.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveView('home')}
                  className="ios-glass-pill min-h-[42px] px-5 py-2 rounded-full text-sm font-semibold text-white inline-flex items-center gap-2 cursor-pointer"
                >
                  <Home className="h-4 w-4 text-[#389BFF]" />
                  <span>{getUiText(event, 'brand.backHomeBtn')}</span>
                </button>
              </div>
            </div>
          )
        )}

        {activeView === 'organizer-login' && (
          <div className="w-full max-w-md mx-auto px-4 sm:px-6 pb-12 pt-4 ios-sheet-pop">
            <button
              type="button"
              onClick={() => setActiveView('home')}
              aria-label="Back to Home"
              className="ios-glass-pill inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-full text-white text-sm font-semibold mb-6 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4 text-[#389BFF]" />
              <Home className="h-4 w-4 text-white/80" />
              <span>{getUiText(event, 'brand.backHomeBtn')}</span>
            </button>

            {useMasterKeyRecovery ? (
              <form
                onSubmit={(e) => void handleMasterKeyRecover(e)}
                className="ios-glass-card rounded-[28px] p-6 space-y-5 border-[#FF9F0A]/35"
              >
                <div className="pb-4 border-b border-white/12">
                  <p className="text-xs font-semibold text-[#FF9F0A]">
                    {event.title}
                  </p>
                  <h1 className="font-display text-xl font-bold text-white mt-0.5">
                    {getUiText(event, 'auth.masterRecoveryTitle')}
                  </h1>
                  <p className="text-xs text-white/60 mt-1">
                    Enter your saved Master Recovery Key to unlock the Admin Panel and optionally set a new passcode.
                  </p>
                </div>

                <label className="block">
                  <span className="text-xs font-medium text-[#FFD60A]">
                    Master Recovery Key *
                  </span>
                  <div className="relative mt-1.5">
                    <KeyRound className="h-4 w-4 text-[#FF9F0A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      autoFocus
                      required
                      value={masterKeyInput}
                      onChange={(e) => setMasterKeyInput(e.target.value)}
                      placeholder="MK-XXXX-XXXX-XXXX-XXXX"
                      className="ios-input w-full min-h-[46px] pl-10 pr-4 text-sm font-mono placeholder:text-white/40"
                    />
                  </div>
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-[#30D158]">
                    Set New Admin Passcode (Optional, min 4 chars)
                  </span>
                  <div className="relative mt-1.5">
                    <Lock className="h-4 w-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={recoveryNewPasscodeInput}
                      onChange={(e) =>
                        setRecoveryNewPasscodeInput(e.target.value)
                      }
                      placeholder="Leave empty to keep existing passcode"
                      className="ios-input w-full min-h-[46px] pl-10 pr-4 text-sm font-mono placeholder:font-sans placeholder:text-white/40"
                    />
                  </div>
                </label>

                {recoveryNewPasscodeInput.trim().length > 0 && (
                  <label className="block">
                    <span className="text-xs font-medium text-[#30D158]">
                      Confirm New Passcode
                    </span>
                    <div className="relative mt-1.5">
                      <Lock className="h-4 w-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="password"
                        autoComplete="new-password"
                        value={recoveryConfirmPasscodeInput}
                        onChange={(e) =>
                          setRecoveryConfirmPasscodeInput(e.target.value)
                        }
                        placeholder="Re-enter new passcode"
                        className="ios-input w-full min-h-[46px] pl-10 pr-4 text-sm font-mono placeholder:font-sans placeholder:text-white/40"
                      />
                    </div>
                  </label>
                )}

                {loginError && (
                  <p className="text-xs text-[#FF453A]" role="alert">
                    {loginError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loginBusy}
                  className="w-full min-h-[50px] px-5 py-3 rounded-full bg-[#FF9F0A] hover:bg-[#FFB340] active:scale-[0.98] text-neutral-950 text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60 shadow-[0_10px_28px_rgba(255,159,10,0.3)]"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>
                    {loginBusy
                      ? 'Recovering...'
                      : getUiText(event, 'auth.masterRecoveryBtn')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setUseMasterKeyRecovery(false);
                    setLoginError('');
                  }}
                  className="w-full min-h-[38px] text-xs font-semibold text-[#389BFF] hover:text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back to Normal Login</span>
                </button>
              </form>
            ) : (
              <form
                onSubmit={(e) => void handleOrganizerLogin(e)}
                className="ios-glass-card rounded-[28px] p-6 space-y-5"
              >
                <div className="pb-4 border-b border-white/12">
                  <p className="text-xs font-semibold text-[#FF9F0A]">{event.title}</p>
                  <h1 className="font-display text-xl font-bold text-white mt-0.5">
                    {getUiText(event, 'auth.headerTitle')}
                  </h1>
                  <p className="text-xs text-white/60 mt-1">
                    {getUiText(event, 'auth.headerSubtitle')}
                  </p>
                </div>

                <label className="block">
                  <span className="text-xs font-medium text-white/75">
                    {getUiText(event, 'auth.usernameLabel')}
                  </span>
                  <div className="relative mt-1.5">
                    <User className="h-4 w-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      autoFocus
                      autoComplete="username"
                      value={usernameInput}
                      onChange={(e) => setUsernameInput(e.target.value)}
                      placeholder="Enter your user ID"
                      className="ios-input w-full min-h-[46px] pl-10 pr-4 text-sm placeholder:text-white/40"
                    />
                  </div>
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-[#FFD60A]">
                    {!serverAuthMeta.envPasscodeActive &&
                    !serverAuthMeta.adminPasscodeClaimed &&
                    usernameInput.trim().toLowerCase() ===
                      (event.organizerUsername || 'admin').trim().toLowerCase()
                      ? 'Create Server Admin Passcode (First-Time Setup)'
                      : getUiText(event, 'auth.passcodeLabel')}
                  </span>
                  <div className="relative mt-1.5">
                    <Lock className="h-4 w-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="password"
                      autoComplete="current-password"
                      value={passcodeInput}
                      onChange={(e) => setPasscodeInput(e.target.value)}
                      placeholder="Enter server passcode or staff PIN"
                      className="ios-input w-full min-h-[46px] pl-10 pr-4 text-sm font-mono placeholder:font-sans placeholder:text-white/40"
                    />
                  </div>
                </label>

                {!serverAuthMeta.envPasscodeActive &&
                  !serverAuthMeta.adminPasscodeClaimed &&
                  usernameInput.trim().toLowerCase() ===
                    (event.organizerUsername || 'admin').trim().toLowerCase() && (
                    <label className="block">
                      <span className="text-xs font-medium text-[#FFD60A]">
                        Confirm Admin Passcode
                      </span>
                      <div className="relative mt-1.5">
                        <KeyRound className="h-4 w-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="password"
                          autoComplete="new-password"
                          value={confirmPasscodeInput}
                          onChange={(e) => setConfirmPasscodeInput(e.target.value)}
                          placeholder="Re-enter passcode (min 4 chars)"
                          className="ios-input w-full min-h-[46px] pl-10 pr-4 text-sm font-mono placeholder:font-sans placeholder:text-white/40"
                        />
                      </div>
                    </label>
                  )}

                {activeLoginGuard?.locked ? (
                  <div
                    role="alert"
                    className="rounded-[16px] border border-[#FF453A]/45 bg-[#FF453A]/12 p-3.5 space-y-2"
                  >
                    <div className="flex items-start gap-2.5">
                      <Lock className="h-4 w-4 text-[#FF6961] shrink-0 mt-0.5" />
                      <div className="space-y-1 text-xs">
                        <p className="font-bold text-[#FF8A80]">
                          Account Locked (5 / 5 Failed Attempts)
                        </p>
                        <p className="text-white/80 leading-relaxed">
                          {activeLoginGuard.isAdmin
                            ? 'Admin login is locked after 5 wrong passcode attempts. Reset and unlock using your Master Recovery Key below.'
                            : 'This User ID is locked after 5 wrong PIN attempts. Contact Admin to reset and unlock your account from Team Roles & Permissions.'}
                        </p>
                      </div>
                    </div>
                    {activeLoginGuard.isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setUseMasterKeyRecovery(true);
                          setLoginError('');
                        }}
                        className="w-full min-h-[36px] px-3 py-1.5 rounded-full bg-[#FF9F0A] hover:bg-[#FFB340] text-neutral-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>Unlock &amp; Reset with Master Key</span>
                      </button>
                    )}
                  </div>
                ) : activeLoginCooldownSeconds > 0 ? (
                  <div
                    role="status"
                    className="rounded-[16px] border border-[#FF9F0A]/45 bg-[#FF9F0A]/12 p-3.5 flex items-start gap-2.5"
                  >
                    <Clock className="h-4 w-4 text-[#FFD60A] shrink-0 mt-0.5" />
                    <div className="space-y-0.5 text-xs">
                      <p className="font-bold text-[#FFD60A] tabular-nums">
                        Cooldown Active · Wait {activeLoginCooldownSeconds}s
                      </p>
                      <p className="text-white/80">
                        Too many wrong attempts. {activeLoginGuard?.attemptsRemaining ?? 0}{' '}
                        of {activeLoginGuard?.maxAttempts ?? 5} attempts remaining before account lock.
                      </p>
                    </div>
                  </div>
                ) : loginError ? (
                  <div
                    role="alert"
                    className="rounded-[14px] border border-[#FF453A]/35 bg-[#FF453A]/10 px-3.5 py-2.5 flex items-start gap-2 text-xs text-[#FF8A80]"
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p>{loginError}</p>
                      {activeLoginGuard && activeLoginGuard.failedAttempts > 0 && (
                        <p className="text-[11px] text-[#FFD60A] font-semibold tabular-nums">
                          Attempts left before lock: {activeLoginGuard.attemptsRemaining} / {activeLoginGuard.maxAttempts}
                        </p>
                      )}
                    </div>
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={
                    loginBusy ||
                    Boolean(activeLoginGuard?.locked) ||
                    activeLoginCooldownSeconds > 0
                  }
                  className="ios-primary-cta w-full min-h-[50px] px-5 py-3 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
                >
                  {activeLoginGuard?.locked ? (
                    <Lock className="h-4 w-4" />
                  ) : activeLoginCooldownSeconds > 0 ? (
                    <Clock className="h-4 w-4" />
                  ) : (
                    <KeyRound className="h-4 w-4" />
                  )}
                  <span className="tabular-nums">
                    {loginBusy
                      ? 'Verifying...'
                      : activeLoginGuard?.locked
                      ? 'Account Locked'
                      : activeLoginCooldownSeconds > 0
                      ? `Wait ${activeLoginCooldownSeconds}s...`
                      : getUiText(event, 'auth.signInBtn')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setUseMasterKeyRecovery(true);
                    setLoginError('');
                  }}
                  className="w-full min-h-[36px] text-xs font-semibold text-[#389BFF] hover:text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>{getUiText(event, 'auth.forgotPasscodeBtn')}</span>
                </button>
              </form>
            )}
          </div>
        )}

        {activeView === 'organizer' && organizerUnlocked && adminSessionToken && (
          <OrganizerConsole
            event={event}
            participants={participants}
            nextSerialNo={nextSerialNo}
            loggedInUsername={loggedInUsername || event.organizerUsername || 'admin'}
            initialAdminToken={adminSessionToken}
            cloudStatus={cloudStatus}
            stageState={stageState}
            stageServerNow={stageServerNow}
            onStageStateChange={setStageState}
            onAdminTokenChange={setAdminSessionToken}
            onAdminIdentitySaved={(u, d) => {
              setLoggedInUsername(u);
              setEvent((prev) => ({
                ...prev,
                organizerUsername: u,
                organizerDeskName: d,
              }));
            }}
            onUpdateEvent={setEvent}
            onRegisterByAdmin={(data) =>
              handleRegisterByFrontOffice(
                data,
                event.organizerUsername || loggedInUsername || 'admin',
                'admin',
                event.organizerDeskName || 'Admin Control Desk'
              )
            }
            onConfirmPayment={handleConfirmPayment}
            onUpdateFormStatus={handleUpdateFormStatus}
            onUpdateParticipant={handleUpdateParticipant}
            onDeleteParticipant={handleDeleteParticipant}
            onAddWalkIn={handleAddWalkIn}
            onSignOut={handleOrganizerSignOut}
            onBackHome={() => setActiveView('home')}
          />
        )}

        {activeView === 'role-console' &&
          organizerUnlocked &&
          staffSessionToken &&
          activeStaffUser && (
            <RoleUserConsole
              event={event}
              currentUser={activeStaffUser}
              participants={participants}
              nextSerialNo={nextSerialNo}
              authToken={staffSessionToken}
              cloudStatus={cloudStatus}
              stageState={stageState}
              stageServerNow={stageServerNow}
              onStageStateChange={setStageState}
              onUpdateEvent={handleStaffEventUpdate}
              onRegisterByStaff={handleRegisterByFrontOffice}
              onConfirmPayment={handleConfirmPayment}
              onUpdateFormStatus={handleUpdateFormStatus}
              onUpdateParticipant={handleUpdateParticipant}
              onSignOut={handleOrganizerSignOut}
              onBackHome={() => setActiveView('home')}
            />
          )}
      </main>
      <ToastNotificationViewport />
    </div>
  );
}
