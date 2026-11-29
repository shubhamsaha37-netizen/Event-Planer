import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  db,
  handleFirestoreError,
  isBootstrappedAdminUser,
  isOfflineOrUnavailableError,
  OperationType,
} from '../firebase';
import type {
  AccountLedgerEntry,
  CashHandoverRecord,
  EventConfig,
  JudgeScoreEntry,
  OnlineSettlementRecord,
  ParticipantRecord,
  PrizeAwardRecord,
  StageLineupItem,
  StageState,
  TeamUser,
} from '../types/event';

export interface CloudOperatorRequestRecord {
  uid: string;
  email: string;
  displayName?: string;
  requestedStaffUsername?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CloudOperatorRoleRecord {
  uid: string;
  email: string;
  displayName?: string;
  staffUsername?: string;
  active: boolean;
  approvedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export function sanitizeFirestoreId(raw: string, fallback = 'doc'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
  return cleaned || fallback;
}

function clampStr(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.length > maxLen ? value.slice(0, maxLen) : value;
}

function stripUndefinedDeep<T>(input: T): T {
  if (Array.isArray(input)) {
    return input
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (input && typeof input === 'object' && input.constructor === Object) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (v === undefined) continue;
      out[k] = stripUndefinedDeep(v);
    }
    return out as T;
  }
  return input;
}

function cleanStrList(list: unknown, maxItems: number, maxLen = 190): string[] | undefined {
  if (!Array.isArray(list)) return undefined;
  return list
    .filter((v): v is string => typeof v === 'string')
    .slice(0, maxItems)
    .map((v) => v.slice(0, maxLen));
}

function cleanNumberMap(obj: unknown): Record<string, number> | undefined {
  if (!obj || typeof obj !== 'object') return undefined;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const num = Number(v);
    if (Number.isFinite(num)) {
      out[k] = num;
    }
  }
  return out;
}

function cleanStringMap(obj: unknown, maxValueLen = 500): Record<string, string> | undefined {
  if (!obj || typeof obj !== 'object') return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (typeof v === 'string') {
      out[k] = v.slice(0, maxValueLen);
    }
  }
  return out;
}

export type PublicEventSectionKey = 'config' | 'display' | 'payment' | 'pricing';

export const PUBLIC_EVENT_SECTION_KEYS: PublicEventSectionKey[] = [
  'config',
  'display',
  'payment',
  'pricing',
];

export function buildPublicConfigPayload(
  event: EventConfig,
  uid: string,
  includeCreatedAt: boolean
): Record<string, unknown> {
  const customPosterUrl =
    typeof event.customPosterUrl === 'string' && event.customPosterUrl.length <= 380000
      ? event.customPosterUrl
      : '';

  const raw: Record<string, unknown> = {
    id: sanitizeFirestoreId(event.id || 'event-main', 'event-main'),
    uniqueRegPrefix: clampStr(event.uniqueRegPrefix, 20),
    title: clampStr(event.title?.trim() || 'Event', 200) || 'Event',
    subtitle: clampStr(event.subtitle, 300),
    dateLabel: clampStr(event.dateLabel, 120),
    timeLabel: clampStr(event.timeLabel, 120),
    venue: clampStr(event.venue, 200),
    city: clampStr(event.city, 120),
    posterPresetId: clampStr(event.posterPresetId, 64),
    posterLandscapeUrl: clampStr(event.posterLandscapeUrl, 500),
    posterPortraitUrl: clampStr(event.posterPortraitUrl, 500),
    customPosterUrl,
    backdropMode: event.backdropMode,
    backdropColor: clampStr(event.backdropColor, 32),
    backdropScrimOpacity: Number.isFinite(Number(event.backdropScrimOpacity))
      ? Number(event.backdropScrimOpacity)
      : 0.72,
    liveButtonLabel: clampStr(event.liveButtonLabel, 80),
    whatsappButtonLabel: clampStr(event.whatsappButtonLabel, 80),
    whatsappCommunityUrl: clampStr(event.whatsappCommunityUrl, 500),
    whatsappNumber: clampStr(event.whatsappNumber, 40),
    whatsappTeamName: clampStr(event.whatsappTeamName, 120),
    whatsappHours: clampStr(event.whatsappHours, 120),
    facebookLiveUrl: clampStr(event.facebookLiveUrl, 500),
    isLiveActive: Boolean(event.isLiveActive),
    registrationOpen: Boolean(event.registrationOpen),
    registrationClosedLabel: clampStr(event.registrationClosedLabel, 120),
    registrationClosedMessage: clampStr(event.registrationClosedMessage, 400),
    organizerUsername: clampStr(event.organizerUsername, 64),
    organizerDeskName: clampStr(event.organizerDeskName, 120),
    schedule: Array.isArray(event.schedule)
      ? event.schedule.slice(0, 100).map((s) => stripUndefinedDeep({ ...s }))
      : [],
    updatedByUid: sanitizeFirestoreId(uid),
    updatedAt: serverTimestamp(),
  };

  if (includeCreatedAt) {
    raw.createdAt = serverTimestamp();
  }
  return stripUndefinedDeep(raw);
}

