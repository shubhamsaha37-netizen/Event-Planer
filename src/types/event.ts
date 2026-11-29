export type EntryRole = 'participate' | 'organizer';

export type UserRole = 'admin' | 'staff';

export type StaffRolePreset =
  | 'front_office'
  | 'view_only'
  | 'event_manager'
  | 'announcer'
  | 'judge'
  | 'custom';

export type RolePermission =
  | 'form_scrutiny'
  | 'register_participant'
  | 'view_forms'
  | 'registration_kill_switch'
  | 'program_schedule'
  | 'event_settings';

export type AccessLevel = 'none' | 'view' | 'edit';

export type CategoryAccessKey =
  | 'reports'
  | 'registration'
  | 'registration_processing'
  | 'registration_verified'
  | 'registration_correction'
  | 'registration_rejected'
  | 'registration_all'
  | 'pending_payments'
  | 'stage_announcer'
  | 'stage_live_broadcast'
  | 'stage_plan_event'
  | 'stage_planned_lineup'
  | 'stage_judges_panel'
  | 'stage_results'
  | 'judge_panel'
  | 'register_participant'
  | 'kill_switch'
  | 'team_roles'
  | 'schedule'
  | 'payment_mode'
  | 'payment_online'
  | 'payment_cash_preset'
  | 'payment_form_status'
  | 'settings'
  | 'settings_switch_bg'
  | 'settings_live_whatsapp'
  | 'settings_scan_qr'
  | 'settings_participants';

export type CategoryAccessMap = Partial<Record<CategoryAccessKey, AccessLevel>>;

export type FrontTextSize = 'sm' | 'md' | 'lg' | 'xl';

export interface HomeTextStyles {
  kickerColor: string;
  kickerSize: FrontTextSize;
  titleColor: string;
  titleSize: FrontTextSize;
  metaColor: string;
  metaSize: FrontTextSize;
  switchLabelColor: string;
  switchLabelSize: FrontTextSize;
  hintColor: string;
  hintSize: FrontTextSize;
}

export type PassTier = 'General Entry' | 'VIP Lounge' | 'Workshop Access';

export type PaymentMethod = 'Online' | 'Cash';

export type OnlinePaymentMode = 'qr' | 'gateway' | 'upi_redirect';

export type PaymentStatus = 'confirmed' | 'processing';

export type BackdropMode = 'poster' | 'gradient' | 'solid';

export type PdfStampPosition =
  | 'top-right'
  | 'top-left'
  | 'top-center'
  | 'bottom-right';

export interface FormPdfTemplateMeta {
  exists: boolean;
  fileName: string | null;
  pageCount: number;
  sizeBytes: number;
  updatedAt: number | null;
  stampPosition: PdfStampPosition;
}

export type FormBgBlendStyle = 'watermark' | 'tint' | 'multiply';

export interface FormBgImageMeta {
  exists: boolean;
  fileName: string | null;
  mimeType: string | null;
  sizeBytes: number;
  opacity: number;
  blendStyle: FormBgBlendStyle;
  updatedAt: number | null;
}

export interface TeamUser {
  id: string;
  username: string;
  fullName: string;
  role: StaffRolePreset;
  roleLabel: string;
  permissions: RolePermission[];
  categoryAccess?: CategoryAccessMap;
  pinConfigured?: boolean;
  active: boolean;
  createdAt: number;
}

export interface ScheduleSlot {
  id: string;
  date?: string;
  time: string;
  title: string;
  stage: string;
  speaker: string;
}

export interface CashHandoverRecord {
  id: string;
  collectorKey: string;
  collectorLabel: string;
  amount: number;
  receivedAt: number;
  receivedBy: string;
  note?: string;
}

export interface OnlineSettlementRecord {
  id: string;
  amount: number;
  receivedAt: number;
  receivedBy: string;
  participantId?: string;
  reference?: string;
  note?: string;
}

export interface AccountLedgerEntry {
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
}

