import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Banknote,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CreditCard,
  Edit3,
  Eye,
  FileSpreadsheet,
  Landmark,
  Lock,
  MoreVertical,
  Plus,
  Receipt,
  Search,
  ShieldCheck,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  formatSubmittedByLabel,
  getCollectorLedgerIdentity,
  getParticipantFeeAmount,
} from '../data/eventDefaults';
import {
  AccountLedgerEntry,
  CashHandoverRecord,
  EventConfig,
  OnlineSettlementRecord,
  ParticipantRecord,
} from '../types/event';
import {
  exportParticipantsToExcel,
  exportPaymentLedgerWorkbook,
} from '../utils/exportParticipantsExcel';

type PaymentPanelTab =
  | 'account_balance'
  | 'online_verified'
  | 'cash_ledger'
  | 'income_expenses';
type DatePreset = 'all' | 'today' | 'yesterday' | '7d' | 'custom';

interface PendingPaymentsPanelProps {
  event: EventConfig;
  participants: ParticipantRecord[];
  readOnly?: boolean;
  allowExcelExport?: boolean;
  currentOperatorLabel?: string;
  onConfirmPayment: (participantId: string) => void;
  onUpdateParticipant: (
    participantId: string,
    updates: Partial<ParticipantRecord>
  ) => void;
  onUpdateEvent?: (updater: (prev: EventConfig) => EventConfig) => void;
}

interface CollectorLedgerEntry {
  collectorKey: string;
  collectorLabel: string;
  filteredForms: ParticipantRecord[];
  filteredCashInr: number;
  filteredHandoverInr: number;
  filteredRemainingInr: number;
  overallCashInr: number;
  overallHandoverInr: number;
  overallRemainingInr: number;
  handovers: CashHandoverRecord[];
  filteredHandovers: CashHandoverRecord[];
}

const INCOME_CATEGORIES = [
  'Sponsorship',
  'Donation',
  'Committee Fund',
  'Stall / Ad Fee',
  'Opening Balance',
  'Other Receipt',
  'Other',
];

