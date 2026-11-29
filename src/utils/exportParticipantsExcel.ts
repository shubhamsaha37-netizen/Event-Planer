import * as XLSX from 'xlsx';
import {
  formatSubmittedByLabel,
  getParticipantFeeAmount,
  sanitizeRegPrefix,
} from '../data/eventDefaults';
import {
  EventConfig,
  ParticipantRecord,
  StageLineupItem,
  StageState,
} from '../types/event';
import { computeStagePrizeAnalytics } from './stageResultsHelper';

function buildParticipantExcelRows(
  participants: ParticipantRecord[],
  event: EventConfig
) {
  const sorted = [...participants].sort((a, b) => a.serialNo - b.serialNo);
  return sorted.map((p) => {
    const resolvedFormStatus =
      p.formStatus ||
      (p.paymentStatus === 'processing'
        ? event.defaultSubmittedFormStatus || 'Processing'
        : event.defaultConfirmedFormStatus || 'Verified');

    return {
      'Unique / Reg. Code': p.passCode,
      'Name (English)': p.nameEnglish || p.fullName,
      'Name (Bengali)': p.nameBengali || '',
      'Father Name': p.fatherName || '',
      'Date of Birth': p.dob || '',
      Class: p.studentClass || '',
      School: p.schoolName || '',
      Address: p.address || '',
      'Mobile No.': p.phone,
      'Division (বিভাগ)': p.division || p.tier,
      'Subjects (বিষয়)': (p.subjects || []).join(', '),
      'Special Bishay (বিশেষ বিষয়)': (p.specialSubjects || []).join(', '),
      'Applicant / Guardian Signature': p.applicantSignature || '',
      'Payment Mode': p.paymentMethod,
      'Payment Channel':
        p.paymentChannel || (p.paymentMethod === 'Cash' ? 'Cash Counter' : 'Online'),
      'Payment Verification':
        p.paymentStatus === 'processing' ? 'Processing' : 'Verified',
      'Amount (INR)': String(getParticipantFeeAmount(p, event)),
      'Payment Unique Code': p.paymentUniqueCode || '',
      'UTR / Razorpay Payment ID': p.razorpayPaymentId || p.paymentRef || '',
      'Cash Amount (INR)': p.cashAmount || '',
      'Submitted By': formatSubmittedByLabel(p, event),
      'Collected By': p.collectedBy || '',
      [event.formStatusLabel || 'Form Status']: resolvedFormStatus,
      'Scrutiny Note': p.scrutinyNote || '',
      'Registered At': new Date(p.registeredAt).toLocaleString(),
    };
  });
}

const PARTICIPANT_COL_WIDTHS = [
  { wch: 18 },
  { wch: 24 },
  { wch: 22 },
  { wch: 22 },
  { wch: 14 },
  { wch: 12 },
  { wch: 28 },
  { wch: 32 },
  { wch: 15 },
  { wch: 18 },
  { wch: 38 },
  { wch: 34 },
  { wch: 22 },
  { wch: 14 },
  { wch: 18 },
  { wch: 20 },
  { wch: 14 },
  { wch: 18 },
  { wch: 22 },
  { wch: 16 },
  { wch: 26 },
  { wch: 16 },
  { wch: 20 },
  { wch: 28 },
  { wch: 22 },
];

export function exportParticipantsToExcel(
  participants: ParticipantRecord[],
  event: EventConfig,
  filenameSuffix = 'all'
): void {
  const rows = buildParticipantExcelRows(participants, event);
  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = PARTICIPANT_COL_WIDTHS;

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Registrations');

  const safeSuffix = filenameSuffix.replace(/[^a-z0-9-_]/gi, '-').toLowerCase();
  const regPrefix = sanitizeRegPrefix(event.uniqueRegPrefix);
  XLSX.writeFile(workbook, `${regPrefix}-registrations-${safeSuffix}.xlsx`);
}

