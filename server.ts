import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { PDFDocument } from 'pdf-lib';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const PAYMENT_TOKEN_TTL_MS = 1000 * 60 * 15; // 15 minutes
const AUTH_WINDOW_MS = 1000 * 60 * 5; // 5 minutes
const MAX_AUTH_FAILURES_PER_WINDOW = 25;
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_COOLDOWN_MS_BY_ATTEMPT = [
  5 * 1000, // after 1st failure: 5s
  10 * 1000, // after 2nd failure: 10s
  20 * 1000, // after 3rd failure: 20s
  30 * 1000, // after 4th failure: 30s (next failure locks)
];

const SESSION_SIGNING_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const APP_DATA_DIR = path.resolve(__dirname, '.app-data');
const TEMPLATE_PDF_PATH = path.resolve(APP_DATA_DIR, 'form-template.pdf');
const TEMPLATE_META_PATH = path.resolve(APP_DATA_DIR, 'form-template-meta.json');
const FORM_BG_IMAGE_PATH = path.resolve(APP_DATA_DIR, 'form-bg-image.bin');
const FORM_BG_META_PATH = path.resolve(APP_DATA_DIR, 'form-bg-meta.json');
const ADMIN_AUTH_PATH = path.resolve(APP_DATA_DIR, 'admin-auth.json');
const STAFF_PINS_PATH = path.resolve(APP_DATA_DIR, 'staff-pins.json');
const LOGIN_LOCKOUTS_PATH = path.resolve(APP_DATA_DIR, 'login-lockouts.json');
const POLICY_PATH = path.resolve(APP_DATA_DIR, 'event-policy.json');
const PAYMENT_LEDGER_PATH = path.resolve(APP_DATA_DIR, 'payment-ledger.json');
const REGISTRATIONS_PATH = path.resolve(APP_DATA_DIR, 'registrations.json');
const STAGE_STATE_PATH = path.resolve(APP_DATA_DIR, 'stage-state.json');
const MAX_TEMPLATE_PDF_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_FORM_BG_BYTES = 8 * 1024 * 1024; // 8 MB

type StampPosition = 'top-right' | 'top-left' | 'top-center' | 'bottom-right';
type FormBgBlendStyle = 'watermark' | 'tint' | 'multiply';
type RazorpayEnvMode = 'test' | 'live';
type OnlinePaymentMode = 'qr' | 'gateway' | 'upi_redirect';
type SubjectPricingMode = 'paired_slab' | 'per_subject' | 'count_tier';

interface StoredPdfTemplateMeta {
  fileName: string;
  pageCount: number;
  sizeBytes: number;
  updatedAt: number;
  stampPosition: StampPosition;
}

interface StoredFormBgMeta {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  opacity: number;
  blendStyle: FormBgBlendStyle;
  updatedAt: number;
}

interface AdminAuthState {
  claimedHash: string | null;
  claimedSalt: string | null;
  overriddenByAdmin: boolean;
  masterKeyHash: string | null;
  masterKeySalt: string | null;
  masterKeyHint: string | null;
  masterKeyCreatedAt: number | null;
}

interface StaffPinRecord {
  salt: string;
  hash: string;
  updatedAt: number;
}

interface AccountLockRecord {
  failedAttempts: number;
  cooldownUntil: number;
  locked: boolean;
  lockedAt?: number;
  lastAttemptAt?: number;
}

interface LoginLockoutsState {
  admin: AccountLockRecord;
  users: Record<string, AccountLockRecord>;
}

interface ServerPolicyState {
  registrationOpen: boolean;
  uniqueRegPrefix: string;
  upiEnabled: boolean;
  activeOnlinePaymentMode: OnlinePaymentMode;
  razorpayMode: RazorpayEnvMode;
  autoConfirmRazorpay: boolean;
  autoVerifyRazorpay: boolean;
  requireUtr: boolean;
  subjectOptions: string[];
  maxSelectableSubjects: number;
  subjectPricingMode: SubjectPricingMode;
  pairedSlabTiers: {
    tier1_2: number;
    tier3_4: number;
    tier5_6: number;
  };
  extraSubjectAbove6Fee: number;
  subjectFees: Record<string, number>;
  subjectCountTiers: Record<string, number>;
  allSubjectsUseSum: boolean;
  specialSubjectOptions: string[];
  maxSelectableSpecialSubjects: number;
  specialSubjectPricingMode: SubjectPricingMode;
  specialPairedSlabTiers: {
    tier1_2: number;
    tier3_4: number;
    tier5_6: number;
  };
  specialExtraSubjectAbove6Fee: number;
  specialSubjectFees: Record<string, number>;
  specialSubjectCountTiers: Record<string, number>;
  specialAllSubjectsUseSum: boolean;
  baseRegistrationFee: number;
  onlineProcessingFeeEnabled: boolean;
  onlineProcessingFeeMode: 'flat' | 'percent';
  onlineProcessingFeeValue: number;
  onlineProcessingFeeLabel: string;
  uiTexts: Record<string, string>;
  defaultSubmittedFormStatus: string;
  defaultConfirmedFormStatus: string;
  organizerUsername: string;
  organizerDeskName: string;
  whatsappButtonLabel: string;
  whatsappCommunityUrl: string;
  whatsappTeamName: string;
  staffUsers: {
    id: string;
    username: string;
    fullName?: string;
    role?: string;
    roleLabel?: string;
    permissions?: string[];
    categoryAccess?: Record<string, string>;
    active: boolean;
  }[];
  cashHandovers: {
    id: string;
    collectorKey: string;
    collectorLabel: string;
    amount: number;
    receivedAt: number;
    receivedBy: string;
    note?: string;
  }[];
  onlineSettlements: {
    id: string;
    amount: number;
    receivedAt: number;
    receivedBy: string;
    participantId?: string;
    reference?: string;
    note?: string;
  }[];
  accountLedgerEntries: {
    id: string;
    kind: 'income' | 'expense';
    title: string;
    category: string;
    mode: 'Cash' | 'Online';
    amount: number;
    partyName?: string;
    occurredAt: number;
    recordedBy: string;
    note?: string;
  }[];
}

interface IssuedOrderEntry {
  expectedAmountInPaise: number;
  subjectsHash: string;
  mode: RazorpayEnvMode;
  createdAt: number;
  used: boolean;
}

interface PaymentLedgerState {
  orders: Record<string, IssuedOrderEntry>;
  consumedPaymentIds: Record<string, { usedAt: number; passCode: string }>;
  consumedTokenIds: Record<string, number>;
}

interface ServerParticipantRecord {
  id: string;
  serialNo: number;
  passCode: string;
  fullName: string;
  nameBengali?: string;
  nameEnglish?: string;
  fatherName?: string;
  dob?: string;
  studentClass?: string;
  schoolName?: string;
  address?: string;
  phone: string;
  email: string;
  division?: string;
  subjects?: string[];
  specialSubjects?: string[];
  applicantSignature?: string;
  tier: 'General Entry' | 'VIP Lounge' | 'Workshop Access';
  paymentMethod: 'Online' | 'Cash';
  paymentStatus?: 'confirmed' | 'processing';
  paymentUniqueCode?: string;
  paymentChannel?: string;
  paymentRef?: string;
  paymentProofUrl?: string;
  paidAmount?: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignatureVerified?: boolean;
  cashAmount?: string;
  collectedBy?: string;
  submittedByName?: string;
  registeredByRole?: string;
  formStatus?: string;
  scrutinyNote?: string;
  registeredAt: number;
}

interface ServerRazorpaySlot {
  keyId: string | null;
  keySecret: string | null;
}

interface ServerRazorpayState {
  activeMode: RazorpayEnvMode;
  test: ServerRazorpaySlot;
  live: ServerRazorpaySlot;
}

const DEFAULT_SUBJECT_OPTIONS = [
  'সঙ্গীত প্রতিযোগিতা',
  'বসে আঁকো প্রতিযোগিতা',
  'আবৃত্তি প্রতিযোগিতা',
  'যোগাসন প্রতিযোগিতা',
  'তবলা লহরা প্রতিযোগিতা',
  'নৃত্য প্রতিযোগিতা',
  'রূপ ও সংলাপ প্রতিযোগিতা',
];

const DEFAULT_SPECIAL_SUBJECT_OPTIONS = [
  'বিশেষ কুইজ প্রতিযোগিতা',
  'তাৎক্ষণিক বক্তৃতা প্রতিযোগিতা',
];

const DEFAULT_POLICY_STATE: ServerPolicyState = {
  registrationOpen: true,
  uniqueRegPrefix: 'SU27',
  upiEnabled: true,
  activeOnlinePaymentMode: 'gateway',
  razorpayMode: 'test',
  autoConfirmRazorpay: true,
  autoVerifyRazorpay: true,
  requireUtr: false,
  subjectOptions: [...DEFAULT_SUBJECT_OPTIONS],
  maxSelectableSubjects: 0,
  subjectPricingMode: 'paired_slab',
  pairedSlabTiers: {
    tier1_2: 100,
    tier3_4: 200,
    tier5_6: 300,
  },
  extraSubjectAbove6Fee: 50,
  subjectFees: {
    'সঙ্গীত প্রতিযোগিতা': 50,
    'বসে আঁকো প্রতিযোগিতা': 50,
    'আবৃত্তি প্রতিযোগিতা': 50,
    'যোগাসন প্রতিযোগিতা': 50,
    'তবলা লহরা প্রতিযোগিতা': 50,
    'নৃত্য প্রতিযোগিতা': 50,
    'রূপ ও সংলাপ প্রতিযোগিতা': 50,
  },
  subjectCountTiers: {
    '1': 100,
    '2': 100,
    '3': 200,
    '4': 200,
    '5': 300,
    '6': 300,
    all: 350,
  },
  allSubjectsUseSum: true,
  specialSubjectOptions: [...DEFAULT_SPECIAL_SUBJECT_OPTIONS],
  maxSelectableSpecialSubjects: 0,
  specialSubjectPricingMode: 'per_subject',
  specialPairedSlabTiers: {
    tier1_2: 100,
    tier3_4: 200,
    tier5_6: 300,
  },
  specialExtraSubjectAbove6Fee: 50,
  specialSubjectFees: {
    'বিশেষ কুইজ প্রতিযোগিতা': 100,
    'তাৎক্ষণিক বক্তৃতা প্রতিযোগিতা': 100,
  },
  specialSubjectCountTiers: {
    '1': 100,
    '2': 100,
    '3': 200,
    '4': 200,
    '5': 300,
    '6': 300,
    all: 350,
  },
  specialAllSubjectsUseSum: true,
  baseRegistrationFee: 0,
  onlineProcessingFeeEnabled: false,
  onlineProcessingFeeMode: 'flat',
  onlineProcessingFeeValue: 0,
  onlineProcessingFeeLabel: 'Processing & Handling Fee',
  uiTexts: {},
  defaultSubmittedFormStatus: 'Processing',
  defaultConfirmedFormStatus: 'Verified',
  organizerUsername: 'admin',
  organizerDeskName: 'Admin Control Desk',
  whatsappButtonLabel: 'WhatsApp Community',
  whatsappCommunityUrl: '',
  whatsappTeamName: 'Official WhatsApp Community',
  staffUsers: [
    {
      id: 'staff-frontoffice-1',
      username: 'frontoffice',
      fullName: 'Front Office Desk',
      active: true,
    },
  ],
  cashHandovers: [],
  onlineSettlements: [],
  accountLedgerEntries: [],
};

function isPathInsideAppData(targetPath: string): boolean {
  const resolved = path.resolve(targetPath);
  return resolved.startsWith(APP_DATA_DIR + path.sep);
}

