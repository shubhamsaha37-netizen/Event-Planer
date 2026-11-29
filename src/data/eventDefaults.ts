import summitLandscapeImg from '../assets/images/event_poster_landscape_1795168563140.jpg';
import summitPortraitImg from '../assets/images/event_poster_portrait_1795168561631.jpg';
import amphitheaterLandscapeImg from '../assets/images/event_poster_alt_1795168563388.jpg';
import {
  AccessLevel,
  CategoryAccessKey,
  CategoryAccessMap,
  EventConfig,
  HomeTextStyles,
  ParticipantRecord,
  RolePermission,
  StaffRolePreset,
  StageScoringCategoryConfig,
  StageState,
} from '../types/event';

export const DEFAULT_STAGE_SCORING_CATEGORIES: StageScoringCategoryConfig[] = [
  { label: 'Sur / Skill' },
  { label: 'Taal / Rhythm' },
  { label: 'Expression' },
];

export const DEFAULT_STAGE_STATE: StageState = {
  config: {
    maxActiveJudges: 3,
    assignedJudgeUsernames: [],
    maxScorePerJudge: 100,
    scoringCategories: DEFAULT_STAGE_SCORING_CATEGORIES,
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
  updatedAt: 0,
};

export const DEFAULT_HOME_TEXT_STYLES: HomeTextStyles = {
  kickerColor: '#34d399',
  kickerSize: 'md',
  titleColor: '#ffffff',
  titleSize: 'lg',
  metaColor: '#d4d4d8',
  metaSize: 'md',
  switchLabelColor: '#d4d4d8',
  switchLabelSize: 'md',
  hintColor: '#e4e4e7',
  hintSize: 'md',
};

export const HOME_TEXT_SIZE_CLASSES = {
  kicker: {
    sm: 'text-[11px]',
    md: 'text-xs sm:text-sm',
    lg: 'text-sm sm:text-base',
    xl: 'text-base sm:text-lg',
  },
  title: {
    sm: 'text-2xl sm:text-3xl',
    md: 'text-3xl sm:text-4xl',
    lg: 'text-4xl sm:text-5xl',
    xl: 'text-5xl sm:text-6xl',
  },
  meta: {
    sm: 'text-xs',
    md: 'text-xs sm:text-sm',
    lg: 'text-sm sm:text-base',
    xl: 'text-base sm:text-lg',
  },
  switchLabel: {
    sm: 'text-[11px]',
    md: 'text-xs sm:text-sm',
    lg: 'text-sm sm:text-base',
    xl: 'text-base sm:text-lg',
  },
  hint: {
    sm: 'text-xs sm:text-sm',
    md: 'text-sm sm:text-base',
    lg: 'text-base sm:text-lg',
    xl: 'text-lg sm:text-xl',
  },
} as const;

export const DIVISION_OPTIONS = [
  'সোনামণি বিভাগ',
  'শিশু বিভাগ',
  'ক বিভাগ',
  'খ বিভাগ',
  'গ বিভাগ',
  'ঘ বিভাগ',
] as const;

export type DivisionName = (typeof DIVISION_OPTIONS)[number];

export interface ClassDivisionOption {
  value: string;
  label: string;
  sublabel?: string;
  division: DivisionName;
}

export const CLASS_DIVISION_OPTIONS: ClassDivisionOption[] = [
  {
    value: 'Pre-Nursery (নার্সারির আগে)',
    label: 'নার্সারির আগে (Pre-Nursery)',
    sublabel: 'জন্ম: ০১/০১/২০২৩ – ৩১/১২/২০২৫',
    division: 'সোনামণি বিভাগ',
  },
  {
    value: 'Nursery',
    label: 'Nursery (নার্সারি)',
    division: 'শিশু বিভাগ',
  },
  {
    value: 'KG-1',
    label: 'KG-1',
    division: 'শিশু বিভাগ',
  },
  {
    value: 'KG-2',
    label: 'KG-2',
    division: 'শিশু বিভাগ',
  },
  {
    value: 'Class I (১ম শ্রেণী)',
    label: '১ম শ্রেণী (Class I)',
    division: 'ক বিভাগ',
  },
  {
    value: 'Class II (২য় শ্রেণী)',
    label: '২য় শ্রেণী (Class II)',
    division: 'ক বিভাগ',
  },
  {
    value: 'Class III (৩য় শ্রেণী)',
    label: '৩য় শ্রেণী (Class III)',
    division: 'খ বিভাগ',
  },
  {
    value: 'Class IV (৪র্থ শ্রেণী)',
    label: '৪র্থ শ্রেণী (Class IV)',
    division: 'খ বিভাগ',
  },
  {
    value: 'Class V (৫ম শ্রেণী)',
    label: '৫ম শ্রেণী (Class V)',
    division: 'গ বিভাগ',
  },
  {
    value: 'Class VI (৬ষ্ঠ শ্রেণী)',
    label: '৬ষ্ঠ শ্রেণী (Class VI)',
    division: 'গ বিভাগ',
  },
  {
    value: 'Class VII (৭ম শ্রেণী)',
    label: '৭ম শ্রেণী (Class VII)',
    division: 'ঘ বিভাগ',
  },
  {
    value: 'Class VIII (৮ম শ্রেণী)',
    label: '৮ম শ্রেণী (Class VIII)',
    division: 'ঘ বিভাগ',
  },
];

export const DIVISION_2027_RULES: Record<DivisionName, string> = {
  'সোনামণি বিভাগ': '০১/০১/২০২৩ – ৩১/১২/২০২৫ জন্ম (নার্সারির আগে)',
  'শিশু বিভাগ': 'নার্সারি, KG-1, KG-2 (১ জানু, ২০২৭)',
  'ক বিভাগ': '১ম – ২য় শ্রেণী (১ জানু, ২০২৭)',
  'খ বিভাগ': '৩য় – ৪র্থ শ্রেণী (১ জানু, ২০২৭)',
  'গ বিভাগ': '৫ম – ৬ষ্ঠ শ্রেণী (১ জানু, ২০২৭)',
  'ঘ বিভাগ': '৭ম – ৮ম শ্রেণী (১ জানু, ২০২৭)',
};

export function getDivisionForClass(rawClass: string): DivisionName | '' {
  const trimmed = rawClass.trim();
  if (!trimmed) return '';
  const exact = CLASS_DIVISION_OPTIONS.find(
    (opt) => opt.value.toLowerCase() === trimmed.toLowerCase()
  );
  if (exact) return exact.division;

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

export const DEFAULT_REG_PREFIX = 'SU27';

export function sanitizeRegPrefix(raw?: string): string {
  const cleaned = (raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/^-+|-+$/g, '')
    .slice(0, 12);
  return cleaned || DEFAULT_REG_PREFIX;
}

export function incrementRegPrefixYear(raw?: string): string {
  const current = sanitizeRegPrefix(raw);
  const match = current.match(/^(.*?)(\d{1,4})$/);
  if (!match) {
    return `${current}28`.slice(0, 12);
  }
  const base = match[1];
  const numStr = match[2];
  const nextNum = Number(numStr) + 1;
  const padded = String(nextNum).padStart(numStr.length, '0');
  return sanitizeRegPrefix(`${base}${padded}`);
}

export function formatSubmittedByLabel(
  participant: Pick<
    ParticipantRecord,
    'registeredByRole' | 'collectedBy' | 'submittedByName'
  >,
  event?: EventConfig
): string {
  if (participant.registeredByRole === 'participant') {
    return 'Self (Participant)';
  }
  if (participant.registeredByRole === 'admin') {
    const deskName =
      participant.submittedByName?.trim() ||
      event?.organizerDeskName?.trim() ||
      'Admin Control Desk';
    const adminUsername = event?.organizerUsername?.trim() || 'admin';
    return `${deskName} (@${adminUsername})`;
  }

  const staffUsername = participant.collectedBy?.trim() || '';
  const matchedStaff = staffUsername
    ? event?.teamUsers?.find(
        (u) => u.username.trim().toLowerCase() === staffUsername.toLowerCase()
      )
    : undefined;
  const staffName =
    participant.submittedByName?.trim() || matchedStaff?.fullName?.trim() || '';

  if (staffName && staffUsername) {
    return `${staffName} (@${staffUsername})`;
  }
  if (staffName) {
    return staffName;
  }
  if (staffUsername) {
    return `@${staffUsername}`;
  }
  return 'Self (Participant)';
}

export function normalizeIndianMobile10(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

export function isValidIndianMobile10(raw: string): boolean {
  const clean = normalizeIndianMobile10(raw);
  return /^[6-9]\d{9}$/.test(clean);
}

export const SUBJECT_OPTIONS = [
  'সঙ্গীত প্রতিযোগিতা',
  'বসে আঁকো প্রতিযোগিতা',
  'আবৃত্তি প্রতিযোগিতা',
  'যোগাসন প্রতিযোগিতা',
  'তবলা লহরা প্রতিযোগিতা',
  'নৃত্য প্রতিযোগিতা',
  'রূপ ও সংলাপ প্রতিযোগিতা',
] as const;

export const DEFAULT_PER_SUBJECT_FEE = 50;

export const DEFAULT_SUBJECT_FEES: Record<string, number> = {
  'সঙ্গীত প্রতিযোগিতা': 50,
  'বসে আঁকো প্রতিযোগিতা': 50,
  'আবৃত্তি প্রতিযোগিতা': 50,
  'যোগাসন প্রতিযোগিতা': 50,
  'তবলা লহরা প্রতিযোগিতা': 50,
  'নৃত্য প্রতিযোগিতা': 50,
  'রূপ ও সংলাপ প্রতিযোগিতা': 50,
};

export const DEFAULT_PAIRED_SLAB_TIERS = {
  tier1_2: 100,
  tier3_4: 200,
  tier5_6: 300,
};

export const DEFAULT_EXTRA_SUBJECT_ABOVE_6_FEE = 50;

export const DEFAULT_SUBJECT_COUNT_TIERS: Record<string, number> = {
  '1': 100,
  '2': 100,
  '3': 200,
  '4': 200,
  '5': 300,
  '6': 300,
  all: 350,
};

export function getActiveSubjectOptions(event?: EventConfig): string[] {
  if (
    event?.subjectOptions &&
    Array.isArray(event.subjectOptions) &&
    event.subjectOptions.length > 0
  ) {
    return Array.from(
      new Set(event.subjectOptions.map((s) => s.trim()).filter(Boolean))
    );
  }
  return [...SUBJECT_OPTIONS];
}

export function getSubjectIndividualFee(
  subject: string,
  event?: EventConfig
): number {
  const configured = event?.subjectFees?.[subject];
  if (typeof configured === 'number' && Number.isFinite(configured) && configured >= 0) {
    return configured;
  }
  const fallback = DEFAULT_SUBJECT_FEES[subject];
  return typeof fallback === 'number' ? fallback : DEFAULT_PER_SUBJECT_FEE;
}

export const SPECIAL_SUBJECT_OPTIONS = [
  'বিশেষ কুইজ প্রতিযোগিতা',
  'তাৎক্ষণিক বক্তৃতা প্রতিযোগিতা',
] as const;

export const DEFAULT_SPECIAL_PER_SUBJECT_FEE = 100;

export const DEFAULT_SPECIAL_SUBJECT_FEES: Record<string, number> = {
  'বিশেষ কুইজ প্রতিযোগিতা': 100,
  'তাৎক্ষণিক বক্তৃতা প্রতিযোগিতা': 100,
};

export function getActiveSpecialSubjectOptions(event?: EventConfig): string[] {
  if (
    event?.specialSubjectOptions &&
    Array.isArray(event.specialSubjectOptions)
  ) {
    return Array.from(
      new Set(event.specialSubjectOptions.map((s) => s.trim()).filter(Boolean))
    );
  }
  return [...SPECIAL_SUBJECT_OPTIONS];
}

export function getSpecialSubjectIndividualFee(
  subject: string,
  event?: EventConfig
): number {
  const configured = event?.specialSubjectFees?.[subject];
  if (typeof configured === 'number' && Number.isFinite(configured) && configured >= 0) {
    return configured;
  }
  const fallback = DEFAULT_SPECIAL_SUBJECT_FEES[subject];
  return typeof fallback === 'number' ? fallback : DEFAULT_SPECIAL_PER_SUBJECT_FEE;
}

export interface SubjectFeeBreakdown {
  mode: 'paired_slab' | 'per_subject' | 'count_tier';
  selectedCount: number;
  totalSubjectsCount: number;
  baseFee: number;
  processingFee: number;
  processingFeeLabel: string;
  items: { subject: string; fee: number }[];
  subjectsSubtotal: number;
  regularCount: number;
  regularSubtotal: number;
  regularItems: { subject: string; fee: number }[];
  regularRuleLabel: string;
  specialMode: 'paired_slab' | 'per_subject' | 'count_tier';
  specialCount: number;
  specialTotalSubjectsCount: number;
  specialSubtotal: number;
  specialItems: { subject: string; fee: number }[];
  specialRuleLabel: string;
  totalAmount: number;
  allSelected: boolean;
  ruleLabel: string;
  tierBaseAmount?: number;
  extraCount?: number;
  extraPerSubjectFee?: number;
  extraTotal?: number;
}

function calculateSingleGroupFee(params: {
  selected: string[];
  totalAvailableCount: number;
  mode: 'paired_slab' | 'per_subject' | 'count_tier';
  getIndividualFee: (subject: string) => number;
  pairedSlabTiers?: { tier1_2: number; tier3_4: number; tier5_6: number };
  extraAbove6Fee?: number;
  countTiers?: Record<string, number>;
  allSubjectsUseSum?: boolean;
  itemWord: string;
}) {
  const {
    selected,
    totalAvailableCount,
    mode,
    getIndividualFee,
    pairedSlabTiers,
    extraAbove6Fee,
    countTiers,
    allSubjectsUseSum,
    itemWord,
  } = params;

  const items = selected.map((subject) => ({
    subject,
    fee: getIndividualFee(subject),
  }));
  const selectedCount = items.length;
  const allSelected =
    totalAvailableCount > 0 && selectedCount >= totalAvailableCount;

  if (selectedCount === 0) {
    return {
      selectedCount: 0,
      items: [] as { subject: string; fee: number }[],
      subtotal: 0,
      allSelected: false,
      ruleLabel: 'কোনোটি নির্বাচিত নয়',
      tierBaseAmount: undefined as number | undefined,
      extraCount: undefined as number | undefined,
      extraPerSubjectFee: undefined as number | undefined,
      extraTotal: undefined as number | undefined,
    };
  }

  if (mode === 'paired_slab') {
    const tier1_2 =
      typeof pairedSlabTiers?.tier1_2 === 'number' &&
      Number.isFinite(pairedSlabTiers.tier1_2) &&
      pairedSlabTiers.tier1_2 >= 0
        ? pairedSlabTiers.tier1_2
        : DEFAULT_PAIRED_SLAB_TIERS.tier1_2;
    const tier3_4 =
      typeof pairedSlabTiers?.tier3_4 === 'number' &&
      Number.isFinite(pairedSlabTiers.tier3_4) &&
      pairedSlabTiers.tier3_4 >= 0
        ? pairedSlabTiers.tier3_4
        : DEFAULT_PAIRED_SLAB_TIERS.tier3_4;
    const tier5_6 =
      typeof pairedSlabTiers?.tier5_6 === 'number' &&
      Number.isFinite(pairedSlabTiers.tier5_6) &&
      pairedSlabTiers.tier5_6 >= 0
        ? pairedSlabTiers.tier5_6
        : DEFAULT_PAIRED_SLAB_TIERS.tier5_6;
    const extraPerSubjectFee =
      typeof extraAbove6Fee === 'number' &&
      Number.isFinite(extraAbove6Fee) &&
      extraAbove6Fee >= 0
        ? extraAbove6Fee
        : DEFAULT_EXTRA_SUBJECT_ABOVE_6_FEE;

    let subtotal = 0;
    let ruleLabel = '';
    let tierBaseAmount = 0;
    let extraCount = 0;
    let extraTotal = 0;

    if (selectedCount <= 2) {
      subtotal = tier1_2;
      tierBaseAmount = tier1_2;
      ruleLabel = `1–2 ${itemWord} Slab (₹${tier1_2})`;
    } else if (selectedCount <= 4) {
      subtotal = tier3_4;
      tierBaseAmount = tier3_4;
      ruleLabel = `3–4 ${itemWord} Slab (₹${tier3_4})`;
    } else if (selectedCount <= 6) {
      subtotal = tier5_6;
      tierBaseAmount = tier5_6;
      ruleLabel = `5–6 ${itemWord} Slab (₹${tier5_6})`;
    } else {
      extraCount = selectedCount - 6;
      extraTotal = extraCount * extraPerSubjectFee;
      tierBaseAmount = tier5_6;
      subtotal = tier5_6 + extraTotal;
      ruleLabel = `6 ${itemWord} (₹${tier5_6}) + ${extraCount} Extra × ₹${extraPerSubjectFee} = ₹${subtotal}`;
    }

    return {
      selectedCount,
      items,
      subtotal,
      allSelected,
      ruleLabel,
      tierBaseAmount,
      extraCount,
      extraPerSubjectFee,
      extraTotal,
    };
  }

  const sumOfSelected = items.reduce((sum, item) => sum + item.fee, 0);

  if (mode === 'per_subject') {
    return {
      selectedCount,
      items,
      subtotal: sumOfSelected,
      allSelected,
      ruleLabel: allSelected
        ? `All ${selectedCount} ${itemWord} total (₹${sumOfSelected})`
        : `${selectedCount} ${itemWord} × individual fee (₹${sumOfSelected})`,
      tierBaseAmount: undefined,
      extraCount: undefined,
      extraPerSubjectFee: undefined,
      extraTotal: undefined,
    };
  }

  // count_tier mode
  const tiers = countTiers || DEFAULT_SUBJECT_COUNT_TIERS;
  let subtotal: number;
  let ruleLabel: string;

  if (allSelected) {
    if (allSubjectsUseSum) {
      subtotal = sumOfSelected;
      ruleLabel = `All ${selectedCount} ${itemWord} (Per-Item Sum)`;
    } else if (
      typeof tiers.all === 'number' &&
      Number.isFinite(tiers.all) &&
      tiers.all >= 0
    ) {
      subtotal = tiers.all;
      ruleLabel = `All ${selectedCount} ${itemWord} package`;
    } else if (
      typeof tiers[String(selectedCount)] === 'number' &&
      Number.isFinite(tiers[String(selectedCount)])
    ) {
      subtotal = tiers[String(selectedCount)];
      ruleLabel = `${selectedCount} ${itemWord} rate`;
    } else {
      subtotal = sumOfSelected;
      ruleLabel = `All ${selectedCount} ${itemWord} sum`;
    }
  } else {
    const exactTier = tiers[String(selectedCount)];
    if (typeof exactTier === 'number' && Number.isFinite(exactTier) && exactTier >= 0) {
      subtotal = exactTier;
      ruleLabel = `${selectedCount} ${itemWord} slab`;
    } else {
      subtotal = sumOfSelected;
      ruleLabel = `${selectedCount} ${itemWord} sum`;
    }
  }

  return {
    selectedCount,
    items,
    subtotal,
    allSelected,
    ruleLabel,
    tierBaseAmount: undefined,
    extraCount: undefined,
    extraPerSubjectFee: undefined,
    extraTotal: undefined,
  };
}

export function calculateSubjectFeeBreakdown(
  selectedSubjects: string[],
  event?: EventConfig,
  selectedSpecialSubjects: string[] = [],
  options?: { includeOnlineProcessingFee?: boolean }
): SubjectFeeBreakdown {
  const activeSubjects = getActiveSubjectOptions(event);
  const totalSubjectsCount = activeSubjects.length;
  const mode: 'paired_slab' | 'per_subject' | 'count_tier' =
    event?.subjectPricingMode === 'count_tier'
      ? 'count_tier'
      : event?.subjectPricingMode === 'per_subject'
      ? 'per_subject'
      : 'paired_slab';

  const activeSpecialSubjects = getActiveSpecialSubjectOptions(event);
  const specialTotalSubjectsCount = activeSpecialSubjects.length;
  const specialMode: 'paired_slab' | 'per_subject' | 'count_tier' =
    event?.specialSubjectPricingMode === 'count_tier'
      ? 'count_tier'
      : event?.specialSubjectPricingMode === 'paired_slab'
      ? 'paired_slab'
      : 'per_subject';

  const baseFee = Math.max(
    0,
    Number.isFinite(Number(event?.baseRegistrationFee))
      ? Number(event?.baseRegistrationFee)
      : 0
  );

  const regularCalc = calculateSingleGroupFee({
    selected: selectedSubjects || [],
    totalAvailableCount: totalSubjectsCount,
    mode,
    getIndividualFee: (s) => getSubjectIndividualFee(s, event),
    pairedSlabTiers: event?.pairedSlabTiers,
    extraAbove6Fee: event?.extraSubjectAbove6Fee,
    countTiers: event?.subjectCountTiers,
    allSubjectsUseSum: event?.allSubjectsUseSum,
    itemWord: 'Subjects',
  });

  const specialCalc = calculateSingleGroupFee({
    selected: selectedSpecialSubjects || [],
    totalAvailableCount: specialTotalSubjectsCount,
    mode: specialMode,
    getIndividualFee: (s) => getSpecialSubjectIndividualFee(s, event),
    pairedSlabTiers: event?.specialPairedSlabTiers,
    extraAbove6Fee: event?.specialExtraSubjectAbove6Fee,
    countTiers: event?.specialSubjectCountTiers,
    allSubjectsUseSum: event?.specialAllSubjectsUseSum,
    itemWord: 'Special Bishay',
  });

  const combinedCount = regularCalc.selectedCount + specialCalc.selectedCount;
  const subjectsSubtotal = regularCalc.subtotal + specialCalc.subtotal;
  const processingFeeLabel =
    (event?.onlineProcessingFeeLabel || '').trim() ||
    'Processing & Handling Fee';

  if (combinedCount === 0) {
    return {
      mode,
      selectedCount: 0,
      totalSubjectsCount,
      baseFee,
      processingFee: 0,
      processingFeeLabel,
      items: [],
      subjectsSubtotal: 0,
      regularCount: 0,
      regularSubtotal: 0,
      regularItems: [],
      regularRuleLabel: 'কোনোটি নির্বাচিত নয়',
      specialMode,
      specialCount: 0,
      specialTotalSubjectsCount,
      specialSubtotal: 0,
      specialItems: [],
      specialRuleLabel: 'কোনোটি নির্বাচিত নয়',
      totalAmount: 0,
      allSelected: false,
      ruleLabel: '৯ নং বা ১০ নং থেকে অন্তত ১টি বিষয় নির্বাচন করুন',
    };
  }

  const subtotalBeforeProcessing = baseFee + subjectsSubtotal;
  const shouldApplyProcessingFee =
    Boolean(options?.includeOnlineProcessingFee) &&
    Boolean(event?.onlineProcessingFeeEnabled) &&
    event?.upiEnabled !== false &&
    subtotalBeforeProcessing > 0;
  const processingFeeMode: 'flat' | 'percent' =
    event?.onlineProcessingFeeMode === 'percent' ? 'percent' : 'flat';
  const rawProcessingValue = Math.max(
    0,
    Number.isFinite(Number(event?.onlineProcessingFeeValue))
      ? Number(event?.onlineProcessingFeeValue)
      : 0
  );
  const processingFee = shouldApplyProcessingFee
    ? processingFeeMode === 'percent'
      ? Math.round((subtotalBeforeProcessing * rawProcessingValue) / 100)
      : Math.round(rawProcessingValue)
    : 0;

  const totalAmount = subtotalBeforeProcessing + processingFee;
  const combinedItems = [...regularCalc.items, ...specialCalc.items];

  const ruleParts: string[] = [];
  if (regularCalc.selectedCount > 0) {
    ruleParts.push(`#9: ${regularCalc.ruleLabel}`);
  }
  if (specialCalc.selectedCount > 0) {
    ruleParts.push(`#10: ${specialCalc.ruleLabel}`);
  }

  return {
    mode,
    selectedCount: combinedCount,
    totalSubjectsCount,
    baseFee,
    processingFee,
    processingFeeLabel,
    items: combinedItems,
    subjectsSubtotal,
    regularCount: regularCalc.selectedCount,
    regularSubtotal: regularCalc.subtotal,
    regularItems: regularCalc.items,
    regularRuleLabel: regularCalc.ruleLabel,
    specialMode,
    specialCount: specialCalc.selectedCount,
    specialTotalSubjectsCount,
    specialSubtotal: specialCalc.subtotal,
    specialItems: specialCalc.items,
    specialRuleLabel: specialCalc.ruleLabel,
    totalAmount,
    allSelected: regularCalc.allSelected,
    ruleLabel: ruleParts.join(' + '),
    tierBaseAmount: regularCalc.tierBaseAmount,
    extraCount: regularCalc.extraCount,
    extraPerSubjectFee: regularCalc.extraPerSubjectFee,
    extraTotal: regularCalc.extraTotal,
  };
}

export function getParticipantFeeAmount(
  p: ParticipantRecord,
  event: EventConfig
): number {
  const raw =
    p.paymentMethod === 'Cash'
      ? p.cashAmount || p.paidAmount || ''
      : p.paidAmount || p.cashAmount || '';
  const cleaned = String(raw).replace(/[^0-9.]/g, '').trim();
  const parsed = cleaned ? Number(cleaned) : 0;
  if (Number.isFinite(parsed) && parsed > 0) {
    return Math.round(parsed);
  }
  const hasAnySubjects =
    (p.subjects && p.subjects.length > 0) ||
    (p.specialSubjects && p.specialSubjects.length > 0);
  if (hasAnySubjects) {
    return calculateSubjectFeeBreakdown(
      p.subjects || [],
      event,
      p.specialSubjects || [],
      { includeOnlineProcessingFee: p.paymentMethod === 'Online' }
    ).totalAmount;
  }
  const fallback = Number(
    p.paymentMethod === 'Cash'
      ? event.defaultCashAmount || event.registrationFee || 0
      : event.registrationFee || 0
  );
  return Number.isFinite(fallback) && fallback > 0 ? Math.round(fallback) : 0;
}

export function getCollectorLedgerIdentity(
  p: ParticipantRecord,
  event: EventConfig
): { key: string; label: string } {
  const label = formatSubmittedByLabel(p, event);
  const collected = (p.collectedBy || '').trim().toLowerCase();
  if (collected) {
    return { key: `staff:${collected}`, label };
  }
  if (p.registeredByRole === 'admin') {
    const adminId = (event.organizerUsername || 'admin').trim().toLowerCase();
    return { key: `admin:${adminId}`, label };
  }
  if (p.registeredByRole && p.registeredByRole !== 'participant') {
    return { key: `role:${String(p.registeredByRole).toLowerCase()}`, label };
  }
  return { key: 'participant', label };
}

export function getEventAccountBalanceSummary(event: EventConfig): {
  confirmedOnline: number;
  confirmedCash: number;
  otherIncome: number;
  expenses: number;
  bankBalance: number;
  cashInHandBalance: number;
  netBalance: number;
} {
  const confirmedOnline = (event.onlineSettlements || []).reduce(
    (sum, s) => sum + (Number(s.amount) || 0),
    0
  );
  const confirmedCash = (event.cashHandovers || []).reduce(
    (sum, h) => sum + (Number(h.amount) || 0),
    0
  );
  let otherIncomeCash = 0;
  let otherIncomeOnline = 0;
  let expenseCash = 0;
  let expenseOnline = 0;

  for (const e of event.accountLedgerEntries || []) {
    const amt = Number(e.amount) || 0;
    if (e.kind === 'income') {
      if (e.mode === 'Cash') otherIncomeCash += amt;
      else otherIncomeOnline += amt;
    } else {
      if (e.mode === 'Cash') expenseCash += amt;
      else expenseOnline += amt;
    }
  }

  const bankBalance = confirmedOnline + otherIncomeOnline - expenseOnline;
  const cashInHandBalance = confirmedCash + otherIncomeCash - expenseCash;
  return {
    confirmedOnline,
    confirmedCash,
    otherIncome: otherIncomeCash + otherIncomeOnline,
    expenses: expenseCash + expenseOnline,
    bankBalance,
    cashInHandBalance,
    netBalance: bankBalance + cashInHandBalance,
  };
}

export interface PermissionSubcategoryDef {
  id: CategoryAccessKey;
  label: string;
  description: string;
}

export interface PermissionCategoryDef {
  id: CategoryAccessKey;
  label: string;
  description: string;
  subcategories?: PermissionSubcategoryDef[];
}

export const ADMIN_CATEGORY_PERMISSION_TREE: PermissionCategoryDef[] = [
  {
    id: 'reports',
    label: 'Dashboard · Reports & Analytics',
    description: 'View KPIs, division/subject/collector reports & export Excel',
  },
  {
    id: 'registration',
    label: 'Dashboard · Registration',
    description: 'Participant forms, scrutiny stages, and proof inspection',
    subcategories: [
      {
        id: 'registration_processing',
        label: 'Processing Tab',
        description: 'View or verify/edit Processing stage forms',
      },
      {
        id: 'registration_verified',
        label: 'Verified Tab',
        description: 'View or edit Verified participant forms',
      },
      {
        id: 'registration_correction',
        label: 'Correction / Hold Tab',
        description: 'View or resolve On Hold / Correction forms',
      },
      {
        id: 'registration_rejected',
        label: 'Rejected Tab',
        description: 'View or restore Rejected forms',
      },
      {
        id: 'registration_all',
        label: 'All Forms & Excel',
        description: 'View all forms (Edit enables Excel download)',
      },
    ],
  },
  {
    id: 'pending_payments',
    label: 'Dashboard · Payment Verification',
    description:
      'Online settlement confirmation, Cash ledger handovers, Event Account Balance & expenses',
  },
  {
    id: 'stage_announcer',
    label: 'Stage & Announcer Desk',
    description:
      'Control each sub-section individually: Live Stage, Event Planner, Lineup & Judges Monitor (Results stay confidential to Admin)',
    subcategories: [
      {
        id: 'stage_live_broadcast',
        label: 'Live Stage & Broadcast (incl. Retake)',
        description:
          'Announce next performer live, clear stage & grant live Retake to Judges',
      },
      {
        id: 'stage_plan_event',
        label: 'Plan Event by Subject & Class',
        description:
          'Set event date, time, stage & schedule registered participants into queue',
      },
      {
        id: 'stage_planned_lineup',
        label: 'Planned Performance Lineup',
        description:
          'View, reschedule date/time, reorder, skip or remove planned contestants',
      },
      {
        id: 'stage_judges_panel',
        label: 'Judges Panel Setup & Live Status',
        description:
          'View live Active/Offline judges monitor (Admin edits seats & max points)',
      },
    ],
  },
  {
    id: 'judge_panel',
    label: 'Judge Scoring Screen',
    description:
      'Submit live Judge scores (Max 100 pts, Direct or 1–5 Categories); Admin only edits/reopens locked scores',
  },
  {
    id: 'register_participant',
    label: 'Register Participant (Cash)',
    description: 'Desk cash registration form (Cash Payment + Admin amount)',
  },
  {
    id: 'kill_switch',
    label: 'Registration Kill Switch',
    description: 'View or toggle public registration Open / Closed',
  },
  {
    id: 'team_roles',
    label: 'Team Usernames & Role Permissions',
    description: 'View or manage team user accounts and access levels',
  },
  {
    id: 'schedule',
    label: 'Event Date, Time & Schedule',
    description: 'View or update event date, timing, venue & schedule slots',
  },
  {
    id: 'payment_mode',
    label: 'Payment Mode & Form Status',
    description: 'Online payment setup, Cash preset amount, and Form Status labels',
    subcategories: [
      {
        id: 'payment_online',
        label: '01. Online Payment Mode',
        description: 'QR, Payment Gateway, UPI ID & Registration Fee',
      },
      {
        id: 'payment_cash_preset',
        label: '02. Cash Collection Preset',
        description: 'Cash Mode toggle, Preset Cash Amount & Staff Edit lock',
      },
      {
        id: 'payment_form_status',
        label: '03. Form Status Settings',
        description: 'Status heading, default submit/confirm statuses & presets',
      },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    description: 'Switch & Background, Live & WhatsApp, Scan QR & Participants',
    subcategories: [
      {
        id: 'settings_switch_bg',
        label: 'Switch & Background',
        description: 'Poster image, backdrop color & front page text color/size',
      },
      {
        id: 'settings_live_whatsapp',
        label: 'Live & WhatsApp',
        description: 'Event details, WhatsApp Community link & Facebook Live link',
      },
      {
        id: 'settings_scan_qr',
        label: 'Scan Link QR',
        description: 'Download registration Scan QR & copy public event link',
      },
      {
        id: 'settings_participants',
        label: 'Participants Registry',
        description: 'Search participants, inspect status & forms',
      },
    ],
  },
];

export const ROLE_PERMISSION_OPTIONS: {
  id: RolePermission;
  label: string;
  description: string;
}[] = [
  {
    id: 'form_scrutiny',
    label: 'Registration Scrutiny & Correction',
    description:
      'Edit/correct submitted forms, inspect payment proofs, and mark Processing, Verified, Correction, or Rejected',
  },
  {
    id: 'register_participant',
    label: 'Register Participant (Cash)',
    description: 'Register participants with Cash payment & Unique Reg. No.',
  },
  {
    id: 'view_forms',
    label: 'View Registration Forms',
    description: 'Search and view full read-only participant registration forms',
  },
  {
    id: 'registration_kill_switch',
    label: 'Registration Kill Switch',
    description: 'Turn public home registration Open or Closed',
  },
  {
    id: 'program_schedule',
    label: 'Event Date, Time & Schedule',
    description: 'Update event date, program time, venue & participant schedule',
  },
  {
    id: 'event_settings',
    label: 'Live, WhatsApp & Scan QR',
    description: 'Update Live link, WhatsApp Community link, and download Scan QR',
  },
];

export const ROLE_CATEGORY_PRESETS: Record<StaffRolePreset, CategoryAccessMap> = {
  front_office: {
    reports: 'none',
    registration: 'view',
    registration_processing: 'view',
    registration_verified: 'view',
    registration_correction: 'view',
    registration_rejected: 'view',
    registration_all: 'view',
    pending_payments: 'none',
    stage_announcer: 'none',
    stage_live_broadcast: 'none',
    stage_plan_event: 'none',
    stage_planned_lineup: 'none',
    stage_judges_panel: 'none',
    stage_results: 'none',
    judge_panel: 'none',
    register_participant: 'edit',
    kill_switch: 'none',
    team_roles: 'none',
    schedule: 'view',
    payment_mode: 'none',
    payment_online: 'none',
    payment_cash_preset: 'none',
    payment_form_status: 'none',
    settings: 'none',
    settings_switch_bg: 'none',
    settings_live_whatsapp: 'none',
    settings_scan_qr: 'none',
    settings_participants: 'none',
  },
  view_only: {
    reports: 'view',
    registration: 'view',
    registration_processing: 'view',
    registration_verified: 'view',
    registration_correction: 'view',
    registration_rejected: 'view',
    registration_all: 'view',
    pending_payments: 'view',
    stage_announcer: 'view',
    stage_live_broadcast: 'view',
    stage_plan_event: 'view',
    stage_planned_lineup: 'view',
    stage_judges_panel: 'view',
    stage_results: 'none',
    judge_panel: 'view',
    register_participant: 'none',
    kill_switch: 'none',
    team_roles: 'none',
    schedule: 'view',
    payment_mode: 'none',
    payment_online: 'none',
    payment_cash_preset: 'none',
    payment_form_status: 'none',
    settings: 'view',
    settings_switch_bg: 'none',
    settings_live_whatsapp: 'none',
    settings_scan_qr: 'view',
    settings_participants: 'view',
  },
  event_manager: {
    reports: 'edit',
    registration: 'edit',
    registration_processing: 'edit',
    registration_verified: 'edit',
    registration_correction: 'edit',
    registration_rejected: 'edit',
    registration_all: 'edit',
    pending_payments: 'edit',
    stage_announcer: 'edit',
    stage_live_broadcast: 'edit',
    stage_plan_event: 'edit',
    stage_planned_lineup: 'edit',
    stage_judges_panel: 'view',
    stage_results: 'none',
    judge_panel: 'view',
    register_participant: 'edit',
    kill_switch: 'edit',
    team_roles: 'none',
    schedule: 'edit',
    payment_mode: 'view',
    payment_online: 'view',
    payment_cash_preset: 'edit',
    payment_form_status: 'view',
    settings: 'edit',
    settings_switch_bg: 'view',
    settings_live_whatsapp: 'edit',
    settings_scan_qr: 'edit',
    settings_participants: 'edit',
  },
  announcer: {
    reports: 'none',
    registration: 'view',
    registration_processing: 'none',
    registration_verified: 'view',
    registration_correction: 'none',
    registration_rejected: 'none',
    registration_all: 'view',
    pending_payments: 'none',
    stage_announcer: 'edit',
    stage_live_broadcast: 'edit',
    stage_plan_event: 'edit',
    stage_planned_lineup: 'edit',
    stage_judges_panel: 'view',
    stage_results: 'none',
    judge_panel: 'none',
    register_participant: 'none',
    kill_switch: 'none',
    team_roles: 'none',
    schedule: 'view',
    payment_mode: 'none',
    payment_online: 'none',
    payment_cash_preset: 'none',
    payment_form_status: 'none',
    settings: 'none',
    settings_switch_bg: 'none',
    settings_live_whatsapp: 'none',
    settings_scan_qr: 'none',
    settings_participants: 'none',
  },
  judge: {
    reports: 'none',
    registration: 'none',
    registration_processing: 'none',
    registration_verified: 'none',
    registration_correction: 'none',
    registration_rejected: 'none',
    registration_all: 'none',
    pending_payments: 'none',
    stage_announcer: 'none',
    stage_live_broadcast: 'none',
    stage_plan_event: 'none',
    stage_planned_lineup: 'none',
    stage_judges_panel: 'none',
    stage_results: 'none',
    judge_panel: 'edit',
    register_participant: 'none',
    kill_switch: 'none',
    team_roles: 'none',
    schedule: 'none',
    payment_mode: 'none',
    payment_online: 'none',
    payment_cash_preset: 'none',
    payment_form_status: 'none',
    settings: 'none',
    settings_switch_bg: 'none',
    settings_live_whatsapp: 'none',
    settings_scan_qr: 'none',
    settings_participants: 'none',
  },
  custom: {
    reports: 'none',
    registration: 'view',
    registration_processing: 'view',
    registration_verified: 'view',
    registration_correction: 'none',
    registration_rejected: 'none',
    registration_all: 'view',
    pending_payments: 'none',
    stage_announcer: 'none',
    stage_live_broadcast: 'none',
    stage_plan_event: 'none',
    stage_planned_lineup: 'none',
    stage_judges_panel: 'none',
    stage_results: 'none',
    judge_panel: 'none',
    register_participant: 'none',
    kill_switch: 'none',
    team_roles: 'none',
    schedule: 'none',
    payment_mode: 'none',
    payment_online: 'none',
    payment_cash_preset: 'none',
    payment_form_status: 'none',
    settings: 'none',
    settings_switch_bg: 'none',
    settings_live_whatsapp: 'none',
    settings_scan_qr: 'none',
    settings_participants: 'none',
  },
};

export function getEffectiveAccess(
  accessMap: CategoryAccessMap | undefined,
  key: CategoryAccessKey,
  parentKey?: CategoryAccessKey
): AccessLevel {
  if (!accessMap) return 'none';
  const direct = accessMap[key];
  if (direct === 'none' || direct === 'view' || direct === 'edit') {
    return direct;
  }
  if (parentKey) {
    const parentVal = accessMap[parentKey];
    if (parentVal === 'none' || parentVal === 'view' || parentVal === 'edit') {
      return parentVal;
    }
  }
  return 'none';
}

export function getCategoryHeaderAccess(
  accessMap: CategoryAccessMap | undefined,
  cat: PermissionCategoryDef
): AccessLevel {
  if (!cat.subcategories || cat.subcategories.length === 0) {
    return getEffectiveAccess(accessMap, cat.id);
  }
  const subLevels = cat.subcategories.map((sub) =>
    getEffectiveAccess(accessMap, sub.id, cat.id)
  );
  if (subLevels.some((lvl) => lvl === 'edit')) return 'edit';
  if (subLevels.some((lvl) => lvl === 'view')) return 'view';
  return 'none';
}

export function deriveCategoryAccessFromLegacy(
  perms: RolePermission[],
  role: StaffRolePreset
): CategoryAccessMap {
  const base: CategoryAccessMap = {
    ...(ROLE_CATEGORY_PRESETS[role] || ROLE_CATEGORY_PRESETS.custom),
  };
  const hasScrutiny = perms.includes('form_scrutiny');
  const hasView = perms.includes('view_forms');
  const regLevel: AccessLevel = hasScrutiny
    ? 'edit'
    : hasView
    ? 'view'
    : 'none';
  base.registration = regLevel;
  base.registration_processing = regLevel;
  base.registration_verified = regLevel;
  base.registration_correction = regLevel;
  base.registration_rejected = regLevel;
  base.registration_all = regLevel;

  base.pending_payments = hasScrutiny
    ? 'edit'
    : role === 'view_only' && hasView
    ? 'view'
    : 'none';
  base.register_participant = perms.includes('register_participant')
    ? 'edit'
    : 'none';
  base.kill_switch = perms.includes('registration_kill_switch')
    ? 'edit'
    : 'none';
  base.schedule = perms.includes('program_schedule')
    ? 'edit'
    : hasView
    ? 'view'
    : 'none';

  if (role === 'event_manager' || hasScrutiny) {
    base.payment_mode = 'view';
    base.payment_cash_preset = 'edit';
  }
  if (perms.includes('event_settings')) {
    base.settings = 'edit';
    base.settings_live_whatsapp = 'edit';
    base.settings_scan_qr = 'edit';
  }
  return base;
}

export function deriveLegacyPermissionsFromCategoryAccess(
  accessMap: CategoryAccessMap
): RolePermission[] {
  const out: RolePermission[] = [];
  const regCategory = ADMIN_CATEGORY_PERMISSION_TREE.find(
    (c) => c.id === 'registration'
  );
  const regLevel = regCategory
    ? getCategoryHeaderAccess(accessMap, regCategory)
    : getEffectiveAccess(accessMap, 'registration');
  if (
    regLevel === 'edit' ||
    getEffectiveAccess(accessMap, 'pending_payments') === 'edit'
  ) {
    out.push('form_scrutiny');
  }
  if (getEffectiveAccess(accessMap, 'register_participant') !== 'none') {
    out.push('register_participant');
  }
  if (
    regLevel !== 'none' ||
    getEffectiveAccess(accessMap, 'settings_participants', 'settings') !== 'none'
  ) {
    out.push('view_forms');
  }
  if (getEffectiveAccess(accessMap, 'kill_switch') !== 'none') {
    out.push('registration_kill_switch');
  }
  if (getEffectiveAccess(accessMap, 'schedule') !== 'none') {
    out.push('program_schedule');
  }
  if (
    getEffectiveAccess(accessMap, 'settings_live_whatsapp', 'settings') !==
      'none' ||
    getEffectiveAccess(accessMap, 'settings_scan_qr', 'settings') !== 'none' ||
    getEffectiveAccess(accessMap, 'settings_switch_bg', 'settings') !== 'none'
  ) {
    out.push('event_settings');
  }
  return out;
}

export const ROLE_PRESETS: Record<
  StaffRolePreset,
  { label: string; permissions: RolePermission[] }
> = {
  front_office: {
    label: 'Front Office Team',
    permissions: ['register_participant', 'view_forms'],
  },
  view_only: {
    label: 'View-Only Reviewer',
    permissions: ['view_forms'],
  },
  event_manager: {
    label: 'Event Manager',
    permissions: [
      'form_scrutiny',
      'program_schedule',
      'registration_kill_switch',
      'register_participant',
      'view_forms',
      'event_settings',
    ],
  },
  announcer: {
    label: 'Stage Announcer',
    permissions: ['program_schedule', 'view_forms'],
  },
  judge: {
    label: 'Judge (Scoring)',
    permissions: [],
  },
  custom: {
    label: 'Custom Role',
    permissions: ['view_forms'],
  },
};

export const POSTER_PRESETS = [
  {
    id: 'summit-amber',
    label: 'Monolith Stage',
    landscape: summitLandscapeImg,
    portrait: summitPortraitImg,
  },
  {
    id: 'amphitheater-dusk',
    label: 'Amphitheater Dusk',
    landscape: amphitheaterLandscapeImg,
    portrait: amphitheaterLandscapeImg,
  },
];

export const BACKDROP_COLOR_SWATCHES = [
  { label: 'Deep Crimson', hex: '#4A1228' },
  { label: 'Obsidian', hex: '#09090B' },
  { label: 'Midnight Indigo', hex: '#131C3B' },
  { label: 'Deep Emerald', hex: '#0B2B22' },
  { label: 'Warm Espresso', hex: '#2A1810' },
];

export const DEFAULT_EVENT_CONFIG: EventConfig = {
  id: 'kala-code-2026',
  uniqueRegPrefix: DEFAULT_REG_PREFIX,
  title: 'Kala & Code Summit 2026',
  subtitle:
    'Live music, interactive design showcases, and late-evening creator sessions under one roof.',
  dateLabel: 'November 28, 2026',
  timeLabel: 'Gates Open 09:30 AM',
  venue: 'Pragati Maidan, Hall 4',
  city: 'New Delhi',
  posterPresetId: 'summit-amber',
  posterLandscapeUrl: summitLandscapeImg,
  posterPortraitUrl: summitPortraitImg,
  customPosterUrl: '',
  backdropMode: 'poster',
  backdropColor: '#4A1228',
  backdropScrimOpacity: 30,
  welcomeKicker: 'Welcome to',
  continueAsLabel: 'Continue as',
  participantTabLabel: 'Participant',
  participantHintText: 'Fill in your details to join the event.',
  participantCtaLabel: 'Register now',
  organizerTabLabel: 'Organizer',
  organizerHintText: 'Sign in to manage the event and see entries.',
  organizerCtaLabel: 'Organizer login',
  homeTextStyles: DEFAULT_HOME_TEXT_STYLES,
  liveButtonLabel: 'Live',
  whatsappButtonLabel: 'WhatsApp Community',
  whatsappCommunityUrl: '',
  whatsappNumber: '',
  whatsappTeamName: 'Official WhatsApp Community',
  whatsappHours: '09:00 AM – 10:00 PM IST',
  facebookLiveUrl: '',
  isLiveActive: true,
  registrationOpen: true,
  registrationClosedLabel: 'Registration Closed',
  registrationClosedMessage:
    'Registration timeline has ended. New entries are no longer accepted.',
  upiEnabled: true,
  activeOnlinePaymentMode: 'gateway',
  customPaymentQrUrl: '',
  gatewayName: 'Razorpay',
  gatewayUrl: '',
  razorpayMode: 'test',
  razorpayKeyId: '',
  razorpayTestKeyId: '',
  razorpayLiveKeyId: '',
  razorpayCheckoutName: 'Kala & Code Summit 2026',
  razorpayThemeColor: '#10B981',
  autoConfirmRazorpay: true,
  autoVerifyRazorpay: true,
  subjectOptions: [...SUBJECT_OPTIONS],
  maxSelectableSubjects: 0,
  subjectPricingMode: 'paired_slab',
  pairedSlabTiers: { ...DEFAULT_PAIRED_SLAB_TIERS },
  extraSubjectAbove6Fee: DEFAULT_EXTRA_SUBJECT_ABOVE_6_FEE,
  pricingSchemaVersion: 2,
  subjectFees: { ...DEFAULT_SUBJECT_FEES },
  subjectCountTiers: { ...DEFAULT_SUBJECT_COUNT_TIERS },
  allSubjectsUseSum: true,
  specialSubjectOptions: [...SPECIAL_SUBJECT_OPTIONS],
  maxSelectableSpecialSubjects: 0,
  specialSubjectPricingMode: 'per_subject',
  specialPairedSlabTiers: { ...DEFAULT_PAIRED_SLAB_TIERS },
  specialExtraSubjectAbove6Fee: DEFAULT_EXTRA_SUBJECT_ABOVE_6_FEE,
  specialSubjectFees: { ...DEFAULT_SPECIAL_SUBJECT_FEES },
  specialSubjectCountTiers: { ...DEFAULT_SUBJECT_COUNT_TIERS },
  specialAllSubjectsUseSum: true,
  baseRegistrationFee: 0,
  onlineProcessingFeeEnabled: false,
  onlineProcessingFeeMode: 'flat',
  onlineProcessingFeeValue: 0,
  onlineProcessingFeeLabel: 'Processing & Handling Fee',
  cashUseCalculatedFee: true,
  uiTexts: {},
  upiLabel: 'UPI App Redirect & Verify',
  upiDescription: 'Redirect to your UPI app with a unique code for verification',
  registrationFee: '100',
  upiId: '',
  upiPayeeName: '',
  requireUtr: false,
  paymentInstructions: '',
  cashEnabled: true,
  defaultCashAmount: '100',
  allowCustomCashAmount: false,
  formStatusLabel: 'Form Status',
  formStatusPresets: [
    'Processing',
    'Verified',
    'Approved',
    'Correction Needed',
    'Rejected',
  ],
  defaultSubmittedFormStatus: 'Processing',
  defaultConfirmedFormStatus: 'Verified',
  organizerUsername: 'admin',
  organizerDeskName: 'Admin Control Desk',
  teamUsers: [
    {
      id: 'staff-frontoffice-1',
      username: 'frontoffice',
      fullName: 'Front Office Desk',
      role: 'front_office',
      roleLabel: 'Front Office Team',
      permissions: ['register_participant', 'view_forms'],
      categoryAccess: ROLE_CATEGORY_PRESETS.front_office,
      active: true,
      createdAt: 1730000000000,
    },
  ],
  schedule: [
    {
      id: 'slot-1',
      time: '09:30 AM',
      title: 'Registration Desk & Badge Pickup',
      stage: 'North Atrium',
      speaker: 'Welcome Desk',
    },
    {
      id: 'slot-2',
      time: '11:00 AM',
      title: 'Architecture of Live Experiences',
      stage: 'Main Monolith Stage',
      speaker: 'Aarav Mehta & Riya Kapoor',
    },
    {
      id: 'slot-3',
      time: '03:00 PM',
      title: 'Interactive Sound & Spatial Visuals Lab',
      stage: 'Studio Pavilion B',
      speaker: 'Kabir Malhotra',
    },
    {
      id: 'slot-4',
      time: '07:00 PM',
      title: 'Closing Amphitheater Live Set',
      stage: 'Main Monolith Stage',
      speaker: 'Noor Ensemble',
    },
  ],
  cashHandovers: [],
  onlineSettlements: [],
  accountLedgerEntries: [],
};

export const INITIAL_PARTICIPANTS: ParticipantRecord[] = [
  {
    id: 'part-1',
    serialNo: 1,
    passCode: 'SU27-4812',
    fullName: 'ANANYA SHARMA',
    nameBengali: 'অনন্যা শর্মা',
    nameEnglish: 'ANANYA SHARMA',
    fatherName: 'সুব্রত শর্মা',
    dob: '14/05/2016',
    studentClass: 'Class IV',
    schoolName: 'উদয়পুর বিদ্যাপীঠ',
    address: 'রামেশ্বরী পাড়া, উদয়পুর',
    phone: '9876501234',
    email: 'ananya.sharma@example.com',
    division: 'ক বিভাগ',
    subjects: ['সঙ্গীত প্রতিযোগিতা', 'আবৃত্তি প্রতিযোগিতা'],
    applicantSignature: 'ANANYA SHARMA',
    tier: 'VIP Lounge',
    paymentMethod: 'Online',
    registeredByRole: 'participant',
    formStatus: 'Approved',
    registeredAt: Date.now() - 86400000 * 2,
  },
  {
    id: 'part-2',
    serialNo: 2,
    passCode: 'SU27-7390',
    fullName: 'ROHAN VERMA',
    nameBengali: 'রোহন বর্মা',
    nameEnglish: 'ROHAN VERMA',
    fatherName: 'রাজেশ বর্মা',
    dob: '08/11/2018',
    studentClass: 'Class II',
    schoolName: 'উদয়পুর শিশু নিকেতন',
    address: 'নতুন নগর, উদয়পুর',
    phone: '9811223344',
    email: 'rohan.verma@example.com',
    division: 'শিশু বিভাগ',
    subjects: ['বসে আঁকো প্রতিযোগিতা', 'যোগাসন প্রতিযোগিতা'],
    applicantSignature: 'Rajesh Verma',
    tier: 'General Entry',
    paymentMethod: 'Cash',
    cashAmount: '500',
    collectedBy: 'frontoffice',
    registeredByRole: 'front_office',
    formStatus: 'Approved',
    registeredAt: Date.now() - 86400000,
  },
  {
    id: 'part-3',
    serialNo: 3,
    passCode: 'SU27-2941',
    fullName: 'MEERA NAIR',
    nameBengali: 'মীরা নায়ার',
    nameEnglish: 'MEERA NAIR',
    fatherName: 'অরবিন্দ নায়ার',
    dob: '22/03/2013',
    studentClass: 'Class VII',
    schoolName: 'গভর্নমেন্ট গার্লস স্কুল, উদয়পুর',
    address: 'সেন্ট্রাল রোড, উদয়পুর',
    phone: '9900112233',
    email: 'meera.nair@example.com',
    division: 'গ বিভাগ',
    subjects: [
      'নৃত্য প্রতিযোগিতা',
      'সঙ্গীত প্রতিযোগিতা',
      'রূপ ও সংলাপ প্রতিযোগিতা',
    ],
    applicantSignature: 'MEERA NAIR',
    tier: 'Workshop Access',
    paymentMethod: 'Online',
    registeredByRole: 'participant',
    formStatus: 'Approved',
    registeredAt: Date.now() - 43200000,
  },
];

const REG_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

function randomAlphanumericString(length: number): string {
  const len = Math.max(4, length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const out: string[] = [];
    const bytes = new Uint8Array(len * 2);
    while (out.length < len) {
      crypto.getRandomValues(bytes);
      for (let i = 0; i < bytes.length && out.length < len; i++) {
        // Rejection sampling to avoid modulo bias (256 - (256 % 31) = 248)
        if (bytes[i] < 248) {
          out.push(REG_CODE_ALPHABET[bytes[i] % REG_CODE_ALPHABET.length]);
        }
      }
    }
    return out.join('');
  }
  let res = '';
  for (let i = 0; i < len; i++) {
    res += REG_CODE_ALPHABET[Math.floor(Math.random() * REG_CODE_ALPHABET.length)];
  }
  return res;
}

/**
 * Generates a high-entropy random unique registration code (e.g. SU27-7K9M2PX)
 * using 31^7 (~27.5 billion) combinations + active duplicate checking so
 * even 10,000+ registrations will never repeat.
 */
export function generateRandomUniquePassCode(
  prefixRaw?: string,
  existingCodes?: Iterable<string>
): string {
  const safePrefix = sanitizeRegPrefix(prefixRaw);
  const used = new Set<string>();
  if (existingCodes) {
    for (const c of existingCodes) {
      if (typeof c === 'string' && c.trim()) {
        used.add(c.trim().toUpperCase());
      }
    }
  }
  for (let attempt = 0; attempt < 120; attempt++) {
    const candidate = `${safePrefix}-${randomAlphanumericString(7)}`;
    if (!used.has(candidate.toUpperCase())) {
      return candidate;
    }
  }
  return `${safePrefix}-${randomAlphanumericString(9)}`;
}

/**
 * Keeps `${prefix}-` (e.g. SU27-) auto-set in Find Pass & Reg No lookup boxes,
 * deduplicates accidental double prefixes when pasting full codes, and still
 * lets users paste PAY-... lookup codes cleanly.
 */
export function normalizeRegLookupInput(
  rawValue: string,
  prefixRaw?: string
): string {
  const safePrefix = sanitizeRegPrefix(prefixRaw);
  const fullPrefix = `${safePrefix}-`;
  const upper = rawValue.toUpperCase().replace(/\s+/g, '');

  if (!upper) {
    return fullPrefix;
  }

  // Allow typing or pasting PAY-... payment codes without forcing prefix
  if (upper.startsWith('PAY')) {
    return upper;
  }

  // Collapse duplicated prefix e.g. SU27-SU27-7K9M2PX -> SU27-7K9M2PX
  const doubled = `${fullPrefix}${fullPrefix}`;
  let cleaned = upper;
  while (cleaned.startsWith(doubled)) {
    cleaned = cleaned.slice(fullPrefix.length);
  }

  if (cleaned.startsWith(fullPrefix)) {
    return cleaned;
  }

  // If user pasted SU277K9M2PX (missing hyphen), restore hyphen after prefix
  if (cleaned.startsWith(safePrefix) && cleaned.length > safePrefix.length) {
    const rest = cleaned.slice(safePrefix.length).replace(/^-+/, '');
    return `${fullPrefix}${rest}`;
  }

  // If user backspaced into the prefix itself (e.g. "SU27" or "SU2"), keep "SU27-" locked in
  if (cleaned === safePrefix || safePrefix.startsWith(cleaned)) {
    return fullPrefix;
  }

  // If user selected all and typed only the suffix characters directly, prepend SU27-
  return `${fullPrefix}${cleaned.replace(/^-+/, '')}`;
}