export interface MasterReportExportPayload {
  summaryRows: Array<{ Metric: string; Value: string | number }>;
  accountFlowRows?: Array<{
    DateAndTime: string;
    EntryType: string;
    TitleOrDetails: string;
    Category: string;
    Mode: string;
    PartyOrBy: string;
    SignedAmountINR: number;
  }>;
  divisionRows: Array<{
    Division: string;
    ActiveForms: number;
    Verified: number;
    Processing: number;
    CorrectionHold: number;
    Rejected: number;
    VerifiedINR: number;
    ProcessingINR: number;
    TotalActiveINR: number;
  }>;
  subjectRows: Array<{
    Section: string;
    Subject: string;
    ActiveParticipants: number;
    Verified: number;
    ProcessingOrHold: number;
  }>;
  collectorRows: Array<{
    DeskOrCollector: string;
    TotalForms: number;
    Verified: number;
    Processing: number;
    Rejected: number;
    CashINR: number;
    CashHandedOverINR?: number;
    CashRemainingINR?: number;
    OnlineINR: number;
    TotalActiveINR: number;
  }>;
  stageTop5Rows?: Array<{
    Subject: string;
    Section: string;
    Division: string;
    Position: string;
    PrizeLabel: string;
    RegCode: string;
    ParticipantName: string;
    Class: string;
    School: string;
    ScoreSummary: string;
    HandoverStatus: string;
  }>;
}