function readJsonFileSafe<T>(filePath: string, fallback: T): T {
  try {
    if (!isPathInsideAppData(filePath) || !fs.existsSync(filePath)) {
      return fallback;
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJsonFileAtomic(filePath: string, data: unknown): void {
  if (!isPathInsideAppData(filePath)) {
    throw new Error('Invalid storage path.');
  }
  fs.mkdirSync(APP_DATA_DIR, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  if (!isPathInsideAppData(tmpPath)) {
    throw new Error('Invalid temporary storage path.');
  }
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

const persistedAuth = readJsonFileSafe<Partial<AdminAuthState>>(
  ADMIN_AUTH_PATH,
  {}
);

const adminAuthState: AdminAuthState = {
  claimedHash:
    typeof persistedAuth.claimedHash === 'string'
      ? persistedAuth.claimedHash
      : null,
  claimedSalt:
    typeof persistedAuth.claimedSalt === 'string'
      ? persistedAuth.claimedSalt
      : null,
  overriddenByAdmin: Boolean(persistedAuth.overriddenByAdmin),
  masterKeyHash:
    typeof persistedAuth.masterKeyHash === 'string'
      ? persistedAuth.masterKeyHash
      : null,
  masterKeySalt:
    typeof persistedAuth.masterKeySalt === 'string'
      ? persistedAuth.masterKeySalt
      : null,
  masterKeyHint:
    typeof persistedAuth.masterKeyHint === 'string'
      ? persistedAuth.masterKeyHint
      : null,
  masterKeyCreatedAt:
    typeof persistedAuth.masterKeyCreatedAt === 'number'
      ? persistedAuth.masterKeyCreatedAt
      : null,
};

let staffPinsMap: Record<string, StaffPinRecord> = readJsonFileSafe<
  Record<string, StaffPinRecord>
>(STAFF_PINS_PATH, {});

const rawLockouts = readJsonFileSafe<Partial<LoginLockoutsState>>(
  LOGIN_LOCKOUTS_PATH,
  {}
);

function normalizeLockRecord(raw?: Partial<AccountLockRecord>): AccountLockRecord {
  const failedAttempts = Math.max(
    0,
    Math.min(MAX_LOGIN_ATTEMPTS, Number(raw?.failedAttempts) || 0)
  );
  const locked = Boolean(raw?.locked) || failedAttempts >= MAX_LOGIN_ATTEMPTS;
  return {
    failedAttempts,
    cooldownUntil:
      !locked && typeof raw?.cooldownUntil === 'number' && Number.isFinite(raw.cooldownUntil)
        ? raw.cooldownUntil
        : 0,
    locked,
    lockedAt: typeof raw?.lockedAt === 'number' ? raw.lockedAt : undefined,
    lastAttemptAt:
      typeof raw?.lastAttemptAt === 'number' ? raw.lastAttemptAt : undefined,
  };
}

const loginLockoutsState: LoginLockoutsState = {
  admin: normalizeLockRecord(rawLockouts.admin),
  users:
    rawLockouts.users &&
    typeof rawLockouts.users === 'object' &&
    !Array.isArray(rawLockouts.users)
      ? Object.fromEntries(
          Object.entries(rawLockouts.users)
            .filter(([k, v]) => typeof k === 'string' && k.trim() && v && typeof v === 'object')
            .map(([k, v]) => [k.trim().toLowerCase(), normalizeLockRecord(v)])
        )
      : {},
};

function sanitizeRegPrefixServer(raw?: unknown): string {
  const cleaned =
    typeof raw === 'string'
      ? raw
          .toUpperCase()
          .replace(/[^A-Z0-9-]/g, '')
          .replace(/^-+|-+$/g, '')
          .slice(0, 12)
      : '';
  return cleaned || 'SU27';
}

function sanitizeCommunityUrlServer(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 300);
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)
      ? `https://${trimmed}`
      : '';
  if (!withScheme) return '';
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

function sanitizeUiTextsServer(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 250)) {
    if (typeof k !== 'string' || !/^[a-z0-9_.-]{1,64}$/i.test(k)) continue;
    if (typeof v !== 'string') continue;
    const trimmed = v.trim().slice(0, 400);
    if (trimmed) {
      out[k] = trimmed;
    }
  }
  return out;
}

function normalizeServerPolicy(raw: Partial<ServerPolicyState>): ServerPolicyState {
  const pricingMode: SubjectPricingMode =
    raw.subjectPricingMode === 'per_subject' ||
    raw.subjectPricingMode === 'count_tier'
      ? raw.subjectPricingMode
      : 'paired_slab';
  const specialPricingMode: SubjectPricingMode =
    raw.specialSubjectPricingMode === 'count_tier' ||
    raw.specialSubjectPricingMode === 'paired_slab'
      ? raw.specialSubjectPricingMode
      : 'per_subject';
  const onlineMode: OnlinePaymentMode =
    raw.activeOnlinePaymentMode === 'qr' ||
    raw.activeOnlinePaymentMode === 'upi_redirect'
      ? raw.activeOnlinePaymentMode
      : 'gateway';
  const subjectOptions =
    Array.isArray(raw.subjectOptions) && raw.subjectOptions.length > 0
      ? raw.subjectOptions
          .map((s) => (typeof s === 'string' ? s.trim() : ''))
          .filter(Boolean)
          .slice(0, 40)
      : [...DEFAULT_SUBJECT_OPTIONS];

  const specialSubjectOptions = Array.isArray(raw.specialSubjectOptions)
    ? raw.specialSubjectOptions
        .map((s) => (typeof s === 'string' ? s.trim() : ''))
        .filter(Boolean)
        .slice(0, 40)
    : [...DEFAULT_SPECIAL_SUBJECT_OPTIONS];

  const pairedRaw = raw.pairedSlabTiers || DEFAULT_POLICY_STATE.pairedSlabTiers;
  const specialPairedRaw =
    raw.specialPairedSlabTiers || DEFAULT_POLICY_STATE.specialPairedSlabTiers;
  const numOr = (val: unknown, fallback: number): number => {
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 && n <= 100000 ? n : fallback;
  };

  return {
    registrationOpen:
      typeof raw.registrationOpen === 'boolean' ? raw.registrationOpen : true,
    uniqueRegPrefix: sanitizeRegPrefixServer(raw.uniqueRegPrefix),
    upiEnabled: typeof raw.upiEnabled === 'boolean' ? raw.upiEnabled : true,
    activeOnlinePaymentMode: onlineMode,
    razorpayMode: raw.razorpayMode === 'live' ? 'live' : 'test',
    autoConfirmRazorpay:
      typeof raw.autoConfirmRazorpay === 'boolean'
        ? raw.autoConfirmRazorpay
        : true,
    autoVerifyRazorpay:
      typeof raw.autoVerifyRazorpay === 'boolean'
        ? raw.autoVerifyRazorpay
        : true,
    requireUtr: typeof raw.requireUtr === 'boolean' ? raw.requireUtr : false,
    subjectOptions:
      subjectOptions.length > 0 ? subjectOptions : [...DEFAULT_SUBJECT_OPTIONS],
    maxSelectableSubjects: Math.max(
      0,
      Math.min(40, Math.floor(numOr(raw.maxSelectableSubjects, 0)))
    ),
    subjectPricingMode: pricingMode,
    pairedSlabTiers: {
      tier1_2: numOr(pairedRaw.tier1_2, 100),
      tier3_4: numOr(pairedRaw.tier3_4, 200),
      tier5_6: numOr(pairedRaw.tier5_6, 300),
    },
    extraSubjectAbove6Fee: numOr(raw.extraSubjectAbove6Fee, 50),
    subjectFees:
      raw.subjectFees && typeof raw.subjectFees === 'object'
        ? { ...DEFAULT_POLICY_STATE.subjectFees, ...raw.subjectFees }
        : { ...DEFAULT_POLICY_STATE.subjectFees },
    subjectCountTiers:
      raw.subjectCountTiers && typeof raw.subjectCountTiers === 'object'
        ? { ...DEFAULT_POLICY_STATE.subjectCountTiers, ...raw.subjectCountTiers }
        : { ...DEFAULT_POLICY_STATE.subjectCountTiers },
    allSubjectsUseSum:
      typeof raw.allSubjectsUseSum === 'boolean' ? raw.allSubjectsUseSum : true,
    specialSubjectOptions,
    maxSelectableSpecialSubjects: Math.max(
      0,
      Math.min(40, Math.floor(numOr(raw.maxSelectableSpecialSubjects, 0)))
    ),
    specialSubjectPricingMode: specialPricingMode,
    specialPairedSlabTiers: {
      tier1_2: numOr(specialPairedRaw.tier1_2, 100),
      tier3_4: numOr(specialPairedRaw.tier3_4, 200),
      tier5_6: numOr(specialPairedRaw.tier5_6, 300),
    },
    specialExtraSubjectAbove6Fee: numOr(raw.specialExtraSubjectAbove6Fee, 50),
    specialSubjectFees:
      raw.specialSubjectFees && typeof raw.specialSubjectFees === 'object'
        ? { ...DEFAULT_POLICY_STATE.specialSubjectFees, ...raw.specialSubjectFees }
        : { ...DEFAULT_POLICY_STATE.specialSubjectFees },
    specialSubjectCountTiers:
      raw.specialSubjectCountTiers && typeof raw.specialSubjectCountTiers === 'object'
        ? {
            ...DEFAULT_POLICY_STATE.specialSubjectCountTiers,
            ...raw.specialSubjectCountTiers,
          }
        : { ...DEFAULT_POLICY_STATE.specialSubjectCountTiers },
    specialAllSubjectsUseSum:
      typeof raw.specialAllSubjectsUseSum === 'boolean'
        ? raw.specialAllSubjectsUseSum
        : true,
    baseRegistrationFee: numOr(raw.baseRegistrationFee, 0),
    onlineProcessingFeeEnabled: Boolean(raw.onlineProcessingFeeEnabled),
    onlineProcessingFeeMode:
      raw.onlineProcessingFeeMode === 'percent' ? 'percent' : 'flat',
    onlineProcessingFeeValue: Math.max(
      0,
      Math.min(50000, numOr(raw.onlineProcessingFeeValue, 0))
    ),
    onlineProcessingFeeLabel:
      typeof raw.onlineProcessingFeeLabel === 'string' &&
      raw.onlineProcessingFeeLabel.trim()
        ? raw.onlineProcessingFeeLabel.trim().slice(0, 60)
        : 'Processing & Handling Fee',
    uiTexts: sanitizeUiTextsServer(raw.uiTexts),
    defaultSubmittedFormStatus:
      typeof raw.defaultSubmittedFormStatus === 'string' &&
      raw.defaultSubmittedFormStatus.trim()
        ? raw.defaultSubmittedFormStatus.trim().slice(0, 60)
        : 'Processing',
    defaultConfirmedFormStatus:
      typeof raw.defaultConfirmedFormStatus === 'string' &&
      raw.defaultConfirmedFormStatus.trim()
        ? raw.defaultConfirmedFormStatus.trim().slice(0, 60)
        : 'Verified',
    organizerUsername:
      typeof raw.organizerUsername === 'string' && raw.organizerUsername.trim()
        ? raw.organizerUsername.trim().toLowerCase().slice(0, 60)
        : 'admin',
    organizerDeskName:
      typeof raw.organizerDeskName === 'string' && raw.organizerDeskName.trim()
        ? raw.organizerDeskName.trim().slice(0, 80)
        : 'Admin Control Desk',
    whatsappButtonLabel:
      typeof raw.whatsappButtonLabel === 'string' &&
      raw.whatsappButtonLabel.trim() &&
      raw.whatsappButtonLabel.trim() !== 'WhatsApp Support'
        ? raw.whatsappButtonLabel.trim().slice(0, 48)
        : 'WhatsApp Community',
    whatsappCommunityUrl: sanitizeCommunityUrlServer(raw.whatsappCommunityUrl),
    whatsappTeamName:
      typeof raw.whatsappTeamName === 'string' && raw.whatsappTeamName.trim()
        ? raw.whatsappTeamName.trim().slice(0, 80)
        : 'Official WhatsApp Community',
    staffUsers: Array.isArray(raw.staffUsers)
      ? (() => {
          const normalized: ServerPolicyState['staffUsers'] = [];
          const seenUsernames = new Set<string>();
          const seenIds = new Set<string>();
          for (const u of raw.staffUsers) {
            if (
              !u ||
              typeof u.id !== 'string' ||
              typeof u.username !== 'string' ||
              u.username.trim().length === 0
            ) {
              continue;
            }
            const uname = u.username.trim().toLowerCase();
            if (seenUsernames.has(uname)) continue;
            seenUsernames.add(uname);
            let nextId = u.id.trim() || `staff-${uname}`;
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
            normalized.push({
              id: nextId,
              username: uname,
              fullName:
                typeof u.fullName === 'string' && u.fullName.trim()
                  ? u.fullName.trim().slice(0, 80)
                  : undefined,
              role:
                typeof u.role === 'string' && u.role.trim()
                  ? u.role.trim().slice(0, 40)
                  : undefined,
              roleLabel:
                typeof u.roleLabel === 'string' && u.roleLabel.trim()
                  ? u.roleLabel.trim().slice(0, 80)
                  : undefined,
              permissions: Array.isArray(u.permissions)
                ? u.permissions
                    .filter((p): p is string => typeof p === 'string')
                    .slice(0, 20)
                : undefined,
              categoryAccess:
                u.categoryAccess &&
                typeof u.categoryAccess === 'object' &&
                !Array.isArray(u.categoryAccess)
                  ? Object.fromEntries(
                      Object.entries(u.categoryAccess)
                        .filter(
                          ([k, v]) =>
                            typeof k === 'string' &&
                            (v === 'none' || v === 'view' || v === 'edit')
                        )
                        .slice(0, 40)
                    )
                  : undefined,
              active: u.active !== false,
            });
          }
          return normalized;
        })()
      : [...DEFAULT_POLICY_STATE.staffUsers],
    cashHandovers: Array.isArray(raw.cashHandovers)
      ? raw.cashHandovers
          .filter(
            (h) =>
              h &&
              typeof h.id === 'string' &&
              h.id.trim().length > 0 &&
              typeof h.collectorKey === 'string' &&
              h.collectorKey.trim().length > 0 &&
              Number.isFinite(Number(h.amount)) &&
              Number(h.amount) > 0
          )
          .slice(0, 2000)
          .map((h) => ({
            id: h.id.trim().slice(0, 80),
            collectorKey: h.collectorKey.trim().slice(0, 80),
            collectorLabel:
              typeof h.collectorLabel === 'string' && h.collectorLabel.trim()
                ? h.collectorLabel.trim().slice(0, 100)
                : h.collectorKey.trim(),
            amount: Math.round(Number(h.amount)),
            receivedAt:
              Number.isFinite(Number(h.receivedAt)) && Number(h.receivedAt) > 0
                ? Number(h.receivedAt)
                : Date.now(),
            receivedBy:
              typeof h.receivedBy === 'string' && h.receivedBy.trim()
                ? h.receivedBy.trim().slice(0, 80)
                : 'admin',
            note:
              typeof h.note === 'string' && h.note.trim()
                ? h.note.trim().slice(0, 200)
                : undefined,
          }))
      : [],
    onlineSettlements: Array.isArray(raw.onlineSettlements)
      ? raw.onlineSettlements
          .filter(
            (s) =>
              s &&
              typeof s.id === 'string' &&
              s.id.trim().length > 0 &&
              Number.isFinite(Number(s.amount)) &&
              Number(s.amount) > 0
          )
          .slice(0, 3000)
          .map((s) => ({
            id: s.id.trim().slice(0, 80),
            amount: Math.round(Number(s.amount)),
            receivedAt:
              Number.isFinite(Number(s.receivedAt)) && Number(s.receivedAt) > 0
                ? Number(s.receivedAt)
                : Date.now(),
            receivedBy:
              typeof s.receivedBy === 'string' && s.receivedBy.trim()
                ? s.receivedBy.trim().slice(0, 80)
                : 'admin',
            participantId:
              typeof s.participantId === 'string' && s.participantId.trim()
                ? s.participantId.trim().slice(0, 80)
                : undefined,
            reference:
              typeof s.reference === 'string' && s.reference.trim()
                ? s.reference.trim().slice(0, 120)
                : undefined,
            note:
              typeof s.note === 'string' && s.note.trim()
                ? s.note.trim().slice(0, 200)
                : undefined,
          }))
      : [],
    accountLedgerEntries: Array.isArray(raw.accountLedgerEntries)
      ? raw.accountLedgerEntries
          .filter(
            (e) =>
              e &&
              typeof e.id === 'string' &&
              e.id.trim().length > 0 &&
              (e.kind === 'income' || e.kind === 'expense') &&
              typeof e.title === 'string' &&
              e.title.trim().length > 0 &&
              Number.isFinite(Number(e.amount)) &&
              Number(e.amount) > 0
          )
          .slice(0, 3000)
          .map((e) => ({
            id: e.id.trim().slice(0, 80),
            kind: e.kind === 'expense' ? ('expense' as const) : ('income' as const),
            title: e.title.trim().slice(0, 120),
            category:
              typeof e.category === 'string' && e.category.trim()
                ? e.category.trim().slice(0, 60)
                : e.kind === 'expense'
                ? 'General Expense'
                : 'Other Income',
            mode: e.mode === 'Online' ? ('Online' as const) : ('Cash' as const),
            amount: Math.round(Number(e.amount)),
            partyName:
              typeof e.partyName === 'string' && e.partyName.trim()
                ? e.partyName.trim().slice(0, 100)
                : undefined,
            occurredAt:
              Number.isFinite(Number(e.occurredAt)) && Number(e.occurredAt) > 0
                ? Number(e.occurredAt)
                : Date.now(),
            recordedBy:
              typeof e.recordedBy === 'string' && e.recordedBy.trim()
                ? e.recordedBy.trim().slice(0, 80)
                : 'admin',
            note:
              typeof e.note === 'string' && e.note.trim()
                ? e.note.trim().slice(0, 200)
                : undefined,
          }))
      : [],
  };
}

let serverPolicy: ServerPolicyState = normalizeServerPolicy(
  readJsonFileSafe<Partial<ServerPolicyState>>(POLICY_PATH, DEFAULT_POLICY_STATE)
);

const rawLedger = readJsonFileSafe<Partial<PaymentLedgerState>>(
  PAYMENT_LEDGER_PATH,
  {}
);
const paymentLedger: PaymentLedgerState = {
  orders:
    rawLedger.orders && typeof rawLedger.orders === 'object'
      ? rawLedger.orders
      : {},
  consumedPaymentIds:
    rawLedger.consumedPaymentIds &&
    typeof rawLedger.consumedPaymentIds === 'object'
      ? rawLedger.consumedPaymentIds
      : {},
  consumedTokenIds:
    rawLedger.consumedTokenIds && typeof rawLedger.consumedTokenIds === 'object'
      ? rawLedger.consumedTokenIds
      : {},
};

let serverRegistrations: ServerParticipantRecord[] = (() => {
  const loaded = readJsonFileSafe<ServerParticipantRecord[]>(
    REGISTRATIONS_PATH,
    []
  );
  return Array.isArray(loaded) ? loaded : [];
})();

interface ServerStageLineupItem {
  id: string;
  participantId: string;
  passCode: string;
  participantName: string;
  nameBengali?: string;
  schoolName?: string;
  studentClass?: string;
  division: string;
  subject: string;
  subjectSection: 'Regular (#9)' | 'Special (#10)';
  orderNo: number;
  status: 'queued' | 'on_stage' | 'completed' | 'skipped' | 'absent';
  scheduledDate?: string;
  scheduledStartTime?: string;
  scheduledEndTime?: string;
  stageName?: string;
  announcedAt?: number;
  completedAt?: number;
}

interface ServerStageCategoryScore {
  label: string;
  score: number;
}

interface ServerJudgeScoreEntry {
  id: string;
  lineupItemId: string;
  participantId: string;
  passCode: string;
  subject: string;
  division: string;
  judgeUsername: string;
  judgeName: string;
  score: number;
  maxScore: number;
  categoryScores?: ServerStageCategoryScore[];
  locked: boolean;
  submittedAt: number;
  reopenedByAdmin?: boolean;
  reopenedAt?: number;
  adminEditedBy?: string;
  adminEditedAt?: number;
  adminEditNote?: string;
}

interface ServerStageScoringCategoryConfig {
  label: string;
  maxPoints?: number;
}

const DEFAULT_SERVER_SCORING_CATEGORIES: ServerStageScoringCategoryConfig[] = [
  { label: 'Sur / Skill' },
  { label: 'Taal / Rhythm' },
  { label: 'Expression' },
];

interface ServerPrizeAwardRecord {
  lineupItemId: string;
  prizeTitle: string;
  given: boolean;
  givenAt?: number;
  givenBy?: string;
  note?: string;
}

interface ServerStageState {
  config: {
    maxActiveJudges: number;
    assignedJudgeUsernames: string[];
    maxScorePerJudge: number;
    scoringCategories: ServerStageScoringCategoryConfig[];
    specialSubjectPrizeMode: 'score_based' | 'without_score';
    prizeRankingBasis: 'total_score' | 'avg_score';
    prizeTieRule: 'order_tiebreak' | 'shared_rank';
    prizeTopCount: number;
    prizeCustomNote?: string;
    eventEnded: boolean;
    eventEndedAt?: number;
    eventEndedBy?: string;
  };
  lineup: ServerStageLineupItem[];
  activeLineupId: string | null;
  scores: ServerJudgeScoreEntry[];
  judgeHeartbeats: Record<string, number>;
  prizeAwards: Record<string, ServerPrizeAwardRecord>;
  updatedAt: number;
}

const DEFAULT_SERVER_STAGE_STATE: ServerStageState = {
  config: {
    maxActiveJudges: 3,
    assignedJudgeUsernames: [],
    maxScorePerJudge: 100,
    scoringCategories: [...DEFAULT_SERVER_SCORING_CATEGORIES],
    specialSubjectPrizeMode: 'score_based',
    prizeRankingBasis: 'total_score',
    prizeTieRule: 'order_tiebreak',
    prizeTopCount: 3,
    prizeCustomNote: '',
    eventEnded: false,
  },
  lineup: [],
  activeLineupId: null,
  scores: [],
  judgeHeartbeats: {},
  prizeAwards: {},
  updatedAt: Date.now(),
};

function normalizeScoringCategories(
  rawList: unknown,
  maxScorePerJudge: number
): ServerStageScoringCategoryConfig[] {
  if (!Array.isArray(rawList)) {
    return DEFAULT_SERVER_SCORING_CATEGORIES.map((c) => ({ ...c }));
  }
  const cleaned: ServerStageScoringCategoryConfig[] = [];
  for (let i = 0; i < rawList.length && cleaned.length < 5; i++) {
    const item = rawList[i] as { label?: unknown; maxPoints?: unknown };
    const label =
      typeof item?.label === 'string' && item.label.trim()
        ? item.label.trim().slice(0, 40)
        : '';
    if (!label) continue;
    const rawMax =
      item?.maxPoints !== undefined &&
      item?.maxPoints !== null &&
      item?.maxPoints !== ''
        ? Number(item.maxPoints)
        : NaN;
    const maxPoints =
      Number.isFinite(rawMax) && rawMax > 0
        ? Math.min(maxScorePerJudge, Math.round(rawMax * 100) / 100)
        : undefined;
    cleaned.push(
      maxPoints !== undefined ? { label, maxPoints } : { label }
    );
  }
  return cleaned.length > 0
    ? cleaned
    : DEFAULT_SERVER_SCORING_CATEGORIES.map((c) => ({ ...c }));
}

function normalizeStageState(raw: Partial<ServerStageState>): ServerStageState {
  const rawCfg = raw.config || DEFAULT_SERVER_STAGE_STATE.config;
  const maxActiveJudges = Math.max(
    1,
    Math.min(15, Math.round(Number(rawCfg.maxActiveJudges) || 3))
  );
  const maxScorePerJudge = Math.max(
    5,
    Math.min(100, Math.round(Number(rawCfg.maxScorePerJudge) || 100))
  );
  const assignedJudgeUsernames = Array.isArray(rawCfg.assignedJudgeUsernames)
    ? rawCfg.assignedJudgeUsernames
        .map((u) => (typeof u === 'string' ? u.trim().toLowerCase() : ''))
        .filter(Boolean)
        .slice(0, 30)
    : [];
  const scoringCategories = normalizeScoringCategories(
    (rawCfg as { scoringCategories?: unknown }).scoringCategories,
    maxScorePerJudge
  );
  const rawSpecialPrizeMode = (rawCfg as { specialSubjectPrizeMode?: unknown })
    .specialSubjectPrizeMode;
  const specialSubjectPrizeMode: 'score_based' | 'without_score' =
    rawSpecialPrizeMode === 'without_score' ? 'without_score' : 'score_based';
  const rawPrizeBasis = (rawCfg as { prizeRankingBasis?: unknown })
    .prizeRankingBasis;
  const prizeRankingBasis: 'total_score' | 'avg_score' =
    rawPrizeBasis === 'avg_score' ? 'avg_score' : 'total_score';
  const rawPrizeTieRule = (rawCfg as { prizeTieRule?: unknown }).prizeTieRule;
  const prizeTieRule: 'order_tiebreak' | 'shared_rank' =
    rawPrizeTieRule === 'shared_rank' ? 'shared_rank' : 'order_tiebreak';
  const rawTopCount = Number(
    (rawCfg as { prizeTopCount?: unknown }).prizeTopCount
  );
  const prizeTopCount =
    Number.isFinite(rawTopCount) && rawTopCount >= 1
      ? Math.min(10, Math.round(rawTopCount))
      : 3;
  const rawPrizeCustomNote = (rawCfg as { prizeCustomNote?: unknown })
    .prizeCustomNote;
  const prizeCustomNote =
    typeof rawPrizeCustomNote === 'string'
      ? rawPrizeCustomNote.trim().slice(0, 160)
      : '';
  const eventEnded = Boolean(
    (rawCfg as { eventEnded?: unknown }).eventEnded
  );
  const rawEventEndedAt = Number(
    (rawCfg as { eventEndedAt?: unknown }).eventEndedAt
  );
  const eventEndedAt =
    eventEnded && Number.isFinite(rawEventEndedAt) && rawEventEndedAt > 0
      ? rawEventEndedAt
      : undefined;
  const rawEventEndedBy = (rawCfg as { eventEndedBy?: unknown }).eventEndedBy;
  const eventEndedBy =
    eventEnded && typeof rawEventEndedBy === 'string' && rawEventEndedBy.trim()
      ? rawEventEndedBy.trim().slice(0, 80)
      : undefined;

  const lineup: ServerStageLineupItem[] = Array.isArray(raw.lineup)
    ? raw.lineup
        .filter(
          (item) =>
            item &&
            typeof item.id === 'string' &&
            typeof item.participantId === 'string' &&
            typeof item.subject === 'string'
        )
        .slice(0, 3000)
        .map((item, idx) => ({
          id: item.id,
          participantId: item.participantId,
          passCode: String(item.passCode || ''),
          participantName: String(item.participantName || 'Participant').slice(0, 120),
          nameBengali:
            typeof item.nameBengali === 'string' && item.nameBengali.trim()
              ? item.nameBengali.trim().slice(0, 120)
              : undefined,
          schoolName:
            typeof item.schoolName === 'string' && item.schoolName.trim()
              ? item.schoolName.trim().slice(0, 120)
              : undefined,
          studentClass:
            typeof item.studentClass === 'string' && item.studentClass.trim()
              ? item.studentClass.trim().slice(0, 60)
              : undefined,
          division: String(item.division || '').slice(0, 80),
          subject: String(item.subject || '').slice(0, 120),
          subjectSection:
            item.subjectSection === 'Special (#10)'
              ? 'Special (#10)'
              : 'Regular (#9)',
          orderNo:
            Number.isFinite(Number(item.orderNo)) && Number(item.orderNo) > 0
              ? Math.round(Number(item.orderNo))
              : idx + 1,
          status:
            item.status === 'on_stage' ||
            item.status === 'completed' ||
            item.status === 'skipped' ||
            item.status === 'absent'
              ? item.status
              : 'queued',
          scheduledDate:
            typeof item.scheduledDate === 'string' && item.scheduledDate.trim()
              ? item.scheduledDate.trim().slice(0, 20)
              : undefined,
          scheduledStartTime:
            typeof item.scheduledStartTime === 'string' &&
            item.scheduledStartTime.trim()
              ? item.scheduledStartTime.trim().slice(0, 20)
              : undefined,
          scheduledEndTime:
            typeof item.scheduledEndTime === 'string' &&
            item.scheduledEndTime.trim()
              ? item.scheduledEndTime.trim().slice(0, 20)
              : undefined,
          stageName:
            typeof item.stageName === 'string' && item.stageName.trim()
              ? item.stageName.trim().slice(0, 80)
              : undefined,
          announcedAt:
            Number.isFinite(Number(item.announcedAt)) && Number(item.announcedAt) > 0
              ? Number(item.announcedAt)
              : undefined,
          completedAt:
            Number.isFinite(Number(item.completedAt)) && Number(item.completedAt) > 0
              ? Number(item.completedAt)
              : undefined,
        }))
    : [];

  const uniqueOrders = new Set(lineup.map((l) => l.orderNo));
  const normalizedLineup =
    uniqueOrders.size !== lineup.length || lineup.some((l) => l.orderNo < 1)
      ? renumberLineupSequentially(lineup)
      : lineup;

  const scores: ServerJudgeScoreEntry[] = Array.isArray(raw.scores)
    ? raw.scores
        .filter(
          (s) =>
            s &&
            typeof s.id === 'string' &&
            typeof s.lineupItemId === 'string' &&
            typeof s.judgeUsername === 'string'
        )
        .slice(0, 10000)
        .map((s) => {
          const cleanCategoryScores = Array.isArray(s.categoryScores)
            ? s.categoryScores
                .filter(
                  (cs) =>
                    cs &&
                    typeof cs.label === 'string' &&
                    Number.isFinite(Number(cs.score))
                )
                .slice(0, 5)
                .map((cs, i) => ({
                  label: cs.label.trim().slice(0, 40) || `Category ${i + 1}`,
                  score: Math.max(
                    0,
                    Math.min(100, Math.round(Number(cs.score) * 100) / 100)
                  ),
                }))
            : undefined;
          return {
            id: s.id,
            lineupItemId: s.lineupItemId,
            participantId: String(s.participantId || ''),
            passCode: String(s.passCode || ''),
            subject: String(s.subject || ''),
            division: String(s.division || ''),
            judgeUsername: s.judgeUsername.trim().toLowerCase(),
            judgeName: String(s.judgeName || s.judgeUsername).slice(0, 80),
            score: Math.max(
              0,
              Math.min(100, Math.round((Number(s.score) || 0) * 100) / 100)
            ),
            maxScore: Math.max(
              5,
              Math.min(100, Math.round(Number(s.maxScore) || maxScorePerJudge))
            ),
            categoryScores:
              cleanCategoryScores && cleanCategoryScores.length > 0
                ? cleanCategoryScores
                : undefined,
            locked: Boolean(s.locked),
            submittedAt: Number(s.submittedAt) || Date.now(),
            reopenedByAdmin: Boolean(s.reopenedByAdmin),
            reopenedAt:
              Number.isFinite(Number(s.reopenedAt)) && Number(s.reopenedAt) > 0
                ? Number(s.reopenedAt)
                : undefined,
            adminEditedBy:
              typeof s.adminEditedBy === 'string' && s.adminEditedBy.trim()
                ? s.adminEditedBy.trim().slice(0, 80)
                : undefined,
            adminEditedAt:
              Number.isFinite(Number(s.adminEditedAt)) && Number(s.adminEditedAt) > 0
                ? Number(s.adminEditedAt)
                : undefined,
            adminEditNote:
              typeof s.adminEditNote === 'string' && s.adminEditNote.trim()
                ? s.adminEditNote.trim().slice(0, 160)
                : undefined,
          };
        })
    : [];

  const judgeHeartbeats: Record<string, number> = {};
  if (raw.judgeHeartbeats && typeof raw.judgeHeartbeats === 'object') {
    for (const [k, v] of Object.entries(raw.judgeHeartbeats)) {
      if (typeof k === 'string' && Number.isFinite(Number(v))) {
        judgeHeartbeats[k.trim().toLowerCase()] = Number(v);
      }
    }
  }

  const activeLineupId =
    typeof raw.activeLineupId === 'string' &&
    normalizedLineup.some((l) => l.id === raw.activeLineupId)
      ? raw.activeLineupId
      : null;

  const finalLineup = normalizedLineup.map((item) => {
    const isSpecialNoScore =
      specialSubjectPrizeMode === 'without_score' &&
      item.subjectSection === 'Special (#10)';
    if (
      item.status === 'completed' &&
      !isSpecialNoScore &&
      !scores.some(
        (s) => s.lineupItemId === item.id && s.locked && !s.reopenedByAdmin
      )
    ) {
      return {
        ...item,
        status: 'queued' as const,
        completedAt: undefined,
      };
    }
    return item;
  });

  const prizeAwards: Record<string, ServerPrizeAwardRecord> = {};
  if (raw.prizeAwards && typeof raw.prizeAwards === 'object') {
    for (const [key, val] of Object.entries(raw.prizeAwards)) {
      if (!val || typeof val !== 'object') continue;
      const rec = val as Partial<ServerPrizeAwardRecord>;
      const lineupItemId =
        typeof rec.lineupItemId === 'string' && rec.lineupItemId.trim()
          ? rec.lineupItemId.trim()
          : key;
      if (!lineupItemId) continue;
      prizeAwards[lineupItemId] = {
        lineupItemId,
        prizeTitle:
          typeof rec.prizeTitle === 'string' && rec.prizeTitle.trim()
            ? rec.prizeTitle.trim().slice(0, 80)
            : 'Prize Winner',
        given: Boolean(rec.given),
        givenAt:
          rec.given && Number.isFinite(Number(rec.givenAt)) && Number(rec.givenAt) > 0
            ? Number(rec.givenAt)
            : undefined,
        givenBy:
          rec.given && typeof rec.givenBy === 'string' && rec.givenBy.trim()
            ? rec.givenBy.trim().slice(0, 80)
            : undefined,
        note:
          typeof rec.note === 'string' && rec.note.trim()
            ? rec.note.trim().slice(0, 160)
            : undefined,
      };
    }
  }

  return {
    config: {
      maxActiveJudges,
      assignedJudgeUsernames,
      maxScorePerJudge,
      scoringCategories,
      specialSubjectPrizeMode,
      prizeRankingBasis,
      prizeTieRule,
      prizeTopCount,
      prizeCustomNote: prizeCustomNote || undefined,
      eventEnded,
      eventEndedAt,
      eventEndedBy,
    },
    lineup: finalLineup,
    activeLineupId,
    scores,
    judgeHeartbeats,
    prizeAwards,
    updatedAt: Number(raw.updatedAt) || Date.now(),
  };
}

function sortLineupChronologically(
  items: ServerStageLineupItem[]
): ServerStageLineupItem[] {
  return [...items].sort((a, b) => {
    const ad = a.scheduledDate || '9999-99-99';
    const bd = b.scheduledDate || '9999-99-99';
    if (ad !== bd) return ad.localeCompare(bd);
    const at = a.scheduledStartTime || '99:99';
    const bt = b.scheduledStartTime || '99:99';
    if (at !== bt) return at.localeCompare(bt);
    if (a.orderNo !== b.orderNo) return a.orderNo - b.orderNo;
    return a.id.localeCompare(b.id);
  });
}

function renumberLineupSequentially(
  items: ServerStageLineupItem[]
): ServerStageLineupItem[] {
  return sortLineupChronologically(items).map((item, idx) => ({
    ...item,
    orderNo: idx + 1,
  }));
}

let serverStageState: ServerStageState = normalizeStageState(
  readJsonFileSafe<Partial<ServerStageState>>(
    STAGE_STATE_PATH,
    DEFAULT_SERVER_STAGE_STATE
  )
);

function persistStageState() {
  serverStageState.updatedAt = Date.now();
  writeJsonFileAtomic(STAGE_STATE_PATH, serverStageState);
}

// Scores are strictly confidential: only Admin receives all numeric scores.
// Staff (Announcer, Judge, etc.) receive status flags (locked/reopenedByAdmin) so
// live status works without exposing other judges' or confidential numeric marks.
function redactStageStateForOperator(
  state: ServerStageState,
  op: { role: 'admin' | 'staff'; username: string } | null
): ServerStageState {
  if (op?.role === 'admin') {
    return state;
  }
  const opUsername = (op?.username || '').trim().toLowerCase();
  return {
    ...state,
    prizeAwards: {},
    scores: state.scores.map((s) => {
      if (opUsername && s.judgeUsername.trim().toLowerCase() === opUsername) {
        return s;
      }
      return {
        ...s,
        score: 0,
        categoryScores: undefined,
        adminEditNote: undefined,
      };
    }),
  };
}

const serverRazorpayState: ServerRazorpayState = {
  activeMode:
    (process.env.RAZORPAY_KEY_ID || '').trim().toLowerCase().startsWith('rzp_live_')
      ? 'live'
      : 'test',
  test: {
    keyId: null,
    keySecret: null,
  },
  live: {
    keyId: null,
    keySecret: null,
  },
};

// Sliding-window auth, recovery, and public lookup brute-force guards
const authFailureMap = new Map<string, { count: number; resetAt: number }>();
const recoveryFailureMap = new Map<string, { count: number; resetAt: number }>();
const lookupFailureMap = new Map<string, { count: number; resetAt: number }>();
const RECOVERY_WINDOW_MS = 1000 * 60 * 15; // 15 minutes
const MAX_RECOVERY_FAILURES_PER_WINDOW = 10;
const LOOKUP_WINDOW_MS = 1000 * 60 * 5; // 5 minutes
const MAX_LOOKUP_FAILURES_PER_WINDOW = 20;

function getClientKey(req: Request): string {
  // Relies on Express `trust proxy` configuration rather than trusting arbitrary client headers directly
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function isWindowRateLimited(
  map: Map<string, { count: number; resetAt: number }>,
  key: string,
  maxFailures: number
): boolean {
  const entry = map.get(key);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    map.delete(key);
    return false;
  }
  return entry.count >= maxFailures;
}

function recordWindowFailure(
  map: Map<string, { count: number; resetAt: number }>,
  key: string,
  windowMs: number
): void {
  const now = Date.now();
  const entry = map.get(key);
  if (!entry || now > entry.resetAt) {
    map.set(key, { count: 1, resetAt: now + windowMs });
  } else {
    entry.count += 1;
  }
}

function isAuthRateLimited(req: Request): boolean {
  return isWindowRateLimited(
    authFailureMap,
    getClientKey(req),
    MAX_AUTH_FAILURES_PER_WINDOW
  );
}

function recordAuthFailure(req: Request): void {
  recordWindowFailure(authFailureMap, getClientKey(req), AUTH_WINDOW_MS);
}

function clearAuthFailures(req: Request): void {
  authFailureMap.delete(getClientKey(req));
}

function isRecoveryRateLimited(req: Request): boolean {
  return isWindowRateLimited(
    recoveryFailureMap,
    getClientKey(req),
    MAX_RECOVERY_FAILURES_PER_WINDOW
  );
}

function recordRecoveryFailure(req: Request): void {
  recordWindowFailure(recoveryFailureMap, getClientKey(req), RECOVERY_WINDOW_MS);
}

function clearRecoveryFailures(req: Request): void {
  recoveryFailureMap.delete(getClientKey(req));
}

function isLookupRateLimited(req: Request): boolean {
  return isWindowRateLimited(
    lookupFailureMap,
    getClientKey(req),
    MAX_LOOKUP_FAILURES_PER_WINDOW
  );
}

function recordLookupFailure(req: Request): void {
  recordWindowFailure(lookupFailureMap, getClientKey(req), LOOKUP_WINDOW_MS);
}

function clearLookupFailures(req: Request): void {
  lookupFailureMap.delete(getClientKey(req));
}

function getAccountLockRecord(
  accountType: 'admin' | 'staff',
  username?: string
): AccountLockRecord | null {
  if (accountType === 'admin') {
    return loginLockoutsState.admin;
  }
  const uname = (username || '').trim().toLowerCase();
  if (!uname) return null;
  return loginLockoutsState.users[uname] || null;
}

function checkAccountLoginGate(
  accountType: 'admin' | 'staff',
  username?: string
):
  | { allowed: true }
  | {
      allowed: false;
      status: 423 | 429;
      body: {
        error: string;
        locked: boolean;
        isAdmin: boolean;
        retryAfterSeconds: number;
        cooldownUntil: number;
        failedAttempts: number;
        attemptsRemaining: number;
        maxAttempts: number;
        masterKeyConfigured?: boolean;
      };
    } {
  const rec = getAccountLockRecord(accountType, username);
  const isAdmin = accountType === 'admin';
  const masterKeyConfigured = isAdmin
    ? Boolean(
        getEffectiveEnvMasterKey() ||
          (adminAuthState.masterKeyHash && adminAuthState.masterKeySalt)
      )
    : undefined;

  if (!rec) return { allowed: true };

  const now = Date.now();
  if (rec.locked || rec.failedAttempts >= MAX_LOGIN_ATTEMPTS) {
    return {
      allowed: false,
      status: 423,
      body: {
        error: isAdmin
          ? 'Admin login is locked after 5 failed passcode attempts. Use your Master Recovery Key to reset & unlock.'
          : 'This user ID is locked after 5 failed PIN attempts. Ask Admin to reset & unlock your account.',
        locked: true,
        isAdmin,
        retryAfterSeconds: 0,
        cooldownUntil: 0,
        failedAttempts: rec.failedAttempts,
        attemptsRemaining: 0,
        maxAttempts: MAX_LOGIN_ATTEMPTS,
        masterKeyConfigured,
      },
    };
  }

  if (rec.cooldownUntil > now) {
    const retryAfterSeconds = Math.max(1, Math.ceil((rec.cooldownUntil - now) / 1000));
    const attemptsRemaining = Math.max(0, MAX_LOGIN_ATTEMPTS - rec.failedAttempts);
    return {
      allowed: false,
      status: 429,
      body: {
        error: `Too many wrong attempts. Wait ${retryAfterSeconds}s before trying again (${attemptsRemaining} attempt${
          attemptsRemaining === 1 ? '' : 's'
        } left).`,
        locked: false,
        isAdmin,
        retryAfterSeconds,
        cooldownUntil: rec.cooldownUntil,
        failedAttempts: rec.failedAttempts,
        attemptsRemaining,
        maxAttempts: MAX_LOGIN_ATTEMPTS,
        masterKeyConfigured,
      },
    };
  }

  return { allowed: true };
}

function recordAccountLoginFailure(
  accountType: 'admin' | 'staff',
  username?: string
): {
  status: 401 | 423;
  body: {
    error: string;
    locked: boolean;
    isAdmin: boolean;
    retryAfterSeconds: number;
    cooldownUntil: number;
    failedAttempts: number;
    attemptsRemaining: number;
    maxAttempts: number;
    masterKeyConfigured?: boolean;
  };
} {
  const now = Date.now();
  const isAdmin = accountType === 'admin';
  const masterKeyConfigured = isAdmin
    ? Boolean(
        getEffectiveEnvMasterKey() ||
          (adminAuthState.masterKeyHash && adminAuthState.masterKeySalt)
      )
    : undefined;

  let rec: AccountLockRecord;
  if (isAdmin) {
    rec = loginLockoutsState.admin;
  } else {
    const uname = (username || '').trim().toLowerCase();
    if (!loginLockoutsState.users[uname]) {
      loginLockoutsState.users[uname] = {
        failedAttempts: 0,
        cooldownUntil: 0,
        locked: false,
      };
    }
    rec = loginLockoutsState.users[uname];
  }

  rec.failedAttempts = Math.min(MAX_LOGIN_ATTEMPTS, (rec.failedAttempts || 0) + 1);
  rec.lastAttemptAt = now;

  if (rec.failedAttempts >= MAX_LOGIN_ATTEMPTS) {
    rec.locked = true;
    rec.lockedAt = now;
    rec.cooldownUntil = 0;
    writeJsonFileAtomic(LOGIN_LOCKOUTS_PATH, loginLockoutsState);
    return {
      status: 423,
      body: {
        error: isAdmin
          ? 'Admin login locked after 5 failed attempts. Use your Master Recovery Key to reset & unlock.'
          : 'User ID locked after 5 failed PIN attempts. Ask Admin to reset & unlock this user ID.',
        locked: true,
        isAdmin,
        retryAfterSeconds: 0,
        cooldownUntil: 0,
        failedAttempts: rec.failedAttempts,
        attemptsRemaining: 0,
        maxAttempts: MAX_LOGIN_ATTEMPTS,
        masterKeyConfigured,
      },
    };
  }

  const cooldownMs =
    LOGIN_COOLDOWN_MS_BY_ATTEMPT[
      Math.min(
        LOGIN_COOLDOWN_MS_BY_ATTEMPT.length - 1,
        Math.max(0, rec.failedAttempts - 1)
      )
    ];
  rec.cooldownUntil = now + cooldownMs;
  writeJsonFileAtomic(LOGIN_LOCKOUTS_PATH, loginLockoutsState);
  const retryAfterSeconds = Math.ceil(cooldownMs / 1000);
  const attemptsRemaining = Math.max(0, MAX_LOGIN_ATTEMPTS - rec.failedAttempts);

  return {
    status: 401,
    body: {
      error: `Wrong PIN / Passcode. Wait ${retryAfterSeconds}s before retrying (${attemptsRemaining} attempt${
        attemptsRemaining === 1 ? '' : 's'
      } left before lock).`,
      locked: false,
      isAdmin,
      retryAfterSeconds,
      cooldownUntil: rec.cooldownUntil,
      failedAttempts: rec.failedAttempts,
      attemptsRemaining,
      maxAttempts: MAX_LOGIN_ATTEMPTS,
      masterKeyConfigured,
    },
  };
}

function clearAccountLoginFailures(
  accountType: 'admin' | 'staff',
  username?: string
): void {
  if (accountType === 'admin') {
    if (
      loginLockoutsState.admin.failedAttempts > 0 ||
      loginLockoutsState.admin.locked ||
      loginLockoutsState.admin.cooldownUntil > 0
    ) {
      loginLockoutsState.admin = {
        failedAttempts: 0,
        cooldownUntil: 0,
        locked: false,
      };
      writeJsonFileAtomic(LOGIN_LOCKOUTS_PATH, loginLockoutsState);
    }
    return;
  }
  const uname = (username || '').trim().toLowerCase();
  if (uname && loginLockoutsState.users[uname]) {
    delete loginLockoutsState.users[uname];
    writeJsonFileAtomic(LOGIN_LOCKOUTS_PATH, loginLockoutsState);
  }
}

function getSanitizedStaffLockouts(): Record<
  string,
  {
    failedAttempts: number;
    locked: boolean;
    lockedAt?: number;
    cooldownUntil: number;
  }
> {
  const out: Record<
    string,
    {
      failedAttempts: number;
      locked: boolean;
      lockedAt?: number;
      cooldownUntil: number;
    }
  > = {};
  for (const [uname, rec] of Object.entries(loginLockoutsState.users)) {
    if (rec.failedAttempts > 0 || rec.locked || rec.cooldownUntil > Date.now()) {
      out[uname] = {
        failedAttempts: rec.failedAttempts,
        locked: rec.locked,
        lockedAt: rec.lockedAt,
        cooldownUntil: rec.cooldownUntil,
      };
    }
  }
  return out;
}

function getEffectiveEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function getEffectiveEnvMasterKey(): string {
  return (process.env.ADMIN_MASTER_KEY || '').trim();
}

function normalizeMasterKeyCandidate(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function getEnvSlotKeys(mode: RazorpayEnvMode): {
  keyId: string;
  keySecret: string;
} {
  const envKeyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const envSecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!envKeyId) {
    return { keyId: '', keySecret: '' };
  }
  const lower = envKeyId.toLowerCase();
  const envIsLive = lower.startsWith('rzp_live_');
  const envIsTest = lower.startsWith('rzp_test_');
  if (mode === 'live' && envIsLive) {
    return { keyId: envKeyId, keySecret: envSecret };
  }
  if (mode === 'test' && (envIsTest || !envIsLive)) {
    return { keyId: envKeyId, keySecret: envSecret };
  }
  return { keyId: '', keySecret: '' };
}

function getEffectiveRazorpayCredentials(
  requestedMode?: RazorpayEnvMode,
  fallbackClientKeyId?: string
): {
  mode: RazorpayEnvMode;
  keyId: string;
  keySecret: string;
} {
  const mode: RazorpayEnvMode =
    requestedMode === 'live' || requestedMode === 'test'
      ? requestedMode
      : serverRazorpayState.activeMode;
  const slot = serverRazorpayState[mode];
  const envFallback = getEnvSlotKeys(mode);

  const serverKeyId = (slot.keyId || '').trim() || envFallback.keyId;
  // Never let client override an already-configured server Key ID
  let safeFallbackKey = '';
  if (!serverKeyId && fallbackClientKeyId) {
    const trimmed = fallbackClientKeyId.trim();
    const expectedPrefix = mode === 'live' ? 'rzp_live_' : 'rzp_test_';
    if (
      /^rzp_(test|live)_[A-Za-z0-9]+$/i.test(trimmed) &&
      trimmed.toLowerCase().startsWith(expectedPrefix)
    ) {
      safeFallbackKey = trimmed;
    }
  }

  const keyId = serverKeyId || safeFallbackKey;
  const keySecret = (slot.keySecret || '').trim() || envFallback.keySecret;

  return { mode, keyId, keySecret };
}

function buildPublicConfigPayload() {
  const testCreds = getEffectiveRazorpayCredentials('test');
  const liveCreds = getEffectiveRazorpayCredentials('live');
  const activeCreds = getEffectiveRazorpayCredentials(
    serverRazorpayState.activeMode
  );
  const envPasscode = getEffectiveEnvPasscode();
  const envMasterKey = getEffectiveEnvMasterKey();

  return {
    activeMode: serverRazorpayState.activeMode,
    serverKeyId: activeCreds.keyId || null,
    hasServerSecret: Boolean(activeCreds.keySecret),
    testKeyId: testCreds.keyId || null,
    hasTestSecret: Boolean(testCreds.keySecret),
    liveKeyId: liveCreds.keyId || null,
    hasLiveSecret: Boolean(liveCreds.keySecret),
    envPasscodeActive: Boolean(envPasscode) && !adminAuthState.overriddenByAdmin,
    envPasscodeConfigured: Boolean(envPasscode),
    passcodeOverriddenByAdmin: Boolean(adminAuthState.overriddenByAdmin),
    adminPasscodeClaimed: Boolean(adminAuthState.claimedHash || envPasscode),
    masterKeyConfigured: Boolean(adminAuthState.masterKeyHash || envMasterKey),
    masterKeyEnvActive: Boolean(envMasterKey),
    masterKeyHint: adminAuthState.masterKeyHint || null,
    masterKeyCreatedAt: adminAuthState.masterKeyCreatedAt || null,
  };
}

function buildPublicPolicyPayload() {
  return {
    registrationOpen: serverPolicy.registrationOpen,
    uniqueRegPrefix: serverPolicy.uniqueRegPrefix,
    upiEnabled: serverPolicy.upiEnabled,
    activeOnlinePaymentMode: serverPolicy.activeOnlinePaymentMode,
    razorpayMode: serverPolicy.razorpayMode,
    autoConfirmRazorpay: serverPolicy.autoConfirmRazorpay,
    autoVerifyRazorpay: serverPolicy.autoVerifyRazorpay,
    requireUtr: serverPolicy.requireUtr,
    subjectOptions: serverPolicy.subjectOptions,
    maxSelectableSubjects: serverPolicy.maxSelectableSubjects,
    subjectPricingMode: serverPolicy.subjectPricingMode,
    pairedSlabTiers: serverPolicy.pairedSlabTiers,
    extraSubjectAbove6Fee: serverPolicy.extraSubjectAbove6Fee,
    subjectFees: serverPolicy.subjectFees,
    subjectCountTiers: serverPolicy.subjectCountTiers,
    allSubjectsUseSum: serverPolicy.allSubjectsUseSum,
    specialSubjectOptions: serverPolicy.specialSubjectOptions,
    maxSelectableSpecialSubjects: serverPolicy.maxSelectableSpecialSubjects,
    specialSubjectPricingMode: serverPolicy.specialSubjectPricingMode,
    specialPairedSlabTiers: serverPolicy.specialPairedSlabTiers,
    specialExtraSubjectAbove6Fee: serverPolicy.specialExtraSubjectAbove6Fee,
    specialSubjectFees: serverPolicy.specialSubjectFees,
    specialSubjectCountTiers: serverPolicy.specialSubjectCountTiers,
    specialAllSubjectsUseSum: serverPolicy.specialAllSubjectsUseSum,
    baseRegistrationFee: serverPolicy.baseRegistrationFee,
    onlineProcessingFeeEnabled: serverPolicy.onlineProcessingFeeEnabled,
    onlineProcessingFeeMode: serverPolicy.onlineProcessingFeeMode,
    onlineProcessingFeeValue: serverPolicy.onlineProcessingFeeValue,
    onlineProcessingFeeLabel: serverPolicy.onlineProcessingFeeLabel,
    uiTexts: serverPolicy.uiTexts,
    defaultSubmittedFormStatus: serverPolicy.defaultSubmittedFormStatus,
    defaultConfirmedFormStatus: serverPolicy.defaultConfirmedFormStatus,
    organizerUsername: serverPolicy.organizerUsername,
    organizerDeskName: serverPolicy.organizerDeskName,
    whatsappButtonLabel: serverPolicy.whatsappButtonLabel,
    whatsappCommunityUrl: serverPolicy.whatsappCommunityUrl,
    whatsappTeamName: serverPolicy.whatsappTeamName,
  };
}

function hashPasscode(passcode: string, salt: string): string {
  return crypto.scryptSync(passcode, salt, 64).toString('hex');
}

function timingSafeHexEqual(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, 'hex');
  const b = Buffer.from(bHex, 'hex');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function timingSafeUtf8Equal(aStr: string, bStr: string): boolean {
  const a = Buffer.from(aStr, 'utf8');
  const b = Buffer.from(bStr, 'utf8');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function verifyAgainstServerAdminPasscode(candidate: string): {
  ok: boolean;
  reason?: string;
} {
  if (
    adminAuthState.overriddenByAdmin &&
    adminAuthState.claimedHash &&
    adminAuthState.claimedSalt
  ) {
    const candidateHash = hashPasscode(candidate, adminAuthState.claimedSalt);
    return timingSafeHexEqual(candidateHash, adminAuthState.claimedHash)
      ? { ok: true }
      : { ok: false, reason: 'Wrong PIN. Contact Administration.' };
  }
  const envPasscode = getEffectiveEnvPasscode();
  if (envPasscode) {
    return timingSafeUtf8Equal(candidate, envPasscode)
      ? { ok: true }
      : { ok: false, reason: 'Wrong PIN. Contact Administration.' };
  }
  if (!adminAuthState.claimedHash || !adminAuthState.claimedSalt) {
    return {
      ok: false,
      reason: 'Wrong PIN. Contact Administration.',
    };
  }
  const candidateHash = hashPasscode(candidate, adminAuthState.claimedSalt);
  return timingSafeHexEqual(candidateHash, adminAuthState.claimedHash)
    ? { ok: true }
    : { ok: false, reason: 'Wrong PIN. Contact Administration.' };
}

function createBearerToken(role: 'admin' | 'staff', username: string): string {
  const exp = Date.now() + TOKEN_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({ role, username, exp })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyBearerToken(
  token: string
): { role: string; username: string; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payload)
    .digest('base64url');

  if (!timingSafeUtf8Equal(sig, expectedSig)) return null;

  try {
    const decoded = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as { role?: unknown; username?: unknown; exp?: unknown };
    if (
      typeof decoded.role !== 'string' ||
      typeof decoded.exp !== 'number' ||
      decoded.exp < Date.now()
    ) {
      return null;
    }
    return {
      role: decoded.role,
      username: typeof decoded.username === 'string' ? decoded.username : '',
      exp: decoded.exp,
    };
  } catch {
    return null;
  }
}

interface VerifiedPaymentTokenPayload {
  paymentId: string;
  orderId: string | null;
  amountInPaise: number;
  subjectsHash: string;
  signatureVerified: boolean;
  mode: RazorpayEnvMode;
  jti: string;
  exp: number;
}

function createPaymentVerificationToken(
  payloadData: Omit<VerifiedPaymentTokenPayload, 'jti' | 'exp'>
): string {
  const full: VerifiedPaymentTokenPayload = {
    ...payloadData,
    jti: crypto.randomBytes(16).toString('hex'),
    exp: Date.now() + PAYMENT_TOKEN_TTL_MS,
  };
  const payload = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(`rzp_verify:${payload}`)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyPaymentVerificationToken(
  token: string
): VerifiedPaymentTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(`rzp_verify:${payload}`)
    .digest('base64url');

  if (!timingSafeUtf8Equal(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as Partial<VerifiedPaymentTokenPayload>;
    if (
      typeof parsed.paymentId !== 'string' ||
      typeof parsed.amountInPaise !== 'number' ||
      typeof parsed.subjectsHash !== 'string' ||
      typeof parsed.signatureVerified !== 'boolean' ||
      typeof parsed.jti !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return {
      paymentId: parsed.paymentId,
      orderId: typeof parsed.orderId === 'string' ? parsed.orderId : null,
      amountInPaise: parsed.amountInPaise,
      subjectsHash: parsed.subjectsHash,
      signatureVerified: parsed.signatureVerified,
      mode: parsed.mode === 'live' ? 'live' : 'test',
      jti: parsed.jti,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

function requireAdminAuth(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Admin authorization token required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const verified = verifyBearerToken(token);
  if (!verified || verified.role !== 'admin') {
    res
      .status(401)
      .json({ error: 'Invalid or expired admin session. Please unlock again.' });
    return;
  }
  next();
}

function getAuthenticatedOperator(req: Request): {
  role: 'admin' | 'staff';
  username: string;
} | null {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const verified = verifyBearerToken(token);
  if (!verified) return null;
  if (verified.role === 'admin') {
    return { role: 'admin', username: verified.username || 'admin' };
  }
  if (verified.role === 'staff' && verified.username) {
    return { role: 'staff', username: verified.username };
  }
  return null;
}

function requireOperatorAuth(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const op = getAuthenticatedOperator(req);
  if (!op) {
    res.status(401).json({ error: 'Operator authorization required.' });
    return;
  }
  if (op.role === 'staff') {
    const staffRec = serverPolicy.staffUsers.find(
      (u) => u.username === op.username.toLowerCase()
    );
    if (!staffRec || !staffRec.active) {
      res.status(403).json({
        error: 'This user ID is currently disabled. Please contact Admin.',
        disabled: true,
      });
      return;
    }
  }
  next();
}

type ServerStaffRecord = ServerPolicyState['staffUsers'][number];

function getStaffRecord(username: string): ServerStaffRecord | undefined {
  const clean = username.trim().toLowerCase();
  return serverPolicy.staffUsers.find((u) => u.username === clean && u.active);
}

function getStaffCategoryAccess(
  staffRec: ServerStaffRecord | undefined,
  key: string,
  parentKey?: string
): 'none' | 'view' | 'edit' {
  if (!staffRec || !staffRec.active) return 'none';
  const map = staffRec.categoryAccess;
  if (map && typeof map === 'object') {
    const direct = map[key];
    if (direct === 'none' || direct === 'view' || direct === 'edit') {
      return direct;
    }
    if (parentKey) {
      const parentVal = map[parentKey];
      if (
        parentVal === 'none' ||
        parentVal === 'view' ||
        parentVal === 'edit'
      ) {
        return parentVal;
      }
    }
  }
  const perms = staffRec.permissions || [];
  if (key === 'kill_switch') {
    return perms.includes('registration_kill_switch') ? 'edit' : 'none';
  }
  if (key === 'register_participant') {
    return perms.includes('register_participant') ? 'edit' : 'none';
  }
  if (key === 'pending_payments') {
    return perms.includes('form_scrutiny') ? 'edit' : 'none';
  }
  if (
    key === 'registration' ||
    key.startsWith('registration_')
  ) {
    return perms.includes('form_scrutiny')
      ? 'edit'
      : perms.includes('view_forms')
      ? 'view'
      : 'none';
  }
  if (key === 'judge_panel') {
    return staffRec.role === 'judge' ? 'edit' : 'none';
  }
  return 'none';
}

function getRegistrationBucketCategoryKey(
  rec: ServerParticipantRecord,
  policy: ServerPolicyState
): string {
  const status = (
    rec.formStatus ||
    (rec.paymentStatus === 'processing'
      ? policy.defaultSubmittedFormStatus || 'Processing'
      : policy.defaultConfirmedFormStatus || 'Verified')
  ).toLowerCase();
  if (status.includes('reject')) return 'registration_rejected';
  if (status.includes('correction') || status.includes('hold')) {
    return 'registration_correction';
  }
  if (
    rec.paymentStatus !== 'processing' &&
    !status.includes('pending') &&
    !status.includes('process')
  ) {
    return 'registration_verified';
  }
  return 'registration_processing';
}

function canStaffViewRegistrations(staffRec: ServerStaffRecord | undefined): boolean {
  if (!staffRec || !staffRec.active) return false;
  const viewKeys: Array<[string, string?]> = [
    ['reports'],
    ['registration'],
    ['registration_processing', 'registration'],
    ['registration_verified', 'registration'],
    ['registration_correction', 'registration'],
    ['registration_rejected', 'registration'],
    ['registration_all', 'registration'],
    ['pending_payments'],
    ['stage_announcer'],
    ['stage_plan_event', 'stage_announcer'],
    ['stage_planned_lineup', 'stage_announcer'],
    ['register_participant'],
    ['settings_participants', 'settings'],
  ];
  return viewKeys.some(
    ([key, parent]) => getStaffCategoryAccess(staffRec, key, parent) !== 'none'
  );
}

function canStaffViewLedger(staffRec: ServerStaffRecord | undefined): boolean {
  if (!staffRec || !staffRec.active) return false;
  return (
    getStaffCategoryAccess(staffRec, 'reports') !== 'none' ||
    getStaffCategoryAccess(staffRec, 'pending_payments') !== 'none'
  );
}

function canStaffEditParticipant(
  staffRec: ServerStaffRecord | undefined,
  rec: ServerParticipantRecord,
  isPaymentConfirmChange: boolean
): boolean {
  if (!staffRec || !staffRec.active) return false;
  const bucketKey = getRegistrationBucketCategoryKey(rec, serverPolicy);
  const bucketEdit =
    getStaffCategoryAccess(staffRec, bucketKey, 'registration') === 'edit' ||
    getStaffCategoryAccess(staffRec, 'registration_all', 'registration') === 'edit';
  if (bucketEdit) return true;
  if (isPaymentConfirmChange) {
    return getStaffCategoryAccess(staffRec, 'pending_payments') === 'edit';
  }
  return false;
}

function canStaffScoreStage(staffRec: ServerStaffRecord | undefined): boolean {
  if (!staffRec || !staffRec.active) return false;
  return (
    getStaffCategoryAccess(staffRec, 'judge_panel') === 'edit' ||
    staffRec.role === 'judge'
  );
}

function hashSubjectsList(
  subjects: string[],
  specialSubjects: string[] = []
): string {
  const sortedClean = [...subjects]
    .map((s) => s.trim())
    .filter(Boolean)
    .sort();
  const sortedSpecial = [...specialSubjects]
    .map((s) => s.trim())
    .filter(Boolean)
    .sort();
  const payload =
    sortedSpecial.length === 0
      ? sortedClean
      : { s: sortedClean, sp: sortedSpecial };
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(payload))
    .digest('hex')
    .slice(0, 24);
}

function getServerDivisionForClass(rawClass: string): string {
  const trimmed = rawClass.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (lower.includes('pre') || lower.includes('নার্সারির আগে')) {
    return 'সোনামণি বিভাগ';
  }
  if (lower.includes('nursery') || lower.includes('kg')) {
    return 'শিশু বিভাগ';
  }
  if (/\b(1|i|1st)\b|১ম/.test(lower) || /\b(2|ii|2nd)\b|২য়/.test(lower)) {
    return 'ক বিভাগ';
  }
  if (/\b(3|iii|3rd)\b|৩য়/.test(lower) || /\b(4|iv|4th)\b|৪র্থ/.test(lower)) {
    return 'খ বিভাগ';
  }
  if (/\b(5|v|5th)\b|৫ম/.test(lower) || /\b(6|vi|6th)\b|৬ষ্ঠ/.test(lower)) {
    return 'গ বিভাগ';
  }
  if (/\b(7|vii|7th)\b|৭ম/.test(lower) || /\b(8|viii|8th)\b|৮ম/.test(lower)) {
    return 'ঘ বিভাগ';
  }
  return '';
}

function normalizeIndianMobile10Server(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

function validateSingleSubjectGroup(
  rawList: unknown,
  allowedList: string[],
  maxLimit: number,
  groupLabel: string
): { ok: true; items: string[] } | { ok: false; error: string } {
  if (rawList === undefined || rawList === null) {
    return { ok: true, items: [] };
  }
  if (!Array.isArray(rawList)) {
    return { ok: false, error: `${groupLabel} list must be an array.` };
  }
  const allowedSet = new Set(allowedList);
  const unique: string[] = [];
  for (const item of rawList) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (!allowedSet.has(trimmed)) {
      return { ok: false, error: `Invalid ${groupLabel} selected: ${trimmed}` };
    }
    if (!unique.includes(trimmed)) {
      unique.push(trimmed);
    }
  }
  if (maxLimit > 0 && unique.length > maxLimit) {
    return {
      ok: false,
      error: `Maximum ${maxLimit} ${groupLabel}(s) allowed.`,
    };
  }
  return { ok: true, items: unique };
}

function validateAndNormalizeCombinedSubjects(
  rawSubjects: unknown,
  rawSpecialSubjects: unknown,
  policy: ServerPolicyState
):
  | { ok: true; subjects: string[]; specialSubjects: string[] }
  | { ok: false; error: string } {
  const regularRes = validateSingleSubjectGroup(
    rawSubjects,
    policy.subjectOptions,
    policy.maxSelectableSubjects,
    'subject'
  );
  if (!regularRes.ok) {
    return { ok: false, error: regularRes.error };
  }

  const specialRes = validateSingleSubjectGroup(
    rawSpecialSubjects,
    policy.specialSubjectOptions,
    policy.maxSelectableSpecialSubjects,
    'special bishay'
  );
  if (!specialRes.ok) {
    return { ok: false, error: specialRes.error };
  }

  if (regularRes.items.length + specialRes.items.length === 0) {
    return {
      ok: false,
      error: 'Select at least 1 item from Subjects (#9) or Special Bishay (#10).',
    };
  }

  return {
    ok: true,
    subjects: regularRes.items,
    specialSubjects: specialRes.items,
  };
}

function calculateGroupSubtotalServer(
  items: string[],
  availableOptions: string[],
  mode: SubjectPricingMode,
  pairedTiers: { tier1_2: number; tier3_4: number; tier5_6: number },
  extraAbove6Fee: number,
  feesMap: Record<string, number>,
  countTiers: Record<string, number>,
  allUseSum: boolean,
  defaultFee: number
): number {
  const count = items.length;
  if (count === 0) return 0;

  if (mode === 'paired_slab') {
    if (count <= 2) return pairedTiers.tier1_2;
    if (count <= 4) return pairedTiers.tier3_4;
    if (count <= 6) return pairedTiers.tier5_6;
    return pairedTiers.tier5_6 + (count - 6) * extraAbove6Fee;
  }

  const sumOfSelected = items.reduce((sum, s) => {
    const f = feesMap[s];
    return sum + (typeof f === 'number' && Number.isFinite(f) && f >= 0 ? f : defaultFee);
  }, 0);

  if (mode === 'per_subject') {
    return sumOfSelected;
  }

  // count_tier
  const allSelected = availableOptions.length > 0 && count >= availableOptions.length;
  if (allSelected) {
    if (allUseSum) {
      return sumOfSelected;
    }
    const allRate = countTiers.all;
    if (typeof allRate === 'number' && Number.isFinite(allRate) && allRate >= 0) {
      return allRate;
    }
  }
  const exact = countTiers[String(count)];
  if (typeof exact === 'number' && Number.isFinite(exact) && exact >= 0) {
    return exact;
  }
  return sumOfSelected;
}

function calculateServerSubjectFee(
  subjects: string[],
  specialSubjects: string[],
  policy: ServerPolicyState,
  isOnlinePayment = true
): number {
  const combinedCount = subjects.length + specialSubjects.length;
  if (combinedCount === 0) return 0;
  const baseFee = Math.max(0, policy.baseRegistrationFee || 0);

  const regularSubtotal = calculateGroupSubtotalServer(
    subjects,
    policy.subjectOptions,
    policy.subjectPricingMode,
    policy.pairedSlabTiers,
    policy.extraSubjectAbove6Fee,
    policy.subjectFees,
    policy.subjectCountTiers,
    policy.allSubjectsUseSum,
    50
  );

  const specialSubtotal = calculateGroupSubtotalServer(
    specialSubjects,
    policy.specialSubjectOptions,
    policy.specialSubjectPricingMode,
    policy.specialPairedSlabTiers,
    policy.specialExtraSubjectAbove6Fee,
    policy.specialSubjectFees,
    policy.specialSubjectCountTiers,
    policy.specialAllSubjectsUseSum,
    100
  );

  const subtotalBeforeProcessing = baseFee + regularSubtotal + specialSubtotal;
  const applyProcessing =
    isOnlinePayment &&
    policy.upiEnabled &&
    policy.onlineProcessingFeeEnabled &&
    subtotalBeforeProcessing > 0;
  const rawProcVal = Math.max(0, Number(policy.onlineProcessingFeeValue) || 0);
  const processingFee = applyProcessing
    ? policy.onlineProcessingFeeMode === 'percent'
      ? Math.round((subtotalBeforeProcessing * rawProcVal) / 100)
      : Math.round(rawProcVal)
    : 0;

  return subtotalBeforeProcessing + processingFee;
}

const SERVER_REG_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

function randomServerSuffix(length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += SERVER_REG_ALPHABET[crypto.randomInt(0, SERVER_REG_ALPHABET.length)];
  }
  return out;
}

function generateServerUniquePassCode(prefixRaw: string): string {
  const prefix = sanitizeRegPrefixServer(prefixRaw);
  const existingCodes = new Set<string>(
    serverRegistrations.map((r) => r.passCode.toUpperCase())
  );
  for (const entry of Object.values(paymentLedger.consumedPaymentIds || {})) {
    if (entry?.passCode) {
      existingCodes.add(entry.passCode.toUpperCase());
    }
  }
  for (let i = 0; i < 120; i++) {
    const candidate = `${prefix}-${randomServerSuffix(7)}`;
    if (!existingCodes.has(candidate.toUpperCase())) {
      return candidate;
    }
  }
  return `${prefix}-${randomServerSuffix(9)}`;
}

function sanitizeRecordForPublicLookup(
  rec: ServerParticipantRecord
): ServerParticipantRecord {
  const {
    paymentProofUrl: _omitProof,
    collectedBy: _omitCollector,
    razorpayOrderId: _omitOrderId,
    razorpaySignatureVerified: _omitSigFlag,
    email: _omitEmail,
    ...safeRecord
  } = rec;
  return {
    ...safeRecord,
    email: '',
  };
}

function normalizeStampPosition(raw: unknown): StampPosition {
  if (
    raw === 'top-right' ||
    raw === 'top-left' ||
    raw === 'top-center' ||
    raw === 'bottom-right'
  ) {
    return raw;
  }
  return 'top-right';
}

function sanitizePdfFileName(raw: unknown): string {
  const base =
    typeof raw === 'string' && raw.trim()
      ? path.basename(raw.trim())
      : 'registration-form.pdf';
  const cleaned = base.replace(/[^\w.\- ()]/g, '_').slice(0, 120);
  if (!cleaned) return 'registration-form.pdf';
  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
}

function readStoredPdfMeta(): {
  exists: boolean;
  fileName: string | null;
  pageCount: number;
  sizeBytes: number;
  updatedAt: number | null;
  stampPosition: StampPosition;
} {
  if (
    !isPathInsideAppData(TEMPLATE_PDF_PATH) ||
    !isPathInsideAppData(TEMPLATE_META_PATH) ||
    !fs.existsSync(TEMPLATE_PDF_PATH) ||
    !fs.existsSync(TEMPLATE_META_PATH)
  ) {
    return {
      exists: false,
      fileName: null,
      pageCount: 0,
      sizeBytes: 0,
      updatedAt: null,
      stampPosition: 'top-right',
    };
  }

  try {
    const raw = fs.readFileSync(TEMPLATE_META_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredPdfTemplateMeta>;
    const stat = fs.statSync(TEMPLATE_PDF_PATH);
    return {
      exists: true,
      fileName:
        typeof parsed.fileName === 'string' && parsed.fileName
          ? parsed.fileName
          : 'registration-form.pdf',
      pageCount:
        typeof parsed.pageCount === 'number' && parsed.pageCount > 0
          ? parsed.pageCount
          : 1,
      sizeBytes: stat.size,
      updatedAt:
        typeof parsed.updatedAt === 'number' ? parsed.updatedAt : stat.mtimeMs,
      stampPosition: normalizeStampPosition(parsed.stampPosition),
    };
  } catch {
    return {
      exists: false,
      fileName: null,
      pageCount: 0,
      sizeBytes: 0,
      updatedAt: null,
      stampPosition: 'top-right',
    };
  }
}

function normalizeFormBgBlendStyle(raw: unknown): FormBgBlendStyle {
  if (raw === 'watermark' || raw === 'tint' || raw === 'multiply') {
    return raw;
  }
  return 'watermark';
}

function normalizeFormBgOpacity(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) return 0.25;
  return Math.max(0.05, Math.min(0.85, Math.round(num * 100) / 100));
}

function sanitizeImageFileName(raw: unknown): string {
  const base =
    typeof raw === 'string' && raw.trim()
      ? path.basename(raw.trim())
      : 'form-background.png';
  const cleaned = base.replace(/[^\w.\- ()]/g, '_').slice(0, 120);
  return cleaned || 'form-background.png';
}

function detectImageMimeFromMagicBytes(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function readStoredFormBgMeta(): {
  exists: boolean;
  fileName: string | null;
  mimeType: string | null;
  sizeBytes: number;
  opacity: number;
  blendStyle: FormBgBlendStyle;
  updatedAt: number | null;
} {
  if (
    !isPathInsideAppData(FORM_BG_IMAGE_PATH) ||
    !isPathInsideAppData(FORM_BG_META_PATH) ||
    !fs.existsSync(FORM_BG_IMAGE_PATH) ||
    !fs.existsSync(FORM_BG_META_PATH)
  ) {
    return {
      exists: false,
      fileName: null,
      mimeType: null,
      sizeBytes: 0,
      opacity: 0.25,
      blendStyle: 'watermark',
      updatedAt: null,
    };
  }
  try {
    const raw = fs.readFileSync(FORM_BG_META_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredFormBgMeta>;
    const stat = fs.statSync(FORM_BG_IMAGE_PATH);
    return {
      exists: true,
      fileName:
        typeof parsed.fileName === 'string' && parsed.fileName
          ? parsed.fileName
          : 'form-background.png',
      mimeType:
        typeof parsed.mimeType === 'string' && parsed.mimeType
          ? parsed.mimeType
          : 'image/png',
      sizeBytes: stat.size,
      opacity: normalizeFormBgOpacity(parsed.opacity),
      blendStyle: normalizeFormBgBlendStyle(parsed.blendStyle),
      updatedAt:
        typeof parsed.updatedAt === 'number' ? parsed.updatedAt : stat.mtimeMs,
    };
  } catch {
    return {
      exists: false,
      fileName: null,
      mimeType: null,
      sizeBytes: 0,
      opacity: 0.25,
      blendStyle: 'watermark',
      updatedAt: null,
    };
  }
}

async function createApp(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(self), microphone=(), geolocation=()'
    );
    next();
  });

  const jsonSmall = express.json({ limit: '512kb' });
  const jsonMedium = express.json({ limit: '4mb' });
  const jsonPdfUpload = express.json({ limit: '22mb' });

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (
      (req.path === '/api/form-template' || req.path === '/api/form-bg') &&
      req.method === 'POST'
    ) {
      next();
      return;
    }
    if (
      (req.path === '/api/registrations/submit' ||
        req.path === '/api/admin/sync-registrations') &&
      req.method === 'POST'
    ) {
      jsonMedium(req, res, next);
      return;
    }
    jsonSmall(req, res, next);
  });

  // Public Form PDF template status & download
  app.get('/api/form-template/meta', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(readStoredPdfMeta());
  });

  app.get('/api/form-template/pdf', (_req: Request, res: Response) => {
    if (
      !isPathInsideAppData(TEMPLATE_PDF_PATH) ||
      !fs.existsSync(TEMPLATE_PDF_PATH)
    ) {
      res.status(404).json({ error: 'No form PDF template uploaded yet.' });
      return;
    }
    const meta = readStoredPdfMeta();
    const safeName = sanitizePdfFileName(meta.fileName || 'form-template.pdf');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.sendFile(TEMPLATE_PDF_PATH);
  });

  // Protected: Admin uploads multi-page PDF template or updates stamp position
  app.post(
    '/api/form-template',
    requireAdminAuth,
    jsonPdfUpload,
    async (req: Request, res: Response) => {
      if (
        !isPathInsideAppData(TEMPLATE_PDF_PATH) ||
        !isPathInsideAppData(TEMPLATE_META_PATH)
      ) {
        res.status(500).json({ error: 'Invalid server storage path.' });
        return;
      }

      const rawBase64 =
        typeof req.body?.pdfBase64 === 'string' ? req.body.pdfBase64.trim() : '';
      const hasStampPos = typeof req.body?.stampPosition === 'string';
      const stampPosition = normalizeStampPosition(req.body?.stampPosition);

      if (!rawBase64) {
        const currentMeta = readStoredPdfMeta();
        if (!currentMeta.exists) {
          res.status(400).json({ error: 'Please select a PDF file to upload.' });
          return;
        }
        const nextMeta: StoredPdfTemplateMeta = {
          fileName: currentMeta.fileName || 'registration-form.pdf',
          pageCount: currentMeta.pageCount || 1,
          sizeBytes: currentMeta.sizeBytes,
          updatedAt: Date.now(),
          stampPosition: hasStampPos ? stampPosition : currentMeta.stampPosition,
        };
        writeJsonFileAtomic(TEMPLATE_META_PATH, nextMeta);
        res.json({ ok: true, ...readStoredPdfMeta() });
        return;
      }

      const base64Clean = rawBase64.replace(
        /^data:application\/pdf(?:;[^,]*)?;base64,/i,
        ''
      );
      if (!/^[A-Za-z0-9+/=\r\n]+$/.test(base64Clean)) {
        res.status(400).json({ error: 'Invalid base64 PDF payload.' });
        return;
      }

      const pdfBuffer = Buffer.from(base64Clean, 'base64');
      if (pdfBuffer.length < 16 || pdfBuffer.length > MAX_TEMPLATE_PDF_BYTES) {
        res.status(400).json({
          error: 'PDF size must be between 16 bytes and 15 MB.',
        });
        return;
      }

      if (pdfBuffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
        res.status(400).json({
          error: 'Uploaded file is not a valid PDF document.',
        });
        return;
      }

      let pageCount = 1;
      try {
        const parsedDoc = await PDFDocument.load(pdfBuffer);
        pageCount = parsedDoc.getPageCount();
        if (pageCount < 1) {
          res.status(400).json({ error: 'Uploaded PDF has zero pages.' });
          return;
        }
      } catch {
        res.status(400).json({
          error:
            'Could not read this PDF (it may be corrupted or password-protected). Please upload an unencrypted standard PDF.',
        });
        return;
      }

      const safeFileName = sanitizePdfFileName(req.body?.fileName);
      fs.mkdirSync(APP_DATA_DIR, { recursive: true });

      const tmpPdfPath = `${TEMPLATE_PDF_PATH}.tmp`;
      if (!isPathInsideAppData(tmpPdfPath)) {
        res.status(500).json({ error: 'Invalid temporary file path.' });
        return;
      }

      const metaToStore: StoredPdfTemplateMeta = {
        fileName: safeFileName,
        pageCount,
        sizeBytes: pdfBuffer.length,
        updatedAt: Date.now(),
        stampPosition: hasStampPos
          ? stampPosition
          : readStoredPdfMeta().stampPosition || 'top-right',
      };

      fs.writeFileSync(tmpPdfPath, pdfBuffer);
      fs.renameSync(tmpPdfPath, TEMPLATE_PDF_PATH);
      writeJsonFileAtomic(TEMPLATE_META_PATH, metaToStore);

      res.json({ ok: true, ...readStoredPdfMeta() });
    }
  );

  app.delete(
    '/api/form-template',
    requireAdminAuth,
    (_req: Request, res: Response) => {
      if (
        isPathInsideAppData(TEMPLATE_PDF_PATH) &&
        fs.existsSync(TEMPLATE_PDF_PATH)
      ) {
        fs.unlinkSync(TEMPLATE_PDF_PATH);
      }
      if (
        isPathInsideAppData(TEMPLATE_META_PATH) &&
        fs.existsSync(TEMPLATE_META_PATH)
      ) {
        fs.unlinkSync(TEMPLATE_META_PATH);
      }
      res.json({ ok: true, ...readStoredPdfMeta() });
    }
  );

  // Public Form Background Image status & file serving
  app.get('/api/form-bg/meta', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(readStoredFormBgMeta());
  });

  app.get('/api/form-bg/image', (_req: Request, res: Response) => {
    if (
      !isPathInsideAppData(FORM_BG_IMAGE_PATH) ||
      !fs.existsSync(FORM_BG_IMAGE_PATH)
    ) {
      res.status(404).json({ error: 'No form background photo uploaded yet.' });
      return;
    }
    const meta = readStoredFormBgMeta();
    res.setHeader('Content-Type', meta.mimeType || 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(FORM_BG_IMAGE_PATH);
  });

  // Protected: Admin uploads or updates form PDF Page 1 blended background photo
  app.post(
    '/api/form-bg',
    requireAdminAuth,
    jsonPdfUpload,
    (req: Request, res: Response) => {
      if (
        !isPathInsideAppData(FORM_BG_IMAGE_PATH) ||
        !isPathInsideAppData(FORM_BG_META_PATH)
      ) {
        res.status(500).json({ error: 'Invalid server storage path.' });
        return;
      }

      const rawBase64 =
        typeof req.body?.imageBase64 === 'string'
          ? req.body.imageBase64.trim()
          : '';
      const hasOpacity = req.body?.opacity !== undefined;
      const hasBlendStyle = typeof req.body?.blendStyle === 'string';
      const currentMeta = readStoredFormBgMeta();

      if (!rawBase64) {
        if (!currentMeta.exists) {
          res.status(400).json({ error: 'Please select an image file to upload.' });
          return;
        }
        const updatedMeta: StoredFormBgMeta = {
          fileName: currentMeta.fileName || 'form-background.png',
          mimeType: currentMeta.mimeType || 'image/png',
          sizeBytes: currentMeta.sizeBytes,
          opacity: hasOpacity
            ? normalizeFormBgOpacity(req.body.opacity)
            : currentMeta.opacity,
          blendStyle: hasBlendStyle
            ? normalizeFormBgBlendStyle(req.body.blendStyle)
            : currentMeta.blendStyle,
          updatedAt: Date.now(),
        };
        writeJsonFileAtomic(FORM_BG_META_PATH, updatedMeta);
        res.json({ ok: true, ...readStoredFormBgMeta() });
        return;
      }

      const base64Clean = rawBase64.replace(
        /^data:image\/(?:png|jpeg|jpg|webp)(?:;[^,]*)?;base64,/i,
        ''
      );
      if (!/^[A-Za-z0-9+/=\r\n]+$/.test(base64Clean)) {
        res.status(400).json({ error: 'Invalid base64 image payload.' });
        return;
      }

      const imgBuffer = Buffer.from(base64Clean, 'base64');
      if (imgBuffer.length < 16 || imgBuffer.length > MAX_FORM_BG_BYTES) {
        res.status(400).json({
          error: 'Background image size must be between 16 bytes and 8 MB.',
        });
        return;
      }

      const detectedMime = detectImageMimeFromMagicBytes(imgBuffer);
      if (!detectedMime) {
        res.status(400).json({
          error: 'Supported image formats: PNG, JPG/JPEG, or WebP.',
        });
        return;
      }

      fs.mkdirSync(APP_DATA_DIR, { recursive: true });
      const tmpBgPath = `${FORM_BG_IMAGE_PATH}.tmp`;
      if (!isPathInsideAppData(tmpBgPath)) {
        res.status(500).json({ error: 'Invalid temporary file path.' });
        return;
      }

      const metaToStore: StoredFormBgMeta = {
        fileName: sanitizeImageFileName(req.body?.fileName),
        mimeType: detectedMime,
        sizeBytes: imgBuffer.length,
        opacity: hasOpacity
          ? normalizeFormBgOpacity(req.body.opacity)
          : currentMeta.opacity,
        blendStyle: hasBlendStyle
          ? normalizeFormBgBlendStyle(req.body.blendStyle)
          : currentMeta.blendStyle,
        updatedAt: Date.now(),
      };

      fs.writeFileSync(tmpBgPath, imgBuffer);
      fs.renameSync(tmpBgPath, FORM_BG_IMAGE_PATH);
      writeJsonFileAtomic(FORM_BG_META_PATH, metaToStore);
      res.json({ ok: true, ...readStoredFormBgMeta() });
    }
  );

  app.delete(
    '/api/form-bg',
    requireAdminAuth,
    (_req: Request, res: Response) => {
      if (
        isPathInsideAppData(FORM_BG_IMAGE_PATH) &&
        fs.existsSync(FORM_BG_IMAGE_PATH)
      ) {
        fs.unlinkSync(FORM_BG_IMAGE_PATH);
      }
      if (
        isPathInsideAppData(FORM_BG_META_PATH) &&
        fs.existsSync(FORM_BG_META_PATH)
      ) {
        fs.unlinkSync(FORM_BG_META_PATH);
      }
      res.json({ ok: true, ...readStoredFormBgMeta() });
    }
  );

  // Public status (never exposes secrets or credential hashes)
  app.get('/api/razorpay/public-config', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(buildPublicConfigPayload());
  });

  app.get('/api/public-policy', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(buildPublicPolicyPayload());
  });

  // One-time admin server passcode claim when ADMIN_PASSCODE env var is unset
  app.post('/api/admin/claim-passcode', (req: Request, res: Response) => {
    if (isAuthRateLimited(req)) {
      res.status(429).json({
        error: 'Too many authentication attempts. Please wait a few minutes.',
      });
      return;
    }
    if (getEffectiveEnvPasscode()) {
      res.status(409).json({
        error: 'Server ADMIN_PASSCODE is already configured via environment.',
      });
      return;
    }
    if (adminAuthState.claimedHash) {
      res.status(409).json({
        error: 'Admin passcode is already claimed. Use Unlock instead.',
      });
      return;
    }
    const rawPasscode = req.body?.passcode;
    if (typeof rawPasscode !== 'string' || rawPasscode.trim().length < 4) {
      res
        .status(400)
        .json({ error: 'Passcode must be at least 4 characters long.' });
      return;
    }
    const salt = crypto.randomBytes(16).toString('hex');
    adminAuthState.claimedSalt = salt;
    adminAuthState.claimedHash = hashPasscode(rawPasscode.trim(), salt);
    writeJsonFileAtomic(ADMIN_AUTH_PATH, adminAuthState);
    clearAuthFailures(req);

    const token = createBearerToken('admin', serverPolicy.organizerUsername);
    res.json({ ok: true, token });
  });

  // Unlock admin Bearer token (required on Organizer Admin Login + Settings Unlock)
  app.post('/api/admin/unlock', (req: Request, res: Response) => {
    const accountGate = checkAccountLoginGate('admin');
    if (!accountGate.allowed) {
      res.status(accountGate.status).json(accountGate.body);
      return;
    }

    if (isAuthRateLimited(req)) {
      res.status(429).json({
        error: 'Too many login attempts. Please wait 5 minutes and try again.',
        retryAfterSeconds: 300,
      });
      return;
    }

    const rawPasscode = req.body?.passcode;
    if (typeof rawPasscode !== 'string' || !rawPasscode.trim()) {
      res.status(400).json({ error: 'Passcode is required.' });
      return;
    }
    const candidate = rawPasscode.trim();
    const check = verifyAgainstServerAdminPasscode(candidate);

    if (!check.ok) {
      recordAuthFailure(req);
      const failure = recordAccountLoginFailure('admin');
      res.status(failure.status).json(failure.body);
      return;
    }

    clearAuthFailures(req);
    clearAccountLoginFailures('admin');
    res.json({
      ok: true,
      token: createBearerToken('admin', serverPolicy.organizerUsername),
    });
  });

  // Protected: Change server admin passcode inside Admin Panel (supports overriding initial env passcode once verified)
  app.post(
    '/api/admin/change-passcode',
    requireAdminAuth,
    (req: Request, res: Response) => {
      const currentPasscode =
        typeof req.body?.currentPasscode === 'string'
          ? req.body.currentPasscode.trim()
          : '';
      const newPasscode =
        typeof req.body?.newPasscode === 'string'
          ? req.body.newPasscode.trim()
          : '';

      if (!currentPasscode || !newPasscode || newPasscode.length < 4 || newPasscode.length > 64) {
        res.status(400).json({
          error:
            'Enter your current passcode and a new passcode (4 to 64 characters).',
        });
        return;
      }

      const currentCheck = verifyAgainstServerAdminPasscode(currentPasscode);
      if (!currentCheck.ok) {
        res.status(401).json({ error: 'Wrong PIN. Contact Administration.' });
        return;
      }

      const nextSalt = crypto.randomBytes(16).toString('hex');
      adminAuthState.claimedSalt = nextSalt;
      adminAuthState.claimedHash = hashPasscode(newPasscode, nextSalt);
      adminAuthState.overriddenByAdmin = true;
      writeJsonFileAtomic(ADMIN_AUTH_PATH, adminAuthState);
      clearAccountLoginFailures('admin');

      res.json({
        ok: true,
        token: createBearerToken('admin', serverPolicy.organizerUsername),
        ...buildPublicConfigPayload(),
      });
    }
  );

  // Protected: Update Admin Panel Display Name & Login Username
  app.post(
    '/api/admin/profile',
    requireAdminAuth,
    (req: Request, res: Response) => {
      const rawUsername =
        typeof req.body?.organizerUsername === 'string'
          ? req.body.organizerUsername.trim().toLowerCase()
          : '';
      const rawDeskName =
        typeof req.body?.organizerDeskName === 'string'
          ? req.body.organizerDeskName.trim()
          : '';

      const cleanUsername = rawUsername
        .replace(/[^a-z0-9._-]/g, '')
        .slice(0, 60);
      const cleanDeskName = rawDeskName.slice(0, 80);

      if (!cleanUsername || cleanUsername.length < 2) {
        res.status(400).json({
          error: 'Admin Login Username must be at least 2 valid characters (letters, numbers, ., _, -).',
        });
        return;
      }
      if (!cleanDeskName || cleanDeskName.length < 2) {
        res.status(400).json({
          error: 'Admin Panel / Desk Name must be at least 2 characters.',
        });
        return;
      }
      const staffCollision = serverPolicy.staffUsers.find(
        (u) => u.username === cleanUsername
      );
      if (staffCollision) {
        res.status(409).json({
          error: `Username "${cleanUsername}" is already used by a team member. Choose another Admin username.`,
        });
        return;
      }

      serverPolicy = {
        ...serverPolicy,
        organizerUsername: cleanUsername,
        organizerDeskName: cleanDeskName,
      };
      writeJsonFileAtomic(POLICY_PATH, serverPolicy);

      res.json({
        ok: true,
        organizerUsername: serverPolicy.organizerUsername,
        organizerDeskName: serverPolicy.organizerDeskName,
        token: createBearerToken('admin', serverPolicy.organizerUsername),
        policy: buildPublicPolicyPayload(),
      });
    }
  );

  // Protected: Generate or rotate one-time Admin Master Recovery Key (stores only salted scrypt hash)
  app.post(
    '/api/admin/master-key/generate',
    requireAdminAuth,
    (_req: Request, res: Response) => {
      const rawHex = crypto.randomBytes(8).toString('hex').toUpperCase();
      const formattedKey = `MK-${rawHex.slice(0, 4)}-${rawHex.slice(
        4,
        8
      )}-${rawHex.slice(8, 12)}-${rawHex.slice(12, 16)}`;
      const normalized = normalizeMasterKeyCandidate(formattedKey);
      const salt = crypto.randomBytes(16).toString('hex');

      adminAuthState.masterKeySalt = salt;
      adminAuthState.masterKeyHash = hashPasscode(normalized, salt);
      adminAuthState.masterKeyHint = rawHex.slice(-4);
      adminAuthState.masterKeyCreatedAt = Date.now();
      writeJsonFileAtomic(ADMIN_AUTH_PATH, adminAuthState);

      res.json({
        ok: true,
        masterKey: formattedKey,
        ...buildPublicConfigPayload(),
      });
    }
  );

  // Emergency Recovery: Unlock Admin Panel with Master Recovery Key (& optionally reset forgotten passcode)
  app.post(
    '/api/admin/recover-with-master-key',
    (req: Request, res: Response) => {
      if (isAuthRateLimited(req) || isRecoveryRateLimited(req)) {
        res.status(429).json({
          error: 'Too many recovery attempts. Please wait 15 minutes and try again.',
        });
        return;
      }

      const rawKey =
        typeof req.body?.masterKey === 'string' ? req.body.masterKey.trim() : '';
      const newPasscode =
        typeof req.body?.newPasscode === 'string'
          ? req.body.newPasscode.trim()
          : '';

      if (!rawKey) {
        res.status(400).json({ error: 'Master Recovery Key is required.' });
        return;
      }

      const envMasterKey = getEffectiveEnvMasterKey();
      const hasStoredHash = Boolean(
        adminAuthState.masterKeyHash && adminAuthState.masterKeySalt
      );
      if (!envMasterKey && !hasStoredHash) {
        res.status(400).json({
          error:
            'No Master Recovery Key has been generated yet. Generate it inside Admin Panel or configure ADMIN_MASTER_KEY.',
        });
        return;
      }

      let matched = false;
      if (envMasterKey && timingSafeUtf8Equal(rawKey, envMasterKey)) {
        matched = true;
      } else if (hasStoredHash && adminAuthState.masterKeySalt && adminAuthState.masterKeyHash) {
        const normalized = normalizeMasterKeyCandidate(rawKey);
        if (normalized.length >= 8) {
          const candidateHash = hashPasscode(
            normalized,
            adminAuthState.masterKeySalt
          );
          if (timingSafeHexEqual(candidateHash, adminAuthState.masterKeyHash)) {
            matched = true;
          }
        }
      }

      if (!matched) {
        recordAuthFailure(req);
        recordRecoveryFailure(req);
        res.status(401).json({ error: 'Invalid Master Recovery Key.' });
        return;
      }

      let passcodeReset = false;
      if (newPasscode) {
        if (newPasscode.length < 4 || newPasscode.length > 64) {
          res.status(400).json({
            error: 'New passcode must be 4 to 64 characters long.',
          });
          return;
        }
        const nextSalt = crypto.randomBytes(16).toString('hex');
        adminAuthState.claimedSalt = nextSalt;
        adminAuthState.claimedHash = hashPasscode(newPasscode, nextSalt);
        adminAuthState.overriddenByAdmin = true;
        writeJsonFileAtomic(ADMIN_AUTH_PATH, adminAuthState);
        passcodeReset = true;
      }

      clearAuthFailures(req);
      clearRecoveryFailures(req);
      clearAccountLoginFailures('admin');
      res.json({
        ok: true,
        passcodeReset,
        username: serverPolicy.organizerUsername,
        deskName: serverPolicy.organizerDeskName,
        token: createBearerToken('admin', serverPolicy.organizerUsername),
        ...buildPublicConfigPayload(),
      });
    }
  );

  // Staff Unlock (verifies per-staff scrypt PIN if configured, else requires Server Admin Passcode — never passwordless!)
  app.post('/api/staff/unlock', (req: Request, res: Response) => {
    const rawUsername =
      typeof req.body?.username === 'string'
        ? req.body.username.trim().toLowerCase()
        : '';
    const rawPasscode =
      typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';

    if (!rawUsername || !rawPasscode) {
      res.status(400).json({ error: 'User ID and Passcode / PIN are required.' });
      return;
    }

    const knownStaff = serverPolicy.staffUsers.find(
      (u) => u.username === rawUsername
    );
    if (!knownStaff) {
      if (isAuthRateLimited(req)) {
        res.status(429).json({
          error: 'Too many login attempts. Please wait 5 minutes and try again.',
          retryAfterSeconds: 300,
        });
        return;
      }
      recordAuthFailure(req);
      res.status(401).json({
        error: 'User ID not found in Team Roles. Please check your User ID or contact Admin.',
      });
      return;
    }
    if (!knownStaff.active) {
      res.status(403).json({
        error: 'This user ID is currently disabled. Please contact Admin.',
      });
      return;
    }

    const accountGate = checkAccountLoginGate('staff', rawUsername);
    if (!accountGate.allowed) {
      res.status(accountGate.status).json(accountGate.body);
      return;
    }

    if (isAuthRateLimited(req)) {
      res.status(429).json({
        error: 'Too many login attempts. Please wait 5 minutes and try again.',
        retryAfterSeconds: 300,
      });
      return;
    }

    const pinRecord = staffPinsMap[rawUsername];
    if (pinRecord) {
      const candidateHash = hashPasscode(rawPasscode, pinRecord.salt);
      if (!timingSafeHexEqual(candidateHash, pinRecord.hash)) {
        recordAuthFailure(req);
        const failure = recordAccountLoginFailure('staff', rawUsername);
        res.status(failure.status).json(failure.body);
        return;
      }
      clearAuthFailures(req);
      clearAccountLoginFailures('staff', rawUsername);
      res.json({
        ok: true,
        username: rawUsername,
        role: 'staff',
        token: createBearerToken('staff', rawUsername),
        staffUser: knownStaff || null,
      });
      return;
    }

    // Fallback when staff has no individual PIN yet: MUST match Admin Server Passcode
    const adminFallback = verifyAgainstServerAdminPasscode(rawPasscode);
    if (!adminFallback.ok) {
      recordAuthFailure(req);
      const failure = recordAccountLoginFailure('staff', rawUsername);
      res.status(failure.status).json(failure.body);
      return;
    }

    clearAuthFailures(req);
    clearAccountLoginFailures('staff', rawUsername);
    res.json({
      ok: true,
      username: rawUsername,
      role: 'staff',
      token: createBearerToken('staff', rawUsername),
      staffUser: knownStaff || null,
    });
  });

  // Protected: Admin views which staff usernames have dedicated PINs set & login lock status
  app.get(
    '/api/admin/staff-pins',
    requireAdminAuth,
    (_req: Request, res: Response) => {
      const configured: Record<string, boolean> = {};
      for (const key of Object.keys(staffPinsMap)) {
        configured[key] = true;
      }
      res.json({ configured, lockouts: getSanitizedStaffLockouts() });
    }
  );

  // Protected: Admin sets or clears a staff member's hashed PIN (and clears any login lockouts)
  app.post(
    '/api/admin/staff-pin',
    requireAdminAuth,
    (req: Request, res: Response) => {
      const username =
        typeof req.body?.username === 'string'
          ? req.body.username.trim().toLowerCase()
          : '';
      const clear = Boolean(req.body?.clear);
      const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';

      if (!username) {
        res.status(400).json({ error: 'Staff username is required.' });
        return;
      }

      if (clear) {
        delete staffPinsMap[username];
        writeJsonFileAtomic(STAFF_PINS_PATH, staffPinsMap);
        clearAccountLoginFailures('staff', username);
        res.json({
          ok: true,
          username,
          pinConfigured: false,
          lockouts: getSanitizedStaffLockouts(),
        });
        return;
      }

      if (pin.length < 4 || pin.length > 64) {
        res.status(400).json({
          error: 'Staff login PIN must be 4 to 64 characters long.',
        });
        return;
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const hash = hashPasscode(pin, salt);
      staffPinsMap[username] = { salt, hash, updatedAt: Date.now() };
      writeJsonFileAtomic(STAFF_PINS_PATH, staffPinsMap);
      clearAccountLoginFailures('staff', username);
      res.json({
        ok: true,
        username,
        pinConfigured: true,
        lockouts: getSanitizedStaffLockouts(),
      });
    }
  );

  // Protected: Admin resets & unlocks a locked staff user (clears 5-attempt lockout & cooldown)
  app.post(
    '/api/admin/staff-unlock-reset',
    requireAdminAuth,
    (req: Request, res: Response) => {
      const username =
        typeof req.body?.username === 'string'
          ? req.body.username.trim().toLowerCase()
          : '';
      if (!username) {
        res.status(400).json({ error: 'Staff username is required.' });
        return;
      }
      clearAccountLoginFailures('staff', username);
      clearAuthFailures(req);
      res.json({
        ok: true,
        username,
        lockouts: getSanitizedStaffLockouts(),
      });
    }
  );

  // Protected: Admin syncs authoritative event policy (prefix, pricing, kill switch, team users)
  app.post(
    '/api/admin/event-policy',
    requireAdminAuth,
    (req: Request, res: Response) => {
      const incoming = req.body as Partial<ServerPolicyState> | undefined;
      if (!incoming || typeof incoming !== 'object') {
        res.status(400).json({ error: 'Policy payload is required.' });
        return;
      }
      const nextPolicy = normalizeServerPolicy({
        ...serverPolicy,
        ...incoming,
      });
      const sanitizedAdminUser = nextPolicy.organizerUsername
        .replace(/[^a-z0-9._-]/g, '')
        .slice(0, 60);
      const collidesWithStaff = nextPolicy.staffUsers.some(
        (u) => u.username === sanitizedAdminUser
      );
      if (sanitizedAdminUser.length >= 2 && !collidesWithStaff) {
        nextPolicy.organizerUsername = sanitizedAdminUser;
      } else {
        nextPolicy.organizerUsername = serverPolicy.organizerUsername;
      }
      serverPolicy = nextPolicy;
      writeJsonFileAtomic(POLICY_PATH, serverPolicy);
      res.json({ ok: true, policy: buildPublicPolicyPayload() });
    }
  );

  // Protected: Admin/Authorized Staff toggles Registration Kill Switch on server
  app.post(
    '/api/operator/kill-switch',
    requireOperatorAuth,
    (req: Request, res: Response) => {
      const op = getAuthenticatedOperator(req);
      if (!op) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }
      if (op.role !== 'admin') {
        const staffRec = getStaffRecord(op.username);
        if (getStaffCategoryAccess(staffRec, 'kill_switch') !== 'edit') {
          res.status(403).json({
            error: 'Registration Kill Switch Edit permission required.',
          });
          return;
        }
      }
      if (typeof req.body?.registrationOpen !== 'boolean') {
        res.status(400).json({ error: 'registrationOpen boolean required.' });
        return;
      }
      serverPolicy = {
        ...serverPolicy,
        registrationOpen: req.body.registrationOpen,
      };
      writeJsonFileAtomic(POLICY_PATH, serverPolicy);
      res.json({ ok: true, registrationOpen: serverPolicy.registrationOpen });
    }
  );

  // Protected: Operator fetches authoritative registrations (scoped by staff role/category RBAC)
  app.get(
    '/api/operator/registrations',
    requireOperatorAuth,
    (req: Request, res: Response) => {
      const op = getAuthenticatedOperator(req);
      const staffRec =
        op?.role === 'staff' ? getStaffRecord(op.username) : undefined;
      const allowRegistrations =
        op?.role === 'admin' || canStaffViewRegistrations(staffRec);
      const allowLedger =
        op?.role === 'admin' || canStaffViewLedger(staffRec);

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        registrations: allowRegistrations ? serverRegistrations : [],
        staffUsers: serverPolicy.staffUsers || [],
        cashHandovers: allowLedger ? serverPolicy.cashHandovers || [] : [],
        onlineSettlements: allowLedger ? serverPolicy.onlineSettlements || [] : [],
        accountLedgerEntries: allowLedger
          ? serverPolicy.accountLedgerEntries || []
          : [],
      });
    }
  );

  // Protected: Admin or Staff with payment_verification edit saves cashHandovers / onlineSettlements / accountLedgerEntries
  app.post(
    '/api/operator/ledger',
    requireOperatorAuth,
    (req: Request, res: Response) => {
      const op = getAuthenticatedOperator(req);
      if (!op) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }
      if (op.role !== 'admin') {
        const staffRec = serverPolicy.staffUsers.find(
          (u) => u.username === op.username
        );
        const pvAccess = staffRec?.categoryAccess?.pending_payments;
        const allowed = Boolean(staffRec?.active) && pvAccess === 'edit';
        if (!allowed) {
          res.status(403).json({
            error: 'Payment Verification Edit permission required.',
          });
          return;
        }
      }

      const normalized = normalizeServerPolicy({
        ...serverPolicy,
        cashHandovers: Array.isArray(req.body?.cashHandovers)
          ? req.body.cashHandovers
          : serverPolicy.cashHandovers,
        onlineSettlements: Array.isArray(req.body?.onlineSettlements)
          ? req.body.onlineSettlements
          : serverPolicy.onlineSettlements,
        accountLedgerEntries: Array.isArray(req.body?.accountLedgerEntries)
          ? req.body.accountLedgerEntries
          : serverPolicy.accountLedgerEntries,
      });

      serverPolicy = {
        ...serverPolicy,
        cashHandovers: normalized.cashHandovers,
        onlineSettlements: normalized.onlineSettlements,
        accountLedgerEntries: normalized.accountLedgerEntries,
      };
      writeJsonFileAtomic(POLICY_PATH, serverPolicy);
      res.json({
        ok: true,
        cashHandovers: serverPolicy.cashHandovers,
        onlineSettlements: serverPolicy.onlineSettlements,
        accountLedgerEntries: serverPolicy.accountLedgerEntries,
      });
    }
  );

  // ==================== LIVE STAGE, ANNOUNCER & MULTI-JUDGE SCORING ====================

  // Protected: Fetch live stage state, active/offline judge heartbeats & staff judge list
  app.get(
    '/api/stage/state',
    requireOperatorAuth,
    (req: Request, res: Response) => {
      const op = getAuthenticatedOperator(req);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        stageState: redactStageStateForOperator(serverStageState, op),
        staffUsers: serverPolicy.staffUsers || [],
        serverNow: Date.now(),
      });
    }
  );

  // Protected (Admin Only): Select how many Judges active at a time, assign Judges, set Max Score (capped at 100)
  app.post(
    '/api/admin/stage/config',
    requireAdminAuth,
    (req: Request, res: Response) => {
      const maxActiveJudges = Math.max(
        1,
        Math.min(
          15,
          Math.round(
            Number(req.body?.maxActiveJudges) ||
              serverStageState.config.maxActiveJudges ||
              3
          )
        )
      );
      const maxScorePerJudge = Math.max(
        5,
        Math.min(
          100,
          Math.round(
            Number(req.body?.maxScorePerJudge) ||
              serverStageState.config.maxScorePerJudge ||
              100
          )
        )
      );
      const assignedJudgeUsernames = Array.isArray(
        req.body?.assignedJudgeUsernames
      )
        ? req.body.assignedJudgeUsernames
            .map((u: unknown) =>
              typeof u === 'string' ? u.trim().toLowerCase() : ''
            )
            .filter(Boolean)
            .slice(0, maxActiveJudges)
        : serverStageState.config.assignedJudgeUsernames.slice(0, maxActiveJudges);

      const scoringCategories =
        req.body?.scoringCategories !== undefined
          ? normalizeScoringCategories(
              req.body.scoringCategories,
              maxScorePerJudge
            )
          : serverStageState.config.scoringCategories;

      const configuredCatMaxSum = scoringCategories.reduce(
        (sum, cat) => sum + (cat.maxPoints || 0),
        0
      );
      if (configuredCatMaxSum > maxScorePerJudge) {
        res.status(400).json({
          error: `Sum of category max marks (${configuredCatMaxSum}) cannot exceed Max Points Per Judge (${maxScorePerJudge}).`,
        });
        return;
      }

      const specialSubjectPrizeMode: 'score_based' | 'without_score' =
        req.body?.specialSubjectPrizeMode === 'without_score'
          ? 'without_score'
          : req.body?.specialSubjectPrizeMode === 'score_based'
          ? 'score_based'
          : serverStageState.config.specialSubjectPrizeMode || 'score_based';

      const prizeRankingBasis: 'total_score' | 'avg_score' =
        req.body?.prizeRankingBasis === 'avg_score'
          ? 'avg_score'
          : req.body?.prizeRankingBasis === 'total_score'
          ? 'total_score'
          : serverStageState.config.prizeRankingBasis || 'total_score';

      const prizeTieRule: 'order_tiebreak' | 'shared_rank' =
        req.body?.prizeTieRule === 'shared_rank'
          ? 'shared_rank'
          : req.body?.prizeTieRule === 'order_tiebreak'
          ? 'order_tiebreak'
          : serverStageState.config.prizeTieRule || 'order_tiebreak';

      const prizeTopCount =
        req.body?.prizeTopCount !== undefined
          ? Math.max(
              1,
              Math.min(10, Math.round(Number(req.body.prizeTopCount) || 3))
            )
          : serverStageState.config.prizeTopCount || 3;

      const prizeCustomNote =
        req.body?.prizeCustomNote !== undefined
          ? typeof req.body.prizeCustomNote === 'string'
            ? req.body.prizeCustomNote.trim().slice(0, 160)
            : ''
          : serverStageState.config.prizeCustomNote || '';

      serverStageState = {
        ...serverStageState,
        config: {
          ...serverStageState.config,
          maxActiveJudges,
          assignedJudgeUsernames,
          maxScorePerJudge,
          scoringCategories,
          specialSubjectPrizeMode,
          prizeRankingBasis,
          prizeTieRule,
          prizeTopCount,
          prizeCustomNote: prizeCustomNote || undefined,
        },
      };
      persistStageState();
      res.json({ ok: true, stageState: serverStageState });
    }
  );

  // Protected: Judge / Operator heartbeat so Announcer & Admin see live Active vs Offline status
  app.post(
    '/api/operator/stage/heartbeat',
    requireOperatorAuth,
    (req: Request, res: Response) => {
      const op = getAuthenticatedOperator(req);
      if (!op) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }
      const nextBeats = { ...serverStageState.judgeHeartbeats };
      if (req.body?.offline) {
        delete nextBeats[op.username.toLowerCase()];
      } else {
        nextBeats[op.username.toLowerCase()] = Date.now();
      }
      serverStageState = {
        ...serverStageState,
        judgeHeartbeats: nextBeats,
      };
      if (req.body?.offline) {
        persistStageState();
      }
      res.json({ ok: true, serverNow: Date.now() });
    }
  );

  function staffHasStageSubEdit(
    username: string,
    subKey: 'stage_live_broadcast' | 'stage_plan_event' | 'stage_planned_lineup'
  ): boolean {
    const staffRec = serverPolicy.staffUsers.find((u) => u.username === username);
    if (!staffRec || !staffRec.active || staffRec.role === 'judge') {
      return false;
    }
    const subVal = staffRec.categoryAccess?.[subKey];
    if (subVal === 'edit' || subVal === 'view' || subVal === 'none') {
      return subVal === 'edit';
    }
    const parentVal = staffRec.categoryAccess?.stage_announcer;
    if (parentVal === 'edit') return true;
    return false;
  }

  // Protected (Admin or Stage Editor): Plan Subject + Division/Class + Date/Time lineup
  app.post(
    '/api/operator/stage/lineup',
    requireOperatorAuth,
    (req: Request, res: Response) => {
      const op = getAuthenticatedOperator(req);
      if (!op) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }
      const action = String(req.body?.action || '');
      if (op.role === 'staff') {
        if (action === 'postpone_to_end') {
          const canLiveOrLineup =
            staffHasStageSubEdit(op.username, 'stage_live_broadcast') ||
            staffHasStageSubEdit(op.username, 'stage_planned_lineup');
          if (!canLiveOrLineup) {
            res.status(403).json({
              error:
                'Only Admin or authorized Announcer / Lineup Editor can postpone a performer.',
            });
            return;
          }
        } else {
          const requiredSubKey =
            action === 'add_batch'
              ? 'stage_plan_event'
              : 'stage_planned_lineup';
          if (!staffHasStageSubEdit(op.username, requiredSubKey)) {
            res.status(403).json({
              error:
                'You do not have Edit permission for this Stage & Announcer section.',
            });
            return;
          }
        }
      }

      let nextLineup = [...serverStageState.lineup];
      let nextActiveId = serverStageState.activeLineupId;

      if (action === 'add_batch') {
        const incoming = Array.isArray(req.body?.items)
          ? (req.body.items as Partial<ServerStageLineupItem>[])
          : [];
        let nextOrder = nextLineup.reduce((m, x) => Math.max(m, x.orderNo), 0);
        for (const raw of incoming) {
          if (!raw.participantId || !raw.subject) continue;
          const dup = nextLineup.some(
            (x) =>
              x.participantId === raw.participantId &&
              x.subject === raw.subject &&
              x.division === (raw.division || '')
          );
          if (dup) continue;
          nextOrder += 1;

          nextLineup.push({
            id: `stg-${Date.now()}-${crypto.randomInt(100, 999)}-${nextLineup.length}`,
            participantId: String(raw.participantId),
            passCode: String(raw.passCode || ''),
            participantName: String(raw.participantName || 'Participant').slice(0, 120),
            nameBengali:
              typeof raw.nameBengali === 'string' && raw.nameBengali.trim()
                ? raw.nameBengali.trim().slice(0, 120)
                : undefined,
            schoolName:
              typeof raw.schoolName === 'string' && raw.schoolName.trim()
                ? raw.schoolName.trim().slice(0, 120)
                : undefined,
            studentClass:
              typeof raw.studentClass === 'string' && raw.studentClass.trim()
                ? raw.studentClass.trim().slice(0, 60)
                : undefined,
            division: String(raw.division || '').slice(0, 80),
            subject: String(raw.subject).slice(0, 120),
            subjectSection:
              raw.subjectSection === 'Special (#10)'
                ? 'Special (#10)'
                : 'Regular (#9)',
            orderNo: nextOrder,
            status: 'queued',
            scheduledDate:
              typeof raw.scheduledDate === 'string' && raw.scheduledDate.trim()
                ? raw.scheduledDate.trim().slice(0, 20)
                : undefined,
            scheduledStartTime:
              typeof raw.scheduledStartTime === 'string' &&
              raw.scheduledStartTime.trim()
                ? raw.scheduledStartTime.trim().slice(0, 20)
                : undefined,
            scheduledEndTime:
              typeof raw.scheduledEndTime === 'string' &&
              raw.scheduledEndTime.trim()
                ? raw.scheduledEndTime.trim().slice(0, 20)
                : undefined,
            stageName:
              typeof raw.stageName === 'string' && raw.stageName.trim()
                ? raw.stageName.trim().slice(0, 80)
                : undefined,
          });
        }
        nextLineup = renumberLineupSequentially(nextLineup);
      } else if (action === 'update_schedule') {
        const targetIds = new Set<string>();
        if (typeof req.body?.lineupId === 'string' && req.body.lineupId.trim()) {
          targetIds.add(req.body.lineupId.trim());
        }
        if (Array.isArray(req.body?.lineupIds)) {
          for (const lid of req.body.lineupIds) {
            if (typeof lid === 'string' && lid.trim()) {
              targetIds.add(lid.trim());
            }
          }
        }
        if (targetIds.size === 0) {
          res.status(400).json({ error: 'lineupId is required.' });
          return;
        }
        const scheduledDate =
          typeof req.body?.scheduledDate === 'string' &&
          req.body.scheduledDate.trim()
            ? req.body.scheduledDate.trim().slice(0, 20)
            : undefined;
        const scheduledStartTime =
          typeof req.body?.scheduledStartTime === 'string' &&
          req.body.scheduledStartTime.trim()
            ? req.body.scheduledStartTime.trim().slice(0, 20)
            : undefined;
        const scheduledEndTime =
          typeof req.body?.scheduledEndTime === 'string' &&
          req.body.scheduledEndTime.trim()
            ? req.body.scheduledEndTime.trim().slice(0, 20)
            : undefined;
        const stageName =
          typeof req.body?.stageName === 'string' && req.body.stageName.trim()
            ? req.body.stageName.trim().slice(0, 80)
            : undefined;

        nextLineup = renumberLineupSequentially(
          nextLineup.map((item) =>
            targetIds.has(item.id)
              ? {
                  ...item,
                  scheduledDate,
                  scheduledStartTime,
                  scheduledEndTime,
                  stageName,
                }
              : item
          )
        );
      } else if (action === 'move') {
        const lineupId = String(req.body?.lineupId || '');
        const direction = req.body?.direction === 'up' ? 'up' : 'down';
        const ordered = sortLineupChronologically(nextLineup);
        const idx = ordered.findIndex((x) => x.id === lineupId);
        const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (idx >= 0 && swapIdx >= 0 && swapIdx < ordered.length) {
          const current = ordered[idx];
          const neighbor = ordered[swapIdx];
          ordered[idx] = {
            ...neighbor,
            scheduledDate: current.scheduledDate,
            scheduledStartTime: current.scheduledStartTime,
            scheduledEndTime: current.scheduledEndTime,
          };
          ordered[swapIdx] = {
            ...current,
            scheduledDate: neighbor.scheduledDate,
            scheduledStartTime: neighbor.scheduledStartTime,
            scheduledEndTime: neighbor.scheduledEndTime,
          };
          nextLineup = ordered.map((item, i) => ({
            ...item,
            orderNo: i + 1,
          }));
        }
      } else if (action === 'postpone_to_end') {
        const lineupId = String(req.body?.lineupId || '');
        const target = nextLineup.find((x) => x.id === lineupId);
        if (!target) {
          res.status(404).json({ error: 'Performer lineup item not found.' });
          return;
        }
        const others = sortLineupChronologically(
          nextLineup.filter((x) => x.id !== lineupId)
        );
        const lastItem = others[others.length - 1];
        const targetDate = target.scheduledDate || '';
        const lastDate = lastItem?.scheduledDate || '';
        const targetTime = target.scheduledStartTime || '';
        const lastTime = lastItem?.scheduledStartTime || '';

        const needsLaterSlot =
          Boolean(lastItem) &&
          (lastDate > targetDate ||
            (lastDate === targetDate && lastTime > targetTime) ||
            (!lastDate && Boolean(targetDate)));

        const postponedItem: ServerStageLineupItem = {
          ...target,
          status: 'queued',
          scheduledDate: needsLaterSlot
            ? lastItem.scheduledDate
            : target.scheduledDate,
          scheduledStartTime: needsLaterSlot
            ? lastItem.scheduledStartTime
            : target.scheduledStartTime,
          scheduledEndTime: needsLaterSlot
            ? lastItem.scheduledEndTime
            : target.scheduledEndTime,
        };
        nextLineup = [...others, postponedItem].map((item, i) => ({
          ...item,
          orderNo: i + 1,
        }));
        if (nextActiveId === lineupId) {
          nextActiveId = null;
        }
      } else if (action === 'set_status') {
        const lineupId = String(req.body?.lineupId || '');
        const status = req.body?.status as ServerStageLineupItem['status'];
        const targetItem = nextLineup.find((item) => item.id === lineupId);
        if (
          op.role !== 'admin' &&
          (status === 'absent' ||
            status === 'skipped' ||
            targetItem?.status === 'absent' ||
            targetItem?.status === 'skipped')
        ) {
          res.status(403).json({
            error:
              'Only Admin can mark or update Absent status for a performer.',
          });
          return;
        }
        if (
          status === 'completed' &&
          !serverStageState.scores.some(
            (s) =>
              s.lineupItemId === lineupId && s.locked && !s.reopenedByAdmin
          )
        ) {
          res.status(400).json({
            error:
              'Cannot mark performance as Completed before any Judge submits a score. Unscored performances remain in the queue.',
          });
          return;
        }
        if (
          status === 'queued' ||
          status === 'completed' ||
          status === 'skipped' ||
          status === 'absent'
        ) {
          nextLineup = nextLineup.map((item) =>
            item.id === lineupId
              ? {
                  ...item,
                  status,
                  completedAt:
                    status === 'completed' ? Date.now() : item.completedAt,
                }
              : item
          );
          if (nextActiveId === lineupId) {
            nextActiveId = null;
          }
        }
      } else if (action === 'remove') {
        const lineupId = String(req.body?.lineupId || '');
        nextLineup = renumberLineupSequentially(
          nextLineup.filter((x) => x.id !== lineupId)
        );
        if (nextActiveId === lineupId) {
          nextActiveId = null;
        }
      } else {
        res.status(400).json({ error: 'Unknown lineup action.' });
        return;
      }

      serverStageState = {
        ...serverStageState,
        lineup: nextLineup,
        activeLineupId: nextActiveId,
      };
      persistStageState();
      res.json({
        ok: true,
        stageState: redactStageStateForOperator(serverStageState, op),
      });
    }
  );

  // Protected (Admin or Live Broadcast Editor): Announce next performer & broadcast to all active Judges simultaneously
  app.post(
    '/api/operator/stage/announce',
    requireOperatorAuth,
    (req: Request, res: Response) => {
      const op = getAuthenticatedOperator(req);
      if (!op) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }
      if (
        op.role === 'staff' &&
        !staffHasStageSubEdit(op.username, 'stage_live_broadcast')
      ) {
        res.status(403).json({
          error:
            'Only Admin or authorized Live Stage Announcer can announce performers.',
        });
        return;
      }

      if (serverStageState.config.eventEnded) {
        res.status(400).json({
          error:
            'This event has been marked as Ended by Admin. Reopen the event in Results & Admin Control to resume live stage actions.',
        });
        return;
      }

      const lineupId =
        typeof req.body?.lineupId === 'string' && req.body.lineupId.trim()
          ? req.body.lineupId.trim()
          : null;
      const now = Date.now();

      const nextLineup = serverStageState.lineup.map((item) => {
        if (item.id === lineupId) {
          return {
            ...item,
            status: 'on_stage' as const,
            announcedAt: now,
          };
        }
        if (item.status === 'on_stage') {
          const hasAnyLockedScore = serverStageState.scores.some(
            (s) =>
              s.lineupItemId === item.id && s.locked && !s.reopenedByAdmin
          );
          const isSpecialWithoutScore =
            serverStageState.config.specialSubjectPrizeMode === 'without_score' &&
            item.subjectSection === 'Special (#10)';
          if (hasAnyLockedScore || isSpecialWithoutScore) {
            return {
              ...item,
              status: 'completed' as const,
              completedAt: now,
            };
          }
          return {
            ...item,
            status: 'queued' as const,
            completedAt: undefined,
          };
        }
        return item;
      });

      serverStageState = {
        ...serverStageState,
        lineup: nextLineup,
        activeLineupId: lineupId,
      };
      persistStageState();
      res.json({
        ok: true,
        stageState: redactStageStateForOperator(serverStageState, op),
      });
    }
  );

  // Protected (Admin or Live Broadcast Announcer): Grant live Retake to 1 Judge or All Judges for an active/recent performance
  app.post(
    '/api/operator/stage/retake',
    requireOperatorAuth,
    (req: Request, res: Response) => {
      const op = getAuthenticatedOperator(req);
      if (!op) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }
      if (
        op.role === 'staff' &&
        !staffHasStageSubEdit(op.username, 'stage_live_broadcast')
      ) {
        res.status(403).json({
          error:
            'Only Admin or authorized Stage Announcer can grant a live Retake.',
        });
        return;
      }

      const lineupItemId =
        typeof req.body?.lineupItemId === 'string' &&
        req.body.lineupItemId.trim()
          ? req.body.lineupItemId.trim()
          : serverStageState.activeLineupId || '';
      const rawJudge =
        typeof req.body?.judgeUsername === 'string'
          ? req.body.judgeUsername.trim().toLowerCase()
          : '__all__';

      if (!lineupItemId) {
        res.status(400).json({ error: 'No active or target performer selected.' });
        return;
      }

      const targetItem = serverStageState.lineup.find(
        (x) => x.id === lineupItemId
      );
      if (!targetItem) {
        res.status(404).json({ error: 'Performer lineup item not found.' });
        return;
      }

      const now = Date.now();
      let unlockedCount = 0;

      const nextScores = serverStageState.scores.map((s) => {
        if (s.lineupItemId !== lineupItemId) return s;
        if (rawJudge !== '__all__' && s.judgeUsername !== rawJudge) return s;
        unlockedCount += 1;
        return {
          ...s,
          locked: false,
          reopenedByAdmin: true,
          reopenedAt: now,
        };
      });

      // Ensure performer stays On Stage if requested or currently queued/completed
      const nextLineup = serverStageState.lineup.map((item) => {
        if (item.id === lineupItemId) {
          return {
            ...item,
            status: 'on_stage' as const,
            announcedAt: item.announcedAt || now,
          };
        }
        if (item.status === 'on_stage') {
          return { ...item, status: 'completed' as const, completedAt: now };
        }
        return item;
      });

      serverStageState = {
        ...serverStageState,
        lineup: nextLineup,
        activeLineupId: lineupItemId,
        scores: nextScores,
      };
      persistStageState();
      res.json({
        ok: true,
        unlockedCount,
        stageState: redactStageStateForOperator(serverStageState, op),
      });
    }
  );

  // Protected: Judge submits double-confirmed locked score (Direct OR 1-5 Categories, capped <= 100)
  app.post(
    '/api/operator/stage/score',
    requireOperatorAuth,
    (req: Request, res: Response) => {
      const op = getAuthenticatedOperator(req);
      if (!op) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }
      if (serverStageState.config.eventEnded) {
        res.status(400).json({
          error: 'Event has ended. Scoring is closed by Admin.',
        });
        return;
      }

      const lineupItemId =
        typeof req.body?.lineupItemId === 'string'
          ? req.body.lineupItemId.trim()
          : '';
      const maxScore = Math.max(
        5,
        Math.min(100, serverStageState.config.maxScorePerJudge || 100)
      );

      const adminCategories =
        serverStageState.config.scoringCategories &&
        serverStageState.config.scoringCategories.length > 0
          ? serverStageState.config.scoringCategories
          : DEFAULT_SERVER_SCORING_CATEGORIES;

      let categoryScores: ServerStageCategoryScore[] | undefined;
      if (Array.isArray(req.body?.categoryScores) && req.body.categoryScores.length > 0) {
        if (req.body.categoryScores.length > 5) {
          res.status(400).json({
            error: 'At most 5 categories can be scored per performer.',
          });
          return;
        }
        const parsedCats: ServerStageCategoryScore[] = [];
        for (let i = 0; i < req.body.categoryScores.length; i++) {
          const item = req.body.categoryScores[i] as {
            label?: unknown;
            score?: unknown;
          };
          const configuredCat = adminCategories[i];
          const rowMax =
            configuredCat?.maxPoints && configuredCat.maxPoints > 0
              ? Math.min(maxScore, configuredCat.maxPoints)
              : maxScore;
          const csVal = Number(item?.score);
          if (!Number.isFinite(csVal) || csVal < 0 || csVal > rowMax) {
            res.status(400).json({
              error: `Category "${configuredCat?.label || `Category ${i + 1}`}" must be between 0 and ${rowMax}.`,
            });
            return;
          }
          parsedCats.push({
            label:
              configuredCat?.label ||
              (typeof item?.label === 'string' && item.label.trim()
                ? item.label.trim().slice(0, 40)
                : `Category ${i + 1}`),
            score: Math.round(csVal * 100) / 100,
          });
        }
        categoryScores = parsedCats;
      }

      const rawScore = categoryScores
        ? categoryScores.reduce((sum, c) => sum + c.score, 0)
        : Number(req.body?.score);

      if (!lineupItemId) {
        res.status(400).json({ error: 'Performer lineupItemId is required.' });
        return;
      }
      if (!Number.isFinite(rawScore) || rawScore < 0 || rawScore > maxScore) {
        res.status(400).json({
          error: `Total score must be between 0 and ${maxScore}.`,
        });
        return;
      }

      const targetItem = serverStageState.lineup.find(
        (item) => item.id === lineupItemId
      );
      if (!targetItem) {
        res.status(404).json({ error: 'Stage lineup entry not found.' });
        return;
      }

      const usernameLower = op.username.toLowerCase();
      if (op.role === 'staff') {
        const staffRec = getStaffRecord(usernameLower);
        if (!canStaffScoreStage(staffRec)) {
          res.status(403).json({
            error: 'Judge scoring permission is required.',
          });
          return;
        }
        const assigned = serverStageState.config.assignedJudgeUsernames;
        if (
          assigned.length > 0 &&
          !assigned.slice(0, serverStageState.config.maxActiveJudges).includes(usernameLower)
        ) {
          res.status(403).json({
            error:
              'Your Judge seat is currently Standby/Offline. Contact Admin to activate your seat.',
          });
          return;
        }
      }

      const scoreId = `${lineupItemId}::${usernameLower}`;
      const existing = serverStageState.scores.find((s) => s.id === scoreId);
      if (existing && existing.locked && !existing.reopenedByAdmin) {
        res.status(409).json({
          error:
            'Your score is already confirmed & locked. Only Admin or Announcer retake can reopen it.',
        });
        return;
      }

      const staffRec = serverPolicy.staffUsers.find(
        (u) => u.username === usernameLower
      );
      const judgeName =
        op.role === 'admin'
          ? serverPolicy.organizerDeskName || 'Admin Judge'
          : staffRec?.fullName || `@${usernameLower}`;

      const cleanScore = Math.round(rawScore * 100) / 100;
      const entry: ServerJudgeScoreEntry = {
        id: scoreId,
        lineupItemId,
        participantId: targetItem.participantId,
        passCode: targetItem.passCode,
        subject: targetItem.subject,
        division: targetItem.division,
        judgeUsername: usernameLower,
        judgeName,
        score: cleanScore,
        maxScore,
        categoryScores,
        locked: true,
        submittedAt: Date.now(),
        reopenedByAdmin: false,
      };

      const filteredScores = serverStageState.scores.filter(
        (s) => s.id !== scoreId
      );
      serverStageState = {
        ...serverStageState,
        scores: [entry, ...filteredScores],
        judgeHeartbeats: {
          ...serverStageState.judgeHeartbeats,
          [usernameLower]: Date.now(),
        },
      };
      persistStageState();
      res.json({
        ok: true,
        entry,
        stageState: redactStageStateForOperator(serverStageState, op),
      });
    }
  );

  function findStageScoreIndex(
    scores: ServerJudgeScoreEntry[],
    scoreId: string,
    lineupItemId?: string,
    judgeUsername?: string
  ): number {
    if (scoreId) {
      const exactIdx = scores.findIndex((s) => s.id === scoreId);
      if (exactIdx !== -1) return exactIdx;
      const sanitizedTarget = scoreId.replace(/[^a-zA-Z0-9_-]/g, '_');
      const sanitizedIdx = scores.findIndex(
        (s) => s.id.replace(/[^a-zA-Z0-9_-]/g, '_') === sanitizedTarget
      );
      if (sanitizedIdx !== -1) return sanitizedIdx;
    }
    if (lineupItemId && judgeUsername) {
      const judgeLower = judgeUsername.trim().toLowerCase();
      return scores.findIndex(
        (s) =>
          s.lineupItemId === lineupItemId &&
          s.judgeUsername.trim().toLowerCase() === judgeLower
      );
    }
    return -1;
  }

  // Protected (Admin Only): Directly edit or enter a Judge's score in case of mistake or missing entry
  app.post(
    '/api/admin/stage/score/edit',
    requireAdminAuth,
    (req: Request, res: Response) => {
      const op = getAuthenticatedOperator(req);
      const scoreId =
        typeof req.body?.scoreId === 'string' ? req.body.scoreId.trim() : '';
      const lineupItemId =
        typeof req.body?.lineupItemId === 'string'
          ? req.body.lineupItemId.trim()
          : '';
      const judgeUsernameInput =
        typeof req.body?.judgeUsername === 'string'
          ? req.body.judgeUsername.trim().toLowerCase()
          : '';
      const judgeNameInput =
        typeof req.body?.judgeName === 'string' && req.body.judgeName.trim()
          ? req.body.judgeName.trim().slice(0, 80)
          : '';
      const note =
        typeof req.body?.note === 'string'
          ? req.body.note.trim().slice(0, 160)
          : undefined;
      const maxScore = Math.max(
        5,
        Math.min(100, serverStageState.config.maxScorePerJudge || 100)
      );

      const adminCategories =
        serverStageState.config.scoringCategories &&
        serverStageState.config.scoringCategories.length > 0
          ? serverStageState.config.scoringCategories
          : DEFAULT_SERVER_SCORING_CATEGORIES;

      let categoryScores: ServerStageCategoryScore[] | undefined;
      if (
        Array.isArray(req.body?.categoryScores) &&
        req.body.categoryScores.length > 0
      ) {
        if (req.body.categoryScores.length > 5) {
          res.status(400).json({
            error: 'At most 5 categories can be scored per performer.',
          });
          return;
        }
        const parsedCats: ServerStageCategoryScore[] = [];
        for (let i = 0; i < req.body.categoryScores.length; i++) {
          const item = req.body.categoryScores[i] as {
            label?: unknown;
            score?: unknown;
          };
          const configuredCat = adminCategories[i];
          const rowMax =
            configuredCat?.maxPoints && configuredCat.maxPoints > 0
              ? Math.min(maxScore, configuredCat.maxPoints)
              : maxScore;
          const csVal = Number(item?.score);
          if (!Number.isFinite(csVal) || csVal < 0 || csVal > rowMax) {
            res.status(400).json({
              error: `Category "${
                configuredCat?.label || `Category ${i + 1}`
              }" must be between 0 and ${rowMax}.`,
            });
            return;
          }
          parsedCats.push({
            label:
              (typeof item?.label === 'string' && item.label.trim()
                ? item.label.trim().slice(0, 40)
                : undefined) ||
              configuredCat?.label ||
              `Category ${i + 1}`,
            score: Math.round(csVal * 100) / 100,
          });
        }
        categoryScores = parsedCats;
      }

      const rawScore = categoryScores
        ? categoryScores.reduce((sum, c) => sum + c.score, 0)
        : Number(req.body?.score);

      if (!Number.isFinite(rawScore) || rawScore < 0 || rawScore > maxScore) {
        res.status(400).json({
          error: `Score must be between 0 and ${maxScore}.`,
        });
        return;
      }
      const cleanScore = Math.round(rawScore * 100) / 100;
      const now = Date.now();

      const existingIdx = findStageScoreIndex(
        serverStageState.scores,
        scoreId,
        lineupItemId,
        judgeUsernameInput
      );

      if (existingIdx !== -1) {
        const existing = serverStageState.scores[existingIdx];
        serverStageState = {
          ...serverStageState,
          scores: serverStageState.scores.map((s, idx) =>
            idx === existingIdx
              ? {
                  ...s,
                  score: cleanScore,
                  maxScore,
                  categoryScores:
                    categoryScores !== undefined ? categoryScores : s.categoryScores,
                  locked: true,
                  reopenedByAdmin: false,
                  adminEditedBy: op?.username || 'admin',
                  adminEditedAt: now,
                  adminEditNote: note || s.adminEditNote,
                }
              : s
          ),
          lineup: serverStageState.lineup.map((item) =>
            item.id === existing.lineupItemId &&
            (item.status === 'queued' || item.status === 'on_stage')
              ? {
                  ...item,
                  status: 'completed' as const,
                  completedAt: item.completedAt || now,
                }
              : item
          ),
        };
        persistStageState();
        res.json({ ok: true, stageState: serverStageState });
        return;
      }

      // Allow Admin to directly enter/record a new score for a valid lineup performer
      if (!lineupItemId || !judgeUsernameInput) {
        res.status(404).json({ error: 'Score entry not found.' });
        return;
      }
      const targetLineup = serverStageState.lineup.find(
        (x) => x.id === lineupItemId
      );
      if (!targetLineup) {
        res.status(404).json({ error: 'Performer lineup item not found.' });
        return;
      }

      const staffJudge = serverPolicy.staffUsers.find(
        (u) => u.username.trim().toLowerCase() === judgeUsernameInput
      );
      const canonicalId = `${targetLineup.id}::${judgeUsernameInput}`;
      const newEntry: ServerJudgeScoreEntry = {
        id: canonicalId,
        lineupItemId: targetLineup.id,
        participantId: targetLineup.participantId,
        passCode: targetLineup.passCode,
        subject: targetLineup.subject,
        division: targetLineup.division,
        judgeUsername: judgeUsernameInput,
        judgeName:
          judgeNameInput ||
          staffJudge?.fullName ||
          (judgeUsernameInput === 'admin_desk'
            ? 'Admin Desk'
            : `@${judgeUsernameInput}`),
        score: cleanScore,
        maxScore,
        categoryScores,
        locked: true,
        submittedAt: now,
        reopenedByAdmin: false,
        adminEditedBy: op?.username || 'admin',
        adminEditedAt: now,
        adminEditNote: note || 'Entered by Admin',
      };

      serverStageState = {
        ...serverStageState,
        scores: [newEntry, ...serverStageState.scores],
        lineup: serverStageState.lineup.map((item) =>
          item.id === targetLineup.id &&
          (item.status === 'queued' || item.status === 'on_stage')
            ? {
                ...item,
                status: 'completed' as const,
                completedAt: item.completedAt || now,
              }
            : item
        ),
      };
      persistStageState();
      res.json({ ok: true, stageState: serverStageState });
    }
  );

  // Protected (Admin Only): Unlock / give a Judge a 2nd chance to enter points again
  app.post(
    '/api/admin/stage/score/reopen',
    requireAdminAuth,
    (req: Request, res: Response) => {
      const scoreId =
        typeof req.body?.scoreId === 'string' ? req.body.scoreId.trim() : '';
      const lineupItemId =
        typeof req.body?.lineupItemId === 'string'
          ? req.body.lineupItemId.trim()
          : '';
      const judgeUsernameInput =
        typeof req.body?.judgeUsername === 'string'
          ? req.body.judgeUsername.trim().toLowerCase()
          : '';
      const alsoMakeActive = Boolean(req.body?.alsoMakeActive);
      const existingIdx = findStageScoreIndex(
        serverStageState.scores,
        scoreId,
        lineupItemId,
        judgeUsernameInput
      );
      if (existingIdx === -1) {
        res.status(404).json({ error: 'Score entry not found.' });
        return;
      }
      const existing = serverStageState.scores[existingIdx];

      let nextLineup = serverStageState.lineup;
      let nextActiveId = serverStageState.activeLineupId;
      if (alsoMakeActive) {
        const now = Date.now();
        nextLineup = serverStageState.lineup.map((item) => {
          if (item.id === existing.lineupItemId) {
            return { ...item, status: 'on_stage' as const, announcedAt: now };
          }
          if (item.status === 'on_stage') {
            return { ...item, status: 'completed' as const, completedAt: now };
          }
          return item;
        });
        nextActiveId = existing.lineupItemId;
      }

      serverStageState = {
        ...serverStageState,
        lineup: nextLineup,
        activeLineupId: nextActiveId,
        scores: serverStageState.scores.map((s, idx) =>
          idx === existingIdx
            ? {
                ...s,
                locked: false,
                reopenedByAdmin: true,
                reopenedAt: Date.now(),
              }
            : s
        ),
      };
      persistStageState();
      res.json({ ok: true, stageState: serverStageState });
    }
  );

  // Protected (Admin Only): Assign / toggle Prize Giving handover status for a performer
  app.post(
    '/api/admin/stage/prize-award',
    requireAdminAuth,
    (req: Request, res: Response) => {
      const op = getAuthenticatedOperator(req);
      const lineupItemId =
        typeof req.body?.lineupItemId === 'string'
          ? req.body.lineupItemId.trim()
          : '';
      if (!lineupItemId) {
        res.status(400).json({ error: 'lineupItemId is required.' });
        return;
      }
      const targetItem = serverStageState.lineup.find(
        (x) => x.id === lineupItemId
      );
      if (!targetItem) {
        res.status(404).json({ error: 'Lineup performer not found.' });
        return;
      }

      if (req.body?.clear === true) {
        const nextAwards = { ...(serverStageState.prizeAwards || {}) };
        delete nextAwards[lineupItemId];
        serverStageState = {
          ...serverStageState,
          prizeAwards: nextAwards,
        };
        persistStageState();
        res.json({ ok: true, stageState: serverStageState });
        return;
      }

      const existing = serverStageState.prizeAwards?.[lineupItemId];
      const prizeTitle =
        typeof req.body?.prizeTitle === 'string' && req.body.prizeTitle.trim()
          ? req.body.prizeTitle.trim().slice(0, 80)
          : existing?.prizeTitle || 'Prize Winner';
      const given =
        typeof req.body?.given === 'boolean'
          ? req.body.given
          : Boolean(existing?.given);
      const note =
        req.body?.note !== undefined
          ? typeof req.body.note === 'string' && req.body.note.trim()
            ? req.body.note.trim().slice(0, 160)
            : undefined
          : existing?.note;

      serverStageState = {
        ...serverStageState,
        prizeAwards: {
          ...(serverStageState.prizeAwards || {}),
          [lineupItemId]: {
            lineupItemId,
            prizeTitle,
            given,
            givenAt: given ? existing?.givenAt || Date.now() : undefined,
            givenBy: given ? existing?.givenBy || op?.username || 'admin' : undefined,
            note,
          },
        },
      };
      persistStageState();
      res.json({ ok: true, stageState: serverStageState });
    }
  );

  // Protected (Admin Only): End Event or Reopen Event
  app.post(
    '/api/admin/stage/event-status',
    requireAdminAuth,
    (req: Request, res: Response) => {
      const op = getAuthenticatedOperator(req);
      const ended = Boolean(req.body?.ended);
      const now = Date.now();

      let nextLineup = serverStageState.lineup;
      let nextActiveId = serverStageState.activeLineupId;

      if (ended) {
        nextLineup = serverStageState.lineup.map((item) => {
          if (item.status !== 'on_stage') return item;
          const hasAnyLockedScore = serverStageState.scores.some(
            (s) =>
              s.lineupItemId === item.id && s.locked && !s.reopenedByAdmin
          );
          const isSpecialWithoutScore =
            serverStageState.config.specialSubjectPrizeMode === 'without_score' &&
            item.subjectSection === 'Special (#10)';
          if (hasAnyLockedScore || isSpecialWithoutScore) {
            return {
              ...item,
              status: 'completed' as const,
              completedAt: item.completedAt || now,
            };
          }
          return {
            ...item,
            status: 'queued' as const,
            completedAt: undefined,
          };
        });
        nextActiveId = null;
      }

      serverStageState = {
        ...serverStageState,
        config: {
          ...serverStageState.config,
          eventEnded: ended,
          eventEndedAt: ended ? now : undefined,
          eventEndedBy: ended ? op?.username || 'admin' : undefined,
        },
        lineup: nextLineup,
        activeLineupId: nextActiveId,
      };
      persistStageState();
      res.json({ ok: true, stageState: serverStageState });
    }
  );

  // Protected (Admin Only): Reconcile / hydrate server stage state from Admin / Firestore
  app.post(
    '/api/admin/sync-stage',
    requireAdminAuth,
    (req: Request, res: Response) => {
      const rawStage = req.body?.stageState;
      if (!rawStage || typeof rawStage !== 'object') {
        res.status(400).json({ error: 'stageState object required.' });
        return;
      }
      const incoming = normalizeStageState(rawStage as Partial<ServerStageState>);

      // Merge lineup: Admin/cloud is authoritative for planned items, while preserving
      // any brand-new server item not yet reflected if incoming lineup is empty and server isn't stale
      const lineupById = new Map<string, ServerStageLineupItem>();
      if (incoming.lineup.length === 0 && serverStageState.lineup.length > 0 && (incoming.updatedAt || 0) < serverStageState.updatedAt) {
        for (const item of serverStageState.lineup) lineupById.set(item.id, item);
      } else {
        for (const item of incoming.lineup) lineupById.set(item.id, item);
      }

      // Merge scores by canonical (lineupItemId + judgeUsername), keeping newer mutation
      const scoreByKey = new Map<string, ServerJudgeScoreEntry>();
      const getScoreTs = (s: ServerJudgeScoreEntry) =>
        Math.max(s.submittedAt || 0, s.adminEditedAt || 0, s.reopenedAt || 0);
      const mergeScore = (s: ServerJudgeScoreEntry) => {
        const judgeLower = s.judgeUsername.trim().toLowerCase();
        const key = `${s.lineupItemId}::${judgeLower}`;
        const normalizedEntry: ServerJudgeScoreEntry = {
          ...s,
          id: key,
          judgeUsername: judgeLower,
        };
        const prev = scoreByKey.get(key);
        if (!prev || getScoreTs(normalizedEntry) >= getScoreTs(prev)) {
          scoreByKey.set(key, normalizedEntry);
        }
      };
      for (const s of serverStageState.scores) mergeScore(s);
      for (const s of incoming.scores) mergeScore(s);

      // Merge heartbeats by max timestamp
      const mergedBeats: Record<string, number> = {
        ...serverStageState.judgeHeartbeats,
      };
      for (const [k, v] of Object.entries(incoming.judgeHeartbeats)) {
        const lower = k.trim().toLowerCase();
        mergedBeats[lower] = Math.max(mergedBeats[lower] || 0, Number(v) || 0);
      }

      const mergedLineup = Array.from(lineupById.values());
      const mergedActiveId =
        incoming.activeLineupId && lineupById.has(incoming.activeLineupId)
          ? incoming.activeLineupId
          : serverStageState.activeLineupId &&
            lineupById.has(serverStageState.activeLineupId)
          ? serverStageState.activeLineupId
          : null;

      serverStageState = normalizeStageState({
        config: incoming.config,
        lineup: mergedLineup,
        activeLineupId: mergedActiveId,
        scores: Array.from(scoreByKey.values()),
        judgeHeartbeats: mergedBeats,
        prizeAwards:
          Object.keys(incoming.prizeAwards || {}).length > 0
            ? incoming.prizeAwards
            : serverStageState.prizeAwards,
        updatedAt: Math.max(Date.now(), incoming.updatedAt || 0),
      });
      writeJsonFileAtomic(STAGE_STATE_PATH, serverStageState);
      res.json({ ok: true, stageState: serverStageState });
    }
  );

  // Protected: Admin seeds/syncs legacy client records into server ledger
  app.post(
    '/api/admin/sync-registrations',
    requireAdminAuth,
    (req: Request, res: Response) => {
      const list = req.body?.registrations;
      if (!Array.isArray(list)) {
        res.status(400).json({ error: 'registrations array required.' });
        return;
      }
      const existingById = new Map(serverRegistrations.map((r) => [r.id, r]));
      const merged: ServerParticipantRecord[] = [];
      for (const item of list.slice(0, 5000)) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as ServerParticipantRecord;
        if (!rec.id || !rec.passCode) continue;
        // Never downgrade/overwrite already server-verified entries arbitrarily if unchanged
        const prev = existingById.get(rec.id);
        merged.push(prev ? { ...prev, ...rec } : rec);
      }
      serverRegistrations = merged;
      writeJsonFileAtomic(REGISTRATIONS_PATH, serverRegistrations);
      res.json({ ok: true, count: serverRegistrations.length });
    }
  );

  // Protected: Admin/Authorized Staff updates participant status or corrected form fields (allowlisted)
  app.patch(
    '/api/operator/registrations/:id',
    requireOperatorAuth,
    (req: Request, res: Response) => {
      const op = getAuthenticatedOperator(req);
      if (!op) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }

      const id = String(req.params.id || '').trim();
      const idx = serverRegistrations.findIndex((r) => r.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Participant record not found.' });
        return;
      }

      const current = serverRegistrations[idx];
      const rawBody =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as Record<string, unknown>)
          : {};

      const isPaymentConfirmChange =
        rawBody.paymentStatus === 'confirmed' ||
        rawBody.paymentStatus === 'processing' ||
        rawBody.paidAmount !== undefined ||
        rawBody.cashAmount !== undefined ||
        rawBody.paymentRef !== undefined;

      if (op.role !== 'admin') {
        const staffRec = getStaffRecord(op.username);
        if (!canStaffEditParticipant(staffRec, current, isPaymentConfirmChange)) {
          res.status(403).json({
            error: 'Registration Edit or Payment Verification Edit permission required.',
          });
          return;
        }
      }

      const next: ServerParticipantRecord = { ...current };

      if (typeof rawBody.nameEnglish === 'string' && rawBody.nameEnglish.trim()) {
        const cleanEn = rawBody.nameEnglish.trim().toUpperCase().slice(0, 120);
        next.nameEnglish = cleanEn;
        next.fullName = cleanEn;
      } else if (typeof rawBody.fullName === 'string' && rawBody.fullName.trim()) {
        const cleanEn = rawBody.fullName.trim().toUpperCase().slice(0, 120);
        next.nameEnglish = cleanEn;
        next.fullName = cleanEn;
      }

      if (typeof rawBody.nameBengali === 'string') {
        next.nameBengali = rawBody.nameBengali.trim().slice(0, 120);
      }
      if (typeof rawBody.fatherName === 'string') {
        next.fatherName = rawBody.fatherName.trim().slice(0, 120);
      }
      if (typeof rawBody.dob === 'string') {
        next.dob = rawBody.dob.trim().slice(0, 40);
      }
      if (typeof rawBody.studentClass === 'string') {
        const cleanClass = rawBody.studentClass.trim().slice(0, 60);
        const derivedDiv = getServerDivisionForClass(cleanClass);
        if (cleanClass && !derivedDiv) {
          res.status(400).json({ error: 'Invalid Class selected.' });
          return;
        }
        next.studentClass = cleanClass;
        if (derivedDiv) {
          next.division = derivedDiv;
        }
      } else if (typeof rawBody.division === 'string' && rawBody.division.trim()) {
        next.division = rawBody.division.trim().slice(0, 80);
      }

      if (typeof rawBody.schoolName === 'string') {
        next.schoolName = rawBody.schoolName.trim().slice(0, 120);
      }
      if (typeof rawBody.address === 'string') {
        next.address = rawBody.address.trim().slice(0, 300);
      }
      if (typeof rawBody.phone === 'string') {
        const cleanPhone = normalizeIndianMobile10Server(rawBody.phone);
        if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
          res.status(400).json({
            error: 'Valid 10-digit Indian mobile number is required.',
          });
          return;
        }
        next.phone = cleanPhone;
      }
      if (typeof rawBody.email === 'string') {
        next.email = rawBody.email.trim().slice(0, 120);
      }
      if (typeof rawBody.applicantSignature === 'string') {
        next.applicantSignature = rawBody.applicantSignature.trim().slice(0, 120);
      }

      if (rawBody.subjects !== undefined || rawBody.specialSubjects !== undefined) {
        const subjValidation = validateAndNormalizeCombinedSubjects(
          rawBody.subjects !== undefined ? rawBody.subjects : current.subjects ?? [],
          rawBody.specialSubjects !== undefined
            ? rawBody.specialSubjects
            : current.specialSubjects ?? [],
          serverPolicy
        );
        if (!subjValidation.ok) {
          res.status(400).json({ error: subjValidation.error });
          return;
        }
        next.subjects = subjValidation.subjects;
        next.specialSubjects = subjValidation.specialSubjects;
      }

      if (typeof rawBody.formStatus === 'string' && rawBody.formStatus.trim()) {
        next.formStatus = rawBody.formStatus.trim().slice(0, 60);
      }
      if (typeof rawBody.scrutinyNote === 'string') {
        next.scrutinyNote = rawBody.scrutinyNote.trim().slice(0, 300) || undefined;
      }
      if (
        rawBody.paymentStatus === 'confirmed' ||
        rawBody.paymentStatus === 'processing'
      ) {
        next.paymentStatus = rawBody.paymentStatus;
      }
      if (typeof rawBody.paymentRef === 'string') {
        next.paymentRef = rawBody.paymentRef.trim().slice(0, 80) || undefined;
      }
      if (typeof rawBody.paidAmount === 'string' || typeof rawBody.paidAmount === 'number') {
        const amt = Number(rawBody.paidAmount);
        if (Number.isFinite(amt) && amt >= 0 && amt <= 500000) {
          next.paidAmount = String(Math.round(amt));
        }
      }
      if (typeof rawBody.cashAmount === 'string' || typeof rawBody.cashAmount === 'number') {
        const amt = Number(rawBody.cashAmount);
        if (Number.isFinite(amt) && amt >= 0 && amt <= 500000) {
          next.cashAmount = String(Math.round(amt));
        }
      }

      serverRegistrations[idx] = next;
      writeJsonFileAtomic(REGISTRATIONS_PATH, serverRegistrations);
      res.json({ ok: true, record: next });
    }
  );

  // Protected: Admin deletes participant record
  app.delete(
    '/api/admin/registrations/:id',
    requireAdminAuth,
    (req: Request, res: Response) => {
      const id = String(req.params.id || '').trim();
      serverRegistrations = serverRegistrations.filter((r) => r.id !== id);
      writeJsonFileAtomic(REGISTRATIONS_PATH, serverRegistrations);
      res.json({ ok: true });
    }
  );

  // Protected: Authorized Operator desk Cash / Desk registration
  app.post(
    '/api/operator/registrations/cash',
    requireOperatorAuth,
    (req: Request, res: Response) => {
      const op = getAuthenticatedOperator(req);
      if (!op) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }
      if (op.role !== 'admin') {
        const staffRec = getStaffRecord(op.username);
        if (getStaffCategoryAccess(staffRec, 'register_participant') !== 'edit') {
          res.status(403).json({
            error: 'Register Participant Edit permission required.',
          });
          return;
        }
      }

      const body = (req.body || {}) as Partial<ServerParticipantRecord>;
      const nameEnglish = (body.nameEnglish || body.fullName || '')
        .trim()
        .toUpperCase()
        .slice(0, 120);
      const cleanPhone = normalizeIndianMobile10Server(body.phone || '');
      if (!nameEnglish) {
        res.status(400).json({ error: 'Name in English is required.' });
        return;
      }
      if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
        res.status(400).json({
          error: 'Valid 10-digit Indian mobile number is required.',
        });
        return;
      }
      const dup = serverRegistrations.find(
        (r) =>
          normalizeIndianMobile10Server(r.phone) === cleanPhone &&
          (r.nameEnglish || r.fullName).trim().toLowerCase() ===
            nameEnglish.toLowerCase()
      );
      if (dup) {
        res.status(409).json({
          error: `This participant is already registered (${dup.passCode}).`,
        });
        return;
      }

      const matchedStaff =
        op.role === 'staff' ? getStaffRecord(op.username) : undefined;
      const resolvedSubmittedByName =
        op.role === 'admin'
          ? serverPolicy.organizerDeskName || 'Admin Control Desk'
          : (typeof body.submittedByName === 'string' &&
            body.submittedByName.trim()
              ? body.submittedByName.trim().slice(0, 80)
              : matchedStaff?.fullName) ||
            op.username ||
            'Staff Desk';

      const subjValidation = validateAndNormalizeCombinedSubjects(
        body.subjects ?? [],
        body.specialSubjects ?? [],
        serverPolicy
      );
      if (!subjValidation.ok) {
        res.status(400).json({ error: subjValidation.error });
        return;
      }

      const rawPaid = Number(body.paidAmount ?? body.cashAmount);
      const safeAmountStr =
        Number.isFinite(rawPaid) && rawPaid >= 0 && rawPaid <= 500000
          ? String(Math.round(rawPaid))
          : String(
              calculateServerSubjectFee(
                subjValidation.subjects,
                subjValidation.specialSubjects,
                serverPolicy,
                body.paymentMethod === 'Online'
              )
            );

      const nextSerial =
        Math.max(0, ...serverRegistrations.map((r) => r.serialNo || 0)) + 1;
      const newRec: ServerParticipantRecord = {
        id: `part-${Date.now()}-${crypto.randomInt(100, 999)}`,
        serialNo: nextSerial,
        passCode: generateServerUniquePassCode(serverPolicy.uniqueRegPrefix),
        fullName: nameEnglish,
        nameEnglish,
        nameBengali: (body.nameBengali || '').trim().slice(0, 120),
        fatherName: (body.fatherName || '').trim().slice(0, 120),
        dob: '',
        studentClass: (body.studentClass || '').trim().slice(0, 60),
        schoolName: (body.schoolName || '').trim().slice(0, 120),
        address: (body.address || '').trim().slice(0, 300),
        phone: cleanPhone,
        email: '',
        division:
          getServerDivisionForClass(body.studentClass || '') ||
          (body.division || '').trim().slice(0, 80),
        subjects: subjValidation.subjects,
        specialSubjects: subjValidation.specialSubjects,
        applicantSignature: (body.applicantSignature || '').trim().slice(0, 120),
        tier: 'General Entry',
        paymentMethod: body.paymentMethod === 'Online' ? 'Online' : 'Cash',
        paymentStatus: 'confirmed',
        paymentChannel:
          body.paymentMethod === 'Online'
            ? typeof body.paymentChannel === 'string' && body.paymentChannel.trim()
              ? body.paymentChannel.trim().slice(0, 40)
              : 'Online'
            : 'Cash Counter',
        paidAmount: safeAmountStr,
        cashAmount:
          body.paymentMethod === 'Online' ? undefined : safeAmountStr,
        collectedBy: op.role === 'admin' ? undefined : op.username,
        submittedByName: resolvedSubmittedByName,
        registeredByRole: op.role,
        formStatus: serverPolicy.defaultConfirmedFormStatus || 'Verified',
        registeredAt: Date.now(),
      };

      serverRegistrations = [newRec, ...serverRegistrations];
      writeJsonFileAtomic(REGISTRATIONS_PATH, serverRegistrations);
      res.json({ ok: true, record: newRec });
    }
  );

  // Protected: Admin sets Test or Live Razorpay Key ID & Server Key Secret, or switches activeMode
  app.post(
    '/api/razorpay/config',
    requireAdminAuth,
    (req: Request, res: Response) => {
      const requestedActiveMode =
        req.body?.activeMode === 'live' || req.body?.activeMode === 'test'
          ? (req.body.activeMode as RazorpayEnvMode)
          : undefined;
      const targetMode: RazorpayEnvMode =
        req.body?.mode === 'live' || req.body?.mode === 'test'
          ? (req.body.mode as RazorpayEnvMode)
          : requestedActiveMode || serverRazorpayState.activeMode;

      const keyId =
        typeof req.body?.keyId === 'string' ? req.body.keyId.trim() : '';
      const keySecret =
        typeof req.body?.keySecret === 'string'
          ? req.body.keySecret.trim()
          : '';
      const clearSecret = Boolean(req.body?.clearSecret);

      if (keyId) {
        if (!/^rzp_(test|live)_[A-Za-z0-9]+$/i.test(keyId)) {
          res.status(400).json({
            error:
              'Razorpay Key ID must start with rzp_test_ or rzp_live_ followed by alphanumeric characters.',
          });
          return;
        }
        if (
          targetMode === 'test' &&
          !keyId.toLowerCase().startsWith('rzp_test_')
        ) {
          res.status(400).json({
            error: 'Test Mode requires a Key ID starting with rzp_test_.',
          });
          return;
        }
        if (
          targetMode === 'live' &&
          !keyId.toLowerCase().startsWith('rzp_live_')
        ) {
          res.status(400).json({
            error: 'Live Mode requires a Key ID starting with rzp_live_.',
          });
          return;
        }
        serverRazorpayState[targetMode].keyId = keyId;
      }

      if (clearSecret) {
        serverRazorpayState[targetMode].keySecret = null;
      } else if (keySecret) {
        serverRazorpayState[targetMode].keySecret = keySecret;
      }

      if (requestedActiveMode) {
        serverRazorpayState.activeMode = requestedActiveMode;
        serverPolicy.razorpayMode = requestedActiveMode;
        writeJsonFileAtomic(POLICY_PATH, serverPolicy);
      }

      res.json({
        ok: true,
        ...buildPublicConfigPayload(),
      });
    }
  );

  // Hardened Razorpay Order Creation (recomputes authoritative amount from server subject rules & enforces kill switch)
  app.post('/api/razorpay/create-order', async (req: Request, res: Response) => {
    if (!serverPolicy.registrationOpen) {
      res.status(403).json({ error: 'Registration is currently closed.' });
      return;
    }

    const subjValidation = validateAndNormalizeCombinedSubjects(
      req.body?.subjects,
      req.body?.specialSubjects,
      serverPolicy
    );
    if (!subjValidation.ok) {
      res.status(400).json({ error: subjValidation.error });
      return;
    }

    const authoritativeAmount = calculateServerSubjectFee(
      subjValidation.subjects,
      subjValidation.specialSubjects,
      serverPolicy
    );
    if (authoritativeAmount <= 0 || authoritativeAmount > 500000) {
      res.status(400).json({
        error: 'Invalid calculated payment amount (must be > ₹0).',
      });
      return;
    }

    const clientAmount = Number(req.body?.amount);
    if (
      Number.isFinite(clientAmount) &&
      Math.round(clientAmount) !== Math.round(authoritativeAmount)
    ) {
      const combinedCount =
        subjValidation.subjects.length + subjValidation.specialSubjects.length;
      res.status(400).json({
        error: `Amount mismatch detected. Expected ₹${authoritativeAmount} for ${combinedCount} selected item(s).`,
      });
      return;
    }

    const requestedMode: RazorpayEnvMode | undefined =
      req.body?.mode === 'live' || req.body?.mode === 'test'
        ? (req.body.mode as RazorpayEnvMode)
        : undefined;
    const clientKeyId =
      typeof req.body?.keyId === 'string' ? req.body.keyId.trim() : '';
    const receipt =
      typeof req.body?.receipt === 'string'
        ? req.body.receipt.trim().slice(0, 40)
        : `rcpt_${Date.now()}`;

    const rawNotes = req.body?.notes;
    const safeNotes: Record<string, string> = {};
    if (rawNotes && typeof rawNotes === 'object' && !Array.isArray(rawNotes)) {
      for (const [k, v] of Object.entries(
        rawNotes as Record<string, unknown>
      ).slice(0, 8)) {
        if (typeof v === 'string' || typeof v === 'number') {
          safeNotes[String(k).slice(0, 32)] = String(v).slice(0, 180);
        }
      }
    }

    const { mode, keyId, keySecret } = getEffectiveRazorpayCredentials(
      requestedMode,
      clientKeyId
    );
    if (!keyId) {
      res.status(400).json({
        error: `Razorpay ${mode.toUpperCase()} Key ID is not configured yet. Please set it in Admin Panel → Payment Mode.`,
      });
      return;
    }

    const amountInPaise = Math.round(authoritativeAmount * 100);
    const subjectsHash = hashSubjectsList(
      subjValidation.subjects,
      subjValidation.specialSubjects
    );

    if (keySecret) {
      try {
        const authBasic = Buffer.from(`${keyId}:${keySecret}`).toString(
          'base64'
        );
        const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authBasic}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: amountInPaise,
            currency: 'INR',
            receipt,
            notes: safeNotes,
          }),
        });

        const rzpData = (await rzpRes.json()) as {
          id?: string;
          amount?: number;
          currency?: string;
          error?: { description?: string };
        };

        if (!rzpRes.ok || !rzpData.id) {
          res.status(502).json({
            error:
              rzpData.error?.description ||
              `Razorpay ${mode.toUpperCase()} order creation failed. Check Key ID and Key Secret.`,
          });
          return;
        }

        paymentLedger.orders[rzpData.id] = {
          expectedAmountInPaise: rzpData.amount ?? amountInPaise,
          subjectsHash,
          mode,
          createdAt: Date.now(),
          used: false,
        };
        writeJsonFileAtomic(PAYMENT_LEDGER_PATH, paymentLedger);

        res.json({
          mode: 'order',
          envMode: mode,
          orderId: rzpData.id,
          amount: rzpData.amount ?? amountInPaise,
          currency: rzpData.currency || 'INR',
          keyId,
        });
        return;
      } catch {
        res.status(502).json({
          error:
            'Could not reach Razorpay API to create order. Check network or Razorpay credentials.',
        });
        return;
      }
    }

    // Standard client-only checkout when only public Key ID is configured
    res.json({
      mode: 'client_only',
      envMode: mode,
      orderId: null,
      amount: amountInPaise,
      currency: 'INR',
      keyId,
    });
  });

  // Hardened Razorpay Verification (no blind pay_ bypass, anti-replay, live Razorpay fetch fallback, signed token)
  app.post('/api/razorpay/verify', async (req: Request, res: Response) => {
    if (!serverPolicy.registrationOpen) {
      res.status(403).json({
        verified: false,
        error: 'Registration is currently closed.',
      });
      return;
    }

    const paymentId =
      typeof req.body?.razorpay_payment_id === 'string'
        ? req.body.razorpay_payment_id.trim()
        : '';
    const orderId =
      typeof req.body?.razorpay_order_id === 'string'
        ? req.body.razorpay_order_id.trim()
        : '';
    const signature =
      typeof req.body?.razorpay_signature === 'string'
        ? req.body.razorpay_signature.trim()
        : '';
    const requestedMode: RazorpayEnvMode | undefined =
      req.body?.mode === 'live' || req.body?.mode === 'test'
        ? (req.body.mode as RazorpayEnvMode)
        : undefined;

    if (!paymentId || !/^pay_[A-Za-z0-9]{8,}$/i.test(paymentId)) {
      res.status(400).json({
        verified: false,
        error: 'Valid Razorpay Payment ID was not returned.',
      });
      return;
    }

    // Block payment replay across multiple forms
    if (paymentLedger.consumedPaymentIds[paymentId]) {
      res.status(409).json({
        verified: false,
        error: 'This Razorpay Payment ID has already been used for another registration.',
      });
      return;
    }

    const subjValidation = validateAndNormalizeCombinedSubjects(
      req.body?.subjects,
      req.body?.specialSubjects,
      serverPolicy
    );
    if (!subjValidation.ok) {
      res.status(400).json({ verified: false, error: subjValidation.error });
      return;
    }
    const authoritativeAmount = calculateServerSubjectFee(
      subjValidation.subjects,
      subjValidation.specialSubjects,
      serverPolicy
    );
    const expectedAmountInPaise = Math.round(authoritativeAmount * 100);
    const subjectsHash = hashSubjectsList(
      subjValidation.subjects,
      subjValidation.specialSubjects
    );

    const { mode, keyId, keySecret } =
      getEffectiveRazorpayCredentials(requestedMode);

    if (keySecret) {
      // Server secret IS active: either verify valid order+signature OR verify payment directly via Razorpay API
      if (orderId && signature) {
        const ledgerOrder = paymentLedger.orders[orderId];
        if (ledgerOrder) {
          if (ledgerOrder.used) {
            res.status(409).json({
              verified: false,
              error: 'This payment order has already been completed.',
            });
            return;
          }
          if (
            ledgerOrder.subjectsHash !== subjectsHash ||
            ledgerOrder.expectedAmountInPaise !== expectedAmountInPaise
          ) {
            res.status(400).json({
              verified: false,
              error:
                'Order subjects or amount does not match your registration form.',
            });
            return;
          }
        }

        const expectedSig = crypto
          .createHmac('sha256', keySecret)
          .update(`${orderId}|${paymentId}`)
          .digest('hex');

        if (!timingSafeHexEqual(expectedSig, signature)) {
          res.status(400).json({
            verified: false,
            error: 'Razorpay payment signature verification failed.',
          });
          return;
        }

        const paymentVerificationToken = createPaymentVerificationToken({
          paymentId,
          orderId,
          amountInPaise: expectedAmountInPaise,
          subjectsHash,
          signatureVerified: true,
          mode,
        });

        res.json({
          verified: true,
          signatureVerified: true,
          paymentId,
          orderId,
          paymentVerificationToken,
        });
        return;
      }

      // Missing orderId/signature when Key Secret is active -> NEVER blind-trust! Query Razorpay API
      if (!keyId) {
        res.status(400).json({
          verified: false,
          error: 'Razorpay Key ID and order signature are required for verification.',
        });
        return;
      }

      try {
        const authBasic = Buffer.from(`${keyId}:${keySecret}`).toString(
          'base64'
        );
        const rzpPayRes = await fetch(
          `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
          {
            method: 'GET',
            headers: {
              Authorization: `Basic ${authBasic}`,
            },
          }
        );
        const rzpPayData = (await rzpPayRes.json()) as {
          id?: string;
          status?: string;
          amount?: number;
          currency?: string;
          error?: { description?: string };
        };

        if (
          !rzpPayRes.ok ||
          !rzpPayData.id ||
          (rzpPayData.status !== 'captured' &&
            rzpPayData.status !== 'authorized') ||
          rzpPayData.currency !== 'INR' ||
          Number(rzpPayData.amount || 0) < expectedAmountInPaise
        ) {
          res.status(400).json({
            verified: false,
            error:
              rzpPayData.error?.description ||
              'Razorpay payment could not be verified for the required amount.',
          });
          return;
        }

        const paymentVerificationToken = createPaymentVerificationToken({
          paymentId,
          orderId: orderId || null,
          amountInPaise: expectedAmountInPaise,
          subjectsHash,
          signatureVerified: true,
          mode,
        });

        res.json({
          verified: true,
          signatureVerified: true,
          paymentId,
          orderId: orderId || null,
          paymentVerificationToken,
        });
        return;
      } catch {
        res.status(502).json({
          verified: false,
          error:
            'Could not verify Razorpay payment with gateway API. Missing signature.',
        });
        return;
      }
    }

    // Client-only Key-ID testing mode (no Key Secret configured on server):
    // Issue token with signatureVerified=false so submission ALWAYS goes to Admin Processing (cannot auto-verify!)
    const paymentVerificationToken = createPaymentVerificationToken({
      paymentId,
      orderId: orderId || null,
      amountInPaise: expectedAmountInPaise,
      subjectsHash,
      signatureVerified: false,
      mode,
    });

    res.json({
      verified: true,
      signatureVerified: false,
      paymentId,
      orderId: orderId || null,
      paymentVerificationToken,
    });
  });

  // Authoritative Public Registration Submission (enforces kill switch, class->division, mobile validation, fee calculation & payment verification)
  app.post('/api/registrations/submit', (req: Request, res: Response) => {
    if (!serverPolicy.registrationOpen) {
      res.status(403).json({ error: 'Registration is currently closed.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const nameEnglish =
      typeof body.nameEnglish === 'string'
        ? body.nameEnglish.trim().toUpperCase()
        : typeof body.fullName === 'string'
        ? body.fullName.trim().toUpperCase()
        : '';
    const nameBengali =
      typeof body.nameBengali === 'string' ? body.nameBengali.trim() : '';
    const fatherName =
      typeof body.fatherName === 'string' ? body.fatherName.trim() : '';
    const studentClass =
      typeof body.studentClass === 'string' ? body.studentClass.trim() : '';
    const schoolName =
      typeof body.schoolName === 'string' ? body.schoolName.trim() : '';
    const address =
      typeof body.address === 'string' ? body.address.trim() : '';
    const cleanPhone = normalizeIndianMobile10Server(
      typeof body.phone === 'string' ? body.phone : ''
    );

    if (!nameEnglish || nameEnglish.length > 120) {
      res.status(400).json({ error: 'Name in English (Block Letter) is required.' });
      return;
    }
    if (!fatherName || fatherName.length > 120) {
      res.status(400).json({ error: 'Father’s Name is required.' });
      return;
    }
    const derivedDivision = getServerDivisionForClass(studentClass);
    if (!studentClass || !derivedDivision) {
      res.status(400).json({ error: 'Please select a valid Class.' });
      return;
    }
    const isPreNursery = derivedDivision === 'সোনামণি বিভাগ';
    if (!schoolName && !isPreNursery) {
      res.status(400).json({ error: 'School Name is required.' });
      return;
    }
    if (!address || address.length > 300) {
      res.status(400).json({ error: 'Full Address is required.' });
      return;
    }
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      res.status(400).json({
        error: 'Enter a valid 10-digit Indian mobile number (starting with 6–9).',
      });
      return;
    }

    const subjValidation = validateAndNormalizeCombinedSubjects(
      body.subjects,
      body.specialSubjects,
      serverPolicy
    );
    if (!subjValidation.ok) {
      res.status(400).json({ error: subjValidation.error });
      return;
    }

    // Duplicate participant check
    const dupParticipant = serverRegistrations.find(
      (r) =>
        normalizeIndianMobile10Server(r.phone) === cleanPhone &&
        (r.nameEnglish || r.fullName).trim().toLowerCase() ===
          nameEnglish.toLowerCase()
    );
    if (dupParticipant) {
      res.status(409).json({
        error: `This participant is already registered (${dupParticipant.passCode}). Use Find Pass with your Unique Registration No.`,
      });
      return;
    }

    const serverFee = calculateServerSubjectFee(
      subjValidation.subjects,
      subjValidation.specialSubjects,
      serverPolicy
    );
    const subjectsHash = hashSubjectsList(
      subjValidation.subjects,
      subjValidation.specialSubjects
    );

    let finalPaymentStatus: 'confirmed' | 'processing' = 'processing';
    let finalFormStatus = serverPolicy.defaultSubmittedFormStatus || 'Processing';
    let finalChannel = 'Online';
    let finalRef: string | undefined;
    let finalProofUrl: string | undefined;
    let finalOrderId: string | undefined;
    let finalRzpPayId: string | undefined;
    let finalSigVerified = false;
    const paymentUniqueCode =
      typeof body.paymentUniqueCode === 'string' && body.paymentUniqueCode.trim()
        ? body.paymentUniqueCode.trim().slice(0, 32)
        : undefined;

    if (!serverPolicy.upiEnabled || serverFee <= 0) {
      finalPaymentStatus = 'confirmed';
      finalFormStatus = serverPolicy.defaultConfirmedFormStatus || 'Verified';
      finalChannel = !serverPolicy.upiEnabled ? 'Direct' : 'Zero Fee';
    } else {
      const paymentVerificationTokenRaw =
        typeof body.paymentVerificationToken === 'string'
          ? body.paymentVerificationToken.trim()
          : '';

      if (paymentVerificationTokenRaw) {
        const verifiedTok = verifyPaymentVerificationToken(
          paymentVerificationTokenRaw
        );
        if (!verifiedTok) {
          res.status(400).json({
            error:
              'Payment verification token is invalid or expired. Please complete payment again.',
          });
          return;
        }
        if (paymentLedger.consumedTokenIds[verifiedTok.jti]) {
          res.status(409).json({
            error: 'This payment verification token was already redeemed.',
          });
          return;
        }
        if (paymentLedger.consumedPaymentIds[verifiedTok.paymentId]) {
          res.status(409).json({
            error: 'This Razorpay Payment ID has already been redeemed.',
          });
          return;
        }
        if (
          verifiedTok.subjectsHash !== subjectsHash ||
          verifiedTok.amountInPaise !== Math.round(serverFee * 100)
        ) {
          res.status(400).json({
            error:
              'Selected subjects or fee changed after payment. Payment mismatch blocked.',
          });
          return;
        }

        // Consume single-use token, paymentId & orderId
        const generatedPassCode = generateServerUniquePassCode(
          serverPolicy.uniqueRegPrefix
        );
        paymentLedger.consumedTokenIds[verifiedTok.jti] = Date.now();
        paymentLedger.consumedPaymentIds[verifiedTok.paymentId] = {
          usedAt: Date.now(),
          passCode: generatedPassCode,
        };
        if (verifiedTok.orderId && paymentLedger.orders[verifiedTok.orderId]) {
          paymentLedger.orders[verifiedTok.orderId].used = true;
        }
        writeJsonFileAtomic(PAYMENT_LEDGER_PATH, paymentLedger);

        finalChannel =
          typeof body.paymentChannel === 'string' && body.paymentChannel.trim()
            ? body.paymentChannel.trim().slice(0, 40)
            : 'Razorpay';
        finalRzpPayId = verifiedTok.paymentId;
        finalRef = verifiedTok.paymentId;
        finalOrderId = verifiedTok.orderId || undefined;
        finalSigVerified = verifiedTok.signatureVerified;

        // Only auto-confirm/verify when HMAC/Razorpay API signature succeeded AND policy enables it
        if (finalSigVerified && serverPolicy.autoConfirmRazorpay) {
          finalPaymentStatus = 'confirmed';
        } else {
          finalPaymentStatus = 'processing';
        }
        if (finalSigVerified && serverPolicy.autoVerifyRazorpay) {
          finalFormStatus =
            serverPolicy.defaultConfirmedFormStatus || 'Verified';
        } else {
          finalFormStatus =
            serverPolicy.defaultSubmittedFormStatus || 'Processing';
        }

        const nextSerial =
          Math.max(0, ...serverRegistrations.map((r) => r.serialNo || 0)) + 1;
        const record: ServerParticipantRecord = {
          id: `part-${Date.now()}-${crypto.randomInt(100, 999)}`,
          serialNo: nextSerial,
          passCode: generatedPassCode,
          fullName: nameEnglish,
          nameEnglish,
          nameBengali,
          fatherName,
          dob: '',
          studentClass,
          schoolName:
            schoolName || (isPreNursery ? 'নার্সারির আগে (Pre-Nursery)' : ''),
          address,
          phone: cleanPhone,
          email: '',
          division: derivedDivision,
          subjects: subjValidation.subjects,
          specialSubjects: subjValidation.specialSubjects,
          applicantSignature:
            typeof body.applicantSignature === 'string'
              ? body.applicantSignature.trim().slice(0, 120)
              : '',
          tier: 'General Entry',
          paymentMethod: 'Online',
          paymentStatus: finalPaymentStatus,
          paymentUniqueCode,
          paymentChannel: finalChannel,
          paymentRef: finalRef,
          paidAmount: String(serverFee),
          razorpayOrderId: finalOrderId,
          razorpayPaymentId: finalRzpPayId,
          razorpaySignatureVerified: finalSigVerified,
          submittedByName: 'Self (Participant)',
          registeredByRole: 'participant',
          formStatus: finalFormStatus,
          registeredAt: Date.now(),
        };

        serverRegistrations = [record, ...serverRegistrations];
        writeJsonFileAtomic(REGISTRATIONS_PATH, serverRegistrations);
        res.json({ ok: true, record });
        return;
      }

      // Manual QR / UPI Redirect proof submission (NEVER allowed when gateway+secret without proof, and ALWAYS Processing!)
      const rawProof =
        typeof body.paymentProofUrl === 'string' ? body.paymentProofUrl.trim() : '';
      if (
        !rawProof ||
        rawProof.length > 2_200_000 ||
        !/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(rawProof)
      ) {
        res.status(400).json({
          error:
            'Valid payment screenshot or verified Razorpay payment is required.',
        });
        return;
      }
      finalProofUrl = rawProof;

      const rawRef =
        typeof body.paymentRef === 'string' ? body.paymentRef.trim() : '';
      if (serverPolicy.requireUtr && !rawRef) {
        res.status(400).json({
          error: 'Payment Reference / UTR No. is mandatory.',
        });
        return;
      }
      if (rawRef) {
        const dupRef = serverRegistrations.find(
          (r) =>
            r.paymentRef &&
            r.paymentRef.trim().toLowerCase() === rawRef.toLowerCase()
        );
        if (dupRef) {
          res.status(409).json({
            error:
              'This Payment Reference / UTR No. has already been submitted for another form.',
          });
          return;
        }
        finalRef = rawRef.slice(0, 80);
      }

      finalChannel =
        typeof body.paymentChannel === 'string' && body.paymentChannel.trim()
          ? body.paymentChannel.trim().slice(0, 40)
          : 'UPI / QR';
      finalPaymentStatus = 'processing';
      finalFormStatus = serverPolicy.defaultSubmittedFormStatus || 'Processing';
    }

    const nextSerial =
      Math.max(0, ...serverRegistrations.map((r) => r.serialNo || 0)) + 1;
    const record: ServerParticipantRecord = {
      id: `part-${Date.now()}-${crypto.randomInt(100, 999)}`,
      serialNo: nextSerial,
      passCode: generateServerUniquePassCode(serverPolicy.uniqueRegPrefix),
      fullName: nameEnglish,
      nameEnglish,
      nameBengali,
      fatherName,
      dob: '',
      studentClass,
      schoolName:
        schoolName || (isPreNursery ? 'নার্সারির আগে (Pre-Nursery)' : ''),
      address,
      phone: cleanPhone,
      email: '',
      division: derivedDivision,
      subjects: subjValidation.subjects,
      specialSubjects: subjValidation.specialSubjects,
      applicantSignature:
        typeof body.applicantSignature === 'string'
          ? body.applicantSignature.trim().slice(0, 120)
          : '',
      tier: 'General Entry',
      paymentMethod: 'Online',
      paymentStatus: finalPaymentStatus,
      paymentUniqueCode,
      paymentChannel: finalChannel,
      paymentRef: finalRef,
      paymentProofUrl: finalProofUrl,
      paidAmount: String(serverFee),
      submittedByName: 'Self (Participant)',
      registeredByRole: 'participant',
      formStatus: finalFormStatus,
      registeredAt: Date.now(),
    };

    serverRegistrations = [record, ...serverRegistrations];
    writeJsonFileAtomic(REGISTRATIONS_PATH, serverRegistrations);
    res.json({ ok: true, record });
  });

  // Public Exact Lookup by Unique Registration No. or Payment Code (rate-limited, no bulk list or proof leak)
  app.post('/api/registrations/lookup', (req: Request, res: Response) => {
    if (isLookupRateLimited(req)) {
      res.status(429).json({
        error: 'Too many lookup attempts. Please wait 5 minutes and try again.',
      });
      return;
    }

    const q =
      typeof req.body?.query === 'string'
        ? req.body.query.trim().toLowerCase()
        : '';
    if (!q || q.length < 4 || q.length > 40) {
      res.status(400).json({
        error: 'Enter your exact Unique Registration No.',
      });
      return;
    }

    const found = serverRegistrations.find(
      (p) =>
        p.passCode.trim().toLowerCase() === q ||
        (p.paymentUniqueCode
          ? p.paymentUniqueCode.trim().toLowerCase() === q
          : false)
    );

    if (!found) {
      recordLookupFailure(req);
      res.status(404).json({
        error: 'No matching registration found.',
      });
      return;
    }

    clearLookupFailures(req);
    res.json({ ok: true, record: sanitizeRecordForPublicLookup(found) });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