export function buildPublicDisplayPayload(
  event: EventConfig,
  uid: string,
  includeCreatedAt: boolean
): Record<string, unknown> {
  const raw: Record<string, unknown> = {
    welcomeKicker: clampStr(event.welcomeKicker, 160),
    continueAsLabel: clampStr(event.continueAsLabel, 120),
    participantTabLabel: clampStr(event.participantTabLabel, 80),
    participantHintText: clampStr(event.participantHintText, 300),
    participantCtaLabel: clampStr(event.participantCtaLabel, 80),
    organizerTabLabel: clampStr(event.organizerTabLabel, 80),
    organizerHintText: clampStr(event.organizerHintText, 300),
    organizerCtaLabel: clampStr(event.organizerCtaLabel, 80),
    homeTextStyles: event.homeTextStyles
      ? stripUndefinedDeep({ ...event.homeTextStyles })
      : undefined,
    uiTexts: cleanStringMap(event.uiTexts, 500),
    updatedByUid: sanitizeFirestoreId(uid),
    updatedAt: serverTimestamp(),
  };

  if (includeCreatedAt) {
    raw.createdAt = serverTimestamp();
  }
  return stripUndefinedDeep(raw);
}

export function buildPublicPaymentPayload(
  event: EventConfig,
  uid: string,
  includeCreatedAt: boolean
): Record<string, unknown> {
  const customPaymentQrUrl =
    typeof event.customPaymentQrUrl === 'string' && event.customPaymentQrUrl.length <= 380000
      ? event.customPaymentQrUrl
      : '';

  const raw: Record<string, unknown> = {
    upiEnabled: Boolean(event.upiEnabled),
    activeOnlinePaymentMode: event.activeOnlinePaymentMode,
    customPaymentQrUrl,
    gatewayName: clampStr(event.gatewayName, 80),
    gatewayUrl: clampStr(event.gatewayUrl, 500),
    razorpayMode: event.razorpayMode,
    razorpayKeyId: clampStr(event.razorpayKeyId, 100),
    razorpayTestKeyId: clampStr(event.razorpayTestKeyId, 100),
    razorpayLiveKeyId: clampStr(event.razorpayLiveKeyId, 100),
    razorpayCheckoutName: clampStr(event.razorpayCheckoutName, 120),
    razorpayThemeColor: clampStr(event.razorpayThemeColor, 24),
    autoConfirmRazorpay: Boolean(event.autoConfirmRazorpay),
    autoVerifyRazorpay: Boolean(event.autoVerifyRazorpay),
    upiLabel: clampStr(event.upiLabel, 120),
    upiDescription: clampStr(event.upiDescription, 300),
    registrationFee: clampStr(event.registrationFee, 40),
    upiId: clampStr(event.upiId, 120),
    upiPayeeName: clampStr(event.upiPayeeName, 120),
    requireUtr: Boolean(event.requireUtr),
    paymentInstructions: clampStr(event.paymentInstructions, 600),
    cashEnabled: Boolean(event.cashEnabled),
    defaultCashAmount: clampStr(event.defaultCashAmount, 40),
    allowCustomCashAmount: Boolean(event.allowCustomCashAmount),
    updatedByUid: sanitizeFirestoreId(uid),
    updatedAt: serverTimestamp(),
  };

  if (includeCreatedAt) {
    raw.createdAt = serverTimestamp();
  }
  return stripUndefinedDeep(raw);
}

export function buildPublicPricingPayload(
  event: EventConfig,
  uid: string,
  includeCreatedAt: boolean
): Record<string, unknown> {
  const raw: Record<string, unknown> = {
    subjectOptions: cleanStrList(event.subjectOptions, 100),
    maxSelectableSubjects: Number.isFinite(Number(event.maxSelectableSubjects))
      ? Number(event.maxSelectableSubjects)
      : 0,
    subjectPricingMode: event.subjectPricingMode,
    pairedSlabTiers: event.pairedSlabTiers ? cleanNumberMap(event.pairedSlabTiers) : undefined,
    extraSubjectAbove6Fee: Number.isFinite(Number(event.extraSubjectAbove6Fee))
      ? Number(event.extraSubjectAbove6Fee)
      : 50,
    pricingSchemaVersion: Number.isFinite(Number(event.pricingSchemaVersion))
      ? Number(event.pricingSchemaVersion)
      : 2,
    subjectFees: cleanNumberMap(event.subjectFees),
    subjectCountTiers: cleanNumberMap(event.subjectCountTiers),
    allSubjectsUseSum: Boolean(event.allSubjectsUseSum),
    specialSubjectOptions: cleanStrList(event.specialSubjectOptions, 100),
    maxSelectableSpecialSubjects: Number.isFinite(Number(event.maxSelectableSpecialSubjects))
      ? Number(event.maxSelectableSpecialSubjects)
      : 0,
    specialSubjectPricingMode: event.specialSubjectPricingMode,
    specialPairedSlabTiers: event.specialPairedSlabTiers
      ? cleanNumberMap(event.specialPairedSlabTiers)
      : undefined,
    specialExtraSubjectAbove6Fee: Number.isFinite(Number(event.specialExtraSubjectAbove6Fee))
      ? Number(event.specialExtraSubjectAbove6Fee)
      : 50,
    specialSubjectFees: cleanNumberMap(event.specialSubjectFees),
    specialSubjectCountTiers: cleanNumberMap(event.specialSubjectCountTiers),
    specialAllSubjectsUseSum: Boolean(event.specialAllSubjectsUseSum),
    baseRegistrationFee: Number.isFinite(Number(event.baseRegistrationFee))
      ? Number(event.baseRegistrationFee)
      : 0,
    onlineProcessingFeeEnabled: Boolean(event.onlineProcessingFeeEnabled),
    onlineProcessingFeeMode: event.onlineProcessingFeeMode || 'flat',
    onlineProcessingFeeValue: Number.isFinite(Number(event.onlineProcessingFeeValue))
      ? Number(event.onlineProcessingFeeValue)
      : 0,
    onlineProcessingFeeLabel: clampStr(event.onlineProcessingFeeLabel, 120),
    cashUseCalculatedFee: Boolean(event.cashUseCalculatedFee),
    updatedByUid: sanitizeFirestoreId(uid),
    updatedAt: serverTimestamp(),
  };

  if (includeCreatedAt) {
    raw.createdAt = serverTimestamp();
  }
  return stripUndefinedDeep(raw);
}