export interface EventConfig {
  id: string;
  uniqueRegPrefix?: string;
  title: string;
  subtitle: string;
  dateLabel: string;
  timeLabel: string;
  venue: string;
  city: string;
  posterPresetId: string;
  posterLandscapeUrl: string;
  posterPortraitUrl: string;
  customPosterUrl: string;
  backdropMode: BackdropMode;
  backdropColor: string;
  backdropScrimOpacity: number;
  welcomeKicker: string;
  continueAsLabel: string;
  participantTabLabel: string;
  participantHintText: string;
  participantCtaLabel: string;
  organizerTabLabel: string;
  organizerHintText: string;
  organizerCtaLabel: string;
  homeTextStyles?: HomeTextStyles;
  liveButtonLabel: string;
  whatsappButtonLabel: string;
  whatsappCommunityUrl?: string;
  whatsappNumber: string;
  whatsappTeamName: string;
  whatsappHours: string;
  facebookLiveUrl: string;
  isLiveActive: boolean;
  registrationOpen: boolean;
  registrationClosedLabel: string;
  registrationClosedMessage: string;
  upiEnabled: boolean;
  activeOnlinePaymentMode: OnlinePaymentMode;
  customPaymentQrUrl?: string;
  gatewayName?: string;
  gatewayUrl?: string;
  razorpayMode?: 'test' | 'live';
  razorpayKeyId?: string;
  razorpayTestKeyId?: string;
  razorpayLiveKeyId?: string;
  razorpayCheckoutName?: string;
  razorpayThemeColor?: string;
  autoConfirmRazorpay?: boolean;
  autoVerifyRazorpay?: boolean;
  subjectOptions?: string[];
  maxSelectableSubjects?: number;
  subjectPricingMode?: 'paired_slab' | 'per_subject' | 'count_tier';
  pairedSlabTiers?: {
    tier1_2: number;
    tier3_4: number;
    tier5_6: number;
  };
  extraSubjectAbove6Fee?: number;
  pricingSchemaVersion?: number;
  subjectFees?: Record<string, number>;
  subjectCountTiers?: Record<string, number>;
  allSubjectsUseSum?: boolean;
  specialSubjectOptions?: string[];
  maxSelectableSpecialSubjects?: number;
  specialSubjectPricingMode?: 'paired_slab' | 'per_subject' | 'count_tier';
  specialPairedSlabTiers?: {
    tier1_2: number;
    tier3_4: number;
    tier5_6: number;
  };
  specialExtraSubjectAbove6Fee?: number;
  specialSubjectFees?: Record<string, number>;
  specialSubjectCountTiers?: Record<string, number>;
  specialAllSubjectsUseSum?: boolean;
  baseRegistrationFee?: number;
  onlineProcessingFeeEnabled?: boolean;
  onlineProcessingFeeMode?: 'flat' | 'percent';
  onlineProcessingFeeValue?: number;
  onlineProcessingFeeLabel?: string;
  cashUseCalculatedFee?: boolean;
  uiTexts?: Record<string, string>;
  upiLabel: string;
  upiDescription: string;
  registrationFee?: string;
  upiId?: string;
  upiPayeeName?: string;
  requireUtr: boolean;
  paymentInstructions?: string;
  cashEnabled: boolean;
  defaultCashAmount?: string;
  allowCustomCashAmount: boolean;
  formStatusLabel: string;
  formStatusPresets: string[];
  defaultSubmittedFormStatus: string;
  defaultConfirmedFormStatus: string;
  organizerUsername: string;
  organizerDeskName?: string;
  organizerPin?: string;
  teamUsers: TeamUser[];
  schedule: ScheduleSlot[];
  cashHandovers?: CashHandoverRecord[];
  onlineSettlements?: OnlineSettlementRecord[];
  accountLedgerEntries?: AccountLedgerEntry[];
}

export interface ParticipantRecord {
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
  tier: PassTier;
  paymentMethod: PaymentMethod;
  paymentStatus?: PaymentStatus;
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
  registeredByRole?: UserRole | StaffRolePreset | 'participant';
  formStatus?: string;
  scrutinyNote?: string;
  registeredAt: number;
}

export interface StageLineupItem {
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

export interface StageCategoryScore {
  label: string;
  score: number;
}

export interface JudgeScoreEntry {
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
  categoryScores?: StageCategoryScore[];
  locked: boolean;
  submittedAt: number;
  reopenedByAdmin?: boolean;
  reopenedAt?: number;
  adminEditedBy?: string;
  adminEditedAt?: number;
  adminEditNote?: string;
}

export type SpecialSubjectPrizeMode = 'score_based' | 'without_score';
export type PrizeRankingBasis = 'total_score' | 'avg_score';
export type PrizeTieRule = 'order_tiebreak' | 'shared_rank';

export interface PrizeAwardRecord {
  lineupItemId: string;
  prizeTitle: string;
  given: boolean;
  givenAt?: number;
  givenBy?: string;
  note?: string;
}

export interface StageScoringCategoryConfig {
  label: string;
  maxPoints?: number;
}

export interface LiveStageConfig {
  maxActiveJudges: number;
  assignedJudgeUsernames: string[];
  maxScorePerJudge: number;
  scoringCategories?: StageScoringCategoryConfig[];
  specialSubjectPrizeMode?: SpecialSubjectPrizeMode;
  prizeRankingBasis?: PrizeRankingBasis;
  prizeTieRule?: PrizeTieRule;
  prizeTopCount?: number;
  prizeCustomNote?: string;
  eventEnded?: boolean;
  eventEndedAt?: number;
  eventEndedBy?: string;
}

export interface StageState {
  config: LiveStageConfig;
  lineup: StageLineupItem[];
  activeLineupId: string | null;
  scores: JudgeScoreEntry[];
  judgeHeartbeats: Record<string, number>;
  prizeAwards?: Record<string, PrizeAwardRecord>;
  updatedAt: number;
}