export function exportMasterReportWorkbook(
  participants: ParticipantRecord[],
  event: EventConfig,
  payload: MasterReportExportPayload
): void {
  const workbook = XLSX.utils.book_new();

  const summarySheet = XLSX.utils.json_to_sheet(payload.summaryRows);
  summarySheet['!cols'] = [{ wch: 40 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Summary KPIs');

  if (payload.accountFlowRows) {
    const flowRows =
      payload.accountFlowRows.length > 0
        ? payload.accountFlowRows
        : [
            {
              DateAndTime: 'No confirmed settlements, handovers, or income/expenses recorded yet',
              EntryType: '',
              TitleOrDetails: '',
              Category: '',
              Mode: '',
              PartyOrBy: '',
              SignedAmountINR: 0,
            },
          ];
    const flowSheet = XLSX.utils.json_to_sheet(flowRows);
    flowSheet['!cols'] = [
      { wch: 22 },
      { wch: 22 },
      { wch: 30 },
      { wch: 22 },
      { wch: 12 },
      { wch: 26 },
      { wch: 18 },
    ];
    XLSX.utils.book_append_sheet(
      workbook,
      flowSheet,
      'Event Account & Cashflow'
    );
  }

  const divSheet = XLSX.utils.json_to_sheet(payload.divisionRows);
  divSheet['!cols'] = [
    { wch: 24 },
    { wch: 14 },
    { wch: 12 },
    { wch: 12 },
    { wch: 16 },
    { wch: 12 },
    { wch: 14 },
    { wch: 16 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(workbook, divSheet, 'Division Report');

  const subSheet = XLSX.utils.json_to_sheet(payload.subjectRows);
  subSheet['!cols'] = [
    { wch: 20 },
    { wch: 34 },
    { wch: 18 },
    { wch: 12 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(workbook, subSheet, 'Subject Report');

  const colSheet = XLSX.utils.json_to_sheet(payload.collectorRows);
  colSheet['!cols'] = [
    { wch: 30 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 14 },
    { wch: 18 },
    { wch: 18 },
    { wch: 14 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(workbook, colSheet, 'Desk & Collector');

  const regRows = buildParticipantExcelRows(participants, event);
  const regSheet = XLSX.utils.json_to_sheet(regRows);
  regSheet['!cols'] = PARTICIPANT_COL_WIDTHS;
  XLSX.utils.book_append_sheet(workbook, regSheet, 'All Registrations');

  if (payload.stageTop5Rows && payload.stageTop5Rows.length > 0) {
    const top5Sheet = XLSX.utils.json_to_sheet(payload.stageTop5Rows);
    top5Sheet['!cols'] = [
      { wch: 28 },
      { wch: 14 },
      { wch: 16 },
      { wch: 14 },
      { wch: 24 },
      { wch: 16 },
      { wch: 24 },
      { wch: 14 },
      { wch: 26 },
      { wch: 22 },
      { wch: 18 },
    ];
    XLSX.utils.book_append_sheet(workbook, top5Sheet, 'Stage Top 5 Prizes');
  }

  const regPrefix = sanitizeRegPrefix(event.uniqueRegPrefix);
  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, `${regPrefix}-master-report-${stamp}.xlsx`);
}

export interface PaymentLedgerExportPayload {
  dateLabel: string;
  summaryRows: Array<{ Metric: string; Value: string | number }>;
  onlineSettlementRows: Array<{
    ConfirmedAt: string;
    AmountReceivedINR: number;
    LinkedRegCodeOrRef: string;
    ConfirmedBy: string;
    Note: string;
  }>;
  staffLedgerRows: Array<{
    CollectorOrDesk: string;
    CashFormsCount: number;
    TotalCashCollectedINR: number;
    CashReceivedByAdminINR: number;
    RemainingBalanceINR: number;
    OverallPendingBalanceINR: number;
  }>;
  handoverLogRows: Array<{
    ReceivedAt: string;
    CollectorOrDesk: string;
    AmountReceivedINR: number;
    ConfirmedBy: string;
    Note: string;
  }>;
  otherIncomeAndExpenseRows: Array<{
    DateAndTime: string;
    Type: 'Other Income (+)' | 'Expense (-)';
    Title: string;
    Category: string;
    Mode: 'Cash' | 'Online';
    PartyOrVendor: string;
    AmountINR: number;
    RecordedBy: string;
    Note: string;
  }>;
  onlineVerifiedParticipants: ParticipantRecord[];
  cashParticipants: ParticipantRecord[];
}

export function exportPaymentLedgerWorkbook(
  event: EventConfig,
  payload: PaymentLedgerExportPayload
): void {
  const workbook = XLSX.utils.book_new();

  const summarySheet = XLSX.utils.json_to_sheet(payload.summaryRows);
  summarySheet['!cols'] = [{ wch: 42 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Event Account Balance');

  const onlineSettleSheet = XLSX.utils.json_to_sheet(
    payload.onlineSettlementRows.length > 0
      ? payload.onlineSettlementRows
      : [
          {
            ConfirmedAt: 'No online settlements confirmed in selected range',
            AmountReceivedINR: 0,
            LinkedRegCodeOrRef: '',
            ConfirmedBy: '',
            Note: '',
          },
        ]
  );
  onlineSettleSheet['!cols'] = [
    { wch: 22 },
    { wch: 20 },
    { wch: 26 },
    { wch: 22 },
    { wch: 32 },
  ];
  XLSX.utils.book_append_sheet(workbook, onlineSettleSheet, 'Online Settlements');

  const ledgerSheet = XLSX.utils.json_to_sheet(payload.staffLedgerRows);
  ledgerSheet['!cols'] = [
    { wch: 30 },
    { wch: 16 },
    { wch: 22 },
    { wch: 24 },
    { wch: 20 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(workbook, ledgerSheet, 'Staff Cash Ledger');

  const handoverSheet = XLSX.utils.json_to_sheet(
    payload.handoverLogRows.length > 0
      ? payload.handoverLogRows
      : [
          {
            ReceivedAt: 'No handovers recorded in selected range',
            CollectorOrDesk: '',
            AmountReceivedINR: 0,
            ConfirmedBy: '',
            Note: '',
          },
        ]
  );
  handoverSheet['!cols'] = [
    { wch: 22 },
    { wch: 28 },
    { wch: 18 },
    { wch: 22 },
    { wch: 34 },
  ];
  XLSX.utils.book_append_sheet(workbook, handoverSheet, 'Cash Handover Log');

  const incExpSheet = XLSX.utils.json_to_sheet(
    payload.otherIncomeAndExpenseRows.length > 0
      ? payload.otherIncomeAndExpenseRows
      : [
          {
            DateAndTime: 'No other income or expenses recorded in selected range',
            Type: '',
            Title: '',
            Category: '',
            Mode: '',
            PartyOrVendor: '',
            AmountINR: 0,
            RecordedBy: '',
            Note: '',
          },
        ]
  );
  incExpSheet['!cols'] = [
    { wch: 22 },
    { wch: 18 },
    { wch: 28 },
    { wch: 20 },
    { wch: 12 },
    { wch: 22 },
    { wch: 14 },
    { wch: 20 },
    { wch: 30 },
  ];
  XLSX.utils.book_append_sheet(workbook, incExpSheet, 'Income & Expenses');

  const onlineSheet = XLSX.utils.json_to_sheet(
    buildParticipantExcelRows(payload.onlineVerifiedParticipants, event)
  );
  onlineSheet['!cols'] = PARTICIPANT_COL_WIDTHS;
  XLSX.utils.book_append_sheet(workbook, onlineSheet, 'Online Auto-Verified');

  const cashSheet = XLSX.utils.json_to_sheet(
    buildParticipantExcelRows(payload.cashParticipants, event)
  );
  cashSheet['!cols'] = PARTICIPANT_COL_WIDTHS;
  XLSX.utils.book_append_sheet(workbook, cashSheet, 'Cash Transactions');

  const regPrefix = sanitizeRegPrefix(event.uniqueRegPrefix);
  const safeRange = payload.dateLabel
    .replace(/[^a-z0-9-_]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  XLSX.writeFile(
    workbook,
    `${regPrefix}-account-ledger-${safeRange || 'all'}.xlsx`
  );
}

export function exportStageResultsWorkbook(
  event: EventConfig,
  stageState: StageState
): void {
  const workbook = XLSX.utils.book_new();
  const analytics = computeStagePrizeAnalytics(stageState);
  const specialMode = analytics.specialMode;
  const rankingBasis = analytics.rankingBasis;
  const tieRule = analytics.tieRule;
  const topCount = analytics.prizeTopCount;

  const leaderboardRows: Array<Record<string, string | number>> = [];
  const top5ReportRows: Array<Record<string, string | number>> = [];
  const prizeCeremonyRows: Array<Record<string, string | number>> = [];

  for (const group of analytics.allGroups) {
    for (const row of group.rows) {
      const judgeSummary = row.scores
        .filter((s) => s.locked)
        .map((s) => `${s.judgeName}: ${s.score}/${s.maxScore}`)
        .join(' | ');
      const prizeTitle = row.isEligibleWinner
        ? row.effectivePrizeTitle
        : row.isTop5Rank
        ? `${row.suggestedPrizeTitle} (Top 5)`
        : '';
      const prizeStatus = !row.isEligibleWinner
        ? row.isTop5Rank
          ? 'Top 5 Standings'
          : '—'
        : row.prizeGiven
        ? 'Prize Given'
        : 'Pending Handover';

      leaderboardRows.push({
        Subject: group.subject,
        Section: group.section,
        Division: group.division,
        Class: row.item.studentClass || '',
        Rank: group.isSpecialNoScoreGroup
          ? 'No-Score Mode'
          : row.item.status === 'absent'
          ? 'Absent'
          : row.rank !== null
          ? row.rank
          : 'Pending',
        'Stage Order': row.item.orderNo,
        'Reg Code': row.item.passCode,
        'Participant Name': row.item.participantName,
        'Name (Bengali)': row.item.nameBengali || '',
        School: row.item.schoolName || '',
        'Judges Scored': row.lockedCount,
        'Total Score': row.lockedTotal,
        'Average Score': row.lockedAvg,
        'Prize Award': prizeTitle,
        'Prize Handover': prizeStatus,
        'Judge Breakdown': judgeSummary,
      });

      if (row.isTop5Rank || (row.isSpecialNoScore && row.item.status !== 'absent' && row.item.status !== 'skipped')) {
        top5ReportRows.push({
          Subject: group.subject,
          Section: group.section,
          Division: group.division,
          Position: row.isSpecialNoScore
            ? 'Direct Award'
            : row.rank !== null
            ? `#${row.rank}`
            : '—',
          'Prize Label': row.isEligibleWinner
            ? row.effectivePrizeTitle
            : row.suggestedPrizeTitle || 'Top 5 Merit',
          'Active Rule': row.isEligibleWinner
            ? `Active Winner (Top ${topCount})`
            : 'Top 5 Tier (4th/5th)',
          'Reg Code': row.item.passCode,
          'Participant Name': row.item.participantName,
          Class: row.item.studentClass || '',
          School: row.item.schoolName || '',
          'Total Score': row.isSpecialNoScore ? 'Direct Award' : row.lockedTotal,
          'Average Score': row.isSpecialNoScore ? 'Direct Award' : row.lockedAvg,
          'Handover Status': row.prizeGiven
            ? 'Given ✓'
            : row.isEligibleWinner
            ? 'Pending'
            : 'Optional / Not Active',
          'Given By': row.givenBy || '',
          Note: row.prizeNote || stageState.config.prizeCustomNote || '',
        });
      }

      if (row.isEligibleWinner) {
        prizeCeremonyRows.push({
          Subject: group.subject,
          Section: group.section,
          Division: group.division,
          'Prize / Position': row.effectivePrizeTitle || 'Special Prize',
          'Reg Code': row.item.passCode,
          'Participant Name': row.item.participantName,
          Class: row.item.studentClass || '',
          School: row.item.schoolName || '',
          'Total Score': group.isSpecialNoScoreGroup
            ? 'Direct Award'
            : row.lockedTotal,
          'Handover Status': row.prizeGiven ? 'Given ✓' : 'Pending',
          'Given By': row.givenBy || '',
          Note: row.prizeNote || stageState.config.prizeCustomNote || '',
        });
      }
    }
  }

  const lbSheet = XLSX.utils.json_to_sheet(
    leaderboardRows.length > 0
      ? leaderboardRows
      : [
          {
            Subject: 'No performances scored yet',
            Section: '',
            Division: '',
            Class: '',
            Rank: '',
            'Stage Order': 0,
            'Reg Code': '',
            'Participant Name': '',
            'Name (Bengali)': '',
            School: '',
            'Judges Scored': 0,
            'Total Score': 0,
            'Average Score': 0,
            'Prize Award': '',
            'Prize Handover': '',
            'Judge Breakdown': '',
          },
        ]
  );
  lbSheet['!cols'] = [
    { wch: 28 },
    { wch: 14 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 12 },
    { wch: 16 },
    { wch: 24 },
    { wch: 22 },
    { wch: 26 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 24 },
    { wch: 18 },
    { wch: 42 },
  ];
  XLSX.utils.book_append_sheet(workbook, lbSheet, 'Subject Results');

  const top5Sheet = XLSX.utils.json_to_sheet(
    top5ReportRows.length > 0
      ? top5ReportRows
      : [
          {
            Subject: 'No Top 5 standings scored yet',
            Section: '',
            Division: '',
            Position: '',
            'Prize Label': '',
            'Active Rule': '',
            'Reg Code': '',
            'Participant Name': '',
            Class: '',
            School: '',
            'Total Score': '',
            'Average Score': '',
            'Handover Status': '',
            'Given By': '',
            Note: '',
          },
        ]
  );
  top5Sheet['!cols'] = [
    { wch: 28 },
    { wch: 14 },
    { wch: 16 },
    { wch: 14 },
    { wch: 24 },
    { wch: 22 },
    { wch: 16 },
    { wch: 24 },
    { wch: 14 },
    { wch: 26 },
    { wch: 14 },
    { wch: 14 },
    { wch: 18 },
    { wch: 16 },
    { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(workbook, top5Sheet, 'Top 5 Prize Report');

  const prizeSheet = XLSX.utils.json_to_sheet(
    prizeCeremonyRows.length > 0
      ? prizeCeremonyRows
      : [
          {
            Subject: 'No eligible winners yet',
            Section: '',
            Division: '',
            'Prize / Position': '',
            'Reg Code': '',
            'Participant Name': '',
            Class: '',
            School: '',
            'Total Score': '',
            'Handover Status': '',
            'Given By': '',
            Note: '',
          },
        ]
  );
  prizeSheet['!cols'] = [
    { wch: 28 },
    { wch: 14 },
    { wch: 16 },
    { wch: 24 },
    { wch: 16 },
    { wch: 24 },
    { wch: 14 },
    { wch: 26 },
    { wch: 14 },
    { wch: 16 },
    { wch: 16 },
    { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(workbook, prizeSheet, 'Prize Ceremony');

  const rawScoreRows = stageState.scores.map((s) => {
    const item = stageState.lineup.find((l) => l.id === s.lineupItemId);
    const catText =
      s.categoryScores && s.categoryScores.length > 0
        ? s.categoryScores.map((c) => `${c.label}: ${c.score}`).join(' | ')
        : '';
    return {
      Subject: s.subject,
      Division: s.division,
      'Reg Code': s.passCode,
      Participant: item?.participantName || s.passCode,
      Judge: s.judgeName,
      'Judge ID': `@${s.judgeUsername}`,
      Score: s.score,
      'Max Score': s.maxScore,
      'Category Breakdown': catText,
      Status: s.locked ? 'Locked' : 'Unlocked (Retake Open)',
      'Admin Edited By': s.adminEditedBy || '',
      'Admin Note': s.adminEditNote || '',
      'Submitted At': new Date(s.submittedAt).toLocaleString(),
    };
  });

  const detailSheet = XLSX.utils.json_to_sheet(
    rawScoreRows.length > 0
      ? rawScoreRows
      : [
          {
            Subject: 'No judge scores submitted yet',
            Division: '',
            'Reg Code': '',
            Participant: '',
            Judge: '',
            'Judge ID': '',
            Score: 0,
            'Max Score': stageState.config.maxScorePerJudge,
            'Category Breakdown': '',
            Status: '',
            'Admin Edited By': '',
            'Admin Note': '',
            'Submitted At': '',
          },
        ]
  );
  detailSheet['!cols'] = [
    { wch: 28 },
    { wch: 16 },
    { wch: 16 },
    { wch: 24 },
    { wch: 22 },
    { wch: 16 },
    { wch: 10 },
    { wch: 12 },
    { wch: 36 },
    { wch: 22 },
    { wch: 18 },
    { wch: 26 },
    { wch: 22 },
  ];
  XLSX.utils.book_append_sheet(workbook, detailSheet, 'All Judge Scores');

  const summarySheet = XLSX.utils.json_to_sheet([
    { Field: 'Event', Value: event.title },
    {
      Field: 'Event Status',
      Value: stageState.config.eventEnded
        ? `Ended${stageState.config.eventEndedAt ? ` (${new Date(stageState.config.eventEndedAt).toLocaleString()})` : ''}`
        : 'Active / Live',
    },
    {
      Field: 'Special Subject (#10) Prize Mode',
      Value:
        specialMode === 'without_score'
          ? 'Without Score (Direct / Appreciation Prize)'
          : 'Score Based (Ranked by Judges)',
    },
    {
      Field: 'Prize Ranking Basis',
      Value:
        rankingBasis === 'avg_score'
          ? 'Average Judge Score'
          : 'Total Judge Points Sum',
    },
    {
      Field: 'Tie Rule',
      Value:
        tieRule === 'shared_rank'
          ? 'Shared Rank on Equal Points'
          : 'Break Ties by Earlier Stage Order',
    },
    { Field: 'Winners Per Group', Value: `Top ${topCount} (Top 5 Supported)` },
    {
      Field: 'Active Winners Breakdown (1st–5th)',
      Value: `1st: ${analytics.firstPrizeCount} | 2nd: ${analytics.secondPrizeCount} | 3rd: ${analytics.thirdPrizeCount} | 4th: ${analytics.fourthPrizeCount} | 5th: ${analytics.fifthPrizeCount} | Special: ${analytics.specialOrOtherPrizeCount}`,
    },
    {
      Field: 'All Ranked Top 5 Pool (1st–5th)',
      Value: `1st: ${analytics.top5RankCounts.r1} | 2nd: ${analytics.top5RankCounts.r2} | 3rd: ${analytics.top5RankCounts.r3} | 4th: ${analytics.top5RankCounts.r4} | 5th: ${analytics.top5RankCounts.r5}`,
    },
    {
      Field: 'Prize Kit / Ceremony Note',
      Value: stageState.config.prizeCustomNote || '—',
    },
    { Field: 'Exported At', Value: new Date().toLocaleString() },
  ]);
  summarySheet['!cols'] = [{ wch: 36 }, { wch: 56 }];
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Prize Settings');

  const regPrefix = sanitizeRegPrefix(event.uniqueRegPrefix);
  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, `${regPrefix}-stage-results-${stamp}.xlsx`);
}

export interface PlannedEventExportPayload {
  event: EventConfig;
  stageState: StageState;
  participants: ParticipantRecord[];
  plannedLineup: StageLineupItem[];
  filteredRegisteredParticipants: ParticipantRecord[];
  filters: {
    section: string;
    subject: string;
    division: string;
    studentClass: string;
    formScope: string;
    showAllPlanned: boolean;
    scheduledDate?: string;
  };
  includeScores?: boolean;
}

export function exportPlannedEventWorkbook(
  payload: PlannedEventExportPayload
): void {
  const {
    event,
    stageState,
    participants,
    plannedLineup,
    filteredRegisteredParticipants,
    filters,
    includeScores = false,
  } = payload;

  const workbook = XLSX.utils.book_new();
  const participantById = new Map(participants.map((p) => [p.id, p]));
  const scoresByLineup = new Map<string, typeof stageState.scores>();
  for (const s of stageState.scores) {
    const arr = scoresByLineup.get(s.lineupItemId) || [];
    arr.push(s);
    scoresByLineup.set(s.lineupItemId, arr);
  }

  const lineupRows = plannedLineup.map((item) => {
    const p = participantById.get(item.participantId);
    const itemScores = (scoresByLineup.get(item.id) || []).filter(
      (s) => s.locked
    );
    const totalScore =
      Math.round(itemScores.reduce((sum, s) => sum + s.score, 0) * 100) / 100;
    return {
      'Event Date': item.scheduledDate || '',
      'Start Time': item.scheduledStartTime || '',
      'End Time': item.scheduledEndTime || '',
      'Stage / Hall': item.stageName || '',
      'Stage Order': item.orderNo,
      'Reg Code': item.passCode,
      'Name (English)': item.participantName,
      'Name (Bengali)': item.nameBengali || p?.nameBengali || '',
      'Father Name': p?.fatherName || '',
      Class: item.studentClass || p?.studentClass || '',
      Division: item.division,
      Subject: item.subject,
      Section: item.subjectSection,
      School: item.schoolName || p?.schoolName || '',
      Phone: p?.phone || '',
      'Stage Status':
        item.id === stageState.activeLineupId
          ? 'On Stage'
          : item.status === 'completed'
          ? 'Completed'
          : item.status === 'absent'
          ? 'Absent'
          : item.status === 'skipped'
          ? 'Skipped'
          : 'Queued',
      'Judges Scored': itemScores.length,
      ...(includeScores
        ? { 'Total Score': itemScores.length > 0 ? totalScore : '' }
        : {}),
    };
  });

  const lineupSheet = XLSX.utils.json_to_sheet(
    lineupRows.length > 0
      ? lineupRows
      : [
          {
            'Event Date': '',
            'Start Time': '',
            'End Time': '',
            'Stage / Hall': '',
            'Stage Order': 0,
            'Reg Code': 'No planned entries for this filter',
            'Name (English)': '',
            'Name (Bengali)': '',
            'Father Name': '',
            Class: '',
            Division: '',
            Subject: '',
            Section: '',
            School: '',
            Phone: '',
            'Stage Status': '',
            'Judges Scored': 0,
            ...(includeScores ? { 'Total Score': '' } : {}),
          },
        ]
  );
  lineupSheet['!cols'] = [
    { wch: 13 },
    { wch: 11 },
    { wch: 11 },
    { wch: 20 },
    { wch: 12 },
    { wch: 16 },
    { wch: 24 },
    { wch: 22 },
    { wch: 22 },
    { wch: 16 },
    { wch: 16 },
    { wch: 28 },
    { wch: 14 },
    { wch: 26 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(workbook, lineupSheet, 'Planned Lineup');

  const lineupByParticipantAndSubject = new Map<string, StageLineupItem>();
  for (const item of stageState.lineup) {
    lineupByParticipantAndSubject.set(
      `${item.participantId}::${item.subject}`,
      item
    );
  }

  const registeredRows = filteredRegisteredParticipants.map((p) => {
    const matchedLineup = filters.subject
      ? lineupByParticipantAndSubject.get(`${p.id}::${filters.subject}`)
      : undefined;
    const resolvedFormStatus =
      p.formStatus ||
      (p.paymentStatus === 'processing'
        ? event.defaultSubmittedFormStatus || 'Processing'
        : event.defaultConfirmedFormStatus || 'Verified');
    const timeSlot = matchedLineup?.scheduledStartTime
      ? matchedLineup.scheduledEndTime
        ? `${matchedLineup.scheduledStartTime} – ${matchedLineup.scheduledEndTime}`
        : matchedLineup.scheduledStartTime
      : '';
    return {
      'Reg Code': p.passCode,
      'Name (English)': p.nameEnglish || p.fullName,
      'Name (Bengali)': p.nameBengali || '',
      'Father Name': p.fatherName || '',
      Class: p.studentClass || '',
      Division: p.division || '',
      Subject: filters.subject || 'All',
      School: p.schoolName || '',
      Phone: p.phone,
      'Form Status': resolvedFormStatus,
      'In Planned Lineup': matchedLineup ? 'Yes' : 'No',
      'Event Date': matchedLineup?.scheduledDate || '',
      'Time Slot': timeSlot,
      'Stage / Hall': matchedLineup?.stageName || '',
      'Stage Order': matchedLineup ? matchedLineup.orderNo : '',
      'Stage Status': matchedLineup ? matchedLineup.status : 'Not Queued',
    };
  });

  const regSheet = XLSX.utils.json_to_sheet(
    registeredRows.length > 0
      ? registeredRows
      : [
          {
            'Reg Code': 'No registered participants match this filter',
            'Name (English)': '',
            'Name (Bengali)': '',
            'Father Name': '',
            Class: '',
            Division: '',
            Subject: '',
            School: '',
            Phone: '',
            'Form Status': '',
            'In Planned Lineup': '',
            'Event Date': '',
            'Time Slot': '',
            'Stage / Hall': '',
            'Stage Order': '',
            'Stage Status': '',
          },
        ]
  );
  regSheet['!cols'] = [
    { wch: 16 },
    { wch: 24 },
    { wch: 22 },
    { wch: 22 },
    { wch: 16 },
    { wch: 16 },
    { wch: 28 },
    { wch: 26 },
    { wch: 14 },
    { wch: 14 },
    { wch: 16 },
    { wch: 13 },
    { wch: 16 },
    { wch: 18 },
    { wch: 12 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(workbook, regSheet, 'Matching Registered');

  const summarySheet = XLSX.utils.json_to_sheet([
    { Field: 'Event', Value: event.title },
    { Field: 'Subject Section Filter', Value: filters.section },
    { Field: 'Subject Filter', Value: filters.subject || 'All' },
    {
      Field: 'Division Filter',
      Value: filters.division === 'all' ? 'All Divisions' : filters.division,
    },
    {
      Field: 'Class Filter',
      Value: filters.studentClass === 'all' ? 'All Classes' : filters.studentClass,
    },
    {
      Field: 'Scheduled Date Filter',
      Value:
        !filters.scheduledDate || filters.scheduledDate === 'all'
          ? 'All Dates'
          : filters.scheduledDate,
    },
    {
      Field: 'Forms Scope',
      Value:
        filters.formScope === 'verified_only'
          ? 'Verified Only'
          : 'All Valid Forms',
    },
    {
      Field: 'Planned Queue View',
      Value: filters.showAllPlanned
        ? 'Showing All Planned Subjects & Divisions'
        : 'Filtered by Active Selection',
    },
    { Field: 'Planned Lineup Rows', Value: plannedLineup.length },
    {
      Field: 'Matching Registered Rows',
      Value: filteredRegisteredParticipants.length,
    },
    { Field: 'Exported At', Value: new Date().toLocaleString() },
  ]);
  summarySheet['!cols'] = [{ wch: 28 }, { wch: 44 }];
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Filter Summary');

  const regPrefix = sanitizeRegPrefix(event.uniqueRegPrefix);
  const slugParts = [
    filters.subject || 'all-subjects',
    filters.division === 'all' ? 'all-divisions' : filters.division,
    filters.studentClass === 'all' ? '' : filters.studentClass,
  ]
    .filter(Boolean)
    .join('-')
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(
    workbook,
    `${regPrefix}-stage-plan-${slugParts || 'filtered'}-${stamp}.xlsx`
  );
}