export function buildPublicSectionPayload(
  section: PublicEventSectionKey,
  event: EventConfig,
  uid: string,
  includeCreatedAt: boolean
): Record<string, unknown> {
  if (section === 'config') return buildPublicConfigPayload(event, uid, includeCreatedAt);
  if (section === 'display') return buildPublicDisplayPayload(event, uid, includeCreatedAt);
  if (section === 'payment') return buildPublicPaymentPayload(event, uid, includeCreatedAt);
  return buildPublicPricingPayload(event, uid, includeCreatedAt);
}

export function extractPublicSectionFingerprints(
  event: EventConfig
): Record<PublicEventSectionKey, string> {
  const stripMeta = (obj: Record<string, unknown>) => {
    delete obj.updatedByUid;
    delete obj.updatedAt;
    return JSON.stringify(obj);
  };
  return {
    config: stripMeta(buildPublicConfigPayload(event, 'fp', false)),
    display: stripMeta(buildPublicDisplayPayload(event, 'fp', false)),
    payment: stripMeta(buildPublicPaymentPayload(event, 'fp', false)),
    pricing: stripMeta(buildPublicPricingPayload(event, 'fp', false)),
  };
}

export function extractStablePublicEventFingerprint(event: EventConfig): string {
  return JSON.stringify(extractPublicSectionFingerprints(event));
}

export function buildPrivateEventPayload(
  event: EventConfig,
  uid: string,
  includeCreatedAt: boolean,
  isAdminUser: boolean
): Record<string, unknown> {
  const cashHandovers: CashHandoverRecord[] = Array.isArray(event.cashHandovers)
    ? event.cashHandovers.slice(0, 500).map((h) => stripUndefinedDeep({ ...h }))
    : [];
  const onlineSettlements: OnlineSettlementRecord[] = Array.isArray(event.onlineSettlements)
    ? event.onlineSettlements.slice(0, 500).map((s) => stripUndefinedDeep({ ...s }))
    : [];
  const accountLedgerEntries: AccountLedgerEntry[] = Array.isArray(event.accountLedgerEntries)
    ? event.accountLedgerEntries.slice(0, 1000).map((e) => stripUndefinedDeep({ ...e }))
    : [];

  if (!isAdminUser) {
    return stripUndefinedDeep({
      cashHandovers,
      onlineSettlements,
      accountLedgerEntries,
      updatedByUid: sanitizeFirestoreId(uid),
      updatedAt: serverTimestamp(),
    });
  }

  const teamUsers: TeamUser[] = Array.isArray(event.teamUsers)
    ? event.teamUsers.slice(0, 100).map((u) => stripUndefinedDeep({ ...u }))
    : [];

  const raw: Record<string, unknown> = {
    teamUsers,
    cashHandovers,
    onlineSettlements,
    accountLedgerEntries,
    formStatusLabel: clampStr(event.formStatusLabel, 80),
    formStatusPresets: cleanStrList(event.formStatusPresets, 50, 80),
    defaultSubmittedFormStatus: clampStr(event.defaultSubmittedFormStatus, 80),
    defaultConfirmedFormStatus: clampStr(event.defaultConfirmedFormStatus, 80),
    updatedByUid: sanitizeFirestoreId(uid),
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) {
    raw.createdAt = serverTimestamp();
  }
  return stripUndefinedDeep(raw);
}

export function extractStablePrivateEventFingerprint(event: EventConfig): string {
  const copy = buildPrivateEventPayload(event, 'fp', false, true);
  delete copy.updatedByUid;
  delete copy.updatedAt;
  return JSON.stringify(copy);
}

