import React, { useMemo, useState } from 'react';
import {
  Award,
  Banknote,
  BarChart3,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  CreditCard,
  Edit3,
  FileSpreadsheet,
  Filter,
  Landmark,
  Layers,
  Lock,
  PieChart,
  RotateCcw,
  Search,
  TrendingDown,
  TrendingUp,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import {
  DIVISION_OPTIONS,
  formatSubmittedByLabel,
  getActiveSpecialSubjectOptions,
  getActiveSubjectOptions,
  getCollectorLedgerIdentity,
  getParticipantFeeAmount,
  sanitizeRegPrefix,
} from '../data/eventDefaults';
import { EventConfig, ParticipantRecord, StageState } from '../types/event';
import {
  exportMasterReportWorkbook,
  exportParticipantsToExcel,
  exportStageResultsWorkbook,
} from '../utils/exportParticipantsExcel';
import { computeStagePrizeAnalytics } from '../utils/stageResultsHelper';
import { getScrutinyBucket, ScrutinyTab } from './RegistrationScrutinyPanel';

type ReportTabId =
  | 'overview'
  | 'divisions'
  | 'subjects'
  | 'collectors'
  | 'stage_prizes'
  | 'filter_export';

type DatePreset = 'all' | 'today' | 'yesterday' | '7d' | 'custom';

interface ReportsPanelProps {
  event: EventConfig;
  participants: ParticipantRecord[];
  stageState?: StageState;
  isAdmin?: boolean;
  readOnly?: boolean;
  allowExcelExport?: boolean;
  onNavigateToBucket?: (bucket: ScrutinyTab) => void;
  onOpenParticipant?: (passCode: string) => void;
  onOpenStageResults?: () => void;
  onOpenStagePlan?: () => void;
  onTogglePrizeGiven?: (
    lineupItemId: string,
    prizeTitle: string,
    nextGiven: boolean
  ) => Promise<void> | void;
  prizeActionBusyId?: string | null;
}

interface DivisionSummaryRow {
  division: string;
  activeCount: number;
  verifiedCount: number;
  processingCount: number;
  correctionCount: number;
  rejectedCount: number;
  verifiedInr: number;
  processingInr: number;
  totalActiveInr: number;
  records: ParticipantRecord[];
}

interface SubjectSummaryRow {
  section: 'Regular (#9)' | 'Special (#10)';
  subject: string;
  activeCount: number;
  verifiedCount: number;
  processingOrHoldCount: number;
  records: ParticipantRecord[];
}

interface CollectorSummaryRow {
  key: string;
  ledgerKey: string;
  label: string;
  totalCount: number;
  activeCount: number;
  verifiedCount: number;
  processingCount: number;
  rejectedCount: number;
  cashInr: number;
  cashHandedOverInr: number;
  cashRemainingInr: number;
  onlineInr: number;
  totalActiveInr: number;
  records: ParticipantRecord[];
}

function formatInr(amount: number): string {
  const abs = Math.round(Math.abs(amount));
  const prefix = amount < 0 ? '-₹' : '₹';
  return `${prefix}${abs.toLocaleString('en-IN')}`;
}

function toLocalDateInputValue(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getDateRangeBounds(
  preset: DatePreset,
  customFrom: string,
  customTo: string
): { startMs: number | null; endMs: number | null; label: string } {
  if (preset === 'all') {
    return { startMs: null, endMs: null, label: 'All Dates' };
  }
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    0,
    0,
    0,
    0
  ).getTime();
  const endOfToday = startOfToday + 86400000 - 1;

  if (preset === 'today') {
    return { startMs: startOfToday, endMs: endOfToday, label: 'Today' };
  }
  if (preset === 'yesterday') {
    return {
      startMs: startOfToday - 86400000,
      endMs: startOfToday - 1,
      label: 'Yesterday',
    };
  }
  if (preset === '7d') {
    return {
      startMs: startOfToday - 6 * 86400000,
      endMs: endOfToday,
      label: 'Last 7 Days',
    };
  }

  let startMs: number | null = null;
  let endMs: number | null = null;
  if (customFrom) {
    const [y, m, d] = customFrom.split('-').map(Number);
    if (y && m && d) {
      startMs = new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
    }
  }
  if (customTo) {
    const [y, m, d] = customTo.split('-').map(Number);
    if (y && m && d) {
      endMs = new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
    }
  }
  const label =
    customFrom || customTo
      ? `${customFrom || 'Start'} → ${customTo || 'Today'}`
      : 'Custom Range';
  return { startMs, endMs, label };
}

function isTimestampInRange(
  ts: number | undefined,
  startMs: number | null,
  endMs: number | null
): boolean {
  if (!ts) return startMs === null && endMs === null;
  if (startMs !== null && ts < startMs) return false;
  if (endMs !== null && ts > endMs) return false;
  return true;
}

function isRazorpayVerifiedChannel(p: ParticipantRecord): boolean {
  if (p.paymentMethod === 'Cash') return false;
  if (p.razorpaySignatureVerified || p.razorpayPaymentId) return true;
  return (p.paymentChannel || '').toLowerCase().includes('razorpay');
}

const REPORT_TABS: {
  id: ReportTabId;
  label: string;
  icon: React.ReactNode;
}[] = [
  {
    id: 'overview',
    label: 'Visual Overview',
    icon: <PieChart className="h-3.5 w-3.5" />,
  },
  {
    id: 'divisions',
    label: 'Division & Class',
    icon: <Layers className="h-3.5 w-3.5" />,
  },
  {
    id: 'subjects',
    label: 'Subjects (#9 & #10)',
    icon: <Award className="h-3.5 w-3.5" />,
  },
  {
    id: 'collectors',
    label: 'Desk & Collector',
    icon: <Building2 className="h-3.5 w-3.5" />,
  },
  {
    id: 'filter_export',
    label: 'Filter & Export',
    icon: <Filter className="h-3.5 w-3.5" />,
  },
];

export const ReportsPanel: React.FC<ReportsPanelProps> = ({
  event,
  participants,
  stageState,
  isAdmin = false,
  readOnly = false,
  allowExcelExport = true,
  onNavigateToBucket,
  onOpenParticipant,
  onOpenStageResults,
  onOpenStagePlan,
  onTogglePrizeGiven,
  prizeActionBusyId = null,
}) => {
  const [activeTab, setActiveTab] = useState<ReportTabId>('overview');

  const stagePrizeAnalytics = useMemo(
    () => (isAdmin && stageState ? computeStagePrizeAnalytics(stageState) : null),
    [isAdmin, stageState]
  );

  const visibleReportTabs = useMemo(() => {
    if (!isAdmin || !stageState) return REPORT_TABS;
    const base = [...REPORT_TABS];
    const insertAt = base.length - 1;
    base.splice(insertAt, 0, {
      id: 'stage_prizes',
      label: 'Stage & Top 5 Prizes',
      icon: <Trophy className="h-3.5 w-3.5 text-[#FFD60A]" />,
    });
    return base;
  }, [isAdmin, stageState]);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [expandedSubjectKey, setExpandedSubjectKey] = useState<string | null>(
    null
  );
  const [trendChartMetric, setTrendChartMetric] = useState<'forms' | 'revenue'>(
    'forms'
  );
  const [activeTrendDayKey, setActiveTrendDayKey] = useState<string | null>(
    null
  );
  const [subjectSectionFilter, setSubjectSectionFilter] = useState<
    'all' | 'Regular (#9)' | 'Special (#10)'
  >('all');

  // Global Date Filter for all reports
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customFrom, setCustomFrom] = useState(() =>
    toLocalDateInputValue(Date.now())
  );
  const [customTo, setCustomTo] = useState(() =>
    toLocalDateInputValue(Date.now())
  );

  // Filter & Export tab state
  const [filterSearch, setFilterSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<
    'active_all' | 'all' | 'verified' | 'processing' | 'correction' | 'rejected'
  >('active_all');
  const [filterPayment, setFilterPayment] = useState<
    'all' | 'Cash' | 'Online' | 'razorpay' | 'upi_qr'
  >('all');
  const [filterDivision, setFilterDivision] = useState('all');
  const [filterSubject, setFilterSubject] = useState('all');
  const [filterCollector, setFilterCollector] = useState('all');

  const dateBounds = useMemo(
    () => getDateRangeBounds(datePreset, customFrom, customTo),
    [datePreset, customFrom, customTo]
  );

  const dateFilteredParticipants = useMemo(
    () =>
      participants.filter((p) =>
        isTimestampInRange(p.registeredAt, dateBounds.startMs, dateBounds.endMs)
      ),
    [participants, dateBounds.startMs, dateBounds.endMs]
  );

  const filteredOnlineSettlements = useMemo(
    () =>
      (event.onlineSettlements || []).filter((s) =>
        isTimestampInRange(s.receivedAt, dateBounds.startMs, dateBounds.endMs)
      ),
    [event.onlineSettlements, dateBounds.startMs, dateBounds.endMs]
  );

  const filteredCashHandovers = useMemo(
    () =>
      (event.cashHandovers || []).filter((h) =>
        isTimestampInRange(h.receivedAt, dateBounds.startMs, dateBounds.endMs)
      ),
    [event.cashHandovers, dateBounds.startMs, dateBounds.endMs]
  );

  const filteredAccountEntries = useMemo(
    () =>
      (event.accountLedgerEntries || []).filter((e) =>
        isTimestampInRange(e.occurredAt, dateBounds.startMs, dateBounds.endMs)
      ),
    [event.accountLedgerEntries, dateBounds.startMs, dateBounds.endMs]
  );

  const analytics = useMemo(() => {
    let activeCount = 0;
    let verifiedCount = 0;
    let processingCount = 0;
    let correctionCount = 0;
    let rejectedCount = 0;

    let verifiedCashCount = 0;
    let verifiedCashInr = 0;
    let verifiedOnlineCount = 0;
    let verifiedOnlineInr = 0;

    let razorpayCount = 0;
    let razorpayVerifiedInr = 0;
    let razorpayProcessingInr = 0;

    let upiQrCount = 0;
    let upiQrVerifiedInr = 0;
    let upiQrProcessingInr = 0;

    let cashCount = 0;
    let cashProcessingInr = 0;

    let processingInr = 0;
    let correctionInr = 0;
    let rejectedInr = 0;

    const divMap = new Map<string, DivisionSummaryRow>();
    for (const d of DIVISION_OPTIONS) {
      divMap.set(d, {
        division: d,
        activeCount: 0,
        verifiedCount: 0,
        processingCount: 0,
        correctionCount: 0,
        rejectedCount: 0,
        verifiedInr: 0,
        processingInr: 0,
        totalActiveInr: 0,
        records: [],
      });
    }

    const regularSubjects = getActiveSubjectOptions(event);
    const specialSubjects = getActiveSpecialSubjectOptions(event);
    const subjectMap = new Map<string, SubjectSummaryRow>();

    for (const s of regularSubjects) {
      subjectMap.set(`reg::${s}`, {
        section: 'Regular (#9)',
        subject: s,
        activeCount: 0,
        verifiedCount: 0,
        processingOrHoldCount: 0,
        records: [],
      });
    }
    for (const s of specialSubjects) {
      subjectMap.set(`spec::${s}`, {
        section: 'Special (#10)',
        subject: s,
        activeCount: 0,
        verifiedCount: 0,
        processingOrHoldCount: 0,
        records: [],
      });
    }

    const collectorMap = new Map<string, CollectorSummaryRow>();
    const classMap = new Map<
      string,
      { label: string; activeCount: number; verifiedCount: number; totalInr: number }
    >();
    const schoolMap = new Map<
      string,
      { school: string; activeCount: number; verifiedCount: number; totalInr: number }
    >();
    const dayMap = new Map<
      string,
      {
        dayKey: string;
        label: string;
        sortTs: number;
        totalForms: number;
        verifiedForms: number;
        totalInr: number;
      }
    >();

    for (const p of dateFilteredParticipants) {
      const bucket = getScrutinyBucket(p, event);
      const fee = getParticipantFeeAmount(p, event);
      const isRejected = bucket === 'rejected';
      const isVerified = bucket === 'verified';
      const isProcessing = bucket === 'processing';
      const isCorrection = bucket === 'correction';

      if (isVerified) verifiedCount += 1;
      else if (isProcessing) processingCount += 1;
      else if (isCorrection) correctionCount += 1;
      else rejectedCount += 1;

      if (!isRejected) {
        activeCount += 1;
        if (isVerified) {
          if (p.paymentMethod === 'Cash') {
            verifiedCashCount += 1;
            verifiedCashInr += fee;
          } else {
            verifiedOnlineCount += 1;
            verifiedOnlineInr += fee;
          }
        } else if (isProcessing) {
          processingInr += fee;
        } else if (isCorrection) {
          correctionInr += fee;
        }

        if (p.paymentMethod === 'Cash') {
          cashCount += 1;
          if (!isVerified) cashProcessingInr += fee;
        } else if (isRazorpayVerifiedChannel(p)) {
          razorpayCount += 1;
          if (isVerified) razorpayVerifiedInr += fee;
          else razorpayProcessingInr += fee;
        } else {
          upiQrCount += 1;
          if (isVerified) upiQrVerifiedInr += fee;
          else upiQrProcessingInr += fee;
        }
      } else {
        rejectedInr += fee;
      }

      // Division summary
      const divKey = (p.division || p.tier || 'Unspecified').trim();
      let divEntry = divMap.get(divKey);
      if (!divEntry) {
        divEntry = {
          division: divKey,
          activeCount: 0,
          verifiedCount: 0,
          processingCount: 0,
          correctionCount: 0,
          rejectedCount: 0,
          verifiedInr: 0,
          processingInr: 0,
          totalActiveInr: 0,
          records: [],
        };
        divMap.set(divKey, divEntry);
      }
      divEntry.records.push(p);
      if (isRejected) {
        divEntry.rejectedCount += 1;
      } else {
        divEntry.activeCount += 1;
        divEntry.totalActiveInr += fee;
        if (isVerified) {
          divEntry.verifiedCount += 1;
          divEntry.verifiedInr += fee;
        } else if (isProcessing) {
          divEntry.processingCount += 1;
          divEntry.processingInr += fee;
        } else if (isCorrection) {
          divEntry.correctionCount += 1;
          divEntry.processingInr += fee;
        }
      }

      // Subjects #9 & #10 (exclude rejected from active event counts)
      if (!isRejected) {
        for (const sub of p.subjects || []) {
          const cleanSub = sub.trim();
          if (!cleanSub) continue;
          const k = `reg::${cleanSub}`;
          let row = subjectMap.get(k);
          if (!row) {
            row = {
              section: 'Regular (#9)',
              subject: cleanSub,
              activeCount: 0,
              verifiedCount: 0,
              processingOrHoldCount: 0,
              records: [],
            };
            subjectMap.set(k, row);
          }
          row.activeCount += 1;
          if (isVerified) row.verifiedCount += 1;
          else row.processingOrHoldCount += 1;
          row.records.push(p);
        }

        for (const sub of p.specialSubjects || []) {
          const cleanSub = sub.trim();
          if (!cleanSub) continue;
          const k = `spec::${cleanSub}`;
          let row = subjectMap.get(k);
          if (!row) {
            row = {
              section: 'Special (#10)',
              subject: cleanSub,
              activeCount: 0,
              verifiedCount: 0,
              processingOrHoldCount: 0,
              records: [],
            };
            subjectMap.set(k, row);
          }
          row.activeCount += 1;
          if (isVerified) row.verifiedCount += 1;
          else row.processingOrHoldCount += 1;
          row.records.push(p);
        }
      }

      // Collector / Desk summary
      const collectorIdentity = getCollectorLedgerIdentity(p, event);
      const collectorLabel = collectorIdentity.label;
      let colEntry = collectorMap.get(collectorIdentity.key);
      if (!colEntry) {
        colEntry = {
          key: collectorIdentity.key,
          ledgerKey: collectorIdentity.key,
          label: collectorLabel,
          totalCount: 0,
          activeCount: 0,
          verifiedCount: 0,
          processingCount: 0,
          rejectedCount: 0,
          cashInr: 0,
          cashHandedOverInr: 0,
          cashRemainingInr: 0,
          onlineInr: 0,
          totalActiveInr: 0,
          records: [],
        };
        collectorMap.set(collectorIdentity.key, colEntry);
      }
      colEntry.totalCount += 1;
      colEntry.records.push(p);
      if (isRejected) {
        colEntry.rejectedCount += 1;
      } else {
        colEntry.activeCount += 1;
        colEntry.totalActiveInr += fee;
        if (isVerified) colEntry.verifiedCount += 1;
        else colEntry.processingCount += 1;
        if (p.paymentMethod === 'Cash') colEntry.cashInr += fee;
        else colEntry.onlineInr += fee;
      }

      // Class & School & Daily breakdown (active only)
      if (!isRejected) {
        const classLabel = (p.studentClass || 'Unspecified').trim();
        const cls = classMap.get(classLabel) || {
          label: classLabel,
          activeCount: 0,
          verifiedCount: 0,
          totalInr: 0,
        };
        cls.activeCount += 1;
        if (isVerified) cls.verifiedCount += 1;
        cls.totalInr += fee;
        classMap.set(classLabel, cls);

        const schoolRaw = (p.schoolName || '').trim();
        if (schoolRaw) {
          const schoolKey = schoolRaw.toLowerCase();
          const sch = schoolMap.get(schoolKey) || {
            school: schoolRaw,
            activeCount: 0,
            verifiedCount: 0,
            totalInr: 0,
          };
          sch.activeCount += 1;
          if (isVerified) sch.verifiedCount += 1;
          sch.totalInr += fee;
          schoolMap.set(schoolKey, sch);
        }

        const dt = new Date(p.registeredAt);
        const dayKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
          2,
          '0'
        )}-${String(dt.getDate()).padStart(2, '0')}`;
        const dayEntry = dayMap.get(dayKey) || {
          dayKey,
          label: dt.toLocaleDateString('en-IN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          }),
          sortTs: new Date(
            dt.getFullYear(),
            dt.getMonth(),
            dt.getDate()
          ).getTime(),
          totalForms: 0,
          verifiedForms: 0,
          totalInr: 0,
        };
        dayEntry.totalForms += 1;
        if (isVerified) dayEntry.verifiedForms += 1;
        dayEntry.totalInr += fee;
        dayMap.set(dayKey, dayEntry);
      }
    }

    // Reconcile cash handovers per collector ledger key
    for (const h of filteredCashHandovers) {
      let colEntry = collectorMap.get(h.collectorKey);
      if (!colEntry) {
        colEntry = {
          key: h.collectorKey,
          ledgerKey: h.collectorKey,
          label: h.collectorLabel,
          totalCount: 0,
          activeCount: 0,
          verifiedCount: 0,
          processingCount: 0,
          rejectedCount: 0,
          cashInr: 0,
          cashHandedOverInr: 0,
          cashRemainingInr: 0,
          onlineInr: 0,
          totalActiveInr: 0,
          records: [],
        };
        collectorMap.set(h.collectorKey, colEntry);
      }
      colEntry.cashHandedOverInr += Number(h.amount) || 0;
    }

    const totalVerifiedInr = verifiedCashInr + verifiedOnlineInr;
    const totalPendingReviewInr = processingInr + correctionInr;
    const grandTotalActiveInr = totalVerifiedInr + totalPendingReviewInr;

    const divisions = Array.from(divMap.values());
    const subjects = Array.from(subjectMap.values());
    const collectors = Array.from(collectorMap.values())
      .map((c) => ({
        ...c,
        cashRemainingInr: c.cashInr - c.cashHandedOverInr,
      }))
      .sort(
        (a, b) =>
          b.activeCount - a.activeCount || b.totalActiveInr - a.totalActiveInr
      );
    const classes = Array.from(classMap.values()).sort(
      (a, b) => b.activeCount - a.activeCount
    );
    const schools = Array.from(schoolMap.values()).sort(
      (a, b) => b.activeCount - a.activeCount
    );
    const dailyTrend = Array.from(dayMap.values()).sort(
      (a, b) => b.sortTs - a.sortTs
    );

    return {
      totalForms: dateFilteredParticipants.length,
      activeCount,
      verifiedCount,
      processingCount,
      correctionCount,
      rejectedCount,
      verifiedCashCount,
      verifiedCashInr,
      verifiedOnlineCount,
      verifiedOnlineInr,
      totalVerifiedInr,
      processingInr,
      correctionInr,
      totalPendingQueueInr: totalPendingReviewInr,
      grandTotalActiveInr,
      rejectedInr,
      razorpayCount,
      razorpayVerifiedInr,
      razorpayProcessingInr,
      upiQrCount,
      upiQrVerifiedInr,
      upiQrProcessingInr,
      cashCount,
      cashProcessingInr,
      divisions,
      subjects,
      collectors,
      classes,
      schools,
      dailyTrend,
    };
  }, [dateFilteredParticipants, filteredCashHandovers, event]);

  const accountAnalytics = useMemo(() => {
    const confirmedOnlineBank = filteredOnlineSettlements.reduce(
      (sum, s) => sum + (Number(s.amount) || 0),
      0
    );
    const confirmedCashHandovers = filteredCashHandovers.reduce(
      (sum, h) => sum + (Number(h.amount) || 0),
      0
    );

    let activeOnlineGrossInr = 0;
    let activeCashGrossInr = 0;
    for (const p of dateFilteredParticipants) {
      if (getScrutinyBucket(p, event) === 'rejected') continue;
      const fee = getParticipantFeeAmount(p, event);
      if (p.paymentMethod === 'Cash') {
        activeCashGrossInr += fee;
      } else if (p.paymentStatus !== 'processing') {
        activeOnlineGrossInr += fee;
      }
    }

    let otherIncomeCash = 0;
    let otherIncomeOnline = 0;
    let otherIncomeCount = 0;
    let expenseCash = 0;
    let expenseOnline = 0;
    let expenseCount = 0;

    const expenseCatMap = new Map<string, { category: string; count: number; totalInr: number }>();
    const incomeCatMap = new Map<string, { category: string; count: number; totalInr: number }>();

    for (const e of filteredAccountEntries) {
      const amt = Number(e.amount) || 0;
      const cat = (e.category || 'Other').trim() || 'Other';
      if (e.kind === 'income') {
        otherIncomeCount += 1;
        if (e.mode === 'Cash') otherIncomeCash += amt;
        else otherIncomeOnline += amt;
        const cur = incomeCatMap.get(cat) || { category: cat, count: 0, totalInr: 0 };
        cur.count += 1;
        cur.totalInr += amt;
        incomeCatMap.set(cat, cur);
      } else {
        expenseCount += 1;
        if (e.mode === 'Cash') expenseCash += amt;
        else expenseOnline += amt;
        const cur = expenseCatMap.get(cat) || { category: cat, count: 0, totalInr: 0 };
        cur.count += 1;
        cur.totalInr += amt;
        expenseCatMap.set(cat, cur);
      }
    }

    const otherIncomeTotal = otherIncomeCash + otherIncomeOnline;
    const expenseTotal = expenseCash + expenseOnline;
    const bankBalance =
      confirmedOnlineBank + otherIncomeOnline - expenseOnline;
    const cashInHandBalance =
      confirmedCashHandovers + otherIncomeCash - expenseCash;
    const netEventBalance = bankBalance + cashInHandBalance;

    const onlineUnsettledInr = Math.max(
      0,
      activeOnlineGrossInr - confirmedOnlineBank
    );
    const cashWithStaffInr = Math.max(
      0,
      activeCashGrossInr - confirmedCashHandovers
    );

    const flowItems: Array<{
      ts: number;
      DateAndTime: string;
      EntryType: string;
      TitleOrDetails: string;
      Category: string;
      Mode: string;
      PartyOrBy: string;
      SignedAmountINR: number;
    }> = [];

    for (const s of filteredOnlineSettlements) {
      flowItems.push({
        ts: s.receivedAt,
        DateAndTime: new Date(s.receivedAt).toLocaleString(),
        EntryType: 'Online Settlement (+)',
        TitleOrDetails: s.note || s.reference || 'Online Bank Payout Confirmed',
        Category: 'Online Registration',
        Mode: 'Online',
        PartyOrBy: s.receivedBy,
        SignedAmountINR: s.amount,
      });
    }
    for (const h of filteredCashHandovers) {
      flowItems.push({
        ts: h.receivedAt,
        DateAndTime: new Date(h.receivedAt).toLocaleString(),
        EntryType: 'Cash Handover (+)',
        TitleOrDetails: h.note || `Cash Received from ${h.collectorLabel}`,
        Category: 'Cash Registration',
        Mode: 'Cash',
        PartyOrBy: `${h.collectorLabel} -> ${h.receivedBy}`,
        SignedAmountINR: h.amount,
      });
    }
    for (const e of filteredAccountEntries) {
      flowItems.push({
        ts: e.occurredAt,
        DateAndTime: new Date(e.occurredAt).toLocaleString(),
        EntryType: e.kind === 'income' ? 'Other Income (+)' : 'Expense (-)',
        TitleOrDetails: e.title,
        Category: e.category,
        Mode: e.mode,
        PartyOrBy: e.partyName ? `${e.partyName} (${e.recordedBy})` : e.recordedBy,
        SignedAmountINR: e.kind === 'income' ? e.amount : -e.amount,
      });
    }
    flowItems.sort((a, b) => b.ts - a.ts);

    return {
      confirmedOnlineBank,
      confirmedCashHandovers,
      activeOnlineGrossInr,
      activeCashGrossInr,
      onlineUnsettledInr,
      cashWithStaffInr,
      otherIncomeCount,
      otherIncomeCash,
      otherIncomeOnline,
      otherIncomeTotal,
      expenseCount,
      expenseCash,
      expenseOnline,
      expenseTotal,
      bankBalance,
      cashInHandBalance,
      netEventBalance,
      expenseByCategory: Array.from(expenseCatMap.values()).sort(
        (a, b) => b.totalInr - a.totalInr
      ),
      incomeByCategory: Array.from(incomeCatMap.values()).sort(
        (a, b) => b.totalInr - a.totalInr
      ),
      accountFlowRows: flowItems.map(({ ts: _ts, ...rest }) => rest),
    };
  }, [
    filteredOnlineSettlements,
    filteredCashHandovers,
    filteredAccountEntries,
    dateFilteredParticipants,
    event,
  ]);

  const allSubjectFilterOptions = useMemo(() => {
    const names = new Set<string>();
    for (const s of getActiveSubjectOptions(event)) names.add(s);
    for (const s of getActiveSpecialSubjectOptions(event)) names.add(s);
    for (const p of participants) {
      for (const s of p.subjects || []) names.add(s);
      for (const s of p.specialSubjects || []) names.add(s);
    }
    return Array.from(names);
  }, [event, participants]);

  const filteredRecords = useMemo(() => {
    const q = filterSearch.trim().toLowerCase();
    return [...dateFilteredParticipants]
      .filter((p) => {
        const bucket = getScrutinyBucket(p, event);
        if (filterStatus === 'active_all' && bucket === 'rejected') return false;
        if (
          filterStatus !== 'all' &&
          filterStatus !== 'active_all' &&
          bucket !== filterStatus
        ) {
          return false;
        }

        if (filterPayment === 'Cash' && p.paymentMethod !== 'Cash') return false;
        if (filterPayment === 'Online' && p.paymentMethod !== 'Online')
          return false;
        if (filterPayment === 'razorpay' && !isRazorpayVerifiedChannel(p))
          return false;
        if (
          filterPayment === 'upi_qr' &&
          (p.paymentMethod === 'Cash' || isRazorpayVerifiedChannel(p))
        ) {
          return false;
        }

        if (
          filterDivision !== 'all' &&
          (p.division || p.tier || '').trim() !== filterDivision
        ) {
          return false;
        }

        if (filterSubject !== 'all') {
          const hasReg = (p.subjects || []).includes(filterSubject);
          const hasSpec = (p.specialSubjects || []).includes(filterSubject);
          if (!hasReg && !hasSpec) return false;
        }

        if (
          filterCollector !== 'all' &&
          formatSubmittedByLabel(p, event) !== filterCollector
        ) {
          return false;
        }

        if (q) {
          const hay = [
            p.passCode,
            p.fullName,
            p.nameEnglish || '',
            p.nameBengali || '',
            p.phone,
            p.schoolName || '',
            p.paymentRef || '',
            p.paymentUniqueCode || '',
            p.razorpayPaymentId || '',
            formatSubmittedByLabel(p, event),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }

        return true;
      })
      .sort((a, b) => b.registeredAt - a.registeredAt);
  }, [
    dateFilteredParticipants,
    event,
    filterSearch,
    filterStatus,
    filterPayment,
    filterDivision,
    filterSubject,
    filterCollector,
  ]);

  const filteredTotals = useMemo(() => {
    let verifiedCount = 0;
    let verifiedInr = 0;
    let pendingInr = 0;
    let totalInr = 0;
    for (const p of filteredRecords) {
      const bucket = getScrutinyBucket(p, event);
      const fee = getParticipantFeeAmount(p, event);
      totalInr += fee;
      if (bucket === 'verified') {
        verifiedCount += 1;
        verifiedInr += fee;
      } else if (bucket !== 'rejected') {
        pendingInr += fee;
      }
    }
    return { verifiedCount, verifiedInr, pendingInr, totalInr };
  }, [filteredRecords, event]);

  const handleExportMasterWorkbook = () => {
    if (!allowExcelExport) return;
    exportMasterReportWorkbook(dateFilteredParticipants, event, {
      summaryRows: [
        { Metric: 'Event Title', Value: event.title },
        { Metric: 'Date Filter Applied', Value: dateBounds.label },
        { Metric: 'Registration Prefix', Value: sanitizeRegPrefix(event.uniqueRegPrefix) },
        { Metric: 'Report Generated At', Value: new Date().toLocaleString() },
        { Metric: 'Total Forms (All)', Value: analytics.totalForms },
        { Metric: 'Active Forms (Excl. Rejected)', Value: analytics.activeCount },
        { Metric: 'Verified Forms', Value: analytics.verifiedCount },
        { Metric: 'Processing Forms', Value: analytics.processingCount },
        { Metric: 'Correction / Hold Forms', Value: analytics.correctionCount },
        { Metric: 'Rejected Forms', Value: analytics.rejectedCount },
        { Metric: 'Active Registration Fee Total (INR)', Value: analytics.grandTotalActiveInr },
        { Metric: 'Online Confirmed in Bank Account (INR)', Value: accountAnalytics.confirmedOnlineBank },
        { Metric: 'Online Awaiting Bank Confirmation (INR)', Value: accountAnalytics.onlineUnsettledInr },
        { Metric: 'Cash Handed Over to Admin (INR)', Value: accountAnalytics.confirmedCashHandovers },
        { Metric: 'Cash Remaining With Staff (INR)', Value: accountAnalytics.cashWithStaffInr },
        { Metric: 'Other Income / Sponsorships (+) (INR)', Value: accountAnalytics.otherIncomeTotal },
        { Metric: 'Total Expenses / Kharcha (-) (INR)', Value: accountAnalytics.expenseTotal },
        { Metric: 'Bank / Online Balance (INR)', Value: accountAnalytics.bankBalance },
        { Metric: 'Cash-in-Hand Balance (INR)', Value: accountAnalytics.cashInHandBalance },
        { Metric: 'Net Event Account Balance (INR)', Value: accountAnalytics.netEventBalance },
      ],
      accountFlowRows: accountAnalytics.accountFlowRows,
      divisionRows: analytics.divisions.map((d) => ({
        Division: d.division,
        ActiveForms: d.activeCount,
        Verified: d.verifiedCount,
        Processing: d.processingCount,
        CorrectionHold: d.correctionCount,
        Rejected: d.rejectedCount,
        VerifiedINR: d.verifiedInr,
        ProcessingINR: d.processingInr,
        TotalActiveINR: d.totalActiveInr,
      })),
      subjectRows: analytics.subjects.map((s) => ({
        Section: s.section,
        Subject: s.subject,
        ActiveParticipants: s.activeCount,
        Verified: s.verifiedCount,
        ProcessingOrHold: s.processingOrHoldCount,
      })),
      collectorRows: analytics.collectors.map((c) => ({
        DeskOrCollector: c.label,
        TotalForms: c.totalCount,
        Verified: c.verifiedCount,
        Processing: c.processingCount,
        Rejected: c.rejectedCount,
        CashINR: c.cashInr,
        CashHandedOverINR: c.cashHandedOverInr,
        CashRemainingINR: c.cashRemainingInr,
        OnlineINR: c.onlineInr,
        TotalActiveINR: c.totalActiveInr,
      })),
      stageTop5Rows: stagePrizeAnalytics
        ? stagePrizeAnalytics.top5WinnersPool.map(({ group, row }) => ({
            Subject: group.subject,
            Section: group.section,
            Division: group.division,
            Position: row.isSpecialNoScore
              ? 'Direct Award'
              : row.rank !== null
              ? `#${row.rank}`
              : '—',
            PrizeLabel: row.isEligibleWinner
              ? row.effectivePrizeTitle
              : row.suggestedPrizeTitle || 'Top 5 Merit',
            RegCode: row.item.passCode,
            ParticipantName: row.item.participantName,
            Class: row.item.studentClass || '',
            School: row.item.schoolName || '',
            ScoreSummary: row.isSpecialNoScore
              ? 'Direct Award'
              : `Total ${row.lockedTotal} (Avg ${row.lockedAvg})`,
            HandoverStatus: row.prizeGiven
              ? 'Given ✓'
              : row.isEligibleWinner
              ? 'Pending'
              : 'Top 5 Reference',
          }))
        : undefined,
    });
  };

  const handleCopySummary = async () => {
    const lines = [
      `*${event.title} — Event Report (${dateBounds.label})*`,
      `Generated: ${new Date().toLocaleString()}`,
      '',
      `Active Forms: ${analytics.activeCount} (Verified: ${analytics.verifiedCount}, Processing: ${analytics.processingCount}, Hold: ${analytics.correctionCount}, Rejected: ${analytics.rejectedCount})`,
      `Registration Fee Total: ${formatInr(analytics.grandTotalActiveInr)}`,
      '',
      `*Event Account Balance (${dateBounds.label}): ${formatInr(accountAnalytics.netEventBalance)}*`,
      `• Bank / Online Balance: ${formatInr(accountAnalytics.bankBalance)} (Settlements: ${formatInr(accountAnalytics.confirmedOnlineBank)})`,
      `• Cash-in-Hand Balance: ${formatInr(accountAnalytics.cashInHandBalance)} (Admin Handovers: ${formatInr(accountAnalytics.confirmedCashHandovers)})`,
      `• Other Income (+): ${formatInr(accountAnalytics.otherIncomeTotal)} · Expenses (-): ${formatInr(accountAnalytics.expenseTotal)}`,
      `• Unsettled Online: ${formatInr(accountAnalytics.onlineUnsettledInr)} · Cash w/ Staff: ${formatInr(accountAnalytics.cashWithStaffInr)}`,
      '',
      '*Division Summary:*',
      ...analytics.divisions.map(
        (d) =>
          `• ${d.division}: ${d.activeCount} forms (${formatInr(d.totalActiveInr)})`
      ),
      '',
      '*Desk & Collectors:*',
      ...analytics.collectors.map(
        (c) =>
          `• ${c.label}: ${c.activeCount} forms · Cash ${formatInr(c.cashInr)} (Admin ${formatInr(c.cashHandedOverInr)}, Rem ${formatInr(c.cashRemainingInr)}) · Online ${formatInr(c.onlineInr)}`
      ),
    ];

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2400);
    } catch {
      // Clipboard blocked in sandboxed context; silently ignore
    }
  };

  const resetFilters = () => {
    setFilterSearch('');
    setFilterStatus('active_all');
    setFilterPayment('all');
    setFilterDivision('all');
    setFilterSubject('all');
    setFilterCollector('all');
  };

  const verifiedPercent =
    analytics.activeCount > 0
      ? Math.round((analytics.verifiedCount / analytics.activeCount) * 100)
      : 0;

  const renderSvgStackedBar = (
    segments: Array<{ value: number; color: string }>,
    maxTotal: number
  ) => {
    const safeMax = Math.max(1, maxTotal);
    let offset = 0;
    return (
      <svg
        viewBox="0 0 100 8"
        preserveAspectRatio="none"
        className="w-full h-2.5 rounded-full bg-white/[0.08] overflow-hidden block"
        aria-hidden="true"
      >
        {segments.map((seg, i) => {
          const pct = Math.max(0, (seg.value / safeMax) * 100);
          if (pct <= 0) return null;
          const x = offset;
          offset = Math.min(100, offset + pct);
          return (
            <rect
              key={i}
              x={x}
              y={0}
              width={Math.min(100 - x, pct)}
              height={8}
              rx={1.5}
              fill={seg.color}
            />
          );
        })}
      </svg>
    );
  };

  const renderSvgDonut = (
    segments: Array<{ label: string; value: number; color: string }>,
    centerValue: string,
    centerSub: string
  ) => {
    const total = segments.reduce((s, item) => s + Math.max(0, item.value), 0);
    const radius = 42;
    const circumference = 2 * Math.PI * radius;
    let cumulative = 0;

    return (
      <svg
        viewBox="0 0 120 120"
        className="w-32 h-32 sm:w-36 sm:h-36 shrink-0"
        role="img"
        aria-label={`${centerValue} ${centerSub}`}
      >
        <circle
          cx={60}
          cy={60}
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth={14}
        />
        {total > 0 &&
          segments.map((seg) => {
            const val = Math.max(0, seg.value);
            if (val <= 0) return null;
            const dash = (val / total) * circumference;
            const dashOffset = -cumulative;
            cumulative += dash;
            return (
              <circle
                key={seg.label}
                cx={60}
                cy={60}
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={14}
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 60 60)"
              />
            );
          })}
        <text
          x={60}
          y={57}
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize="18"
          fontWeight="800"
        >
          {centerValue}
        </text>
        <text
          x={60}
          y={73}
          textAnchor="middle"
          fill="rgba(255,255,255,0.62)"
          fontSize="9"
          fontWeight="600"
        >
          {centerSub}
        </text>
      </svg>
    );
  };

  return (
    <div className="p-4 sm:p-6 space-y-5">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#30D158]" />
              <span>Visual Analytics &amp; Event Reports</span>
            </h3>
            {readOnly && (
              <span className="px-2.5 py-0.5 rounded-full bg-[#FF9F0A]/15 border border-[#FF9F0A]/35 text-[11px] font-semibold text-[#FFD60A] inline-flex items-center gap-1">
                <Lock className="h-3 w-3" />
                <span>View Only</span>
              </span>
            )}
          </div>
          <p className="text-xs text-white/60">
            Registration, Payment Collection, Division, Subject (#9 &amp; #10) &amp; Desk Reports — Rejected entries excluded from active totals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopySummary()}
            className="ios-glass-pill min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copiedSummary ? (
              <Check className="h-3.5 w-3.5 text-[#30D158]" />
            ) : (
              <ClipboardCopy className="h-3.5 w-3.5 text-[#389BFF]" />
            )}
            <span>{copiedSummary ? 'Summary Copied' : 'Copy Summary'}</span>
          </button>

          {allowExcelExport && (
            <button
              type="button"
              onClick={handleExportMasterWorkbook}
              className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>
                Master Excel (
                {stagePrizeAnalytics &&
                stagePrizeAnalytics.top5WinnersPool.length > 0
                  ? '7 Sheets · Incl. Top 5'
                  : '6 Sheets'}
                )
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Date Range Filter Bar */}
      <div className="ios-glass-subcard rounded-[20px] p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-white/60 mr-1">
            <Calendar className="h-3.5 w-3.5 text-[#389BFF]" />
            <span>Date:</span>
          </span>
          {(
            [
              { id: 'all', label: 'All Dates' },
              { id: 'today', label: 'Today' },
              { id: 'yesterday', label: 'Yesterday' },
              { id: '7d', label: 'Last 7 Days' },
              { id: 'custom', label: 'Custom Range' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setDatePreset(opt.id)}
              className={`min-h-[32px] px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                datePreset === opt.id
                  ? 'bg-white text-neutral-950 shadow-sm'
                  : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.12] hover:text-white border border-white/10'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {datePreset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="inline-flex items-center gap-1.5 text-white/70">
              <span>From</span>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="ios-input min-h-[34px] px-2.5 text-xs bg-[#161a24]"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-white/70">
              <span>To</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="ios-input min-h-[34px] px-2.5 text-xs bg-[#161a24]"
              />
            </label>
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="ios-glass-subcard rounded-[20px] p-3.5 space-y-1">
          <span className="text-[11px] font-medium text-white/55 block">
            Active Forms
          </span>
          <span className="font-display text-xl sm:text-2xl font-bold text-white tabular-nums block">
            {analytics.activeCount}
          </span>
          <span className="text-[11px] text-white/55 block tabular-nums">
            Total {analytics.totalForms} · Rejected {analytics.rejectedCount}
          </span>
        </div>

        <div className="ios-glass-subcard rounded-[20px] p-3.5 space-y-1 border-[#30D158]/25 bg-[#30D158]/[0.06]">
          <span className="text-[11px] font-medium text-[#30D158] block">
            Verified / Approved
          </span>
          <span className="font-display text-xl sm:text-2xl font-bold text-white tabular-nums block">
            {analytics.verifiedCount}
          </span>
          <span className="text-[11px] text-[#30D158]/90 block tabular-nums">
            {verifiedPercent}% of active forms
          </span>
        </div>

        <div className="ios-glass-subcard rounded-[20px] p-3.5 space-y-1 border-[#FF9F0A]/25 bg-[#FF9F0A]/[0.06]">
          <span className="text-[11px] font-medium text-[#FFD60A] block">
            Processing &amp; Hold
          </span>
          <span className="font-display text-xl sm:text-2xl font-bold text-white tabular-nums block">
            {analytics.processingCount + analytics.correctionCount}
          </span>
          <span className="text-[11px] text-white/65 block tabular-nums">
            {analytics.processingCount} Review · {analytics.correctionCount} Hold
          </span>
        </div>

        <div className="ios-glass-subcard rounded-[20px] p-3.5 space-y-1 border-[#389BFF]/25 bg-[#389BFF]/[0.06]">
          <span className="text-[11px] font-medium text-[#389BFF] block">
            Total Active Fees
          </span>
          <span className="font-display text-xl sm:text-2xl font-bold text-white tabular-nums block">
            {formatInr(analytics.grandTotalActiveInr)}
          </span>
          <span className="text-[11px] text-white/65 block tabular-nums">
            Online {formatInr(accountAnalytics.activeOnlineGrossInr)} · Cash{' '}
            {formatInr(accountAnalytics.activeCashGrossInr)}
          </span>
        </div>

        <div
          className={`ios-glass-subcard rounded-[20px] p-3.5 space-y-1 col-span-2 lg:col-span-1 ${
            accountAnalytics.netEventBalance < 0
              ? 'border-[#FF453A]/35 bg-[#FF453A]/[0.08]'
              : 'border-[#30D158]/35 bg-[#30D158]/[0.1]'
          }`}
        >
          <span
            className={`text-[11px] font-medium block ${
              accountAnalytics.netEventBalance < 0
                ? 'text-[#FF6961]'
                : 'text-[#30D158]'
            }`}
          >
            Event Account Balance
          </span>
          <span className="font-display text-xl sm:text-2xl font-bold text-white tabular-nums block">
            {formatInr(accountAnalytics.netEventBalance)}
          </span>
          <span className="text-[11px] text-white/75 block tabular-nums">
            Bank {formatInr(accountAnalytics.bankBalance)} · Cash{' '}
            {formatInr(accountAnalytics.cashInHandBalance)}
          </span>
        </div>
      </div>

      {/* Report Sub-Tabs */}
      <div className="overflow-x-auto pb-1">
        <div className="ios-segmented inline-flex items-center p-1 rounded-full gap-1 min-w-max">
          {visibleReportTabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-white text-neutral-950 shadow-sm'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab 1: Visual Overview & Accounts */}
      {activeTab === 'overview' && (
        <div className="space-y-4 settings-slide-in">
          {/* Visual Row 1: Two Interactive Donut Analytics Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Donut 1: Scrutiny & Verification Mix */}
            <div className="ios-glass-subcard rounded-[22px] p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-display text-sm font-bold text-white flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#30D158]" />
                  <span>Verification &amp; Scrutiny Mix</span>
                </h4>
                <span className="text-[11px] text-white/55 tabular-nums">
                  {analytics.totalForms} Total Forms
                </span>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-5">
                {renderSvgDonut(
                  [
                    {
                      label: 'Verified',
                      value: analytics.verifiedCount,
                      color: '#30D158',
                    },
                    {
                      label: 'Processing',
                      value: analytics.processingCount,
                      color: '#FF453A',
                    },
                    {
                      label: 'Hold',
                      value: analytics.correctionCount,
                      color: '#FFD60A',
                    },
                    {
                      label: 'Rejected',
                      value: analytics.rejectedCount,
                      color: 'rgba(255,255,255,0.28)',
                    },
                  ],
                  `${verifiedPercent}%`,
                  'VERIFIED'
                )}

                <div className="flex-1 w-full space-y-2 text-xs">
                  {[
                    {
                      bucket: 'verified' as ScrutinyTab,
                      label: 'Verified / Approved',
                      count: analytics.verifiedCount,
                      inr: analytics.totalVerifiedInr,
                      dotClass: 'bg-[#30D158]',
                    },
                    {
                      bucket: 'processing' as ScrutinyTab,
                      label: 'Processing Review',
                      count: analytics.processingCount,
                      inr: analytics.processingInr,
                      dotClass: 'bg-[#FF453A]',
                    },
                    {
                      bucket: 'correction' as ScrutinyTab,
                      label: 'Hold / Correction',
                      count: analytics.correctionCount,
                      inr: analytics.correctionInr,
                      dotClass: 'bg-[#FFD60A]',
                    },
                    {
                      bucket: 'rejected' as ScrutinyTab,
                      label: 'Rejected (Excluded)',
                      count: analytics.rejectedCount,
                      inr: analytics.rejectedInr,
                      dotClass: 'bg-white/35',
                    },
                  ].map((row) => {
                    const pct =
                      analytics.totalForms > 0
                        ? Math.round((row.count / analytics.totalForms) * 100)
                        : 0;
                    return (
                      <div
                        key={row.bucket}
                        className="px-3 py-2 rounded-[12px] bg-black/25 border border-white/[0.08] flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`h-2.5 w-2.5 rounded-full shrink-0 ${row.dotClass}`}
                          />
                          <span className="text-white/90 font-medium truncate">
                            {row.label}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                          <span className="font-bold text-white">
                            {row.count}
                          </span>
                          <span className="text-[10px] text-white/50">
                            ({pct}%)
                          </span>
                          {onNavigateToBucket && (
                            <button
                              type="button"
                              onClick={() => onNavigateToBucket(row.bucket)}
                              className="text-[11px] font-semibold text-[#389BFF] hover:underline cursor-pointer"
                            >
                              Open
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Donut 2: Payment Channel Mix */}
            <div className="ios-glass-subcard rounded-[22px] p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-display text-sm font-bold text-white flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-[#389BFF]" />
                  <span>Payment Mode &amp; Revenue Mix</span>
                </h4>
                <span className="text-[11px] text-[#FFD60A] font-semibold tabular-nums">
                  {formatInr(analytics.grandTotalActiveInr)}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-5">
                {(() => {
                  const razorTotal =
                    analytics.razorpayVerifiedInr +
                    analytics.razorpayProcessingInr;
                  const upiTotal =
                    analytics.upiQrVerifiedInr + analytics.upiQrProcessingInr;
                  const cashTotal =
                    analytics.verifiedCashInr + analytics.cashProcessingInr;
                  const onlinePct =
                    analytics.grandTotalActiveInr > 0
                      ? Math.round(
                          ((razorTotal + upiTotal) /
                            analytics.grandTotalActiveInr) *
                            100
                        )
                      : 0;
                  const items = [
                    {
                      label: 'Razorpay Online',
                      count: analytics.razorpayCount,
                      verifiedInr: analytics.razorpayVerifiedInr,
                      totalInr: razorTotal,
                      color: '#389BFF',
                      dotClass: 'bg-[#389BFF]',
                    },
                    {
                      label: 'UPI / QR Online',
                      count: analytics.upiQrCount,
                      verifiedInr: analytics.upiQrVerifiedInr,
                      totalInr: upiTotal,
                      color: '#FFD60A',
                      dotClass: 'bg-[#FFD60A]',
                    },
                    {
                      label: 'Cash Counter',
                      count: analytics.cashCount,
                      verifiedInr: analytics.verifiedCashInr,
                      totalInr: cashTotal,
                      color: '#30D158',
                      dotClass: 'bg-[#30D158]',
                    },
                  ];

                  return (
                    <>
                      {renderSvgDonut(
                        items.map((it) => ({
                          label: it.label,
                          value: it.totalInr,
                          color: it.color,
                        })),
                        `${onlinePct}%`,
                        'ONLINE SHARE'
                      )}

                      <div className="flex-1 w-full space-y-2.5 text-xs">
                        {items.map((it) => {
                          const share =
                            analytics.grandTotalActiveInr > 0
                              ? Math.round(
                                  (it.totalInr /
                                    analytics.grandTotalActiveInr) *
                                    100
                                )
                              : 0;
                          return (
                            <div key={it.label} className="space-y-1">
                              <div className="flex items-center justify-between gap-2 tabular-nums">
                                <span className="inline-flex items-center gap-2 font-semibold text-white">
                                  <span
                                    className={`h-2.5 w-2.5 rounded-full ${it.dotClass}`}
                                  />
                                  <span>
                                    {it.label}{' '}
                                    <span className="text-white/50 font-normal">
                                      ({it.count})
                                    </span>
                                  </span>
                                </span>
                                <span className="font-bold text-white">
                                  {formatInr(it.totalInr)}{' '}
                                  <span className="text-[10px] text-white/50">
                                    ({share}%)
                                  </span>
                                </span>
                              </div>
                              {renderSvgStackedBar(
                                [{ value: it.totalInr, color: it.color }],
                                analytics.grandTotalActiveInr
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>

          {/* Visual Row 2: Account Cashflow Comparison Bars + Category Bars */}
          <div className="ios-glass-subcard rounded-[22px] p-4 sm:p-5 space-y-4 border-[#30D158]/25 bg-gradient-to-br from-[#30D158]/[0.08] via-white/[0.02] to-[#389BFF]/[0.06]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-sm font-bold text-white flex items-center gap-2">
                  <Wallet className="h-4 w-4 text-[#30D158]" />
                  <span>
                    Visual Cashflow &amp; Account Balance ({dateBounds.label})
                  </span>
                </h4>
                <p className="text-[11px] text-white/55 mt-0.5">
                  Proportional comparison of Confirmed Bank Credits, Cash Handovers, Other Income &amp; Expenses
                </p>
              </div>
              <span
                className={`font-display text-lg sm:text-xl font-extrabold tabular-nums ${
                  accountAnalytics.netEventBalance < 0
                    ? 'text-[#FF6961]'
                    : 'text-[#30D158]'
                }`}
              >
                {formatInr(accountAnalytics.netEventBalance)}
              </span>
            </div>

            {(() => {
              const cashflowStreams = [
                {
                  label: 'Online Confirmed in Bank (+)',
                  amount: accountAnalytics.confirmedOnlineBank,
                  sub: `Awaiting Bank Confirm: ${formatInr(
                    accountAnalytics.onlineUnsettledInr
                  )}`,
                  color: '#389BFF',
                  textClass: 'text-[#389BFF]',
                },
                {
                  label: 'Admin Cash Handovers (+)',
                  amount: accountAnalytics.confirmedCashHandovers,
                  sub: `Pending With Staff: ${formatInr(
                    accountAnalytics.cashWithStaffInr
                  )}`,
                  color: '#30D158',
                  textClass: 'text-[#30D158]',
                },
                {
                  label: 'Other Income / Sponsorships (+)',
                  amount: accountAnalytics.otherIncomeTotal,
                  sub: `${accountAnalytics.otherIncomeCount} entries (Bank ${formatInr(
                    accountAnalytics.otherIncomeOnline
                  )} · Cash ${formatInr(accountAnalytics.otherIncomeCash)})`,
                  color: '#34D399',
                  textClass: 'text-[#30D158]',
                },
                {
                  label: 'Expenses / Kharcha (-)',
                  amount: accountAnalytics.expenseTotal,
                  sub: `${accountAnalytics.expenseCount} entries (Bank ${formatInr(
                    accountAnalytics.expenseOnline
                  )} · Cash ${formatInr(accountAnalytics.expenseCash)})`,
                  color: '#FF453A',
                  textClass: 'text-[#FF6961]',
                },
              ];
              const maxStream = Math.max(
                1,
                ...cashflowStreams.map((s) => s.amount)
              );

              return (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  {cashflowStreams.map((stream) => (
                    <div
                      key={stream.label}
                      className="rounded-[16px] bg-black/30 border border-white/10 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 tabular-nums">
                        <span className={`font-semibold ${stream.textClass}`}>
                          {stream.label}
                        </span>
                        <span className="font-display text-base font-bold text-white">
                          {formatInr(stream.amount)}
                        </span>
                      </div>
                      {renderSvgStackedBar(
                        [{ value: stream.amount, color: stream.color }],
                        maxStream
                      )}
                      <p className="text-[10px] text-white/55 tabular-nums">
                        {stream.sub}
                      </p>
                    </div>
                  ))}
                </div>
              );
            })()}

            {(accountAnalytics.incomeByCategory.length > 0 ||
              accountAnalytics.expenseByCategory.length > 0) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                {accountAnalytics.incomeByCategory.length > 0 && (
                  <div className="rounded-[16px] bg-black/25 border border-white/10 p-3.5 space-y-2.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#30D158]">
                      Other Income Categories
                    </p>
                    <div className="space-y-2.5 text-xs">
                      {accountAnalytics.incomeByCategory.map((row) => {
                        const pct =
                          accountAnalytics.otherIncomeTotal > 0
                            ? Math.round(
                                (row.totalInr /
                                  accountAnalytics.otherIncomeTotal) *
                                  100
                              )
                            : 0;
                        return (
                          <div key={row.category} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 tabular-nums">
                              <span className="text-white/90 font-medium truncate">
                                {row.category}{' '}
                                <span className="text-white/45">
                                  ({row.count})
                                </span>
                              </span>
                              <span className="font-semibold text-[#30D158]">
                                +{formatInr(row.totalInr)} ({pct}%)
                              </span>
                            </div>
                            {renderSvgStackedBar(
                              [{ value: row.totalInr, color: '#30D158' }],
                              accountAnalytics.otherIncomeTotal
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {accountAnalytics.expenseByCategory.length > 0 && (
                  <div className="rounded-[16px] bg-black/25 border border-white/10 p-3.5 space-y-2.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF6961]">
                      Expense (Kharcha) Categories
                    </p>
                    <div className="space-y-2.5 text-xs">
                      {accountAnalytics.expenseByCategory.map((row) => {
                        const pct =
                          accountAnalytics.expenseTotal > 0
                            ? Math.round(
                                (row.totalInr / accountAnalytics.expenseTotal) *
                                  100
                              )
                            : 0;
                        return (
                          <div key={row.category} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 tabular-nums">
                              <span className="text-white/90 font-medium truncate">
                                {row.category}{' '}
                                <span className="text-white/45">
                                  ({row.count})
                                </span>
                              </span>
                              <span className="font-semibold text-[#FF6961]">
                                -{formatInr(row.totalInr)} ({pct}%)
                              </span>
                            </div>
                            {renderSvgStackedBar(
                              [{ value: row.totalInr, color: '#FF453A' }],
                              accountAnalytics.expenseTotal
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Visual Row 3: Interactive Daily Column Chart */}
          <div className="ios-glass-subcard rounded-[22px] p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-sm font-bold text-white flex items-center gap-2">
                  <Clock className="h-4 w-4 text-[#FFD60A]" />
                  <span>Daily Registration &amp; Revenue Chart</span>
                </h4>
                <p className="text-[11px] text-white/55">
                  Tap any day bar to inspect exact count, verified forms &amp; collection
                </p>
              </div>

              <div className="ios-segmented inline-flex items-center p-1 rounded-full gap-1">
                <button
                  type="button"
                  onClick={() => setTrendChartMetric('forms')}
                  className={`min-h-[28px] px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                    trendChartMetric === 'forms'
                      ? 'bg-white text-neutral-950'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  Forms Count
                </button>
                <button
                  type="button"
                  onClick={() => setTrendChartMetric('revenue')}
                  className={`min-h-[28px] px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                    trendChartMetric === 'revenue'
                      ? 'bg-white text-neutral-950'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  Revenue (₹)
                </button>
              </div>
            </div>

            {analytics.dailyTrend.length === 0 ? (
              <p className="text-xs text-white/55 py-4 text-center">
                No active registrations recorded yet.
              </p>
            ) : (
              (() => {
                const chronological = [...analytics.dailyTrend]
                  .sort((a, b) => a.sortTs - b.sortTs)
                  .slice(-14);
                const maxVal = Math.max(
                  1,
                  ...chronological.map((d) =>
                    trendChartMetric === 'forms' ? d.totalForms : d.totalInr
                  )
                );
                const selectedDay =
                  chronological.find((d) => d.dayKey === activeTrendDayKey) ||
                  chronological[chronological.length - 1];
                const barSlot = 48;
                const svgWidth = Math.max(320, chronological.length * barSlot + 24);
                const chartHeight = 148;
                const baselineY = 122;

                return (
                  <div className="space-y-3">
                    {selectedDay && (
                      <div className="px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                        <span className="font-bold text-white">
                          {selectedDay.label}
                        </span>
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="text-[#389BFF] font-semibold">
                            {selectedDay.totalForms} Active Forms
                          </span>
                          <span className="text-[#30D158] font-semibold">
                            {selectedDay.verifiedForms} Verified
                          </span>
                          <span className="text-[#FFD60A] font-bold">
                            {formatInr(selectedDay.totalInr)}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="overflow-x-auto pb-1">
                      <svg
                        viewBox={`0 0 ${svgWidth} ${chartHeight}`}
                        className="w-full min-w-[320px] h-44"
                        role="img"
                        aria-label="Daily registration and revenue bar chart"
                      >
                        <line
                          x1={8}
                          y1={baselineY}
                          x2={svgWidth - 8}
                          y2={baselineY}
                          stroke="rgba(255,255,255,0.14)"
                          strokeWidth={1}
                        />
                        {chronological.map((d, idx) => {
                          const x = 16 + idx * barSlot;
                          const value =
                            trendChartMetric === 'forms'
                              ? d.totalForms
                              : d.totalInr;
                          const barH = Math.max(
                            4,
                            Math.round((value / maxVal) * 96)
                          );
                          const y = baselineY - barH;
                          const verifiedH =
                            trendChartMetric === 'forms' && d.totalForms > 0
                              ? Math.round((d.verifiedForms / d.totalForms) * barH)
                              : 0;
                          const isSelected = selectedDay?.dayKey === d.dayKey;
                          const shortDay = d.label.slice(0, 6);
                          const topLabel =
                            trendChartMetric === 'forms'
                              ? String(d.totalForms)
                              : d.totalInr >= 1000
                              ? `₹${(d.totalInr / 1000).toFixed(1)}k`
                              : `₹${d.totalInr}`;

                          return (
                            <g
                              key={d.dayKey}
                              onClick={() => setActiveTrendDayKey(d.dayKey)}
                              className="cursor-pointer"
                            >
                              {isSelected && (
                                <rect
                                  x={x - 3}
                                  y={10}
                                  width={32}
                                  height={baselineY - 6}
                                  rx={6}
                                  fill="rgba(255,255,255,0.06)"
                                />
                              )}
                              <rect
                                x={x}
                                y={y}
                                width={26}
                                height={barH}
                                rx={5}
                                fill={
                                  trendChartMetric === 'forms'
                                    ? 'rgba(56, 155, 255, 0.38)'
                                    : '#FFD60A'
                                }
                              />
                              {verifiedH > 0 && (
                                <rect
                                  x={x}
                                  y={baselineY - verifiedH}
                                  width={26}
                                  height={verifiedH}
                                  rx={5}
                                  fill="#30D158"
                                />
                              )}
                              <text
                                x={x + 13}
                                y={Math.max(12, y - 5)}
                                textAnchor="middle"
                                fill={isSelected ? '#FFFFFF' : 'rgba(255,255,255,0.75)'}
                                fontSize="9"
                                fontWeight="700"
                              >
                                {topLabel}
                              </text>
                              <text
                                x={x + 13}
                                y={baselineY + 15}
                                textAnchor="middle"
                                fill={isSelected ? '#389BFF' : 'rgba(255,255,255,0.55)'}
                                fontSize="9"
                                fontWeight={isSelected ? '700' : '500'}
                              >
                                {shortDay}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Division, Class & Schools */}
      {activeTab === 'divisions' && (
        <div className="space-y-4 settings-slide-in">
          <div className="ios-glass-subcard rounded-[22px] overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-sm font-bold text-white">
                  Division-wise Visual Analytics (৮) বিভাগ)
                </h4>
                <p className="text-[11px] text-white/55">
                  Stacked verification bars, share %, and collection per division
                </p>
              </div>
              <span className="text-xs font-bold text-[#30D158] tabular-nums">
                Active Total: {analytics.activeCount} ·{' '}
                {formatInr(analytics.grandTotalActiveInr)}
              </span>
            </div>

            <div className="divide-y divide-white/[0.08]">
              {(() => {
                const maxDivActive = Math.max(
                  1,
                  ...analytics.divisions.map((item) => item.activeCount)
                );
                return analytics.divisions.map((d) => {
                  const sharePct =
                    analytics.activeCount > 0
                      ? Math.round((d.activeCount / analytics.activeCount) * 100)
                      : 0;
                  const activeRecords = d.records.filter(
                    (p) => getScrutinyBucket(p, event) !== 'rejected'
                  );

                  return (
                    <div
                      key={d.division}
                      className="px-4 sm:px-5 py-3.5 space-y-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-white">
                              {d.division}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-white/[0.08] border border-white/15 text-[11px] font-semibold text-white/85 tabular-nums">
                              {d.activeCount} Active ({sharePct}%)
                            </span>
                            {d.rejectedCount > 0 && (
                              <span className="text-[11px] text-white/45 tabular-nums">
                                · {d.rejectedCount} rejected
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-white/60 tabular-nums">
                            Verified: <strong className="text-[#30D158]">{d.verifiedCount}</strong> ·
                            Processing: <strong className="text-[#FF6961]">{d.processingCount}</strong> ·
                            Hold: <strong className="text-[#FFD60A]">{d.correctionCount}</strong>
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 shrink-0">
                          <div className="text-right tabular-nums">
                            <p className="text-sm font-bold text-[#30D158]">
                              {formatInr(d.totalActiveInr)}
                            </p>
                            <p className="text-[11px] text-white/50">
                              Verified {formatInr(d.verifiedInr)}
                            </p>
                          </div>

                          {allowExcelExport && activeRecords.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                exportParticipantsToExcel(
                                  activeRecords,
                                  event,
                                  `division-${d.division}`
                                )
                              }
                              className="ios-glass-pill min-h-[34px] px-3 py-1 rounded-full text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                            >
                              <FileSpreadsheet className="h-3.5 w-3.5 text-[#30D158]" />
                              <span>Excel</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {renderSvgStackedBar(
                        [
                          { value: d.verifiedCount, color: '#30D158' },
                          { value: d.processingCount, color: '#FF453A' },
                          { value: d.correctionCount, color: '#FFD60A' },
                        ],
                        maxDivActive
                      )}
                    </div>
                  );
                });
              })()}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Class Visual Bar Chart */}
            <div className="ios-glass-subcard rounded-[22px] p-4 sm:p-5 space-y-3">
              <h4 className="font-display text-sm font-bold text-white">
                Class-wise Distribution Bars (৪) শ্রেণী)
              </h4>
              {analytics.classes.length === 0 ? (
                <p className="text-xs text-white/55">No data available.</p>
              ) : (
                (() => {
                  const maxCls = Math.max(
                    1,
                    ...analytics.classes.map((c) => c.activeCount)
                  );
                  return (
                    <div className="space-y-3 text-xs">
                      {analytics.classes.map((c) => (
                        <div key={c.label} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 tabular-nums">
                            <span className="font-medium text-white">
                              {c.label}
                            </span>
                            <span className="text-white/75">
                              <strong className="text-white">{c.activeCount}</strong>{' '}
                              forms ·{' '}
                              <strong className="text-[#30D158]">
                                {formatInr(c.totalInr)}
                              </strong>
                            </span>
                          </div>
                          {renderSvgStackedBar(
                            [
                              { value: c.verifiedCount, color: '#30D158' },
                              {
                                value: Math.max(
                                  0,
                                  c.activeCount - c.verifiedCount
                                ),
                                color: '#389BFF',
                              },
                            ],
                            maxCls
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })()
              )}
            </div>

            {/* Top Schools Visual Bars */}
            <div className="ios-glass-subcard rounded-[22px] p-4 sm:p-5 space-y-3">
              <h4 className="font-display text-sm font-bold text-white">
                School-wise Participation Bars ({analytics.schools.length} Schools)
              </h4>
              {analytics.schools.length === 0 ? (
                <p className="text-xs text-white/55">No schools recorded yet.</p>
              ) : (
                (() => {
                  const maxSch = Math.max(
                    1,
                    ...analytics.schools.map((s) => s.activeCount)
                  );
                  return (
                    <div className="space-y-3 text-xs max-h-72 overflow-y-auto pr-1">
                      {analytics.schools.map((s) => (
                        <div key={s.school} className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-white truncate">
                              {s.school}
                            </span>
                            <span className="text-white/80 font-semibold shrink-0 tabular-nums">
                              {s.activeCount} student
                              {s.activeCount === 1 ? '' : 's'}
                            </span>
                          </div>
                          {renderSvgStackedBar(
                            [{ value: s.activeCount, color: '#389BFF' }],
                            maxSch
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })()
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Subjects (#9 & #10) */}
      {activeTab === 'subjects' && (
        <div className="space-y-4 settings-slide-in">
          <div className="ios-glass-subcard rounded-[22px] overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-sm font-bold text-white">
                  Subject Enrollment Visual Chart (৯ নং বিষয় ও ১০ নং বিশেষ বিষয়)
                </h4>
                <p className="text-[11px] text-white/55">
                  Proportional enrollment bars — tap any subject to expand list or download Excel
                </p>
              </div>
              <div className="ios-segmented inline-flex items-center p-1 rounded-full gap-1">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'Regular (#9)', label: '৯) বিষয়' },
                    { id: 'Special (#10)', label: '১০) বিশেষ' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSubjectSectionFilter(opt.id)}
                    className={`min-h-[28px] px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                      subjectSectionFilter === opt.id
                        ? 'bg-white text-neutral-950'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-white/[0.08]">
              {(() => {
                const visibleSubjects = analytics.subjects
                  .filter(
                    (s) =>
                      subjectSectionFilter === 'all' ||
                      s.section === subjectSectionFilter
                  )
                  .sort((a, b) => b.activeCount - a.activeCount);
                const maxSubj = Math.max(
                  1,
                  ...visibleSubjects.map((s) => s.activeCount)
                );

                return visibleSubjects.map((row) => {
                  const rowKey = `${row.section}::${row.subject}`;
                  const isExpanded = expandedSubjectKey === rowKey;
                  const isSpecial = row.section === 'Special (#10)';

                  return (
                    <div key={rowKey} className="px-4 sm:px-5 py-3.5 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSubjectKey(isExpanded ? null : rowKey)
                          }
                          className="text-left flex flex-wrap items-center gap-2 min-w-0 cursor-pointer"
                        >
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${
                              isSpecial
                                ? 'bg-[#FF9F0A]/18 border-[#FF9F0A]/40 text-[#FFD60A]'
                                : 'bg-[#389BFF]/18 border-[#389BFF]/40 text-[#389BFF]'
                            }`}
                          >
                            {isSpecial ? '১০) বিশেষ বিষয়' : '৯) বিষয়'}
                          </span>
                          <span className="text-sm font-semibold text-white">
                            {row.subject}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full bg-white/[0.08] border border-white/15 text-[11px] font-bold text-white tabular-nums">
                            {row.activeCount} Enrolled
                          </span>
                        </button>

                        <div className="flex flex-wrap items-center gap-2.5 shrink-0 text-[11px]">
                          <span className="text-[#30D158] font-semibold tabular-nums">
                            {row.verifiedCount} Verified
                          </span>
                          {row.processingOrHoldCount > 0 && (
                            <span className="text-[#FFD60A] font-semibold tabular-nums">
                              · {row.processingOrHoldCount} Pending
                            </span>
                          )}
                          {allowExcelExport && row.records.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                exportParticipantsToExcel(
                                  row.records,
                                  event,
                                  `subject-${row.subject}`
                                )
                              }
                              className="ios-glass-pill min-h-[32px] px-3 py-1 rounded-full text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                            >
                              <FileSpreadsheet className="h-3 w-3 text-[#30D158]" />
                              <span>Excel</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {renderSvgStackedBar(
                        [
                          { value: row.verifiedCount, color: '#30D158' },
                          {
                            value: row.processingOrHoldCount,
                            color: '#FFD60A',
                          },
                        ],
                        maxSubj
                      )}

                      {isExpanded && (
                        <div className="rounded-[14px] bg-black/30 border border-white/10 p-3 space-y-1.5">
                          {row.records.length === 0 ? (
                            <p className="text-xs text-white/55">
                              No participants selected this subject yet.
                            </p>
                          ) : (
                            row.records.map((p) => (
                              <div
                                key={`${rowKey}-${p.id}`}
                                className="flex flex-wrap items-center justify-between gap-2 text-xs py-1 border-b border-white/[0.06] last:border-b-0"
                              >
                                <div className="flex flex-wrap items-center gap-2 min-w-0">
                                  <span className="font-mono font-bold text-[#30D158] tabular-nums">
                                    {p.passCode}
                                  </span>
                                  <span className="text-white font-medium">
                                    {p.nameEnglish || p.fullName}
                                  </span>
                                  {p.nameBengali && (
                                    <span className="text-white/60">
                                      ({p.nameBengali})
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 text-[11px] text-white/65 tabular-nums">
                                  <span>{p.division || p.tier}</span>
                                  <span>· {p.phone}</span>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Desk & Collector Visual Comparison */}
      {activeTab === 'collectors' && (
        <div className="ios-glass-subcard rounded-[22px] overflow-hidden settings-slide-in">
          <div className="px-4 sm:px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-display text-sm font-bold text-white flex items-center gap-2">
                <Users className="h-4 w-4 text-[#30D158]" />
                <span>Desk, Staff &amp; Collection Visual Analytics</span>
              </h4>
              <p className="text-[11px] text-white/55">
                Fee share (Cash vs Online) &amp; cash handover progress per staff desk
              </p>
            </div>
            <span className="text-xs font-bold text-[#30D158] tabular-nums">
              {analytics.collectors.length} Sources
            </span>
          </div>

          {analytics.collectors.length === 0 ? (
            <p className="p-6 text-center text-xs text-white/55">
              No submissions recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.08]">
              {(() => {
                const maxColFee = Math.max(
                  1,
                  ...analytics.collectors.map((item) => item.totalActiveInr)
                );
                return analytics.collectors.map((c) => {
                  const activeRecords = c.records.filter(
                    (p) => getScrutinyBucket(p, event) !== 'rejected'
                  );
                  const handoverPct =
                    c.cashInr > 0
                      ? Math.min(
                          100,
                          Math.round((c.cashHandedOverInr / c.cashInr) * 100)
                        )
                      : 0;
                  return (
                    <div
                      key={c.key}
                      className="px-4 sm:px-5 py-3.5 space-y-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-white">
                              {c.label}
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full bg-white/[0.08] border border-white/15 text-[11px] font-semibold text-white/85 tabular-nums">
                              {c.activeCount} Active
                            </span>
                          </div>
                          <p className="text-[11px] text-white/60 tabular-nums">
                            Verified:{' '}
                            <strong className="text-[#30D158]">
                              {c.verifiedCount}
                            </strong>{' '}
                            · Processing/Hold:{' '}
                            <strong className="text-[#FFD60A]">
                              {c.processingCount}
                            </strong>
                            {c.rejectedCount > 0
                              ? ` · Rejected: ${c.rejectedCount}`
                              : ''}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 shrink-0">
                          <div className="text-right text-xs tabular-nums">
                            <p className="font-bold text-white">
                              Total Fees: {formatInr(c.totalActiveInr)}
                            </p>
                            <p className="text-[11px] text-white/65">
                              Cash{' '}
                              <strong className="text-[#30D158]">
                                {formatInr(c.cashInr)}
                              </strong>
                              {c.cashInr > 0 || c.cashHandedOverInr > 0 ? (
                                <>
                                  {' '}
                                  (Admin{' '}
                                  <strong className="text-[#30D158]">
                                    {formatInr(c.cashHandedOverInr)}
                                  </strong>
                                  {' · '}
                                  Rem{' '}
                                  <strong
                                    className={
                                      c.cashRemainingInr > 0
                                        ? 'text-[#FFD60A]'
                                        : 'text-[#30D158]'
                                    }
                                  >
                                    {formatInr(c.cashRemainingInr)}
                                  </strong>
                                  )
                                </>
                              ) : null}{' '}
                              · Online{' '}
                              <strong className="text-[#389BFF]">
                                {formatInr(c.onlineInr)}
                              </strong>
                            </p>
                          </div>

                          {allowExcelExport && activeRecords.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                exportParticipantsToExcel(
                                  activeRecords,
                                  event,
                                  `desk-${c.label}`
                                )
                              }
                              className="ios-glass-pill min-h-[34px] px-3 py-1 rounded-full text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                            >
                              <FileSpreadsheet className="h-3.5 w-3.5 text-[#30D158]" />
                              <span>Excel</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[10px] text-white/60">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span>Collection Volume (Cash + Online)</span>
                            <span className="tabular-nums text-white/80 font-semibold">
                              {formatInr(c.totalActiveInr)}
                            </span>
                          </div>
                          {renderSvgStackedBar(
                            [
                              { value: c.cashInr, color: '#30D158' },
                              { value: c.onlineInr, color: '#389BFF' },
                            ],
                            maxColFee
                          )}
                        </div>

                        {c.cashInr > 0 && (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between">
                              <span>Cash Handover Progress</span>
                              <span className="tabular-nums text-[#30D158] font-semibold">
                                {handoverPct}% settled
                              </span>
                            </div>
                            {renderSvgStackedBar(
                              [
                                {
                                  value: c.cashHandedOverInr,
                                  color: '#30D158',
                                },
                                {
                                  value: Math.max(0, c.cashRemainingInr),
                                  color: '#FFD60A',
                                },
                              ],
                              c.cashInr
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          )}
        </div>
      )}

      {/* Admin-Only Stage Results & Top 5 Prizes Tab */}
      {activeTab === 'stage_prizes' && isAdmin && stageState && stagePrizeAnalytics && (
        <div className="space-y-4 settings-slide-in">
          <div className="ios-glass-subcard rounded-[22px] p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="font-display text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-[#FFD60A]" />
                  <span>Stage Results &amp; Top 5 Prize Report</span>
                </h4>
                <span className="px-2.5 py-0.5 rounded-full bg-[#389BFF]/18 border border-[#389BFF]/35 text-[11px] font-semibold text-[#70B5FF]">
                  Active Rule: Top {stagePrizeAnalytics.prizeTopCount} · Top 5 Tracked
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#FFD60A]/15 border border-[#FFD60A]/35 text-[11px] font-semibold text-[#FFD60A]">
                  Special (#10):{' '}
                  {stagePrizeAnalytics.specialMode === 'without_score'
                    ? 'Without Score (Direct Prize)'
                    : 'Score Based'}
                </span>
              </div>
              <p className="text-xs text-white/60">
                Confidential Admin Report · Tracks 1st, 2nd, 3rd, 4th &amp; 5th rank winners across every Subject &amp; Division, plus Special (#10) prizes.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onOpenStageResults && (
                <button
                  type="button"
                  onClick={onOpenStageResults}
                  className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#389BFF] hover:bg-[#52A8FF] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Edit Scores &amp; Results</span>
                </button>
              )}

              {allowExcelExport && (
                <button
                  type="button"
                  onClick={() => exportStageResultsWorkbook(event, stageState)}
                  className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>Export Top 5 Results Excel</span>
                </button>
              )}
            </div>
          </div>

          {/* Top 1-5 Position Breakdown */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              {
                label: '1st Prize',
                count: stagePrizeAnalytics.top5RankCounts.r1,
                tone: 'border-[#FFD60A]/40 bg-[#FFD60A]/[0.08] text-[#FFD60A]',
              },
              {
                label: '2nd Prize',
                count: stagePrizeAnalytics.top5RankCounts.r2,
                tone: 'border-white/20 bg-white/[0.06] text-white',
              },
              {
                label: '3rd Prize',
                count: stagePrizeAnalytics.top5RankCounts.r3,
                tone: 'border-[#FF9F0A]/35 bg-[#FF9F0A]/[0.08] text-[#FF9F0A]',
              },
              {
                label: '4th Prize (Top 5)',
                count: stagePrizeAnalytics.top5RankCounts.r4,
                tone: 'border-[#389BFF]/35 bg-[#389BFF]/[0.08] text-[#70B5FF]',
              },
              {
                label: '5th Prize (Top 5)',
                count: stagePrizeAnalytics.top5RankCounts.r5,
                tone: 'border-[#30D158]/35 bg-[#30D158]/[0.08] text-[#30D158]',
              },
              {
                label: 'Prizes Given',
                count: `${stagePrizeAnalytics.prizesGivenCount}/${stagePrizeAnalytics.winnersTotalCount}`,
                tone: 'border-white/15 bg-black/25 text-white',
              },
            ].map((card) => (
              <div
                key={card.label}
                className={`rounded-[18px] border p-3.5 space-y-1 ${card.tone}`}
              >
                <p className="text-[10px] font-semibold uppercase tracking-wider opacity-80">
                  {card.label}
                </p>
                <p className="font-display text-xl font-bold tabular-nums">
                  {card.count}
                </p>
              </div>
            ))}
          </div>

          {/* Subject & Division Top 5 Prize Standings */}
          {stagePrizeAnalytics.allGroups.filter((g) => g.top5Rows.length > 0)
            .length === 0 ? (
            <div className="ios-glass-subcard rounded-[20px] p-8 text-center text-xs text-white/65 space-y-3">
              <p>
                {stageState.lineup.length === 0
                  ? 'No performers have been scheduled in Stage Lineup yet. Plan contestants in "Stage & Announcer -> Plan Event & Subjects" or enter scores in Result Score.'
                  : 'No Top 5 standings available yet. Scores locked by Judges or entered by Admin in Result Score (or Special #10 performances in Without-Score mode) will appear here automatically.'}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {stageState.lineup.length === 0 && onOpenStagePlan && (
                  <button
                    type="button"
                    onClick={onOpenStagePlan}
                    className="min-h-[34px] px-4 py-1.5 rounded-full bg-[#389BFF] hover:bg-[#52A8FF] text-neutral-950 text-xs font-bold cursor-pointer"
                  >
                    Plan Event &amp; Subjects
                  </button>
                )}
                {onOpenStageResults && (
                  <button
                    type="button"
                    onClick={onOpenStageResults}
                    className="min-h-[34px] px-4 py-1.5 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold cursor-pointer"
                  >
                    Open Result Score ({stageState.lineup.length} Planned)
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {stagePrizeAnalytics.allGroups
                .filter((g) => g.top5Rows.length > 0)
                .map((group) => (
                  <div
                    key={`${group.subject}|||${group.division}`}
                    className="ios-glass-subcard rounded-[20px] overflow-hidden"
                  >
                    <div className="px-4 py-3 bg-white/[0.04] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h5 className="text-sm font-bold text-white">
                          {group.subject}{' '}
                          <span className="text-[#FFD60A]">
                            · {group.division}
                          </span>
                        </h5>
                        <p className="text-[11px] text-white/55">
                          {group.section} · Showing Top 5 Standings ({group.top5Rows.length})
                        </p>
                      </div>
                    </div>
                    <div className="divide-y divide-white/[0.08]">
                      {group.top5Rows.map((row) => (
                        <div
                          key={row.item.id}
                          className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex items-center gap-2.5">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                                row.isSpecialNoScore
                                  ? 'bg-[#389BFF]/20 text-[#70B5FF] border border-[#389BFF]/35'
                                  : row.rank === 1
                                  ? 'bg-[#FFD60A]/25 text-[#FFD60A] border border-[#FFD60A]/45'
                                  : row.rank !== null && row.rank <= 3
                                  ? 'bg-white/[0.1] text-white border border-white/20'
                                  : 'bg-[#30D158]/15 text-[#30D158] border border-[#30D158]/30'
                              }`}
                            >
                              {row.isEligibleWinner
                                ? row.effectivePrizeTitle
                                : row.suggestedPrizeTitle}
                            </span>
                            <span className="font-mono font-bold text-[#FFD60A] shrink-0">
                              {row.item.passCode}
                            </span>
                            <div className="min-w-0">
                              <p className="font-semibold text-white truncate">
                                {row.item.participantName}
                              </p>
                              <p className="text-[10px] text-white/55 truncate">
                                {row.item.studentClass || '—'} ·{' '}
                                {row.item.schoolName || '—'}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <span className="font-mono text-[11px] text-white/80 tabular-nums">
                              {row.isSpecialNoScore
                                ? 'Direct Award'
                                : `Total ${row.lockedTotal} (Avg ${row.lockedAvg})`}
                            </span>
                            {isAdmin && !readOnly && onTogglePrizeGiven ? (
                              <button
                                type="button"
                                disabled={prizeActionBusyId === row.item.id}
                                onClick={() =>
                                  void onTogglePrizeGiven(
                                    row.item.id,
                                    row.effectivePrizeTitle ||
                                      row.suggestedPrizeTitle,
                                    !row.prizeGiven
                                  )
                                }
                                className={`min-h-[28px] px-2.5 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                                  row.prizeGiven
                                    ? 'bg-[#30D158]/20 border border-[#30D158]/40 text-[#30D158]'
                                    : 'bg-[#FFD60A] hover:bg-[#FFE042] text-neutral-950'
                                }`}
                              >
                                <Check className="h-3 w-3" />
                                <span>
                                  {prizeActionBusyId === row.item.id
                                    ? 'Saving...'
                                    : row.prizeGiven
                                    ? 'Given ✓'
                                    : 'Give Prize'}
                                </span>
                              </button>
                            ) : (
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  row.prizeGiven
                                    ? 'bg-[#30D158]/20 border border-[#30D158]/40 text-[#30D158]'
                                    : row.isEligibleWinner
                                    ? 'bg-[#FFD60A]/15 border border-[#FFD60A]/35 text-[#FFD60A]'
                                    : 'bg-white/[0.06] border border-white/12 text-white/60'
                                }`}
                              >
                                {row.prizeGiven
                                  ? 'Given ✓'
                                  : row.isEligibleWinner
                                  ? 'Pending'
                                  : 'Top 5 Tier'}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 5: Custom Filter & Export */}
      {activeTab === 'filter_export' && (
        <div className="space-y-4 settings-slide-in">
          <div className="ios-glass-subcard rounded-[22px] p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-display text-sm font-bold text-white">
                Custom Report Filter &amp; Excel Builder
              </h4>
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs font-semibold text-[#389BFF] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Filters</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="relative">
                <Search className="h-4 w-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={filterSearch}
                  onChange={(e) => setFilterSearch(e.target.value)}
                  placeholder="Search name, phone, SU27 code, school..."
                  className="ios-input w-full min-h-[42px] pl-9 pr-3.5 text-xs"
                />
              </div>

              <select
                value={filterStatus}
                onChange={(e) =>
                  setFilterStatus(
                    e.target.value as typeof filterStatus
                  )
                }
                aria-label="Filter by status"
                className="ios-input w-full min-h-[42px] px-3 text-xs bg-[#161a24]"
              >
                <option value="active_all">All Active (Excl. Rejected)</option>
                <option value="verified">Verified / Approved Only</option>
                <option value="processing">Processing Only</option>
                <option value="correction">Hold / Correction Only</option>
                <option value="rejected">Rejected Only</option>
                <option value="all">Everything (Incl. Rejected)</option>
              </select>

              <select
                value={filterPayment}
                onChange={(e) =>
                  setFilterPayment(e.target.value as typeof filterPayment)
                }
                aria-label="Filter by payment mode"
                className="ios-input w-full min-h-[42px] px-3 text-xs bg-[#161a24]"
              >
                <option value="all">All Payment Modes</option>
                <option value="Cash">Cash Counter Only</option>
                <option value="Online">All Online Only</option>
                <option value="razorpay">Online · Razorpay</option>
                <option value="upi_qr">Online · UPI / QR Screenshot</option>
              </select>

              <select
                value={filterDivision}
                onChange={(e) => setFilterDivision(e.target.value)}
                aria-label="Filter by division"
                className="ios-input w-full min-h-[42px] px-3 text-xs bg-[#161a24]"
              >
                <option value="all">All Divisions (৮ নং)</option>
                {analytics.divisions.map((d) => (
                  <option key={d.division} value={d.division}>
                    {d.division} ({d.activeCount})
                  </option>
                ))}
              </select>

              <select
                value={filterSubject}
                onChange={(e) => setFilterSubject(e.target.value)}
                aria-label="Filter by subject"
                className="ios-input w-full min-h-[42px] px-3 text-xs bg-[#161a24]"
              >
                <option value="all">All Subjects (#9 &amp; #10)</option>
                {allSubjectFilterOptions.map((sub) => (
                  <option key={sub} value={sub}>
                    {sub}
                  </option>
                ))}
              </select>

              <select
                value={filterCollector}
                onChange={(e) => setFilterCollector(e.target.value)}
                aria-label="Filter by submitted desk"
                className="ios-input w-full min-h-[42px] px-3 text-xs bg-[#161a24]"
              >
                <option value="all">All Desks &amp; Submitters</option>
                {analytics.collectors.map((c) => (
                  <option key={c.key} value={c.label}>
                    {c.label} ({c.totalCount})
                  </option>
                ))}
              </select>
            </div>

            <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
                <span className="px-3 py-1 rounded-full bg-white/[0.08] border border-white/15 font-bold text-white">
                  {filteredRecords.length} Matching Records
                </span>
                <span className="text-[#30D158] font-semibold">
                  Verified: {filteredTotals.verifiedCount} (
                  {formatInr(filteredTotals.verifiedInr)})
                </span>
                {filteredTotals.pendingInr > 0 && (
                  <span className="text-[#FFD60A] font-semibold">
                    In Review: {formatInr(filteredTotals.pendingInr)}
                  </span>
                )}
                <span className="text-white/80 font-bold">
                  Total: {formatInr(filteredTotals.totalInr)}
                </span>
              </div>

              {allowExcelExport && filteredRecords.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    exportParticipantsToExcel(
                      filteredRecords,
                      event,
                      'filtered-report'
                    )
                  }
                  className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>Download Filtered Excel</span>
                </button>
              )}
            </div>
          </div>

          <div className="ios-glass-subcard rounded-[22px] divide-y divide-white/[0.08] overflow-hidden">
            {filteredRecords.length === 0 ? (
              <p className="p-6 text-center text-xs text-white/55">
                No records match the current filters.
              </p>
            ) : (
              filteredRecords.slice(0, 120).map((p) => {
                const bucket = getScrutinyBucket(p, event);
                const fee = getParticipantFeeAmount(p, event);
                const statusBadge =
                  bucket === 'verified'
                    ? 'bg-[#30D158]/20 text-[#30D158] border-[#30D158]/40'
                    : bucket === 'processing'
                    ? 'bg-[#FF453A]/20 text-[#FF6961] border-[#FF453A]/40'
                    : bucket === 'correction'
                    ? 'bg-[#FF9F0A]/20 text-[#FFD60A] border-[#FF9F0A]/40'
                    : 'bg-white/[0.08] text-white/60 border-white/15';

                return (
                  <div
                    key={p.id}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-[#30D158] tabular-nums">
                          {p.passCode}
                        </span>
                        <span className="text-sm font-semibold text-white">
                          {p.nameEnglish || p.fullName}
                        </span>
                        {p.nameBengali && (
                          <span className="text-white/65">({p.nameBengali})</span>
                        )}
                      </div>
                      <p className="text-[11px] text-white/60">
                        {p.division || p.tier} · {p.phone}
                        {(p.subjects?.length || p.specialSubjects?.length) ? (
                          <span>
                            {' · '}
                            {[
                              ...(p.subjects || []),
                              ...(p.specialSubjects || []),
                            ].join(', ')}
                          </span>
                        ) : null}
                      </p>
                      <p className="text-[11px] text-white/45">
                        Submitted by {formatSubmittedByLabel(p, event)} ·{' '}
                        {new Date(p.registeredAt).toLocaleString()}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <span className="font-mono font-bold text-white tabular-nums">
                        {p.paymentMethod} {formatInr(fee)}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold uppercase ${statusBadge}`}
                      >
                        {p.formStatus || bucket}
                      </span>
                      {onOpenParticipant && !readOnly && (
                        <button
                          type="button"
                          onClick={() => onOpenParticipant(p.passCode)}
                          className="min-h-[30px] px-3 py-1 rounded-full bg-[#389BFF]/18 hover:bg-[#389BFF]/32 border border-[#389BFF]/40 text-[11px] font-semibold text-[#8EC8FF] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="h-3 w-3" />
                          <span>Edit / Scrutiny</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            {filteredRecords.length > 120 && (
              <div className="px-4 py-2.5 text-center text-[11px] text-white/55">
                Showing first 120 of {filteredRecords.length} matching records. Use Download Filtered Excel for the complete list.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