const EXPENSE_CATEGORIES = [
  'Stage & Sound',
  'Decoration / Pandal',
  'Prizes & Trophies',
  'Printing & Forms',
  'Food & Refreshments',
  'Judges & Guests',
  'Generator / Electricity',
  'Misc Expense',
  'Other',
];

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
  const todayStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    0,
    0,
    0,
    0
  ).getTime();
  const todayEnd = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    23,
    59,
    59,
    999
  ).getTime();

  if (preset === 'today') {
    return {
      startMs: todayStart,
      endMs: todayEnd,
      label: `Today (${toLocalDateInputValue(todayStart)})`,
    };
  }
  if (preset === 'yesterday') {
    const yStart = todayStart - 86400000;
    const yEnd = todayStart - 1;
    return {
      startMs: yStart,
      endMs: yEnd,
      label: `Yesterday (${toLocalDateInputValue(yStart)})`,
    };
  }
  if (preset === '7d') {
    const start7 = todayStart - 6 * 86400000;
    return {
      startMs: start7,
      endMs: todayEnd,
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
    customFrom && customTo
      ? `${customFrom} to ${customTo}`
      : customFrom
      ? `From ${customFrom}`
      : customTo
      ? `Up to ${customTo}`
      : 'Custom Range';
  return { startMs, endMs, label };
}

function isTimestampInRange(
  ts: number,
  startMs: number | null,
  endMs: number | null
): boolean {
  if (startMs !== null && ts < startMs) return false;
  if (endMs !== null && ts > endMs) return false;
  return true;
}

function isRejectedParticipant(p: ParticipantRecord): boolean {
  const lower = (p.formStatus || '').toLowerCase();
  return lower.includes('reject') || lower.includes('cancel');
}

function isRazorpayAutoVerified(p: ParticipantRecord): boolean {
  if (p.paymentMethod === 'Cash') return false;
  if (p.razorpaySignatureVerified || p.razorpayPaymentId) return true;
  return (p.paymentChannel || '').toLowerCase().includes('razorpay');
}

export const PendingPaymentsPanel: React.FC<PendingPaymentsPanelProps> = ({
  event,
  participants,
  readOnly = false,
  allowExcelExport = true,
  currentOperatorLabel,
  onUpdateEvent,
}) => {
  const [activeTab, setActiveTab] = useState<PaymentPanelTab>('account_balance');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customFrom, setCustomFrom] = useState(() =>
    toLocalDateInputValue(Date.now())
  );
  const [customTo, setCustomTo] = useState(() =>
    toLocalDateInputValue(Date.now())
  );
  const [onlineSearch, setOnlineSearch] = useState('');
  const [expandedCollectorKey, setExpandedCollectorKey] = useState<string | null>(
    null
  );
  const [ledgerFilterKind, setLedgerFilterKind] = useState<
    'all' | 'income' | 'expense'
  >('all');

  // Cash Handover modal state
  const [handoverTarget, setHandoverTarget] =
    useState<CollectorLedgerEntry | null>(null);
  const [editingHandoverRecord, setEditingHandoverRecord] =
    useState<CashHandoverRecord | null>(null);
  const [handoverAmountInput, setHandoverAmountInput] = useState('');
  const [handoverNoteInput, setHandoverNoteInput] = useState('');
  const [handoverError, setHandoverError] = useState('');
  const [handoverConfirmStep, setHandoverConfirmStep] = useState(false);

  // Online Settlement modal state (batch, multi-select, single, or edit)
  const [showOnlineSettleModal, setShowOnlineSettleModal] = useState(false);
  const [onlineSettleParticipant, setOnlineSettleParticipant] =
    useState<ParticipantRecord | null>(null);
  const [onlineBatchSelectedIds, setOnlineBatchSelectedIds] = useState<
    string[] | null
  >(null);
  const [editingOnlineSettlement, setEditingOnlineSettlement] =
    useState<OnlineSettlementRecord | null>(null);
  const [onlineSettleAmountInput, setOnlineSettleAmountInput] = useState('');
  const [onlineSettleRefInput, setOnlineSettleRefInput] = useState('');
  const [onlineSettleNoteInput, setOnlineSettleNoteInput] = useState('');
  const [onlineSettleError, setOnlineSettleError] = useState('');
  const [onlineSettleConfirmStep, setOnlineSettleConfirmStep] = useState(false);
  const [selectedOnlineIds, setSelectedOnlineIds] = useState<string[]>([]);
  const [onlineDateFilter, setOnlineDateFilter] = useState<string>('all');

  // Other Income / Expense modal state
  const [ledgerModalKind, setLedgerModalKind] = useState<
    'income' | 'expense' | null
  >(null);
  const [editingLedgerEntry, setEditingLedgerEntry] =
    useState<AccountLedgerEntry | null>(null);
  const [entryTitle, setEntryTitle] = useState('');
  const [entryCategory, setEntryCategory] = useState('');
  const [entryCustomCategory, setEntryCustomCategory] = useState('');
  const [entryMode, setEntryMode] = useState<'Cash' | 'Online'>('Cash');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryParty, setEntryParty] = useState('');
  const [entryNote, setEntryNote] = useState('');
  const [entryError, setEntryError] = useState('');
  const [ledgerConfirmStep, setLedgerConfirmStep] = useState(false);

  // Row 3-dot menu & 2nd-confirm delete state
  const [openRowMenuKey, setOpenRowMenuKey] = useState<string | null>(null);
  const [openRowMenuUp, setOpenRowMenuUp] = useState(false);
  const toggleRowMenu = (
    menuKey: string,
    triggerEl: HTMLElement | null,
    isLastItem: boolean
  ) => {
    if (openRowMenuKey === menuKey) {
      setOpenRowMenuKey(null);
      return;
    }
    let shouldOpenUp = isLastItem;
    if (triggerEl && typeof window !== 'undefined') {
      const rect = triggerEl.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      if (spaceBelow < 150 && spaceAbove >= 110) {
        shouldOpenUp = true;
      } else if (isLastItem && spaceAbove >= 110) {
        shouldOpenUp = true;
      } else if (spaceBelow < 150 && spaceAbove > spaceBelow) {
        shouldOpenUp = true;
      } else {
        shouldOpenUp = false;
      }
    }
    setOpenRowMenuUp(shouldOpenUp);
    setOpenRowMenuKey(menuKey);
  };
  const [pendingDeleteItem, setPendingDeleteItem] = useState<{
    kind: 'online_settlement' | 'handover' | 'ledger_entry';
    id: string;
    title: string;
    subtitle?: string;
    amountLabel: string;
  } | null>(null);

  // Online Auto-Verify card-detail view state (matching previous queue card style)
  const [selectedOnlineId, setSelectedOnlineId] = useState<string | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [proofPreview, setProofPreview] = useState<ParticipantRecord | null>(
    null
  );

  const operatorName =
    currentOperatorLabel?.trim() ||
    event.organizerDeskName?.trim() ||
    event.organizerUsername ||
    'Admin';

  const dateBounds = useMemo(
    () => getDateRangeBounds(datePreset, customFrom, customTo),
    [datePreset, customFrom, customTo]
  );

  const allHandovers = useMemo(
    () =>
      [...(event.cashHandovers || [])].sort(
        (a, b) => b.receivedAt - a.receivedAt
      ),
    [event.cashHandovers]
  );

  const allOnlineSettlements = useMemo(
    () =>
      [...(event.onlineSettlements || [])].sort(
        (a, b) => b.receivedAt - a.receivedAt
      ),
    [event.onlineSettlements]
  );

  const allAccountEntries = useMemo(
    () =>
      [...(event.accountLedgerEntries || [])].sort(
        (a, b) => b.occurredAt - a.occurredAt
      ),
    [event.accountLedgerEntries]
  );

  const filteredParticipants = useMemo(
    () =>
      participants.filter((p) =>
        isTimestampInRange(p.registeredAt, dateBounds.startMs, dateBounds.endMs)
      ),
    [participants, dateBounds.startMs, dateBounds.endMs]
  );

  // All Online Auto-Verified / Confirmed Online registrations (non-rejected)
  const allOnlineVerifiedParticipants = useMemo(
    () =>
      [...participants]
        .filter(
          (p) =>
            p.paymentMethod === 'Online' &&
            p.paymentStatus !== 'processing' &&
            !isRejectedParticipant(p)
        )
        .sort((a, b) => b.registeredAt - a.registeredAt),
    [participants]
  );

  const onlineVerifiedParticipants = useMemo(
    () =>
      allOnlineVerifiedParticipants.filter((p) =>
        isTimestampInRange(p.registeredAt, dateBounds.startMs, dateBounds.endMs)
      ),
    [allOnlineVerifiedParticipants, dateBounds.startMs, dateBounds.endMs]
  );

  const linkedSettlementByParticipantId = useMemo(() => {
    const m = new Map<string, OnlineSettlementRecord>();
    for (const s of allOnlineSettlements) {
      if (s.participantId && !m.has(s.participantId)) {
        m.set(s.participantId, s);
      }
    }
    return m;
  }, [allOnlineSettlements]);

  const filteredOnlineSettlements = useMemo(
    () =>
      allOnlineSettlements.filter((s) =>
        isTimestampInRange(s.receivedAt, dateBounds.startMs, dateBounds.endMs)
      ),
    [allOnlineSettlements, dateBounds.startMs, dateBounds.endMs]
  );

  const onlineSummary = useMemo(() => {
    let razorpayCount = 0;
    let razorpayInr = 0;
    let upiQrCount = 0;
    let upiQrInr = 0;
    for (const p of onlineVerifiedParticipants) {
      const fee = getParticipantFeeAmount(p, event);
      if (isRazorpayAutoVerified(p)) {
        razorpayCount += 1;
        razorpayInr += fee;
      } else {
        upiQrCount += 1;
        upiQrInr += fee;
      }
    }
    const grossFilteredInr = razorpayInr + upiQrInr;
    const confirmedFilteredInr = filteredOnlineSettlements.reduce(
      (sum, s) => sum + s.amount,
      0
    );

    const grossOverallInr = allOnlineVerifiedParticipants.reduce(
      (sum, p) => sum + getParticipantFeeAmount(p, event),
      0
    );
    const confirmedOverallInr = allOnlineSettlements.reduce(
      (sum, s) => sum + s.amount,
      0
    );

    return {
      totalCount: onlineVerifiedParticipants.length,
      grossFilteredInr,
      confirmedFilteredInr,
      unsettledFilteredInr: Math.max(0, grossFilteredInr - confirmedFilteredInr),
      grossOverallInr,
      confirmedOverallInr,
      unsettledOverallInr: Math.max(0, grossOverallInr - confirmedOverallInr),
      razorpayCount,
      razorpayInr,
      upiQrCount,
      upiQrInr,
    };
  }, [
    onlineVerifiedParticipants,
    allOnlineVerifiedParticipants,
    filteredOnlineSettlements,
    allOnlineSettlements,
    event,
  ]);

  const availableOnlineDates = useMemo(() => {
    const map = new Map<
      string,
      { dateKey: string; totalCount: number; unsettledCount: number }
    >();
    for (const p of onlineVerifiedParticipants) {
      const dateKey = toLocalDateInputValue(p.registeredAt);
      const existing = map.get(dateKey) || {
        dateKey,
        totalCount: 0,
        unsettledCount: 0,
      };
      existing.totalCount += 1;
      if (!linkedSettlementByParticipantId.has(p.id)) {
        existing.unsettledCount += 1;
      }
      map.set(dateKey, existing);
    }
    return Array.from(map.values()).sort((a, b) =>
      b.dateKey.localeCompare(a.dateKey)
    );
  }, [onlineVerifiedParticipants, linkedSettlementByParticipantId]);

  const searchedOnlineVerified = useMemo(() => {
    const q = onlineSearch.trim().toLowerCase();
    return onlineVerifiedParticipants.filter((p) => {
      if (
        onlineDateFilter !== 'all' &&
        toLocalDateInputValue(p.registeredAt) !== onlineDateFilter
      ) {
        return false;
      }
      if (!q) return true;
      return [
        p.passCode,
        p.fullName,
        p.nameEnglish || '',
        p.nameBengali || '',
        p.phone,
        p.razorpayPaymentId || '',
        p.razorpayOrderId || '',
        p.paymentRef || '',
        p.paymentUniqueCode || '',
        p.paymentChannel || '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [onlineVerifiedParticipants, onlineSearch, onlineDateFilter]);

  const onlineGroupedByDate = useMemo(() => {
    const groups = new Map<string, ParticipantRecord[]>();
    for (const p of searchedOnlineVerified) {
      const dk = toLocalDateInputValue(p.registeredAt);
      const arr = groups.get(dk);
      if (arr) arr.push(p);
      else groups.set(dk, [p]);
    }
    return Array.from(groups.entries()).sort((a, b) =>
      b[0].localeCompare(a[0])
    );
  }, [searchedOnlineVerified]);

  const unsettledSearchedOnline = useMemo(
    () =>
      searchedOnlineVerified.filter(
        (p) => !linkedSettlementByParticipantId.has(p.id)
      ),
    [searchedOnlineVerified, linkedSettlementByParticipantId]
  );

  const selectedUnsettledOnline = useMemo(() => {
    const idSet = new Set(selectedOnlineIds);
    return unsettledSearchedOnline.filter((p) => idSet.has(p.id));
  }, [unsettledSearchedOnline, selectedOnlineIds]);

  const selectedOnlineTotalInr = useMemo(
    () =>
      selectedUnsettledOnline.reduce(
        (sum, p) => sum + getParticipantFeeAmount(p, event),
        0
      ),
    [selectedUnsettledOnline, event]
  );

  const allFilteredUnsettledSelected =
    unsettledSearchedOnline.length > 0 &&
    unsettledSearchedOnline.every((p) => selectedOnlineIds.includes(p.id));

  const toggleSelectOnlineRow = (participantId: string) => {
    setSelectedOnlineIds((prev) =>
      prev.includes(participantId)
        ? prev.filter((id) => id !== participantId)
        : [...prev, participantId]
    );
  };

  const toggleSelectAllFilteredUnsettled = () => {
    const filteredIds = unsettledSearchedOnline.map((p) => p.id);
    if (filteredIds.length === 0) return;
    if (allFilteredUnsettledSelected) {
      const dropSet = new Set(filteredIds);
      setSelectedOnlineIds((prev) => prev.filter((id) => !dropSet.has(id)));
    } else {
      setSelectedOnlineIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  const toggleSelectDateGroup = (dateItems: ParticipantRecord[]) => {
    const groupUnsettledIds = dateItems
      .filter((p) => !linkedSettlementByParticipantId.has(p.id))
      .map((p) => p.id);
    if (groupUnsettledIds.length === 0) return;
    const allGroupSelected = groupUnsettledIds.every((id) =>
      selectedOnlineIds.includes(id)
    );
    if (allGroupSelected) {
      const dropSet = new Set(groupUnsettledIds);
      setSelectedOnlineIds((prev) => prev.filter((id) => !dropSet.has(id)));
    } else {
      setSelectedOnlineIds((prev) =>
        Array.from(new Set([...prev, ...groupUnsettledIds]))
      );
    }
  };

  // Cash Ledger aggregation per collector ID
  const cashLedgerData = useMemo(() => {
    const map = new Map<string, CollectorLedgerEntry>();

    const ensureEntry = (key: string, label: string): CollectorLedgerEntry => {
      let existing = map.get(key);
      if (!existing) {
        existing = {
          collectorKey: key,
          collectorLabel: label,
          filteredForms: [],
          filteredCashInr: 0,
          filteredHandoverInr: 0,
          filteredRemainingInr: 0,
          overallCashInr: 0,
          overallHandoverInr: 0,
          overallRemainingInr: 0,
          handovers: [],
          filteredHandovers: [],
        };
        map.set(key, existing);
      }
      return existing;
    };

    const allCashActive = participants.filter(
      (p) => p.paymentMethod === 'Cash' && !isRejectedParticipant(p)
    );

    for (const p of allCashActive) {
      const identity = getCollectorLedgerIdentity(p, event);
      const entry = ensureEntry(identity.key, identity.label);
      const fee = getParticipantFeeAmount(p, event);
      entry.overallCashInr += fee;
      if (
        isTimestampInRange(p.registeredAt, dateBounds.startMs, dateBounds.endMs)
      ) {
        entry.filteredForms.push(p);
        entry.filteredCashInr += fee;
      }
    }

    for (const h of allHandovers) {
      const entry = ensureEntry(h.collectorKey, h.collectorLabel);
      entry.handovers.push(h);
      entry.overallHandoverInr += h.amount;
      if (
        isTimestampInRange(h.receivedAt, dateBounds.startMs, dateBounds.endMs)
      ) {
        entry.filteredHandovers.push(h);
        entry.filteredHandoverInr += h.amount;
      }
    }

    const list = Array.from(map.values())
      .map((item) => {
        item.filteredForms.sort((a, b) => b.registeredAt - a.registeredAt);
        item.filteredRemainingInr =
          item.filteredCashInr - item.filteredHandoverInr;
        item.overallRemainingInr = item.overallCashInr - item.overallHandoverInr;
        return item;
      })
      .filter(
        (item) =>
          item.filteredForms.length > 0 ||
          item.filteredHandovers.length > 0 ||
          datePreset === 'all'
      )
      .sort(
        (a, b) =>
          b.overallRemainingInr - a.overallRemainingInr ||
          b.filteredCashInr - a.filteredCashInr
      );

    let filteredCashCount = 0;
    let filteredCashTotalInr = 0;
    let filteredHandoverTotalInr = 0;
    let overallCashTotalInr = 0;
    let overallHandoverTotalInr = 0;

    for (const row of map.values()) {
      filteredCashCount += row.filteredForms.length;
      filteredCashTotalInr += row.filteredCashInr;
      filteredHandoverTotalInr += row.filteredHandoverInr;
      overallCashTotalInr += row.overallCashInr;
      overallHandoverTotalInr += row.overallHandoverInr;
    }

    return {
      rows: list,
      filteredCashCount,
      filteredCashTotalInr,
      filteredHandoverTotalInr,
      filteredRemainingTotalInr: Math.max(
        0,
        filteredCashTotalInr - filteredHandoverTotalInr
      ),
      overallHandoverTotalInr,
      overallRemainingTotalInr: Math.max(
        0,
        overallCashTotalInr - overallHandoverTotalInr
      ),
      filteredCashParticipants: filteredParticipants
        .filter((p) => p.paymentMethod === 'Cash' && !isRejectedParticipant(p))
        .sort((a, b) => b.registeredAt - a.registeredAt),
    };
  }, [
    participants,
    filteredParticipants,
    allHandovers,
    event,
    dateBounds.startMs,
    dateBounds.endMs,
    datePreset,
  ]);

  // Other Income & Expenses aggregation
  const filteredAccountEntries = useMemo(
    () =>
      allAccountEntries.filter((e) =>
        isTimestampInRange(e.occurredAt, dateBounds.startMs, dateBounds.endMs)
      ),
    [allAccountEntries, dateBounds.startMs, dateBounds.endMs]
  );

  const accountBalanceSummary = useMemo(() => {
    let filteredOtherIncomeCash = 0;
    let filteredOtherIncomeOnline = 0;
    let filteredOtherIncomeCount = 0;
    let filteredExpenseCash = 0;
    let filteredExpenseOnline = 0;
    let filteredExpenseCount = 0;

    for (const e of filteredAccountEntries) {
      if (e.kind === 'income') {
        filteredOtherIncomeCount += 1;
        if (e.mode === 'Cash') filteredOtherIncomeCash += e.amount;
        else filteredOtherIncomeOnline += e.amount;
      } else {
        filteredExpenseCount += 1;
        if (e.mode === 'Cash') filteredExpenseCash += e.amount;
        else filteredExpenseOnline += e.amount;
      }
    }

    let overallOtherIncomeCash = 0;
    let overallOtherIncomeOnline = 0;
    let overallExpenseCash = 0;
    let overallExpenseOnline = 0;

    for (const e of allAccountEntries) {
      if (e.kind === 'income') {
        if (e.mode === 'Cash') overallOtherIncomeCash += e.amount;
        else overallOtherIncomeOnline += e.amount;
      } else {
        if (e.mode === 'Cash') overallExpenseCash += e.amount;
        else overallExpenseOnline += e.amount;
      }
    }

    const filteredOtherIncomeTotal =
      filteredOtherIncomeCash + filteredOtherIncomeOnline;
    const filteredExpenseTotal = filteredExpenseCash + filteredExpenseOnline;

    const filteredBankBalance =
      onlineSummary.confirmedFilteredInr +
      filteredOtherIncomeOnline -
      filteredExpenseOnline;
    const filteredCashInHandBalance =
      cashLedgerData.filteredHandoverTotalInr +
      filteredOtherIncomeCash -
      filteredExpenseCash;
    const filteredNetBalance = filteredBankBalance + filteredCashInHandBalance;

    const overallBankBalance =
      onlineSummary.confirmedOverallInr +
      overallOtherIncomeOnline -
      overallExpenseOnline;
    const overallCashInHandBalance =
      cashLedgerData.overallHandoverTotalInr +
      overallOtherIncomeCash -
      overallExpenseCash;
    const overallNetBalance = overallBankBalance + overallCashInHandBalance;

    return {
      filteredOtherIncomeCount,
      filteredOtherIncomeCash,
      filteredOtherIncomeOnline,
      filteredOtherIncomeTotal,
      filteredExpenseCount,
      filteredExpenseCash,
      filteredExpenseOnline,
      filteredExpenseTotal,
      filteredBankBalance,
      filteredCashInHandBalance,
      filteredNetBalance,
      overallBankBalance,
      overallCashInHandBalance,
      overallNetBalance,
    };
  }, [
    filteredAccountEntries,
    allAccountEntries,
    onlineSummary.confirmedFilteredInr,
    onlineSummary.confirmedOverallInr,
    cashLedgerData.filteredHandoverTotalInr,
    cashLedgerData.overallHandoverTotalInr,
  ]);

  // Combined Chronological Passbook Statement (All Confirmed Inflows & Outflows)
  const passbookRows = useMemo(() => {
    const items: Array<{
      id: string;
      timestamp: number;
      typeLabel: string;
      title: string;
      subtitle: string;
      mode: 'Cash' | 'Online';
      signedAmount: number;
    }> = [];

    for (const s of filteredOnlineSettlements) {
      items.push({
        id: `pb-onl-${s.id}`,
        timestamp: s.receivedAt,
        typeLabel: 'Online Settlement',
        title: s.reference
          ? `Online Confirmed (${s.reference})`
          : 'Online Settlement Received',
        subtitle: `Confirmed by ${s.receivedBy}${s.note ? ` · ${s.note}` : ''}`,
        mode: 'Online',
        signedAmount: s.amount,
      });
    }

    for (const h of allHandovers) {
      if (!isTimestampInRange(h.receivedAt, dateBounds.startMs, dateBounds.endMs)) {
        continue;
      }
      items.push({
        id: `pb-cash-${h.id}`,
        timestamp: h.receivedAt,
        typeLabel: 'Cash Handover',
        title: `Cash Received from ${h.collectorLabel}`,
        subtitle: `Confirmed by ${h.receivedBy}${h.note ? ` · ${h.note}` : ''}`,
        mode: 'Cash',
        signedAmount: h.amount,
      });
    }

    for (const e of filteredAccountEntries) {
      items.push({
        id: `pb-ent-${e.id}`,
        timestamp: e.occurredAt,
        typeLabel: e.kind === 'income' ? `Income · ${e.category}` : `Expense · ${e.category}`,
        title: e.title,
        subtitle: `${e.partyName ? `${e.partyName} · ` : ''}By ${e.recordedBy}${
          e.note ? ` · ${e.note}` : ''
        }`,
        mode: e.mode,
        signedAmount: e.kind === 'income' ? e.amount : -e.amount,
      });
    }

    return items.sort((a, b) => b.timestamp - a.timestamp);
  }, [
    filteredOnlineSettlements,
    allHandovers,
    filteredAccountEntries,
    dateBounds.startMs,
    dateBounds.endMs,
  ]);

  const selectedOnlineParticipant = useMemo(
    () =>
      selectedOnlineId
        ? onlineVerifiedParticipants.find((p) => p.id === selectedOnlineId) ||
          null
        : null,
    [onlineVerifiedParticipants, selectedOnlineId]
  );

  useEffect(() => {
    if (selectedOnlineId && !selectedOnlineParticipant) {
      setSelectedOnlineId(null);
      setIsMenuOpen(false);
    }
  }, [selectedOnlineId, selectedOnlineParticipant]);

  useEffect(() => {
    if (!isMenuOpen) return;
    const handleOutsideClick = (ev: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(ev.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, [isMenuOpen]);

  useEffect(() => {
    if (!openRowMenuKey) return;
    const handleOutsideRowMenu = (ev: MouseEvent | TouchEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target?.closest('[data-row-menu="true"]')) return;
      setOpenRowMenuKey(null);
    };
    document.addEventListener('mousedown', handleOutsideRowMenu);
    document.addEventListener('touchstart', handleOutsideRowMenu);
    return () => {
      document.removeEventListener('mousedown', handleOutsideRowMenu);
      document.removeEventListener('touchstart', handleOutsideRowMenu);
    };
  }, [openRowMenuKey]);

  // Handlers: Cash Handover (Add & Edit with 2nd confirmation)
  const openHandoverModal = (collector: CollectorLedgerEntry) => {
    if (readOnly || !onUpdateEvent) return;
    const suggested =
      collector.overallRemainingInr > 0
        ? collector.overallRemainingInr
        : collector.filteredRemainingInr > 0
        ? collector.filteredRemainingInr
        : collector.filteredCashInr;
    setEditingHandoverRecord(null);
    setHandoverAmountInput(suggested > 0 ? String(suggested) : '');
    setHandoverNoteInput('');
    setHandoverError('');
    setHandoverConfirmStep(false);
    setHandoverTarget(collector);
  };

  const openEditHandoverModal = (record: CashHandoverRecord) => {
    if (readOnly || !onUpdateEvent) return;
    setOpenRowMenuKey(null);
    const matchingCollector =
      cashLedgerData.rows.find((r) => r.collectorKey === record.collectorKey) ||
      null;
    setEditingHandoverRecord(record);
    setHandoverTarget(matchingCollector);
    setHandoverAmountInput(String(record.amount));
    setHandoverNoteInput(record.note || '');
    setHandoverError('');
    setHandoverConfirmStep(false);
  };

  const closeHandoverModal = () => {
    setHandoverTarget(null);
    setEditingHandoverRecord(null);
    setHandoverConfirmStep(false);
    setHandoverError('');
  };

  const handleSaveHandover = (e: React.FormEvent) => {
    e.preventDefault();
    if ((!handoverTarget && !editingHandoverRecord) || readOnly || !onUpdateEvent) {
      return;
    }
    const amount = Math.round(Number(handoverAmountInput));
    if (!Number.isFinite(amount) || amount <= 0) {
      setHandoverError('Enter a valid cash amount greater than ₹0.');
      setHandoverConfirmStep(false);
      return;
    }
    if (!handoverConfirmStep) {
      setHandoverError('');
      setHandoverConfirmStep(true);
      return;
    }

    if (editingHandoverRecord) {
      onUpdateEvent((prev) => ({
        ...prev,
        cashHandovers: (prev.cashHandovers || []).map((h) =>
          h.id === editingHandoverRecord.id
            ? {
                ...h,
                amount,
                receivedBy: operatorName,
                note: handoverNoteInput.trim() || undefined,
              }
            : h
        ),
      }));
    } else if (handoverTarget) {
      const newEntry: CashHandoverRecord = {
        id: `cash-ho-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        collectorKey: handoverTarget.collectorKey,
        collectorLabel: handoverTarget.collectorLabel,
        amount,
        receivedAt: Date.now(),
        receivedBy: operatorName,
        note: handoverNoteInput.trim() || undefined,
      };

      onUpdateEvent((prev) => ({
        ...prev,
        cashHandovers: [newEntry, ...(prev.cashHandovers || [])],
      }));
    }

    closeHandoverModal();
    setHandoverAmountInput('');
    setHandoverNoteInput('');
  };

  // Handlers: Online Auto-Verified Account Confirmation (batch, selected rows, single, or edit)
  const openOnlineSettlementModal = (participant?: ParticipantRecord) => {
    if (readOnly || !onUpdateEvent) return;
    setEditingOnlineSettlement(null);
    setOnlineBatchSelectedIds(null);
    setOnlineSettleConfirmStep(false);
    if (participant) {
      if (linkedSettlementByParticipantId.has(participant.id)) return;
      const fee = getParticipantFeeAmount(participant, event);
      setOnlineSettleParticipant(participant);
      setOnlineSettleAmountInput(String(fee));
      setOnlineSettleRefInput(
        participant.razorpayPaymentId ||
          participant.paymentRef ||
          participant.passCode
      );
      setOnlineSettleNoteInput(
        `${participant.passCode} · ${participant.nameEnglish || participant.fullName}`
      );
    } else {
      const remaining =
        onlineSummary.unsettledOverallInr > 0
          ? onlineSummary.unsettledOverallInr
          : onlineSummary.unsettledFilteredInr;
      setOnlineSettleParticipant(null);
      setOnlineSettleAmountInput(remaining > 0 ? String(remaining) : '');
      setOnlineSettleRefInput('');
      setOnlineSettleNoteInput('');
    }
    setOnlineSettleError('');
    setShowOnlineSettleModal(true);
  };

  const openOnlineBatchSelectedModal = () => {
    if (readOnly || !onUpdateEvent || selectedUnsettledOnline.length === 0) {
      return;
    }
    setEditingOnlineSettlement(null);
    setOnlineSettleParticipant(null);
    setOnlineBatchSelectedIds(selectedUnsettledOnline.map((p) => p.id));
    setOnlineSettleAmountInput(String(selectedOnlineTotalInr));
    setOnlineSettleRefInput('');
    setOnlineSettleNoteInput('');
    setOnlineSettleError('');
    setOnlineSettleConfirmStep(false);
    setShowOnlineSettleModal(true);
  };

  const openEditOnlineSettlementModal = (record: OnlineSettlementRecord) => {
    if (readOnly || !onUpdateEvent) return;
    setOpenRowMenuKey(null);
    setOnlineSettleParticipant(null);
    setOnlineBatchSelectedIds(null);
    setEditingOnlineSettlement(record);
    setOnlineSettleAmountInput(String(record.amount));
    setOnlineSettleRefInput(record.reference || '');
    setOnlineSettleNoteInput(record.note || '');
    setOnlineSettleError('');
    setOnlineSettleConfirmStep(false);
    setShowOnlineSettleModal(true);
  };

  const closeOnlineSettleModal = () => {
    setShowOnlineSettleModal(false);
    setOnlineSettleParticipant(null);
    setOnlineBatchSelectedIds(null);
    setEditingOnlineSettlement(null);
    setOnlineSettleConfirmStep(false);
    setOnlineSettleError('');
  };

  const handleSaveOnlineSettlement = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !onUpdateEvent) return;

    if (onlineBatchSelectedIds && onlineBatchSelectedIds.length > 0) {
      const batchTargets = onlineBatchSelectedIds
        .map((id) => participants.find((p) => p.id === id))
        .filter(
          (p): p is ParticipantRecord =>
            Boolean(p) && !linkedSettlementByParticipantId.has(p!.id)
        );
      if (batchTargets.length === 0) {
        setOnlineSettleError(
          'All selected transactions are already confirmed in account.'
        );
        setOnlineSettleConfirmStep(false);
        return;
      }
      if (!onlineSettleConfirmStep) {
        setOnlineSettleError('');
        setOnlineSettleConfirmStep(true);
        return;
      }

      const now = Date.now();
      const batchRef = onlineSettleRefInput.trim();
      const batchNote = onlineSettleNoteInput.trim();
      const createdRecords: OnlineSettlementRecord[] = batchTargets.map(
        (p, idx) => ({
          id: `onl-set-${now + idx}-${Math.random().toString(36).slice(2, 6)}`,
          amount: getParticipantFeeAmount(p, event),
          receivedAt: now,
          receivedBy: operatorName,
          participantId: p.id,
          reference:
            batchRef ||
            p.razorpayPaymentId ||
            p.paymentRef ||
            p.passCode ||
            undefined,
          note:
            batchNote ||
            `${p.passCode} · ${p.nameEnglish || p.fullName}`,
        })
      );

      onUpdateEvent((prev) => ({
        ...prev,
        onlineSettlements: [...createdRecords, ...(prev.onlineSettlements || [])],
      }));

      const settledSet = new Set(batchTargets.map((p) => p.id));
      setSelectedOnlineIds((prev) => prev.filter((id) => !settledSet.has(id)));
      closeOnlineSettleModal();
      return;
    }

    const amount = Math.round(Number(onlineSettleAmountInput));
    if (!Number.isFinite(amount) || amount <= 0) {
      setOnlineSettleError('Enter a valid amount greater than ₹0.');
      setOnlineSettleConfirmStep(false);
      return;
    }
    if (
      !editingOnlineSettlement &&
      onlineSettleParticipant &&
      linkedSettlementByParticipantId.has(onlineSettleParticipant.id)
    ) {
      setOnlineSettleError('This transaction is already confirmed in account.');
      setOnlineSettleConfirmStep(false);
      return;
    }

    if (!onlineSettleConfirmStep) {
      setOnlineSettleError('');
      setOnlineSettleConfirmStep(true);
      return;
    }

    if (editingOnlineSettlement) {
      onUpdateEvent((prev) => ({
        ...prev,
        onlineSettlements: (prev.onlineSettlements || []).map((s) =>
          s.id === editingOnlineSettlement.id
            ? {
                ...s,
                amount,
                receivedBy: operatorName,
                reference: onlineSettleRefInput.trim() || undefined,
                note: onlineSettleNoteInput.trim() || undefined,
              }
            : s
        ),
      }));
    } else {
      const record: OnlineSettlementRecord = {
        id: `onl-set-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        amount,
        receivedAt: Date.now(),
        receivedBy: operatorName,
        participantId: onlineSettleParticipant?.id,
        reference: onlineSettleRefInput.trim() || undefined,
        note: onlineSettleNoteInput.trim() || undefined,
      };

      onUpdateEvent((prev) => ({
        ...prev,
        onlineSettlements: [record, ...(prev.onlineSettlements || [])],
      }));
      if (onlineSettleParticipant) {
        setSelectedOnlineIds((prev) =>
          prev.filter((id) => id !== onlineSettleParticipant.id)
        );
      }
    }

    closeOnlineSettleModal();
    setOnlineSettleAmountInput('');
    setOnlineSettleRefInput('');
    setOnlineSettleNoteInput('');
  };

  // Handlers: Other Income & Expenses (Add & Edit with 2nd confirmation)
  const openLedgerEntryModal = (kind: 'income' | 'expense') => {
    if (readOnly || !onUpdateEvent) return;
    setEditingLedgerEntry(null);
    setLedgerModalKind(kind);
    setEntryTitle('');
    setEntryCategory(
      kind === 'income' ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0]
    );
    setEntryCustomCategory('');
    setEntryMode('Cash');
    setEntryAmount('');
    setEntryParty('');
    setEntryNote('');
    setEntryError('');
    setLedgerConfirmStep(false);
  };

  const openEditLedgerEntryModal = (entry: AccountLedgerEntry) => {
    if (readOnly || !onUpdateEvent) return;
    setOpenRowMenuKey(null);
    const list =
      entry.kind === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    const isPreset =
      entry.category !== 'Other' && list.includes(entry.category);
    setEditingLedgerEntry(entry);
    setLedgerModalKind(entry.kind);
    setEntryTitle(entry.title);
    setEntryCategory(isPreset ? entry.category : 'Other');
    setEntryCustomCategory(isPreset ? '' : entry.category);
    setEntryMode(entry.mode);
    setEntryAmount(String(entry.amount));
    setEntryParty(entry.partyName || '');
    setEntryNote(entry.note || '');
    setEntryError('');
    setLedgerConfirmStep(false);
  };

  const closeLedgerEntryModal = () => {
    setLedgerModalKind(null);
    setEditingLedgerEntry(null);
    setLedgerConfirmStep(false);
    setEntryError('');
  };

  const handleSaveLedgerEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ledgerModalKind || readOnly || !onUpdateEvent) return;
    const cleanTitle = entryTitle.trim();
    const amount = Math.round(Number(entryAmount));
    if (!cleanTitle) {
      setEntryError('Please enter a title or description.');
      setLedgerConfirmStep(false);
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setEntryError('Please enter a valid amount greater than ₹0.');
      setLedgerConfirmStep(false);
      return;
    }

    if (!ledgerConfirmStep) {
      setEntryError('');
      setLedgerConfirmStep(true);
      return;
    }

    const resolvedCategory =
      entryCategory === 'Other'
        ? entryCustomCategory.trim() || 'Other'
        : entryCategory.trim() ||
          (ledgerModalKind === 'income' ? 'Other Receipt' : 'Other');

    if (editingLedgerEntry) {
      onUpdateEvent((prev) => ({
        ...prev,
        accountLedgerEntries: (prev.accountLedgerEntries || []).map((item) =>
          item.id === editingLedgerEntry.id
            ? {
                ...item,
                kind: ledgerModalKind,
                title: cleanTitle,
                category: resolvedCategory,
                mode: entryMode,
                amount,
                partyName: entryParty.trim() || undefined,
                recordedBy: operatorName,
                note: entryNote.trim() || undefined,
              }
            : item
        ),
      }));
    } else {
      const newEntry: AccountLedgerEntry = {
        id: `acct-${ledgerModalKind}-${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 6)}`,
        kind: ledgerModalKind,
        title: cleanTitle,
        category: resolvedCategory,
        mode: entryMode,
        amount,
        partyName: entryParty.trim() || undefined,
        occurredAt: Date.now(),
        recordedBy: operatorName,
        note: entryNote.trim() || undefined,
      };

      onUpdateEvent((prev) => ({
        ...prev,
        accountLedgerEntries: [newEntry, ...(prev.accountLedgerEntries || [])],
      }));
    }

    closeLedgerEntryModal();
    setEntryTitle('');
    setEntryCustomCategory('');
    setEntryAmount('');
    setEntryParty('');
    setEntryNote('');
  };

  const requestDeleteOnlineSettlement = (s: OnlineSettlementRecord) => {
    setOpenRowMenuKey(null);
    setPendingDeleteItem({
      kind: 'online_settlement',
      id: s.id,
      title: s.reference || 'Online Bank Settlement',
      subtitle: s.note || `Confirmed by ${s.receivedBy}`,
      amountLabel: formatInr(s.amount),
    });
  };

  const requestDeleteHandover = (h: CashHandoverRecord) => {
    setOpenRowMenuKey(null);
    setPendingDeleteItem({
      kind: 'handover',
      id: h.id,
      title: `Cash Handover · ${h.collectorLabel}`,
      subtitle: h.note || `Received by ${h.receivedBy}`,
      amountLabel: formatInr(h.amount),
    });
  };

  const requestDeleteLedgerEntry = (entry: AccountLedgerEntry) => {
    setOpenRowMenuKey(null);
    setPendingDeleteItem({
      kind: 'ledger_entry',
      id: entry.id,
      title: entry.title,
      subtitle: `${entry.kind === 'income' ? 'Other Income' : 'Expense'} · ${entry.category} · ${entry.mode}`,
      amountLabel: formatInr(entry.amount),
    });
  };

  const confirmPendingDelete = () => {
    if (!pendingDeleteItem || readOnly || !onUpdateEvent) return;
    if (pendingDeleteItem.kind === 'online_settlement') {
      onUpdateEvent((prev) => ({
        ...prev,
        onlineSettlements: (prev.onlineSettlements || []).filter(
          (s) => s.id !== pendingDeleteItem.id
        ),
      }));
    } else if (pendingDeleteItem.kind === 'handover') {
      onUpdateEvent((prev) => ({
        ...prev,
        cashHandovers: (prev.cashHandovers || []).filter(
          (h) => h.id !== pendingDeleteItem.id
        ),
      }));
    } else if (pendingDeleteItem.kind === 'ledger_entry') {
      onUpdateEvent((prev) => ({
        ...prev,
        accountLedgerEntries: (prev.accountLedgerEntries || []).filter(
          (item) => item.id !== pendingDeleteItem.id
        ),
      }));
    }
    setPendingDeleteItem(null);
  };

  const handleExportPaymentLedger = () => {
    if (!allowExcelExport) return;
    const filteredHandovers = allHandovers.filter((h) =>
      isTimestampInRange(h.receivedAt, dateBounds.startMs, dateBounds.endMs)
    );

    exportPaymentLedgerWorkbook(event, {
      dateLabel: dateBounds.label,
      summaryRows: [
        { Metric: 'Event Title', Value: event.title },
        { Metric: 'Date Filter Applied', Value: dateBounds.label },
        { Metric: 'Exported At', Value: new Date().toLocaleString() },
        {
          Metric: 'Online Auto-Verified Forms (Selected Range)',
          Value: onlineSummary.totalCount,
        },
        {
          Metric: 'Online Auto-Verified Gross Total (INR)',
          Value: onlineSummary.grossFilteredInr,
        },
        {
          Metric: 'Online Confirmed Received in Account (INR)',
          Value: onlineSummary.confirmedFilteredInr,
        },
        {
          Metric: 'Online Pending Settlement (INR)',
          Value: onlineSummary.unsettledFilteredInr,
        },
        {
          Metric: 'Cash Forms Collected (Selected Range)',
          Value: cashLedgerData.filteredCashCount,
        },
        {
          Metric: 'Total Cash Collected Across Staff (INR)',
          Value: cashLedgerData.filteredCashTotalInr,
        },
        {
          Metric: 'Cash Received & Confirmed by Admin (INR)',
          Value: cashLedgerData.filteredHandoverTotalInr,
        },
        {
          Metric: 'Cash Remaining With Staff (INR)',
          Value: cashLedgerData.filteredRemainingTotalInr,
        },
        {
          Metric: 'Other Income Added (INR)',
          Value: accountBalanceSummary.filteredOtherIncomeTotal,
        },
        {
          Metric: 'Total Expenses / Kharcha (INR)',
          Value: accountBalanceSummary.filteredExpenseTotal,
        },
        {
          Metric: 'Net Bank / Online Balance (INR)',
          Value: accountBalanceSummary.filteredBankBalance,
        },
        {
          Metric: 'Net Cash-in-Hand Balance (INR)',
          Value: accountBalanceSummary.filteredCashInHandBalance,
        },
        {
          Metric: 'TOTAL EVENT ACCOUNT BALANCE (Selected Range INR)',
          Value: accountBalanceSummary.filteredNetBalance,
        },
        {
          Metric: 'OVERALL ALL-TIME EVENT ACCOUNT BALANCE (INR)',
          Value: accountBalanceSummary.overallNetBalance,
        },
      ],
      onlineSettlementRows: filteredOnlineSettlements.map((s) => ({
        ConfirmedAt: new Date(s.receivedAt).toLocaleString(),
        AmountReceivedINR: s.amount,
        LinkedRegCodeOrRef: s.reference || 'Batch / Bank Payout',
        ConfirmedBy: s.receivedBy,
        Note: s.note || '',
      })),
      staffLedgerRows: cashLedgerData.rows.map((r) => ({
        CollectorOrDesk: r.collectorLabel,
        CashFormsCount: r.filteredForms.length,
        TotalCashCollectedINR: r.filteredCashInr,
        CashReceivedByAdminINR: r.filteredHandoverInr,
        RemainingBalanceINR: Math.max(0, r.filteredRemainingInr),
        OverallPendingBalanceINR: Math.max(0, r.overallRemainingInr),
      })),
      handoverLogRows: filteredHandovers.map((h) => ({
        ReceivedAt: new Date(h.receivedAt).toLocaleString(),
        CollectorOrDesk: h.collectorLabel,
        AmountReceivedINR: h.amount,
        ConfirmedBy: h.receivedBy,
        Note: h.note || '',
      })),
      otherIncomeAndExpenseRows: filteredAccountEntries.map((e) => ({
        DateAndTime: new Date(e.occurredAt).toLocaleString(),
        Type: e.kind === 'income' ? 'Other Income (+)' : 'Expense (-)',
        Title: e.title,
        Category: e.category,
        Mode: e.mode,
        PartyOrVendor: e.partyName || '',
        AmountINR: e.amount,
        RecordedBy: e.recordedBy,
        Note: e.note || '',
      })),
      onlineVerifiedParticipants,
      cashParticipants: cashLedgerData.filteredCashParticipants,
    });
  };

  const renderModals = () => {
    if (typeof document === 'undefined') return null;

    const activeBatchRows =
      onlineBatchSelectedIds && onlineBatchSelectedIds.length > 0
        ? onlineBatchSelectedIds
            .map((id) => participants.find((p) => p.id === id))
            .filter(
              (p): p is ParticipantRecord =>
                Boolean(p) && !linkedSettlementByParticipantId.has(p!.id)
            )
        : [];
    const activeBatchTotal = activeBatchRows.reduce(
      (sum, p) => sum + getParticipantFeeAmount(p, event),
      0
    );

    return createPortal(
      <>
        {(handoverTarget || editingHandoverRecord) && !readOnly && (
          <div
            className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
            onClick={closeHandoverModal}
          >
            <form
              onSubmit={handleSaveHandover}
              onClick={(e) => e.stopPropagation()}
              className="ios-modal-sheet ios-sheet-pop w-full max-w-md rounded-[28px] p-5 space-y-4 border-[#30D158]/40"
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#30D158]">
                    {editingHandoverRecord
                      ? 'Edit Cash Handover Record'
                      : 'Cash Handover Confirmation'}
                  </p>
                  <h3 className="text-base font-bold text-white mt-0.5">
                    {editingHandoverRecord?.collectorLabel ||
                      handoverTarget?.collectorLabel}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Close handover modal"
                  onClick={closeHandoverModal}
                  className="min-h-[36px] min-w-[36px] rounded-lg bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {handoverTarget && !editingHandoverRecord && (
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="p-2.5 rounded-xl bg-white/[0.05] border border-white/10">
                    <span className="text-[10px] text-white/55 block">
                      Total Cash
                    </span>
                    <span className="font-bold text-white tabular-nums mt-0.5 block">
                      {formatInr(handoverTarget.overallCashInr)}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#30D158]/[0.08] border border-[#30D158]/25">
                    <span className="text-[10px] text-[#30D158] block">
                      Already Received
                    </span>
                    <span className="font-bold text-[#30D158] tabular-nums mt-0.5 block">
                      {formatInr(handoverTarget.overallHandoverInr)}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#FF9F0A]/[0.1] border border-[#FF9F0A]/30">
                    <span className="text-[10px] text-[#FFD60A] block">
                      Remaining Due
                    </span>
                    <span className="font-bold text-[#FFD60A] tabular-nums mt-0.5 block">
                      {formatInr(Math.max(0, handoverTarget.overallRemainingInr))}
                    </span>
                  </div>
                </div>
              )}

              <label className="block">
                <span className="text-xs font-medium text-white/80">
                  Amount Received (₹)
                </span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={handoverAmountInput}
                  onChange={(e) => {
                    setHandoverAmountInput(e.target.value);
                    setHandoverConfirmStep(false);
                  }}
                  placeholder="Enter cash amount received"
                  className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm font-mono tabular-nums"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-white/80">
                  Handover Note / Remarks (Optional)
                </span>
                <input
                  type="text"
                  value={handoverNoteInput}
                  onChange={(e) => {
                    setHandoverNoteInput(e.target.value);
                    setHandoverConfirmStep(false);
                  }}
                  placeholder="e.g. Evening cash counter settlement"
                  className="ios-input mt-1.5 w-full min-h-[42px] px-3.5 text-xs"
                />
              </label>

              {handoverError && (
                <p className="text-xs text-[#FF453A]" role="alert">
                  {handoverError}
                </p>
              )}

              {handoverConfirmStep && (
                <div className="rounded-2xl bg-[#30D158]/12 border border-[#30D158]/40 p-3.5 space-y-1 text-xs">
                  <p className="font-bold text-[#30D158]">
                    Confirm Details
                  </p>
                  <p className="text-white/90">
                    {editingHandoverRecord ? 'Update' : 'Confirm'} cash handover of{' '}
                    <strong className="font-mono text-[#30D158]">
                      {formatInr(Math.round(Number(handoverAmountInput) || 0))}
                    </strong>{' '}
                    from{' '}
                    <strong>
                      {editingHandoverRecord?.collectorLabel ||
                        handoverTarget?.collectorLabel}
                    </strong>
                    ?
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    handoverConfirmStep
                      ? setHandoverConfirmStep(false)
                      : closeHandoverModal()
                  }
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-white/15 hover:bg-white/10 text-xs font-medium text-neutral-200 cursor-pointer"
                >
                  {handoverConfirmStep ? 'Edit Amount' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    {handoverConfirmStep
                      ? editingHandoverRecord
                        ? 'Confirm Update'
                        : 'Confirm Cash Received'
                      : editingHandoverRecord
                      ? 'Save Changes'
                      : 'Review & Save'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        )}

        {showOnlineSettleModal && !readOnly && (
          <div
            className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
            onClick={closeOnlineSettleModal}
          >
            <form
              onSubmit={handleSaveOnlineSettlement}
              onClick={(e) => e.stopPropagation()}
              className="ios-modal-sheet ios-sheet-pop w-full max-w-md rounded-[28px] p-5 space-y-4 border-[#389BFF]/40"
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#389BFF]">
                    {editingOnlineSettlement
                      ? 'Edit Online Settlement'
                      : activeBatchRows.length > 0
                      ? 'Batch Online Account Confirmation'
                      : 'Online Account Credit Confirmation'}
                  </p>
                  <h3 className="text-base font-bold text-white mt-0.5">
                    {editingOnlineSettlement
                      ? editingOnlineSettlement.reference || 'Online Bank Credit'
                      : activeBatchRows.length > 0
                      ? `${activeBatchRows.length} Selected Transactions (${formatInr(
                          activeBatchTotal
                        )})`
                      : onlineSettleParticipant
                      ? `${onlineSettleParticipant.passCode} · ${
                          onlineSettleParticipant.nameEnglish ||
                          onlineSettleParticipant.fullName
                        }`
                      : 'Confirm Online Settlement Received'}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Close online settlement modal"
                  onClick={closeOnlineSettleModal}
                  className="min-h-[36px] min-w-[36px] rounded-lg bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {activeBatchRows.length > 0 ? (
                <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-1.5 max-h-36 overflow-y-auto text-xs">
                  {activeBatchRows.map((row) => (
                    <div
                      key={row.id}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="truncate text-white/85">
                        <strong className="font-mono text-amber-300">
                          {row.passCode}
                        </strong>{' '}
                        · {row.nameEnglish || row.fullName}
                      </span>
                      <span className="font-mono font-bold text-[#30D158] shrink-0">
                        {formatInr(getParticipantFeeAmount(row, event))}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                !editingOnlineSettlement && (
                  <div className="grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="p-2.5 rounded-xl bg-white/[0.05] border border-white/10">
                      <span className="text-[10px] text-white/55 block">
                        Auto-Verified
                      </span>
                      <span className="font-bold text-white tabular-nums mt-0.5 block">
                        {formatInr(onlineSummary.grossOverallInr)}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#30D158]/[0.08] border border-[#30D158]/25">
                      <span className="text-[10px] text-[#30D158] block">
                        In Account
                      </span>
                      <span className="font-bold text-[#30D158] tabular-nums mt-0.5 block">
                        {formatInr(onlineSummary.confirmedOverallInr)}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#FF9F0A]/[0.1] border border-[#FF9F0A]/30">
                      <span className="text-[10px] text-[#FFD60A] block">
                        Remaining
                      </span>
                      <span className="font-bold text-[#FFD60A] tabular-nums mt-0.5 block">
                        {formatInr(onlineSummary.unsettledOverallInr)}
                      </span>
                    </div>
                  </div>
                )
              )}

              {activeBatchRows.length === 0 && (
                <label className="block">
                  <span className="text-xs font-medium text-white/80">
                    Amount Credited to Account (₹)
                  </span>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    required
                    value={onlineSettleAmountInput}
                    onChange={(e) => {
                      setOnlineSettleAmountInput(e.target.value);
                      setOnlineSettleConfirmStep(false);
                    }}
                    placeholder="Enter exact amount credited"
                    className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm font-mono tabular-nums"
                  />
                </label>
              )}

              <label className="block">
                <span className="text-xs font-medium text-white/80">
                  Settlement / Bank UTR / Payment Reference
                </span>
                <input
                  type="text"
                  value={onlineSettleRefInput}
                  onChange={(e) => {
                    setOnlineSettleRefInput(e.target.value);
                    setOnlineSettleConfirmStep(false);
                  }}
                  placeholder={
                    activeBatchRows.length > 0
                      ? 'Optional shared bank payout / UTR ref'
                      : 'e.g. Razorpay Settlement ID / Bank Ref'
                  }
                  className="ios-input mt-1.5 w-full min-h-[42px] px-3.5 text-xs font-mono"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-white/80">
                  Note (Optional)
                </span>
                <input
                  type="text"
                  value={onlineSettleNoteInput}
                  onChange={(e) => {
                    setOnlineSettleNoteInput(e.target.value);
                    setOnlineSettleConfirmStep(false);
                  }}
                  placeholder="e.g. Checked bank statement & confirmed"
                  className="ios-input mt-1.5 w-full min-h-[42px] px-3.5 text-xs"
                />
              </label>

              {onlineSettleError && (
                <p className="text-xs text-[#FF453A]" role="alert">
                  {onlineSettleError}
                </p>
              )}

              {onlineSettleConfirmStep && (
                <div className="rounded-2xl bg-[#389BFF]/14 border border-[#389BFF]/45 p-3.5 space-y-1 text-xs">
                  <p className="font-bold text-[#389BFF]">
                    Confirm Details
                  </p>
                  <p className="text-white/90">
                    {activeBatchRows.length > 0
                      ? `Confirm ${activeBatchRows.length} selected online receipts totaling ${formatInr(
                          activeBatchTotal
                        )} into Event Account?`
                      : editingOnlineSettlement
                      ? `Update confirmed settlement amount to ${formatInr(
                          Math.round(Number(onlineSettleAmountInput) || 0)
                        )}?`
                      : `Confirm ${formatInr(
                          Math.round(Number(onlineSettleAmountInput) || 0)
                        )} received in Event Bank Account?`}
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    onlineSettleConfirmStep
                      ? setOnlineSettleConfirmStep(false)
                      : closeOnlineSettleModal()
                  }
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-white/15 hover:bg-white/10 text-xs font-medium text-neutral-200 cursor-pointer"
                >
                  {onlineSettleConfirmStep ? 'Edit Details' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#389BFF] hover:bg-[#52A8FF] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    {onlineSettleConfirmStep
                      ? editingOnlineSettlement
                        ? 'Confirm Update'
                        : 'Confirm in Account'
                      : editingOnlineSettlement
                      ? 'Save Changes'
                      : activeBatchRows.length > 0
                      ? `Review ${activeBatchRows.length} Selected`
                      : 'Review & Confirm'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        )}

        {ledgerModalKind && !readOnly && (
          <div
            className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
            onClick={closeLedgerEntryModal}
          >
            <form
              onSubmit={handleSaveLedgerEntry}
              onClick={(e) => e.stopPropagation()}
              className={`ios-modal-sheet ios-sheet-pop w-full max-w-md rounded-[28px] p-5 space-y-4 ${
                ledgerModalKind === 'income'
                  ? 'border-[#30D158]/40'
                  : 'border-[#FF453A]/40'
              }`}
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <p
                    className={`text-[11px] font-semibold uppercase tracking-[0.12em] ${
                      ledgerModalKind === 'income'
                        ? 'text-[#30D158]'
                        : 'text-[#FF6961]'
                    }`}
                  >
                    {editingLedgerEntry
                      ? ledgerModalKind === 'income'
                        ? 'Edit Other Income (+)'
                        : 'Edit Expense / Kharcha (-)'
                      : ledgerModalKind === 'income'
                      ? 'Add Other Income (+)'
                      : 'Add Expense / Kharcha (-)'}
                  </p>
                  <h3 className="text-base font-bold text-white mt-0.5">
                    {editingLedgerEntry
                      ? editingLedgerEntry.title
                      : ledgerModalKind === 'income'
                      ? 'Record Sponsorship / Extra Receipt'
                      : 'Record Event Expense'}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Close entry modal"
                  onClick={closeLedgerEntryModal}
                  className="min-h-[36px] min-w-[36px] rounded-lg bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-white/80">
                  {ledgerModalKind === 'income'
                    ? 'Income Title / Source *'
                    : 'Expense Title / Purpose *'}
                </span>
                <input
                  type="text"
                  required
                  value={entryTitle}
                  onChange={(e) => {
                    setEntryTitle(e.target.value);
                    setLedgerConfirmStep(false);
                  }}
                  placeholder={
                    ledgerModalKind === 'income'
                      ? 'e.g. Title Sponsor Banner / Committee Donation'
                      : 'e.g. Sound System & Mic Rent / Trophy Purchase'
                  }
                  className="ios-input mt-1.5 w-full min-h-[42px] px-3.5 text-xs"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-white/80">
                    Category
                  </span>
                  <select
                    value={entryCategory}
                    onChange={(e) => {
                      setEntryCategory(e.target.value);
                      setLedgerConfirmStep(false);
                    }}
                    className="ios-input mt-1.5 w-full min-h-[42px] px-3 text-xs bg-[#161a24]"
                  >
                    {(ledgerModalKind === 'income'
                      ? INCOME_CATEGORIES
                      : EXPENSE_CATEGORIES
                    ).map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-white/80">
                    Account Mode
                  </span>
                  <select
                    value={entryMode}
                    onChange={(e) => {
                      setEntryMode(e.target.value as 'Cash' | 'Online');
                      setLedgerConfirmStep(false);
                    }}
                    className="ios-input mt-1.5 w-full min-h-[42px] px-3 text-xs bg-[#161a24]"
                  >
                    <option value="Cash">Cash in Hand</option>
                    <option value="Online">Bank / Online</option>
                  </select>
                </label>
              </div>

              {entryCategory === 'Other' && (
                <label className="block">
                  <span className="text-xs font-medium text-white/80">
                    Specify Other Category (Optional)
                  </span>
                  <input
                    type="text"
                    value={entryCustomCategory}
                    onChange={(e) => {
                      setEntryCustomCategory(e.target.value);
                      setLedgerConfirmStep(false);
                    }}
                    placeholder={
                      ledgerModalKind === 'income'
                        ? 'e.g. Coupon Sale, Grant, Stall Rent'
                        : 'e.g. Travel, Tent House, Security, Banner'
                    }
                    className="ios-input mt-1.5 w-full min-h-[42px] px-3.5 text-xs"
                  />
                </label>
              )}

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-white/80">
                    Amount (₹) *
                  </span>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    required
                    value={entryAmount}
                    onChange={(e) => {
                      setEntryAmount(e.target.value);
                      setLedgerConfirmStep(false);
                    }}
                    placeholder="e.g. 2500"
                    className="ios-input mt-1.5 w-full min-h-[42px] px-3.5 text-sm font-mono tabular-nums"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-white/80">
                    {ledgerModalKind === 'income' ? 'Received From' : 'Paid To'}
                  </span>
                  <input
                    type="text"
                    value={entryParty}
                    onChange={(e) => {
                      setEntryParty(e.target.value);
                      setLedgerConfirmStep(false);
                    }}
                    placeholder={
                      ledgerModalKind === 'income'
                        ? 'Sponsor / Donor name'
                        : 'Vendor / Person name'
                    }
                    className="ios-input mt-1.5 w-full min-h-[42px] px-3.5 text-xs"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-white/80">
                  Note / Bill Ref (Optional)
                </span>
                <input
                  type="text"
                  value={entryNote}
                  onChange={(e) => {
                    setEntryNote(e.target.value);
                    setLedgerConfirmStep(false);
                  }}
                  placeholder="Optional bill no. or details..."
                  className="ios-input mt-1.5 w-full min-h-[42px] px-3.5 text-xs"
                />
              </label>

              {entryError && (
                <p className="text-xs text-[#FF453A]" role="alert">
                  {entryError}
                </p>
              )}

              {ledgerConfirmStep && (
                <div
                  className={`rounded-2xl p-3.5 space-y-1 text-xs border ${
                    ledgerModalKind === 'income'
                      ? 'bg-[#30D158]/12 border-[#30D158]/40'
                      : 'bg-[#FF453A]/12 border-[#FF453A]/40'
                  }`}
                >
                  <p
                    className={`font-bold ${
                      ledgerModalKind === 'income'
                        ? 'text-[#30D158]'
                        : 'text-[#FF6961]'
                    }`}
                  >
                    Confirm Details
                  </p>
                  <p className="text-white/90">
                    {editingLedgerEntry ? 'Update' : 'Save'}{' '}
                    <strong>{entryTitle.trim()}</strong> ({entryMode} ·{' '}
                    <span className="font-mono font-bold">
                      {formatInr(Math.round(Number(entryAmount) || 0))}
                    </span>
                    )?
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    ledgerConfirmStep
                      ? setLedgerConfirmStep(false)
                      : closeLedgerEntryModal()
                  }
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-white/15 hover:bg-white/10 text-xs font-medium text-neutral-200 cursor-pointer"
                >
                  {ledgerConfirmStep ? 'Edit Entry' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                    ledgerModalKind === 'income'
                      ? 'bg-[#30D158] hover:bg-[#34D85D] text-neutral-950'
                      : 'bg-[#FF453A] hover:bg-[#FF5B52] text-white'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    {ledgerConfirmStep
                      ? editingLedgerEntry
                        ? 'Confirm Update'
                        : 'Confirm & Save'
                      : editingLedgerEntry
                      ? 'Save Changes'
                      : ledgerModalKind === 'income'
                      ? 'Save Other Income'
                      : 'Save Expense'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        )}

        {pendingDeleteItem && !readOnly && (
          <div
            className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setPendingDeleteItem(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="ios-modal-sheet ios-sheet-pop w-full max-w-md rounded-[28px] p-5 space-y-4 border-[#FF453A]/45"
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#FF6961]">
                    Confirm Delete
                  </p>
                  <h3 className="text-base font-bold text-white mt-0.5">
                    {pendingDeleteItem.title}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Close delete confirmation"
                  onClick={() => setPendingDeleteItem(null)}
                  className="min-h-[36px] min-w-[36px] rounded-lg bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-xl bg-[#FF453A]/10 border border-[#FF453A]/30 p-3.5 text-xs space-y-1">
                <p className="text-white/90">
                  Remove record of{' '}
                  <strong className="font-mono text-[#FF6961]">
                    {pendingDeleteItem.amountLabel}
                  </strong>
                  ? This updates the Event Account Balance immediately.
                </p>
                {pendingDeleteItem.subtitle && (
                  <p className="text-[11px] text-white/65">
                    {pendingDeleteItem.subtitle}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingDeleteItem(null)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-white/15 hover:bg-white/10 text-xs font-medium text-neutral-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmPendingDelete}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#FF453A] hover:bg-[#FF5B52] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Confirm Delete</span>
                </button>
              </div>
            </div>
          </div>
        )}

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

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setProofPreview(null)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-white/15 hover:bg-white/10 text-xs font-medium text-neutral-200 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </>,
      document.body
    );
  };

  // Detail card view for an Online Auto-Verified row (same clean queue card design!)
  if (selectedOnlineParticipant) {
    const p = selectedOnlineParticipant;
    const linkedSettlement = linkedSettlementByParticipantId.get(p.id);
    const isSettled = Boolean(linkedSettlement);
    const fee = getParticipantFeeAmount(p, event);
    const cardTone = isSettled
      ? 'bg-emerald-950/40 border-emerald-500/40'
      : 'bg-amber-950/40 border-amber-500/40';

    return (
      <div className="p-4 sm:p-6 space-y-4 settings-slide-in">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setIsMenuOpen(false);
              setSelectedOnlineId(null);
            }}
            className="ios-glass-pill min-h-[40px] px-4 py-1.5 rounded-full text-xs font-semibold text-[#389BFF] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Online Auto-Verified</span>
          </button>

          <div className="flex items-center gap-2">
            {!readOnly && onUpdateEvent && !isSettled && (
              <button
                type="button"
                onClick={() => openOnlineSettlementModal(p)}
                className="min-h-[40px] px-4 py-1.5 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Confirm in Account ({formatInr(fee)})</span>
              </button>
            )}

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                aria-label="Open online verification options"
                aria-expanded={isMenuOpen}
                onClick={() => setIsMenuOpen((prev) => !prev)}
                className="ios-glass-pill min-h-[40px] min-w-[40px] px-3.5 py-1.5 rounded-full text-white inline-flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer"
              >
                <MoreVertical className="h-4 w-4" />
                <span className="hidden sm:inline">Options</span>
              </button>

              {isMenuOpen && (
                <div className="ios-modal-sheet absolute right-0 mt-2 w-60 z-50 rounded-[20px] shadow-2xl divide-y divide-white/10 overflow-hidden">
                  {p.paymentProofUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        setProofPreview(p);
                      }}
                      className="w-full px-4 py-3 text-left text-xs font-semibold text-white hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Eye className="h-4 w-4 text-emerald-300 shrink-0" />
                      <span>View Payment Proof</span>
                    </button>
                  )}

                  {!readOnly && onUpdateEvent && !isSettled && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        openOnlineSettlementModal(p);
                      }}
                      className="w-full px-4 py-3 text-left text-xs font-bold text-emerald-300 hover:bg-emerald-500/15 flex items-center gap-2.5 cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>Confirm Received in Account</span>
                    </button>
                  )}

                  {!readOnly && onUpdateEvent && linkedSettlement && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setIsMenuOpen(false);
                          openEditOnlineSettlementModal(linkedSettlement);
                        }}
                        className="w-full px-4 py-3 text-left text-xs font-semibold text-white hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Edit3 className="h-4 w-4 text-[#389BFF] shrink-0" />
                        <span>Edit Account Confirmation</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsMenuOpen(false);
                          requestDeleteOnlineSettlement(linkedSettlement);
                        }}
                        className="w-full px-4 py-3 text-left text-xs font-semibold text-rose-300 hover:bg-rose-500/20 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4 shrink-0" />
                        <span>Undo Account Confirmation</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <div
          className={`rounded-[22px] border p-5 sm:p-6 space-y-5 backdrop-blur-xl ${cardTone}`}
        >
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

            <span
              className={`px-3 py-1.5 rounded-full text-xs font-bold uppercase inline-flex items-center gap-1.5 border ${
                isSettled
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                  : 'bg-amber-500/20 text-amber-200 border-amber-400/50'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>
                {isSettled ? 'Confirmed in Account' : 'Awaiting Account Confirm'}
              </span>
            </span>
          </div>

          <div className="px-4 py-3.5 rounded-xl bg-black/35 border border-white/15 space-y-2">
            <span className="text-xs font-medium text-[#389BFF] block">
              Online Auto-Verification &amp; Account Credit Status
            </span>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1 text-xs">
                <p className="text-sm font-semibold text-white inline-flex items-center gap-1.5">
                  <CreditCard className="h-4 w-4 text-[#30D158]" />
                  <span>
                    {isRazorpayAutoVerified(p)
                      ? 'Razorpay Auto-Verified'
                      : p.paymentChannel || 'Online Verified'}{' '}
                    · <strong className="text-[#30D158]">{formatInr(fee)}</strong>
                  </span>
                </p>
                <p className="text-neutral-300 font-mono tabular-nums">
                  {p.razorpayPaymentId
                    ? `RZP Payment ID: ${p.razorpayPaymentId}`
                    : p.paymentRef
                    ? `UTR / Ref: ${p.paymentRef}`
                    : 'Auto-Verified Entry'}
                  {p.razorpayOrderId ? ` · Order: ${p.razorpayOrderId}` : ''}
                </p>
                {linkedSettlement && (
                  <p className="text-[11px] text-[#30D158]">
                    Confirmed in Event Account ({formatInr(linkedSettlement.amount)}) by{' '}
                    {linkedSettlement.receivedBy} on{' '}
                    {new Date(linkedSettlement.receivedAt).toLocaleString()}
                  </p>
                )}
              </div>

              {p.paymentProofUrl && (
                <button
                  type="button"
                  onClick={() => setProofPreview(p)}
                  className="ios-glass-pill min-h-[40px] px-4 py-1.5 rounded-full text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer"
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/10">
              <span className="text-neutral-400 block">৩) বাবার নাম</span>
              <span className="text-sm text-white mt-0.5 block">
                {p.fatherName || '—'}
              </span>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/10">
              <span className="text-neutral-400 block">৭) মোবাইল নম্বর</span>
              <span className="font-mono text-sm text-white tabular-nums mt-0.5 block">
                {p.phone}
              </span>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/10">
              <span className="text-neutral-400 block">৮) অংশগ্রহণের বিভাগ</span>
              <span className="text-sm font-semibold text-amber-300 mt-0.5 block">
                {p.division || p.tier}
              </span>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/10">
              <span className="text-neutral-400 block">৯) বিষয় ও ১০) বিশেষ বিষয়</span>
              <span className="text-sm font-medium text-white mt-0.5 block">
                {[...(p.subjects || []), ...(p.specialSubjects || [])].join(
                  ' · '
                ) || '—'}
              </span>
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

  return (
    <div className="p-4 sm:p-6 space-y-5 settings-slide-back">
      {/* Date Filter & Full Excel Export Bar */}
      <div className="ios-glass-subcard rounded-[22px] p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#389BFF]" />
                <span>Event Payment &amp; Account Ledger</span>
              </h3>
              {readOnly && (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[11px] font-semibold text-amber-200 inline-flex items-center gap-1">
                  <Lock className="h-3 w-3" />
                  <span>View Only</span>
                </span>
              )}
            </div>
            <p className="text-[11px] text-white/60">
              Date filter active:{' '}
              <strong className="text-white">{dateBounds.label}</strong>
            </p>
          </div>

          {allowExcelExport && (
            <button
              type="button"
              onClick={handleExportPaymentLedger}
              className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>Download Full Excel (7 Sheets)</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="ios-segmented inline-flex flex-wrap items-center p-1 rounded-full gap-1">
            {(
              [
                { id: 'all', label: 'All Dates' },
                { id: 'today', label: 'Today' },
                { id: 'yesterday', label: 'Yesterday' },
                { id: '7d', label: 'Last 7 Days' },
                { id: 'custom', label: 'Custom Range' },
              ] as { id: DatePreset; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDatePreset(opt.id)}
                className={`min-h-[32px] px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                  datePreset === opt.id
                    ? 'bg-white text-neutral-950 shadow-sm'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {datePreset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs text-white/75">
                <span>From</span>
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="ios-input min-h-[36px] px-2.5 text-xs bg-[#161a24]"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs text-white/75">
                <span>To</span>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="ios-input min-h-[36px] px-2.5 text-xs bg-[#161a24]"
                />
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Hero Total Event Account Balance Card + 5 Accounting KPI Cards */}
      <div className="ios-glass-subcard rounded-[24px] p-4 sm:p-5 bg-gradient-to-br from-[#30D158]/14 via-white/[0.04] to-[#389BFF]/14 border-[#30D158]/30 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#30D158] inline-flex items-center gap-1.5">
              <Landmark className="h-3.5 w-3.5" />
              <span>Total Event Account Balance (Confirmed In-Hand + Bank)</span>
            </span>
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="font-display text-3xl sm:text-4xl font-bold text-white tabular-nums tracking-tight">
                {formatInr(accountBalanceSummary.filteredNetBalance)}
              </span>
              {datePreset !== 'all' && (
                <span className="text-xs text-white/70 tabular-nums">
                  All-Time Total Balance:{' '}
                  <strong className="text-[#30D158]">
                    {formatInr(accountBalanceSummary.overallNetBalance)}
                  </strong>
                </span>
              )}
            </div>
            <p className="text-xs text-white/65 tabular-nums">
              Bank / Online Balance:{' '}
              <strong className="text-[#389BFF]">
                {formatInr(accountBalanceSummary.filteredBankBalance)}
              </strong>{' '}
              · Cash-in-Hand Balance:{' '}
              <strong className="text-[#30D158]">
                {formatInr(accountBalanceSummary.filteredCashInHandBalance)}
              </strong>
            </p>
          </div>

          {!readOnly && onUpdateEvent && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openOnlineSettlementModal()}
                className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-[#389BFF] hover:bg-[#52A8FF] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Confirm Online Received</span>
              </button>
              <button
                type="button"
                onClick={() => openLedgerEntryModal('income')}
                className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Other Income</span>
              </button>
              <button
                type="button"
                onClick={() => openLedgerEntryModal('expense')}
                className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-[#FF453A]/90 hover:bg-[#FF453A] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <TrendingDown className="h-3.5 w-3.5" />
                <span>Add Expense</span>
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="rounded-[18px] p-3.5 bg-black/30 border border-[#389BFF]/25 space-y-1">
            <span className="text-[11px] font-medium text-[#389BFF] block">
              Online Confirmed in Account
            </span>
            <span className="font-display text-lg sm:text-xl font-bold text-white tabular-nums block">
              {formatInr(onlineSummary.confirmedFilteredInr)}
            </span>
            <span className="text-[11px] text-white/60 block tabular-nums">
              Auto-Verified: {formatInr(onlineSummary.grossFilteredInr)} ·
              Pending:{' '}
              <strong className="text-[#FFD60A]">
                {formatInr(onlineSummary.unsettledFilteredInr)}
              </strong>
            </span>
          </div>

          <div className="rounded-[18px] p-3.5 bg-black/30 border border-[#30D158]/25 space-y-1">
            <span className="text-[11px] font-medium text-[#30D158] block">
              Cash Received by Admin
            </span>
            <span className="font-display text-lg sm:text-xl font-bold text-white tabular-nums block">
              {formatInr(cashLedgerData.filteredHandoverTotalInr)}
            </span>
            <span className="text-[11px] text-white/60 block tabular-nums">
              Staff Collected: {formatInr(cashLedgerData.filteredCashTotalInr)}{' '}
              · Due:{' '}
              <strong className="text-[#FFD60A]">
                {formatInr(cashLedgerData.filteredRemainingTotalInr)}
              </strong>
            </span>
          </div>

          <div className="rounded-[18px] p-3.5 bg-black/30 border border-white/15 space-y-1">
            <span className="text-[11px] font-medium text-[#30D158] block">
              Other Income (+)
            </span>
            <span className="font-display text-lg sm:text-xl font-bold text-white tabular-nums block">
              +{formatInr(accountBalanceSummary.filteredOtherIncomeTotal)}
            </span>
            <span className="text-[11px] text-white/60 block tabular-nums">
              {accountBalanceSummary.filteredOtherIncomeCount} entries (Cash{' '}
              {formatInr(accountBalanceSummary.filteredOtherIncomeCash)} · Bank{' '}
              {formatInr(accountBalanceSummary.filteredOtherIncomeOnline)})
            </span>
          </div>

          <div className="rounded-[18px] p-3.5 bg-black/30 border border-[#FF453A]/30 space-y-1">
            <span className="text-[11px] font-medium text-[#FF6961] block">
              Expenses / Kharcha (-)
            </span>
            <span className="font-display text-lg sm:text-xl font-bold text-[#FF6961] tabular-nums block">
              -{formatInr(accountBalanceSummary.filteredExpenseTotal)}
            </span>
            <span className="text-[11px] text-white/60 block tabular-nums">
              {accountBalanceSummary.filteredExpenseCount} entries (Cash{' '}
              {formatInr(accountBalanceSummary.filteredExpenseCash)} · Bank{' '}
              {formatInr(accountBalanceSummary.filteredExpenseOnline)})
            </span>
          </div>
        </div>
      </div>

      {/* 4 Clean Sub-Tabs (No Pending Queue) */}
      <div className="overflow-x-auto pb-1">
        <div className="ios-segmented inline-flex items-center p-1 rounded-full gap-1 min-w-max">
          <button
            type="button"
            onClick={() => setActiveTab('account_balance')}
            className={`min-h-[36px] px-4 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'account_balance'
                ? 'bg-white text-neutral-950 shadow-sm'
                : 'text-white/70 hover:text-white'
            }`}
          >
            <Landmark className="h-3.5 w-3.5" />
            <span>Account Passbook ({passbookRows.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('online_verified')}
            className={`min-h-[36px] px-4 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'online_verified'
                ? 'bg-white text-neutral-950 shadow-sm'
                : 'text-white/70 hover:text-white'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>
              Online Auto-Verified ({onlineVerifiedParticipants.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('cash_ledger')}
            className={`min-h-[36px] px-4 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'cash_ledger'
                ? 'bg-white text-neutral-950 shadow-sm'
                : 'text-white/70 hover:text-white'
            }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            <span>Cash Ledger ({cashLedgerData.rows.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('income_expenses')}
            className={`min-h-[36px] px-4 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'income_expenses'
                ? 'bg-white text-neutral-950 shadow-sm'
                : 'text-white/70 hover:text-white'
            }`}
          >
            <Receipt className="h-3.5 w-3.5" />
            <span>
              Other Income &amp; Expenses ({filteredAccountEntries.length})
            </span>
          </button>
        </div>
      </div>

      {/* Tab 1: Combined Account Passbook Statement */}
      {activeTab === 'account_balance' && (
        <div className="space-y-4 settings-slide-in">
          <div className="ios-glass-subcard rounded-[22px] overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-sm font-bold text-white">
                  Event Account Passbook (Confirmed Inflows &amp; Outflows)
                </h4>
                <p className="text-[11px] text-white/55">
                  Includes only Admin-confirmed Online settlements, Admin-received Staff Cash, Other Income, and Expenses.
                </p>
              </div>
              <span className="text-xs font-bold text-[#30D158] tabular-nums">
                Balance: {formatInr(accountBalanceSummary.filteredNetBalance)}
              </span>
            </div>

            {passbookRows.length === 0 ? (
              <div className="p-8 text-center text-xs text-white/55 space-y-2">
                <p>
                  No confirmed settlements, cash handovers, other income, or expenses recorded in{' '}
                  <strong>{dateBounds.label}</strong> yet.
                </p>
                {!readOnly && (
                  <p className="text-white/70">
                    Confirm Online receipts in <strong>Online Auto-Verified</strong> or Staff Cash in{' '}
                    <strong>Cash Ledger</strong> to update your Event Account Balance.
                  </p>
                )}
              </div>
            ) : (
              <div className="divide-y divide-white/[0.08]">
                {passbookRows.map((item) => {
                  const isCredit = item.signedAmount >= 0;
                  return (
                    <div
                      key={item.id}
                      className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 flex items-start gap-3">
                        <span
                          className={`h-8 w-8 rounded-[10px] border flex items-center justify-center shrink-0 mt-0.5 ${
                            isCredit
                              ? 'bg-[#30D158]/15 border-[#30D158]/35 text-[#30D158]'
                              : 'bg-[#FF453A]/15 border-[#FF453A]/35 text-[#FF6961]'
                          }`}
                        >
                          {isCredit ? (
                            <ArrowDownLeft className="h-4 w-4" />
                          ) : (
                            <ArrowUpRight className="h-4 w-4" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded-full bg-white/[0.08] border border-white/10 text-[10px] font-semibold text-white/80">
                              {item.typeLabel}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-black/35 border border-white/10 text-[10px] font-semibold text-[#389BFF]">
                              {item.mode}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-white mt-1">
                            {item.title}
                          </p>
                          <p className="text-[11px] text-white/55 tabular-nums">
                            {new Date(item.timestamp).toLocaleString()} ·{' '}
                            {item.subtitle}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`font-mono text-sm font-bold tabular-nums shrink-0 ${
                          isCredit ? 'text-[#30D158]' : 'text-[#FF6961]'
                        }`}
                      >
                        {isCredit ? '+' : ''}
                        {formatInr(item.signedAmount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Online Auto-Verified (Queue Card UI + Confirm in Bank Account) */}
      {activeTab === 'online_verified' && (
        <div className="space-y-4 settings-slide-in">
          <div className="ios-glass-subcard rounded-[22px] p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 text-xs tabular-nums">
                <span className="px-3 py-1 rounded-full bg-white/[0.08] border border-white/15 font-bold text-white">
                  Auto-Verified: {formatInr(onlineSummary.grossFilteredInr)} (
                  {onlineSummary.totalCount})
                </span>
                <span className="px-3 py-1 rounded-full bg-[#30D158]/18 border border-[#30D158]/35 font-bold text-[#30D158]">
                  In Account: {formatInr(onlineSummary.confirmedFilteredInr)}
                </span>
                <span className="px-3 py-1 rounded-full bg-[#FF9F0A]/18 border border-[#FF9F0A]/35 font-bold text-[#FFD60A]">
                  Pending Settlement:{' '}
                  {formatInr(onlineSummary.unsettledFilteredInr)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!readOnly && onUpdateEvent && (
                  <button
                    type="button"
                    onClick={() => openOnlineSettlementModal()}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-[#389BFF] hover:bg-[#52A8FF] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Confirm Bank Payout</span>
                  </button>
                )}

                {allowExcelExport && searchedOnlineVerified.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      exportParticipantsToExcel(
                        searchedOnlineVerified,
                        event,
                        'online-auto-verified'
                      )
                    }
                    className="ios-glass-pill min-h-[36px] px-3 py-1 rounded-full text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-[#30D158]" />
                    <span>Excel</span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-neutral-400">
                Select a date below, tick rows or tap Select All, then confirm into your Event Account.
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={onlineDateFilter === 'all' ? '' : onlineDateFilter}
                  onChange={(e) => setOnlineDateFilter(e.target.value || 'all')}
                  aria-label="Filter online auto-verified by specific date"
                  className="ios-input min-h-[36px] px-2.5 text-xs bg-[#161a24]"
                />

                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-white/45 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={onlineSearch}
                    onChange={(e) => setOnlineSearch(e.target.value)}
                    placeholder="Search SU27 code, Razorpay ID, UTR..."
                    className="ios-input min-h-[36px] pl-8 pr-3 text-xs w-56 sm:w-64"
                  />
                </div>
              </div>
            </div>

            {availableOnlineDates.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setOnlineDateFilter('all')}
                  className={`min-h-[30px] px-3 py-1 rounded-full border text-[11px] font-semibold cursor-pointer transition-colors ${
                    onlineDateFilter === 'all'
                      ? 'bg-white text-neutral-950 border-white'
                      : 'bg-white/[0.06] border-white/12 text-white/75 hover:text-white'
                  }`}
                >
                  All Dates ({onlineVerifiedParticipants.length})
                </button>
                {availableOnlineDates.map((d) => {
                  const isActive = onlineDateFilter === d.dateKey;
                  const shortDate = new Date(`${d.dateKey}T12:00:00`).toLocaleDateString(
                    undefined,
                    { day: '2-digit', month: 'short' }
                  );
                  return (
                    <button
                      key={d.dateKey}
                      type="button"
                      onClick={() =>
                        setOnlineDateFilter(isActive ? 'all' : d.dateKey)
                      }
                      className={`min-h-[30px] px-3 py-1 rounded-full border text-[11px] font-semibold cursor-pointer transition-colors tabular-nums ${
                        isActive
                          ? 'bg-[#389BFF] text-neutral-950 border-[#389BFF]'
                          : 'bg-white/[0.06] border-white/12 text-white/80 hover:bg-white/10'
                      }`}
                    >
                      {shortDate} ({d.unsettledCount > 0 ? `${d.unsettledCount} due / ` : ''}
                      {d.totalCount})
                    </button>
                  );
                })}
              </div>
            )}

            {!readOnly && onUpdateEvent && unsettledSearchedOnline.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleSelectAllFilteredUnsettled}
                    className={`min-h-[34px] px-3 py-1 rounded-full border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors ${
                      allFilteredUnsettledSelected
                        ? 'bg-[#389BFF]/20 border-[#389BFF]/50 text-[#389BFF]'
                        : 'bg-white/[0.06] border-white/15 text-white/85 hover:bg-white/10'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={allFilteredUnsettledSelected}
                      onChange={toggleSelectAllFilteredUnsettled}
                      onClick={(e) => e.stopPropagation()}
                      aria-label="Select all unsettled online payments in date range"
                      className="h-3.5 w-3.5 accent-[#389BFF] rounded cursor-pointer"
                    />
                    <span>
                      {allFilteredUnsettledSelected
                        ? `All Unsettled Selected (${unsettledSearchedOnline.length})`
                        : `Select All Unsettled (${unsettledSearchedOnline.length})`}
                    </span>
                  </button>

                  {selectedUnsettledOnline.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedOnlineIds([])}
                      className="min-h-[32px] px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/12 text-[11px] font-medium text-white/75 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {selectedUnsettledOnline.length > 0 && (
                  <button
                    type="button"
                    onClick={openOnlineBatchSelectedModal}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>
                      Confirm Selected in Account ({selectedUnsettledOnline.length} ·{' '}
                      {formatInr(selectedOnlineTotalInr)})
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Date-grouped Queue-style cards for Online Auto-Verified payments */}
          {onlineGroupedByDate.length === 0 ? (
            <div className="ios-glass-subcard px-4 py-8 rounded-[22px] text-center text-xs text-white/55">
              No Online Auto-Verified transactions found for{' '}
              <strong>
                {onlineDateFilter === 'all' ? dateBounds.label : onlineDateFilter}
              </strong>
              .
            </div>
          ) : (
            <div className="space-y-3">
              {onlineGroupedByDate.map(([dateKey, items]) => {
                const unsettledInGroup = items.filter(
                  (p) => !linkedSettlementByParticipantId.has(p.id)
                );
                const allGroupSelected =
                  unsettledInGroup.length > 0 &&
                  unsettledInGroup.every((p) =>
                    selectedOnlineIds.includes(p.id)
                  );
                const prettyDate = new Date(
                  `${dateKey}T12:00:00`
                ).toLocaleDateString(undefined, {
                  weekday: 'short',
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                });
                return (
                  <div
                    key={dateKey}
                    className="ios-glass-subcard rounded-[22px] divide-y divide-white/10 overflow-hidden"
                  >
                    <div className="px-4 py-2.5 bg-white/[0.04] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <Calendar className="h-3.5 w-3.5 text-[#389BFF]" />
                        <span className="font-bold text-white">{prettyDate}</span>
                        <span className="text-white/55 tabular-nums">
                          · {items.length} txn{items.length === 1 ? '' : 's'}
                          {unsettledInGroup.length > 0
                            ? ` (${unsettledInGroup.length} awaiting)`
                            : ' · All in account'}
                        </span>
                      </div>

                      {!readOnly &&
                        onUpdateEvent &&
                        unsettledInGroup.length > 0 && (
                          <button
                            type="button"
                            onClick={() => toggleSelectDateGroup(items)}
                            className={`min-h-[28px] px-2.5 py-1 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                              allGroupSelected
                                ? 'bg-[#389BFF]/20 border-[#389BFF]/50 text-[#389BFF]'
                                : 'bg-white/[0.06] border-white/15 text-white/80 hover:bg-white/10'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={allGroupSelected}
                              onChange={() => toggleSelectDateGroup(items)}
                              onClick={(e) => e.stopPropagation()}
                              aria-label={`Select all unsettled payments for ${prettyDate}`}
                              className="h-3 w-3 accent-[#389BFF] rounded cursor-pointer"
                            />
                            <span>
                              {allGroupSelected
                                ? `Date Selected (${unsettledInGroup.length})`
                                : `Select Date (${unsettledInGroup.length})`}
                            </span>
                          </button>
                        )}
                    </div>

                    {items.map((p) => {
                      const isSettled = linkedSettlementByParticipantId.has(p.id);
                      const fee = getParticipantFeeAmount(p, event);
                      const isChecked =
                        !isSettled && selectedOnlineIds.includes(p.id);
                      return (
                        <div
                          key={p.id}
                          className="flex items-center gap-2 px-4 py-3.5 hover:bg-white/[0.06] active:bg-white/10 transition-colors group"
                        >
                          {!readOnly && onUpdateEvent && !isSettled && (
                            <label
                              onClick={(e) => e.stopPropagation()}
                              className="p-1.5 -ml-1.5 rounded-lg hover:bg-white/10 inline-flex items-center justify-center cursor-pointer shrink-0"
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleSelectOnlineRow(p.id)}
                                aria-label={`Select ${p.passCode} for account confirmation`}
                                className="h-4 w-4 accent-[#389BFF] rounded cursor-pointer"
                              />
                            </label>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setIsMenuOpen(false);
                              setSelectedOnlineId(p.id);
                            }}
                            className="flex-1 min-w-0 flex items-center justify-between gap-3 text-left cursor-pointer"
                          >
                            <div className="min-w-0 flex items-center gap-3">
                              <span
                                className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                                  isSettled ? 'bg-[#30D158]' : 'bg-amber-400'
                                }`}
                                aria-hidden="true"
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-xs font-bold text-amber-300 tabular-nums">
                                    {p.passCode}
                                  </span>
                                  <span className="font-mono text-xs font-bold text-[#30D158] tabular-nums">
                                    {formatInr(fee)}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                                      isSettled
                                        ? 'bg-[#30D158]/18 border-[#30D158]/35 text-[#30D158]'
                                        : 'bg-amber-500/18 border-amber-400/35 text-amber-200'
                                    }`}
                                  >
                                    {isSettled ? 'In Account' : 'Awaiting Confirm'}
                                  </span>
                                </div>
                                <p className="text-sm sm:text-base font-semibold text-white truncate mt-0.5">
                                  {p.nameEnglish || p.fullName}
                                </p>
                                <p className="text-[11px] text-neutral-400 truncate mt-0.5 font-mono tabular-nums">
                                  {isRazorpayAutoVerified(p)
                                    ? `Razorpay${
                                        p.razorpayPaymentId
                                          ? ` · ${p.razorpayPaymentId}`
                                          : ''
                                      }`
                                    : `${p.paymentChannel || 'Online Verified'}${
                                        p.paymentRef
                                          ? ` · UTR: ${p.paymentRef}`
                                          : ''
                                      }`}{' '}
                                  · {new Date(p.registeredAt).toLocaleString()}
                                </p>
                              </div>
                            </div>

                            <ChevronRight className="h-5 w-5 text-neutral-400 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}

          {/* Confirmed Online Settlements Log */}
          <div className="ios-glass-subcard rounded-[22px]">
            <div className="px-4 sm:px-5 py-3 border-b border-white/10 flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#389BFF]">
                Confirmed Online Bank Settlements ({filteredOnlineSettlements.length})
              </h4>
              <span className="text-xs font-bold text-[#30D158] tabular-nums">
                Total Confirmed: {formatInr(onlineSummary.confirmedFilteredInr)}
              </span>
            </div>
            {filteredOnlineSettlements.length === 0 ? (
              <p className="p-4 text-xs text-white/55 text-center">
                No Online settlements confirmed in{' '}
                <strong>{dateBounds.label}</strong> yet.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.08]">
                {filteredOnlineSettlements.map((s, idx) => {
                  const menuKey = `onl:${s.id}`;
                  const isRowMenuOpen = openRowMenuKey === menuKey;
                  const isLastItem = idx === filteredOnlineSettlements.length - 1;
                  const openUp = isRowMenuOpen ? openRowMenuUp : isLastItem;
                  return (
                    <div
                      key={s.id}
                      className={`px-4 py-2.5 flex items-center justify-between gap-3 text-xs ${
                        isRowMenuOpen ? 'relative z-40' : ''
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-[#30D158] tabular-nums">
                            +{formatInr(s.amount)}
                          </span>
                          {s.reference && (
                            <span className="font-mono text-[11px] text-[#389BFF]">
                              {s.reference}
                            </span>
                          )}
                          <span className="text-white/80 font-medium">
                            by {s.receivedBy}
                          </span>
                        </div>
                        <p className="text-[11px] text-white/55 tabular-nums">
                          {new Date(s.receivedAt).toLocaleString()}
                          {s.note ? ` · ${s.note}` : ''}
                        </p>
                      </div>

                      {!readOnly && onUpdateEvent && (
                        <div className="relative shrink-0" data-row-menu="true">
                          <button
                            type="button"
                            aria-label="Open online settlement actions"
                            aria-expanded={isRowMenuOpen}
                            onClick={(e) =>
                              toggleRowMenu(menuKey, e.currentTarget, isLastItem)
                            }
                            className="min-h-[32px] min-w-[32px] px-2 py-1 rounded-lg border border-white/10 hover:bg-white/10 text-white/75 hover:text-white inline-flex items-center justify-center cursor-pointer"
                          >
                            <MoreVertical className="h-3.5 w-3.5" />
                          </button>
                          {isRowMenuOpen && (
                            <div
                              className={`ios-modal-sheet absolute right-0 ${
                                openUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
                              } w-40 z-50 rounded-[16px] shadow-2xl divide-y divide-white/10 overflow-hidden`}
                            >
                              <button
                                type="button"
                                onClick={() => openEditOnlineSettlementModal(s)}
                                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10 flex items-center gap-2 cursor-pointer"
                              >
                                <Edit3 className="h-3.5 w-3.5 text-[#389BFF]" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => requestDeleteOnlineSettlement(s)}
                                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-[#FF6961] hover:bg-[#FF453A]/15 flex items-center gap-2 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Delete</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Staff/Desk Cash Ledger & Handover Confirmation */}
      {activeTab === 'cash_ledger' && (
        <div className="space-y-4 settings-slide-in">
          {cashLedgerData.rows.length === 0 ? (
            <div className="ios-glass-subcard px-4 py-8 rounded-[22px] text-center text-xs text-white/55">
              No Cash registrations or handover records found for{' '}
              <strong>{dateBounds.label}</strong>.
            </div>
          ) : (
            <div className="space-y-3">
              {cashLedgerData.rows.map((row) => {
                const isExpanded = expandedCollectorKey === row.collectorKey;
                const displayRemaining = Math.max(0, row.filteredRemainingInr);
                const overallRemaining = Math.max(0, row.overallRemainingInr);
                const hasOpenHandoverMenu = row.filteredHandovers.some(
                  (h) => openRowMenuKey === `ho:${h.id}`
                );

                return (
                  <div
                    key={row.collectorKey}
                    className={`ios-glass-subcard rounded-[22px] ${
                      hasOpenHandoverMenu ? 'relative z-30' : ''
                    }`}
                  >
                    <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="h-8 w-8 rounded-[10px] bg-[#30D158]/18 border border-[#30D158]/35 text-[#30D158] inline-flex items-center justify-center shrink-0">
                            <Banknote className="h-4 w-4" />
                          </span>
                          <h4 className="font-display text-sm sm:text-base font-bold text-white">
                            {row.collectorLabel}
                          </h4>
                          <span className="px-2.5 py-0.5 rounded-full bg-white/[0.08] border border-white/15 text-[11px] font-semibold text-white/85 tabular-nums">
                            {row.filteredForms.length} Cash Form
                            {row.filteredForms.length === 1 ? '' : 's'}
                          </span>
                        </div>

                        {datePreset !== 'all' && (
                          <p className="text-[11px] text-white/55 tabular-nums">
                            Overall Collected:{' '}
                            <strong className="text-white">
                              {formatInr(row.overallCashInr)}
                            </strong>{' '}
                            · Received:{' '}
                            <strong className="text-[#30D158]">
                              {formatInr(row.overallHandoverInr)}
                            </strong>{' '}
                            · Remaining:{' '}
                            <strong
                              className={
                                overallRemaining > 0
                                  ? 'text-[#FFD60A]'
                                  : 'text-[#30D158]'
                              }
                            >
                              {formatInr(overallRemaining)}
                            </strong>
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 sm:gap-5">
                        <div className="grid grid-cols-3 gap-3 sm:gap-5 text-xs tabular-nums">
                          <div>
                            <span className="text-[10px] text-white/50 block">
                              Cash Total
                            </span>
                            <span className="text-sm font-bold text-white">
                              {formatInr(row.filteredCashInr)}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-[#30D158] block">
                              Admin Received
                            </span>
                            <span className="text-sm font-bold text-[#30D158]">
                              {formatInr(row.filteredHandoverInr)}
                            </span>
                          </div>
                          <div>
                            <span
                              className={`text-[10px] block ${
                                displayRemaining > 0
                                  ? 'text-[#FFD60A]'
                                  : 'text-[#30D158]'
                              }`}
                            >
                              Remaining
                            </span>
                            <span
                              className={`text-sm font-bold ${
                                displayRemaining > 0
                                  ? 'text-[#FFD60A]'
                                  : 'text-[#30D158]'
                              }`}
                            >
                              {displayRemaining === 0 &&
                              row.filteredCashInr > 0
                                ? '₹0 Settled'
                                : formatInr(displayRemaining)}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {!readOnly && onUpdateEvent && (
                            <button
                              type="button"
                              onClick={() => openHandoverModal(row)}
                              className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Confirm Cash Received</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCollectorKey(
                                isExpanded ? null : row.collectorKey
                              )
                            }
                            className="ios-glass-pill min-h-[36px] px-3 py-1.5 rounded-full text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>{isExpanded ? 'Hide Ledger' : 'View Ledger'}</span>
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="border-t border-white/10 bg-black/25 p-4 sm:p-5 space-y-4">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <h5 className="text-xs font-bold text-white uppercase tracking-wider">
                                Cash Forms ({row.filteredForms.length})
                              </h5>
                              {allowExcelExport &&
                                row.filteredForms.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      exportParticipantsToExcel(
                                        row.filteredForms,
                                        event,
                                        `cash-${row.collectorLabel}`
                                      )
                                    }
                                    className="text-[11px] font-semibold text-[#30D158] hover:underline inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <FileSpreadsheet className="h-3 w-3" />
                                    <span>Export Forms Excel</span>
                                  </button>
                                )}
                            </div>

                            {row.filteredForms.length === 0 ? (
                              <p className="text-xs text-white/50 py-3">
                                No cash forms in selected date range.
                              </p>
                            ) : (
                              <div className="rounded-[16px] bg-black/35 border border-white/10 divide-y divide-white/[0.06] max-h-64 overflow-y-auto">
                                {row.filteredForms.map((p) => (
                                  <div
                                    key={p.id}
                                    className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                                  >
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-mono font-bold text-amber-300 tabular-nums">
                                          {p.passCode}
                                        </span>
                                        <span className="font-semibold text-white truncate">
                                          {p.nameEnglish || p.fullName}
                                        </span>
                                      </div>
                                      <p className="text-[11px] text-white/55 tabular-nums">
                                        {p.phone} ·{' '}
                                        {new Date(p.registeredAt).toLocaleString()}
                                      </p>
                                    </div>
                                    <span className="font-mono font-bold text-[#30D158] tabular-nums shrink-0">
                                      {formatInr(getParticipantFeeAmount(p, event))}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="space-y-2">
                            <h5 className="text-xs font-bold text-[#30D158] uppercase tracking-wider">
                              Admin Handover Confirmations (
                              {row.filteredHandovers.length})
                            </h5>

                            {row.filteredHandovers.length === 0 ? (
                              <div className="rounded-[16px] bg-black/35 border border-white/10 p-4 text-xs text-white/55">
                                No cash handover confirmations recorded in{' '}
                                <strong>{dateBounds.label}</strong>.
                              </div>
                            ) : (
                              <div className="rounded-[16px] bg-black/35 border border-white/10 divide-y divide-white/[0.06]">
                                {row.filteredHandovers.map((h, idx) => {
                                  const menuKey = `ho:${h.id}`;
                                  const isRowMenuOpen = openRowMenuKey === menuKey;
                                  const isLastItem = idx === row.filteredHandovers.length - 1;
                                  const openUp = isRowMenuOpen ? openRowMenuUp : isLastItem;
                                  return (
                                    <div
                                      key={h.id}
                                      className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs ${
                                        isRowMenuOpen ? 'relative z-40' : ''
                                      }`}
                                    >
                                      <div className="min-w-0 space-y-0.5">
                                        <div className="flex flex-wrap items-center gap-2">
                                          <span className="font-mono font-bold text-[#30D158] tabular-nums">
                                            +{formatInr(h.amount)}
                                          </span>
                                          <span className="text-white/80 font-medium">
                                            by {h.receivedBy}
                                          </span>
                                        </div>
                                        <p className="text-[11px] text-white/55 tabular-nums">
                                          {new Date(h.receivedAt).toLocaleString()}
                                          {h.note ? ` · ${h.note}` : ''}
                                        </p>
                                      </div>

                                      {!readOnly && onUpdateEvent && (
                                        <div className="relative shrink-0" data-row-menu="true">
                                          <button
                                            type="button"
                                            aria-label="Open handover entry actions"
                                            aria-expanded={isRowMenuOpen}
                                            onClick={(e) =>
                                              toggleRowMenu(
                                                menuKey,
                                                e.currentTarget,
                                                isLastItem
                                              )
                                            }
                                            className="min-h-[30px] min-w-[30px] px-2 py-1 rounded-lg border border-white/10 hover:bg-white/10 text-white/75 hover:text-white inline-flex items-center justify-center cursor-pointer"
                                          >
                                            <MoreVertical className="h-3.5 w-3.5" />
                                          </button>
                                          {isRowMenuOpen && (
                                            <div
                                              className={`ios-modal-sheet absolute right-0 ${
                                                openUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
                                              } w-36 z-50 rounded-[16px] shadow-2xl divide-y divide-white/10 overflow-hidden`}
                                            >
                                              <button
                                                type="button"
                                                onClick={() => openEditHandoverModal(h)}
                                                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10 flex items-center gap-2 cursor-pointer"
                                              >
                                                <Edit3 className="h-3.5 w-3.5 text-[#389BFF]" />
                                                <span>Edit</span>
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => requestDeleteHandover(h)}
                                                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-[#FF6961] hover:bg-[#FF453A]/15 flex items-center gap-2 cursor-pointer"
                                              >
                                                <Trash2 className="h-3.5 w-3.5" />
                                                <span>Delete</span>
                                              </button>
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Other Income & Expenses (Kharcha) */}
      {activeTab === 'income_expenses' && (
        <div className="space-y-4 settings-slide-in">
          <div className="ios-glass-subcard rounded-[22px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="ios-segmented inline-flex items-center p-1 rounded-full gap-1 self-start">
              {(
                [
                  { id: 'all', label: `All (${filteredAccountEntries.length})` },
                  {
                    id: 'income',
                    label: `Other Income (${accountBalanceSummary.filteredOtherIncomeCount})`,
                  },
                  {
                    id: 'expense',
                    label: `Expenses (${accountBalanceSummary.filteredExpenseCount})`,
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLedgerFilterKind(opt.id)}
                  className={`min-h-[32px] px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                    ledgerFilterKind === opt.id
                      ? 'bg-white text-neutral-950 shadow-sm'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {!readOnly && onUpdateEvent && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openLedgerEntryModal('income')}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <TrendingUp className="h-3.5 w-3.5" />
                  <span>Add Other Income</span>
                </button>
                <button
                  type="button"
                  onClick={() => openLedgerEntryModal('expense')}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-[#FF453A]/90 hover:bg-[#FF453A] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <TrendingDown className="h-3.5 w-3.5" />
                  <span>Add Expense</span>
                </button>
              </div>
            )}
          </div>

          {(() => {
            const visibleEntries = filteredAccountEntries.filter(
              (e) => ledgerFilterKind === 'all' || e.kind === ledgerFilterKind
            );
            if (visibleEntries.length === 0) {
              return (
                <div className="ios-glass-subcard px-4 py-8 rounded-[22px] text-center text-xs text-white/55">
                  No Other Income or Expense entries recorded for{' '}
                  <strong>{dateBounds.label}</strong>.
                </div>
              );
            }
            return (
              <div className="ios-glass-subcard rounded-[22px] divide-y divide-white/[0.08]">
                {visibleEntries.map((entry, idx) => {
                  const isInc = entry.kind === 'income';
                  const menuKey = `led:${entry.id}`;
                  const isRowMenuOpen = openRowMenuKey === menuKey;
                  const isLastItem = idx === visibleEntries.length - 1;
                  const openUp = isRowMenuOpen ? openRowMenuUp : isLastItem;
                  return (
                    <div
                      key={entry.id}
                      className={`px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                        isRowMenuOpen ? 'relative z-40' : ''
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${
                              isInc
                                ? 'bg-[#30D158]/18 border-[#30D158]/35 text-[#30D158]'
                                : 'bg-[#FF453A]/18 border-[#FF453A]/35 text-[#FF6961]'
                            }`}
                          >
                            {isInc ? 'Other Income (+)' : 'Expense (-)'}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-white/[0.08] border border-white/10 text-[10px] font-semibold text-white/80">
                            {entry.category}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-black/35 border border-white/10 text-[10px] font-semibold text-[#389BFF]">
                            {entry.mode}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-white">
                          {entry.title}
                        </p>
                        <p className="text-[11px] text-white/55 tabular-nums">
                          {new Date(entry.occurredAt).toLocaleString()}
                          {entry.partyName
                            ? ` · ${isInc ? 'From' : 'To'}: ${entry.partyName}`
                            : ''}
                          {entry.note ? ` · ${entry.note}` : ''} · By{' '}
                          {entry.recordedBy}
                        </p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span
                          className={`font-mono text-sm font-bold tabular-nums ${
                            isInc ? 'text-[#30D158]' : 'text-[#FF6961]'
                          }`}
                        >
                          {isInc ? '+' : '-'}
                          {formatInr(entry.amount)}
                        </span>

                        {!readOnly && onUpdateEvent && (
                          <div className="relative" data-row-menu="true">
                            <button
                              type="button"
                              aria-label="Open ledger entry actions"
                              aria-expanded={isRowMenuOpen}
                              onClick={(e) =>
                                toggleRowMenu(
                                  menuKey,
                                  e.currentTarget,
                                  isLastItem
                                )
                              }
                              className="min-h-[32px] min-w-[32px] px-2 py-1 rounded-lg border border-white/10 hover:bg-white/10 text-white/75 hover:text-white inline-flex items-center justify-center cursor-pointer"
                            >
                              <MoreVertical className="h-3.5 w-3.5" />
                            </button>
                            {isRowMenuOpen && (
                              <div
                                className={`ios-modal-sheet absolute right-0 ${
                                  openUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
                                } w-36 z-50 rounded-[16px] shadow-2xl divide-y divide-white/10 overflow-hidden`}
                              >
                                <button
                                  type="button"
                                  onClick={() => openEditLedgerEntryModal(entry)}
                                  className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-white hover:bg-white/10 flex items-center gap-2 cursor-pointer"
                                >
                                  <Edit3 className="h-3.5 w-3.5 text-[#389BFF]" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => requestDeleteLedgerEntry(entry)}
                                  className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-[#FF6961] hover:bg-[#FF453A]/15 flex items-center gap-2 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Delete</span>
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {renderModals()}
    </div>
  );
};