export function buildRegistrationPayload(
  rec: ParticipantRecord,
  uid: string,
  includeCreatedAt: boolean
): { docId: string; data: Record<string, unknown> } {
  const docId = sanitizeFirestoreId(rec.id || rec.passCode, `reg_${Date.now()}`);
  const safeProof =
    typeof rec.paymentProofUrl === 'string' && rec.paymentProofUrl.length <= 720000
      ? rec.paymentProofUrl
      : undefined;

  const raw: Record<string, unknown> = {
    id: docId,
    serialNo: Number.isFinite(Number(rec.serialNo)) && Number(rec.serialNo) >= 1
      ? Math.round(Number(rec.serialNo))
      : 1,
    passCode: clampStr(rec.passCode?.trim() || docId, 64) || docId,
    fullName: clampStr(rec.fullName?.trim() || 'Participant', 160) || 'Participant',
    nameBengali: clampStr(rec.nameBengali, 160),
    nameEnglish: clampStr(rec.nameEnglish, 160),
    fatherName: clampStr(rec.fatherName, 160),
    dob: clampStr(rec.dob, 40),
    studentClass: clampStr(rec.studentClass, 40),
    schoolName: clampStr(rec.schoolName, 200),
    address: clampStr(rec.address, 400),
    phone: clampStr(rec.phone || '', 32) ?? '',
    email: clampStr(rec.email, 200),
    division: clampStr(rec.division, 64),
    subjects: cleanStrList(rec.subjects, 50, 120),
    specialSubjects: cleanStrList(rec.specialSubjects, 50, 120),
    applicantSignature: clampStr(rec.applicantSignature, 200),
    tier: clampStr(rec.tier, 64),
    paymentMethod: rec.paymentMethod === 'Cash' ? 'Cash' : 'Online',
    paymentStatus: rec.paymentStatus === 'processing' ? 'processing' : 'confirmed',
    paymentUniqueCode: clampStr(rec.paymentUniqueCode, 80),
    paymentChannel: clampStr(rec.paymentChannel, 80),
    paymentRef: clampStr(rec.paymentRef, 160),
    paymentProofUrl: safeProof,
    paidAmount: clampStr(rec.paidAmount, 40),
    razorpayOrderId: clampStr(rec.razorpayOrderId, 120),
    razorpayPaymentId: clampStr(rec.razorpayPaymentId, 120),
    razorpaySignatureVerified:
      typeof rec.razorpaySignatureVerified === 'boolean'
        ? rec.razorpaySignatureVerified
        : undefined,
    cashAmount: clampStr(rec.cashAmount, 40),
    collectedBy: clampStr(rec.collectedBy, 80),
    submittedByName: clampStr(rec.submittedByName, 120),
    registeredByRole: clampStr(rec.registeredByRole, 40),
    formStatus: clampStr(rec.formStatus, 80),
    scrutinyNote: clampStr(rec.scrutinyNote, 500),
    registeredAt: Number.isFinite(Number(rec.registeredAt))
      ? Number(rec.registeredAt)
      : Date.now(),
    updatedByUid: sanitizeFirestoreId(uid),
    updatedAt: serverTimestamp(),
  };

  if (includeCreatedAt) {
    raw.createdAt = serverTimestamp();
  }
  return { docId, data: stripUndefinedDeep(raw) };
}

export function extractStableRegistrationFingerprint(rec: ParticipantRecord): string {
  const { data } = buildRegistrationPayload(rec, 'fp', false);
  delete data.updatedByUid;
  delete data.updatedAt;
  return JSON.stringify(data);
}

export function buildStageConfigPayload(
  stageState: StageState,
  uid: string,
  includeCreatedAt: boolean,
  isAdminUser: boolean
): Record<string, unknown> {
  if (!isAdminUser) {
    return stripUndefinedDeep({
      activeLineupId: stageState.activeLineupId
        ? sanitizeFirestoreId(stageState.activeLineupId)
        : null,
      judgeHeartbeats: cleanNumberMap(stageState.judgeHeartbeats) || {},
      stageUpdatedAt: Number(stageState.updatedAt) || Date.now(),
      updatedByUid: sanitizeFirestoreId(uid),
      updatedAt: serverTimestamp(),
    });
  }

  const raw: Record<string, unknown> = {
    config: stripUndefinedDeep({ ...stageState.config }),
    activeLineupId: stageState.activeLineupId
      ? sanitizeFirestoreId(stageState.activeLineupId)
      : null,
    judgeHeartbeats: cleanNumberMap(stageState.judgeHeartbeats) || {},
    stageUpdatedAt: Number(stageState.updatedAt) || Date.now(),
    updatedByUid: sanitizeFirestoreId(uid),
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) {
    raw.createdAt = serverTimestamp();
  }
  return stripUndefinedDeep(raw);
}

export function buildStageLineupPayload(
  item: StageLineupItem,
  uid: string,
  includeCreatedAt: boolean
): { docId: string; data: Record<string, unknown> } {
  const docId = sanitizeFirestoreId(item.id, `lineup_${Date.now()}`);
  const raw: Record<string, unknown> = {
    id: docId,
    participantId: clampStr(item.participantId || docId, 128) || docId,
    passCode: clampStr(item.passCode || docId, 64) || docId,
    participantName: clampStr(item.participantName || 'Participant', 160) || 'Participant',
    nameBengali: clampStr(item.nameBengali, 160),
    schoolName: clampStr(item.schoolName, 200),
    studentClass: clampStr(item.studentClass, 40),
    division: clampStr(item.division || '', 64) ?? '',
    subject: clampStr(item.subject || 'Subject', 120) || 'Subject',
    subjectSection:
      item.subjectSection === 'Special (#10)' ? 'Special (#10)' : 'Regular (#9)',
    orderNo: Number(item.orderNo) || 1,
    status: item.status || 'queued',
    scheduledDate: clampStr(item.scheduledDate, 40),
    scheduledStartTime: clampStr(item.scheduledStartTime, 40),
    scheduledEndTime: clampStr(item.scheduledEndTime, 40),
    stageName: clampStr(item.stageName, 120),
    announcedAt: Number.isFinite(Number(item.announcedAt)) ? Number(item.announcedAt) : undefined,
    completedAt: Number.isFinite(Number(item.completedAt)) ? Number(item.completedAt) : undefined,
    updatedByUid: sanitizeFirestoreId(uid),
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) {
    raw.createdAt = serverTimestamp();
  }
  return { docId, data: stripUndefinedDeep(raw) };
}

export function buildStageScorePayload(
  score: JudgeScoreEntry,
  uid: string,
  includeCreatedAt: boolean
): { docId: string; data: Record<string, unknown> } {
  const docId = sanitizeFirestoreId(score.id, `score_${Date.now()}`);
  const maxScore = Math.max(5, Math.min(100, Math.round(Number(score.maxScore) || 100)));
  const clampedScore = Math.max(0, Math.min(maxScore, Number(score.score) || 0));
  const raw: Record<string, unknown> = {
    id: docId,
    lineupItemId: sanitizeFirestoreId(score.lineupItemId),
    participantId: clampStr(score.participantId || docId, 128) || docId,
    passCode: clampStr(score.passCode || docId, 64) || docId,
    subject: clampStr(score.subject || 'Subject', 120) || 'Subject',
    division: clampStr(score.division || '', 64) ?? '',
    judgeUsername: clampStr(score.judgeUsername || 'judge', 64) || 'judge',
    judgeName: clampStr(score.judgeName || score.judgeUsername || 'Judge', 120) || 'Judge',
    score: clampedScore,
    maxScore,
    categoryScores: Array.isArray(score.categoryScores)
      ? score.categoryScores.slice(0, 10).map((c) => stripUndefinedDeep({ ...c }))
      : undefined,
    locked: Boolean(score.locked),
    submittedAt: Number(score.submittedAt) || Date.now(),
    reopenedByAdmin:
      typeof score.reopenedByAdmin === 'boolean' ? score.reopenedByAdmin : undefined,
    reopenedAt: Number.isFinite(Number(score.reopenedAt)) ? Number(score.reopenedAt) : undefined,
    adminEditedBy: clampStr(score.adminEditedBy, 120),
    adminEditedAt: Number.isFinite(Number(score.adminEditedAt))
      ? Number(score.adminEditedAt)
      : undefined,
    adminEditNote: clampStr(score.adminEditNote, 300),
    updatedByUid: sanitizeFirestoreId(uid),
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) {
    raw.createdAt = serverTimestamp();
  }
  return { docId, data: stripUndefinedDeep(raw) };
}

export function buildStageAwardPayload(
  award: PrizeAwardRecord,
  uid: string,
  includeCreatedAt: boolean
): { docId: string; data: Record<string, unknown> } {
  const docId = sanitizeFirestoreId(award.lineupItemId);
  const raw: Record<string, unknown> = {
    lineupItemId: docId,
    prizeTitle: clampStr(award.prizeTitle || 'Prize', 160) || 'Prize',
    given: Boolean(award.given),
    givenAt: Number.isFinite(Number(award.givenAt)) ? Number(award.givenAt) : undefined,
    givenBy: clampStr(award.givenBy, 120),
    note: clampStr(award.note, 300),
    updatedByUid: sanitizeFirestoreId(uid),
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) {
    raw.createdAt = serverTimestamp();
  }
  return { docId, data: stripUndefinedDeep(raw) };
}

async function withOfflineRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (!isOfflineOrUnavailableError(error)) {
      throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 1800));
    return await fn();
  }
}

export async function ensureAdminCloudRole(user: User): Promise<boolean> {
  const uid = sanitizeFirestoreId(user.uid);
  const adminRef = doc(db, 'admins', uid);
  if (isBootstrappedAdminUser(user)) {
    try {
      const snap = await withOfflineRetry(() => getDoc(adminRef));
      if (!snap.exists()) {
        await setDoc(adminRef, {
          uid,
          email: (user.email || '').slice(0, 200),
          displayName: (user.displayName || 'Event Admin').slice(0, 120),
          grantedBy: 'bootstrapped',
          createdAt: serverTimestamp(),
        });
      }
    } catch (error) {
      if (isOfflineOrUnavailableError(error)) {
        // Bootstrapped admin is still verified by email claim in Firestore rules;
        // onSnapshot listeners will sync automatically once connection recovers.
        return true;
      }
      handleFirestoreError(error, OperationType.WRITE, `admins/${user.uid}`);
    }
    return true;
  }
  try {
    const snap = await withOfflineRetry(() => getDoc(adminRef));
    return snap.exists();
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      return false;
    }
    handleFirestoreError(error, OperationType.GET, `admins/${user.uid}`);
  }
}

export async function checkOperatorCloudStatus(user: User): Promise<{
  isAdmin: boolean;
  isOperator: boolean;
  requestStatus: 'none' | 'pending' | 'approved' | 'rejected';
}> {
  const isAdmin = await ensureAdminCloudRole(user);
  if (isAdmin) {
    return { isAdmin: true, isOperator: true, requestStatus: 'approved' };
  }
  const uid = sanitizeFirestoreId(user.uid);
  try {
    const opSnap = await withOfflineRetry(() => getDoc(doc(db, 'operators', uid)));
    if (opSnap.exists() && opSnap.data()?.active === true) {
      return { isAdmin: false, isOperator: true, requestStatus: 'approved' };
    }
  } catch (error) {
    if (!isOfflineOrUnavailableError(error)) {
      handleFirestoreError(error, OperationType.GET, `operators/${uid}`);
    }
  }
  try {
    const reqSnap = await withOfflineRetry(() =>
      getDoc(doc(db, 'operator_requests', uid))
    );
    if (reqSnap.exists()) {
      const status = reqSnap.data()?.status;
      if (status === 'pending' || status === 'approved' || status === 'rejected') {
        return { isAdmin: false, isOperator: false, requestStatus: status };
      }
    }
  } catch (error) {
    if (!isOfflineOrUnavailableError(error)) {
      handleFirestoreError(error, OperationType.GET, `operator_requests/${uid}`);
    }
  }
  return { isAdmin: false, isOperator: false, requestStatus: 'none' };
}

export async function submitOperatorCloudSyncRequest(
  user: User,
  staffUsername?: string
): Promise<void> {
  const uid = sanitizeFirestoreId(user.uid);
  const path = `operator_requests/${uid}`;
  const reqRef = doc(db, 'operator_requests', uid);
  try {
    const snap = await getDoc(reqRef);
    const displayName = (user.displayName || user.email || 'Staff').slice(0, 120);
    const cleanStaffUsername = staffUsername ? staffUsername.slice(0, 64) : undefined;
    if (snap.exists()) {
      await updateDoc(
        reqRef,
        stripUndefinedDeep({
          displayName,
          requestedStaffUsername: cleanStaffUsername,
          status: 'pending',
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      await setDoc(
        reqRef,
        stripUndefinedDeep({
          uid,
          email: (user.email || '').slice(0, 200),
          displayName,
          requestedStaffUsername: cleanStaffUsername,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminApproveOperatorRequest(
  adminUser: User,
  reqItem: CloudOperatorRequestRecord,
  staffUsername?: string
): Promise<void> {
  const uid = sanitizeFirestoreId(reqItem.uid);
  const opRef = doc(db, 'operators', uid);
  const reqRef = doc(db, 'operator_requests', uid);
  try {
    const opSnap = await getDoc(opRef);
    const opPayload = stripUndefinedDeep({
      uid,
      email: (reqItem.email || '').slice(0, 200),
      displayName: clampStr(reqItem.displayName, 120),
      staffUsername: clampStr(
        staffUsername || reqItem.requestedStaffUsername,
        64
      ),
      active: true,
      approvedBy: sanitizeFirestoreId(adminUser.uid),
      updatedAt: serverTimestamp(),
    });
    if (opSnap.exists()) {
      await updateDoc(opRef, opPayload);
    } else {
      await setDoc(opRef, {
        ...opPayload,
        createdAt: serverTimestamp(),
      });
    }

    const reqSnap = await getDoc(reqRef);
    if (reqSnap.exists()) {
      await updateDoc(reqRef, {
        status: 'approved',
        requestedStaffUsername: clampStr(
          staffUsername || reqItem.requestedStaffUsername || '',
          64
        ),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `operators/${uid}`);
  }
}

export async function adminToggleOperatorActive(
  adminUser: User,
  opItem: CloudOperatorRoleRecord,
  nextActive: boolean
): Promise<void> {
  const uid = sanitizeFirestoreId(opItem.uid);
  const opRef = doc(db, 'operators', uid);
  try {
    await updateDoc(opRef, {
      active: nextActive,
      approvedBy: sanitizeFirestoreId(adminUser.uid),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `operators/${uid}`);
  }
}

export async function adminRejectOperatorRequest(
  uidRaw: string
): Promise<void> {
  const uid = sanitizeFirestoreId(uidRaw);
  try {
    await updateDoc(doc(db, 'operator_requests', uid), {
      status: 'rejected',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `operator_requests/${uid}`);
  }
}

export async function adminRemoveOperator(uidRaw: string): Promise<void> {
  const uid = sanitizeFirestoreId(uidRaw);
  try {
    await deleteDoc(doc(db, 'operators', uid));
    try {
      await deleteDoc(doc(db, 'operator_requests', uid));
    } catch {
      // Request doc may not exist if removed previously
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `operators/${uid}`);
  }
}

export async function upsertPublicEventSection(
  section: PublicEventSectionKey,
  event: EventConfig,
  uid: string,
  knownExists?: boolean
): Promise<void> {
  const path = `event_public/${section}`;
  const ref = doc(db, 'event_public', section);
  try {
    let exists = knownExists;
    if (exists === undefined) {
      const snap = await getDoc(ref);
      exists = snap.exists();
    }
    if (!exists) {
      await setDoc(ref, buildPublicSectionPayload(section, event, uid, true));
    } else {
      await updateDoc(ref, buildPublicSectionPayload(section, event, uid, false));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function upsertPublicEventConfig(
  event: EventConfig,
  uid: string,
  sections: PublicEventSectionKey[] = PUBLIC_EVENT_SECTION_KEYS,
  knownExistsMap?: Partial<Record<PublicEventSectionKey, boolean>>
): Promise<void> {
  for (const section of sections) {
    await upsertPublicEventSection(
      section,
      event,
      uid,
      knownExistsMap?.[section]
    );
  }
}

export async function upsertPrivateEventState(
  event: EventConfig,
  uid: string,
  isAdminUser: boolean
): Promise<void> {
  const ref = doc(db, 'event_private', 'state');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      if (!isAdminUser) return;
      await setDoc(ref, buildPrivateEventPayload(event, uid, true, true));
    } else {
      await updateDoc(ref, buildPrivateEventPayload(event, uid, false, isAdminUser));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'event_private/state');
  }
}

export async function upsertRegistrationDoc(
  rec: ParticipantRecord,
  uid: string,
  knownExists?: boolean
): Promise<void> {
  const { docId, data } = buildRegistrationPayload(rec, uid, false);
  const ref = doc(db, 'registrations', docId);
  try {
    let exists = knownExists;
    if (exists === undefined) {
      const snap = await getDoc(ref);
      exists = snap.exists();
    }
    if (!exists) {
      const { data: createData } = buildRegistrationPayload(rec, uid, true);
      await setDoc(ref, createData);
    } else {
      await updateDoc(ref, data);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `registrations/${docId}`);
  }
}

export async function deleteRegistrationDoc(regId: string): Promise<void> {
  const docId = sanitizeFirestoreId(regId);
  try {
    await deleteDoc(doc(db, 'registrations', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `registrations/${docId}`);
  }
}

export async function syncStageStateToFirestore(
  stageState: StageState,
  uid: string,
  isAdminUser: boolean,
  knownLineupIds: Set<string>,
  knownScoreMap: Map<string, JudgeScoreEntry>,
  knownAwardIds: Set<string>,
  options: {
    syncConfig?: boolean;
    syncCollections?: boolean;
    canDeleteLineup?: boolean;
    canDeleteAwards?: boolean;
  } = {
    syncConfig: true,
    syncCollections: true,
    canDeleteLineup: true,
    canDeleteAwards: true,
  }
): Promise<void> {
  if (options.syncConfig) {
    const cfgRef = doc(db, 'stage_config', 'main');
    try {
      const snap = await getDoc(cfgRef);
      if (!snap.exists()) {
        await setDoc(
          cfgRef,
          buildStageConfigPayload(stageState, uid, true, true)
        );
      } else {
        await updateDoc(
          cfgRef,
          buildStageConfigPayload(stageState, uid, false, isAdminUser)
        );
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'stage_config/main');
    }
  }

  if (!options.syncCollections) return;

  const lineupIdsInState = new Set<string>();
  for (const item of stageState.lineup) {
    const { docId, data } = buildStageLineupPayload(item, uid, false);
    lineupIdsInState.add(docId);
    const itemRef = doc(db, 'stage_lineup', docId);
    try {
      if (knownLineupIds.has(docId)) {
        await updateDoc(itemRef, data);
      } else {
        const snap = await getDoc(itemRef);
        if (snap.exists()) {
          await updateDoc(itemRef, data);
        } else {
          const { data: createData } = buildStageLineupPayload(item, uid, true);
          await setDoc(itemRef, createData);
        }
        knownLineupIds.add(docId);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `stage_lineup/${docId}`);
    }
  }

  // Delete removed lineup items only once initial snapshot has settled
  if (options.canDeleteLineup !== false) {
    for (const existingId of Array.from(knownLineupIds)) {
      if (!lineupIdsInState.has(existingId)) {
        try {
          await deleteDoc(doc(db, 'stage_lineup', existingId));
          knownLineupIds.delete(existingId);
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, `stage_lineup/${existingId}`);
        }
      }
    }
  }

  // Sync scores for lineup items present
  for (const score of stageState.scores) {
    const lineupId = sanitizeFirestoreId(score.lineupItemId);
    if (!lineupIdsInState.has(lineupId) && !knownLineupIds.has(lineupId)) continue;
    const { docId, data } = buildStageScorePayload(score, uid, false);
    const scoreRef = doc(db, 'stage_scores', docId);
    const prevKnown = knownScoreMap.get(docId);
    if (prevKnown && prevKnown.locked && !isAdminUser) {
      // Non-admin operators cannot overwrite locked scores
      continue;
    }
    try {
      if (prevKnown) {
        await updateDoc(scoreRef, data);
      } else {
        const snap = await getDoc(scoreRef);
        if (snap.exists()) {
          if (snap.data()?.locked === true && !isAdminUser) continue;
          await updateDoc(scoreRef, data);
        } else {
          const { data: createData } = buildStageScorePayload(score, uid, true);
          await setDoc(scoreRef, createData);
        }
      }
      knownScoreMap.set(docId, { ...score, id: docId });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `stage_scores/${docId}`);
    }
  }

  // Sync awards
  const awardsMap = stageState.prizeAwards || {};
  const awardIdsInState = new Set<string>();
  for (const award of Object.values(awardsMap)) {
    const lineupId = sanitizeFirestoreId(award.lineupItemId);
    if (!lineupIdsInState.has(lineupId) && !knownLineupIds.has(lineupId)) continue;
    const { docId, data } = buildStageAwardPayload(award, uid, false);
    awardIdsInState.add(docId);
    const awardRef = doc(db, 'stage_awards', docId);
    try {
      if (knownAwardIds.has(docId)) {
        await updateDoc(awardRef, data);
      } else {
        const snap = await getDoc(awardRef);
        if (snap.exists()) {
          await updateDoc(awardRef, data);
        } else {
          const { data: createData } = buildStageAwardPayload(award, uid, true);
          await setDoc(awardRef, createData);
        }
        knownAwardIds.add(docId);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `stage_awards/${docId}`);
    }
  }

  // Delete cleared awards (Admin only)
  if (isAdminUser && options.canDeleteAwards !== false) {
    for (const existingAwardId of Array.from(knownAwardIds)) {
      if (!awardIdsInState.has(existingAwardId)) {
        try {
          await deleteDoc(doc(db, 'stage_awards', existingAwardId));
          knownAwardIds.delete(existingAwardId);
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, `stage_awards/${existingAwardId}`);
        }
      }
    }
  }
}

export function subscribePublicEventConfig(
  onData: (
    raw: Partial<EventConfig> | null,
    existsMap: Record<PublicEventSectionKey, boolean>
  ) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const docsData: Record<PublicEventSectionKey, Partial<EventConfig> | null> = {
    config: null,
    display: null,
    payment: null,
    pricing: null,
  };
  const settled = new Set<PublicEventSectionKey>();

  const emitCombined = () => {
    if (settled.size < PUBLIC_EVENT_SECTION_KEYS.length) {
      return;
    }
    const existsMap: Record<PublicEventSectionKey, boolean> = {
      config: docsData.config !== null,
      display: docsData.display !== null,
      payment: docsData.payment !== null,
      pricing: docsData.pricing !== null,
    };
    const hasAny =
      existsMap.config ||
      existsMap.display ||
      existsMap.payment ||
      existsMap.pricing;
    if (!hasAny) {
      onData(null, existsMap);
      return;
    }
    const combined: Partial<EventConfig> = {
      ...(docsData.pricing || {}),
      ...(docsData.payment || {}),
      ...(docsData.display || {}),
      ...(docsData.config || {}),
    };
    onData(combined, existsMap);
  };

  const unsubs = PUBLIC_EVENT_SECTION_KEYS.map((section) => {
    const path = `event_public/${section}`;
    return onSnapshot(
      doc(db, 'event_public', section),
      (snap) => {
        docsData[section] = snap.exists()
          ? (snap.data() as Partial<EventConfig>)
          : null;
        settled.add(section);
        emitCombined();
      },
      (error) => {
        if (onError) {
          onError(error);
        } else {
          handleFirestoreError(error, OperationType.GET, path);
        }
      }
    );
  });

  return () => {
    for (const unsub of unsubs) {
      unsub();
    }
  };
}

export function subscribePrivateEventState(
  onData: (raw: Partial<EventConfig> | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'event_private/state';
  return onSnapshot(
    doc(db, 'event_private', 'state'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data() as Partial<EventConfig>);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.GET, path);
      }
    }
  );
}

export function subscribeRegistrations(
  onData: (records: ParticipantRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'registrations';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const list: ParticipantRecord[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as ParticipantRecord);
      });
      onData(list);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

export function subscribeStageConfig(
  onData: (
    data: {
      config?: StageState['config'];
      activeLineupId?: string | null;
      judgeHeartbeats?: Record<string, number>;
      stageUpdatedAt?: number;
    } | null
  ) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'stage_config/main';
  return onSnapshot(
    doc(db, 'stage_config', 'main'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(
        snap.data() as {
          config?: StageState['config'];
          activeLineupId?: string | null;
          judgeHeartbeats?: Record<string, number>;
          stageUpdatedAt?: number;
        }
      );
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.GET, path);
      }
    }
  );
}

export function subscribeStageLineup(
  onData: (items: StageLineupItem[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'stage_lineup';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const items: StageLineupItem[] = [];
      snapshot.forEach((docSnap) => {
        items.push(docSnap.data() as StageLineupItem);
      });
      items.sort((a, b) => (a.orderNo || 0) - (b.orderNo || 0));
      onData(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

export function subscribeStageScores(
  onData: (scores: JudgeScoreEntry[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'stage_scores';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const scores: JudgeScoreEntry[] = [];
      snapshot.forEach((docSnap) => {
        scores.push(docSnap.data() as JudgeScoreEntry);
      });
      onData(scores);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

export function subscribeStageAwards(
  onData: (awards: Record<string, PrizeAwardRecord>) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'stage_awards';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const map: Record<string, PrizeAwardRecord> = {};
      snapshot.forEach((docSnap) => {
        const rec = docSnap.data() as PrizeAwardRecord;
        if (rec?.lineupItemId) {
          map[rec.lineupItemId] = rec;
        }
      });
      onData(map);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

export function subscribeOperatorRequests(
  onData: (requests: CloudOperatorRequestRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'operator_requests';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const list: CloudOperatorRequestRecord[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as CloudOperatorRequestRecord);
      });
      onData(list);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

export function subscribeOperatorsList(
  onData: (operators: CloudOperatorRoleRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'operators';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const list: CloudOperatorRoleRecord[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as CloudOperatorRoleRecord);
      });
      onData(list);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

export function subscribeMyOperatorStatus(
  uidRaw: string,
  onData: (rec: CloudOperatorRoleRecord | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const uid = sanitizeFirestoreId(uidRaw);
  const path = `operators/${uid}`;
  return onSnapshot(
    doc(db, 'operators', uid),
    (snap) => {
      onData(snap.exists() ? (snap.data() as CloudOperatorRoleRecord) : null);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.GET, path);
      }
    }
  );
}

export function subscribeMyOperatorRequest(
  uidRaw: string,
  onData: (rec: CloudOperatorRequestRecord | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const uid = sanitizeFirestoreId(uidRaw);
  const path = `operator_requests/${uid}`;
  return onSnapshot(
    doc(db, 'operator_requests', uid),
    (snap) => {
      onData(snap.exists() ? (snap.data() as CloudOperatorRequestRecord) : null);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.GET, path);
      }
    }
  );
}
