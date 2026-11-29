import {
  JudgeScoreEntry,
  PrizeRankingBasis,
  PrizeTieRule,
  SpecialSubjectPrizeMode,
  StageLineupItem,
  StageState,
} from '../types/event';

export function formatOrdinalPrize(rank: number): string {
  if (rank === 1) return '1st Prize';
  if (rank === 2) return '2nd Prize';
  if (rank === 3) return '3rd Prize';
  return `${rank}th Prize`;
}

export interface StagePrizeResultRow {
  item: StageLineupItem;
  scores: JudgeScoreEntry[];
  lockedTotal: number;
  lockedAvg: number;
  lockedCount: number;
  rank: number | null;
  isSpecialNoScore: boolean;
  suggestedPrizeTitle: string;
  effectivePrizeTitle: string;
  isEligibleWinner: boolean;
  isTop5Rank: boolean;
  prizeGiven: boolean;
  givenBy?: string;
  prizeNote?: string;
}

export interface StagePrizeResultGroup {
  subject: string;
  division: string;
  section: 'Regular (#9)' | 'Special (#10)';
  isSpecialNoScoreGroup: boolean;
  rows: StagePrizeResultRow[];
  top5Rows: StagePrizeResultRow[];
}

export interface StageGroupProgressBar {
  subject: string;
  division: string;
  section: 'Regular (#9)' | 'Special (#10)';
  total: number;
  scored: number;
  queued: number;
  absent: number;
  isSpecialNoScore: boolean;
}

export interface StagePrizeAnalytics {
  prizeTopCount: number;
  rankingBasis: PrizeRankingBasis;
  tieRule: PrizeTieRule;
  specialMode: SpecialSubjectPrizeMode;
  allGroups: StagePrizeResultGroup[];
  eligibleWinners: Array<{
    group: StagePrizeResultGroup;
    row: StagePrizeResultRow;
  }>;
  top5WinnersPool: Array<{
    group: StagePrizeResultGroup;
    row: StagePrizeResultRow;
  }>;
  totalPlanned: number;
  activeTotal: number;
  scoredCount: number;
  queuedCount: number;
  absentCount: number;
  specialNoScoreCount: number;
  completionPct: number;
  totalLockedJudgeEntries: number;
  overallAvg: number;
  highestScore: number;
  winnersTotalCount: number;
  prizesGivenCount: number;
  prizesPendingCount: number;
  prizeProgressPct: number;
  firstPrizeCount: number;
  secondPrizeCount: number;
  thirdPrizeCount: number;
  fourthPrizeCount: number;
  fifthPrizeCount: number;
  specialOrOtherPrizeCount: number;
  top5RankCounts: {
    r1: number;
    r2: number;
    r3: number;
    r4: number;
    r5: number;
  };
  groupProgressBars: StageGroupProgressBar[];
}

export function computeStagePrizeAnalytics(
  stageState: StageState
): StagePrizeAnalytics {
  const scoresByLineup = new Map<string, JudgeScoreEntry[]>();
  for (const s of stageState.scores) {
    const list = scoresByLineup.get(s.lineupItemId) || [];
    list.push(s);
    scoresByLineup.set(s.lineupItemId, list);
  }

  const specialMode: SpecialSubjectPrizeMode =
    stageState.config.specialSubjectPrizeMode || 'score_based';
  const rankingBasis: PrizeRankingBasis =
    stageState.config.prizeRankingBasis || 'total_score';
  const tieRule: PrizeTieRule =
    stageState.config.prizeTieRule || 'order_tiebreak';
  const prizeTopCount = Math.max(
    1,
    Math.min(10, stageState.config.prizeTopCount || 3)
  );
  const prizeAwardsMap = stageState.prizeAwards || {};

  const allGroupsMap = new Map<string, StagePrizeResultGroup>();

  for (const item of stageState.lineup) {
    const key = `${item.subject}|||${item.division}`;
    const existingGroup = allGroupsMap.get(key) || {
      subject: item.subject,
      division: item.division,
      section: item.subjectSection,
      isSpecialNoScoreGroup:
        specialMode === 'without_score' &&
        item.subjectSection === 'Special (#10)',
      rows: [],
      top5Rows: [],
    };
    const itemScores = (scoresByLineup.get(item.id) || []).sort((a, b) =>
      a.judgeName.localeCompare(b.judgeName)
    );
    const lockedScores = itemScores.filter((s) => s.locked);
    const lockedTotal =
      Math.round(
        lockedScores.reduce((sum, s) => sum + s.score, 0) * 100
      ) / 100;
    const lockedAvg =
      lockedScores.length > 0
        ? Math.round((lockedTotal / lockedScores.length) * 100) / 100
        : 0;

    existingGroup.rows.push({
      item,
      scores: itemScores,
      lockedTotal,
      lockedAvg,
      lockedCount: lockedScores.length,
      rank: null,
      isSpecialNoScore:
        specialMode === 'without_score' &&
        item.subjectSection === 'Special (#10)',
      suggestedPrizeTitle: '',
      effectivePrizeTitle: '',
      isEligibleWinner: false,
      isTop5Rank: false,
      prizeGiven: false,
    });
    allGroupsMap.set(key, existingGroup);
  }

  const allGroups = Array.from(allGroupsMap.values());

  let totalPlanned = 0;
  let scoredCount = 0;
  let queuedCount = 0;
  let absentCount = 0;
  let specialNoScoreCount = 0;
  let totalLockedJudgeEntries = 0;
  let sumAllPerformerAverages = 0;
  let highestScore = 0;

  let firstPrizeCount = 0;
  let secondPrizeCount = 0;
  let thirdPrizeCount = 0;
  let fourthPrizeCount = 0;
  let fifthPrizeCount = 0;
  let specialOrOtherPrizeCount = 0;

  const top5RankCounts = { r1: 0, r2: 0, r3: 0, r4: 0, r5: 0 };

  const eligibleWinners: Array<{
    group: StagePrizeResultGroup;
    row: StagePrizeResultRow;
  }> = [];
  const top5WinnersPool: Array<{
    group: StagePrizeResultGroup;
    row: StagePrizeResultRow;
  }> = [];
  const groupProgressBars: StageGroupProgressBar[] = [];

  for (const g of allGroups) {
    if (g.isSpecialNoScoreGroup) {
      g.rows.sort((a, b) => a.item.orderNo - b.item.orderNo);
    } else if (rankingBasis === 'avg_score') {
      g.rows.sort(
        (a, b) =>
          b.lockedAvg - a.lockedAvg ||
          b.lockedTotal - a.lockedTotal ||
          a.item.orderNo - b.item.orderNo
      );
    } else {
      g.rows.sort(
        (a, b) =>
          b.lockedTotal - a.lockedTotal ||
          b.lockedAvg - a.lockedAvg ||
          a.item.orderNo - b.item.orderNo
      );
    }

    let lastMetric: number | null = null;
    let lastRank = 0;
    let grpScored = 0;
    let grpQueued = 0;
    let grpAbsent = 0;

    for (let idx = 0; idx < g.rows.length; idx++) {
      const r = g.rows[idx];
      const isAbsentOrSkipped =
        r.item.status === 'absent' || r.item.status === 'skipped';
      totalPlanned += 1;

      if (isAbsentOrSkipped) {
        absentCount += 1;
        grpAbsent += 1;
      } else if (r.lockedCount > 0) {
        scoredCount += 1;
        grpScored += 1;
        totalLockedJudgeEntries += r.lockedCount;
        sumAllPerformerAverages += r.lockedAvg;
        const metricScore =
          rankingBasis === 'avg_score' ? r.lockedAvg : r.lockedTotal;
        if (metricScore > highestScore) highestScore = metricScore;
      } else if (r.isSpecialNoScore) {
        specialNoScoreCount += 1;
        grpScored += 1;
      } else {
        queuedCount += 1;
        grpQueued += 1;
      }

      if (!g.isSpecialNoScoreGroup && r.lockedCount > 0 && !isAbsentOrSkipped) {
        const metric =
          rankingBasis === 'avg_score' ? r.lockedAvg : r.lockedTotal;
        if (
          tieRule === 'shared_rank' &&
          lastMetric !== null &&
          metric === lastMetric
        ) {
          r.rank = lastRank;
        } else {
          r.rank = idx + 1;
        }
        lastMetric = metric;
        lastRank = r.rank;
      } else {
        r.rank = null;
      }

      const awardRec = prizeAwardsMap[r.item.id];
      if (r.isSpecialNoScore && !isAbsentOrSkipped) {
        r.suggestedPrizeTitle = 'Special Appreciation Prize';
      } else if (r.rank !== null && r.rank <= Math.max(5, prizeTopCount)) {
        r.suggestedPrizeTitle = formatOrdinalPrize(r.rank);
      } else {
        r.suggestedPrizeTitle = '';
      }

      r.effectivePrizeTitle =
        awardRec?.prizeTitle || r.suggestedPrizeTitle || 'Special Award';
      r.prizeGiven = Boolean(awardRec?.given);
      r.givenBy = awardRec?.givenBy;
      r.prizeNote = awardRec?.note;
      r.isTop5Rank = !isAbsentOrSkipped && r.rank !== null && r.rank <= 5;
      r.isEligibleWinner =
        (!isAbsentOrSkipped &&
          (r.isSpecialNoScore ||
            (r.rank !== null && r.rank <= prizeTopCount))) ||
        Boolean(awardRec);

      if (r.isTop5Rank) {
        if (r.rank === 1) top5RankCounts.r1 += 1;
        else if (r.rank === 2) top5RankCounts.r2 += 1;
        else if (r.rank === 3) top5RankCounts.r3 += 1;
        else if (r.rank === 4) top5RankCounts.r4 += 1;
        else if (r.rank === 5) top5RankCounts.r5 += 1;
        g.top5Rows.push(r);
        top5WinnersPool.push({ group: g, row: r });
      } else if (r.isSpecialNoScore && !isAbsentOrSkipped) {
        g.top5Rows.push(r);
        top5WinnersPool.push({ group: g, row: r });
      }

      if (r.isEligibleWinner) {
        eligibleWinners.push({ group: g, row: r });
        if (r.isSpecialNoScore) specialOrOtherPrizeCount += 1;
        else if (r.rank === 1) firstPrizeCount += 1;
        else if (r.rank === 2) secondPrizeCount += 1;
        else if (r.rank === 3) thirdPrizeCount += 1;
        else if (r.rank === 4) fourthPrizeCount += 1;
        else if (r.rank === 5) fifthPrizeCount += 1;
        else specialOrOtherPrizeCount += 1;
      }
    }

    groupProgressBars.push({
      subject: g.subject,
      division: g.division,
      section: g.section,
      total: g.rows.length,
      scored: grpScored,
      queued: grpQueued,
      absent: grpAbsent,
      isSpecialNoScore: g.isSpecialNoScoreGroup,
    });
  }

  const activeTotal = Math.max(0, totalPlanned - absentCount);
  const completionPct =
    activeTotal > 0
      ? Math.min(
          100,
          Math.round(((scoredCount + specialNoScoreCount) / activeTotal) * 100)
        )
      : 0;
  const overallAvg =
    scoredCount > 0
      ? Math.round((sumAllPerformerAverages / scoredCount) * 10) / 10
      : 0;
  const prizesGivenCount = eligibleWinners.filter(
    (w) => w.row.prizeGiven
  ).length;
  const prizesPendingCount = Math.max(
    0,
    eligibleWinners.length - prizesGivenCount
  );
  const prizeProgressPct =
    eligibleWinners.length > 0
      ? Math.round((prizesGivenCount / eligibleWinners.length) * 100)
      : 0;

  return {
    prizeTopCount,
    rankingBasis,
    tieRule,
    specialMode,
    allGroups,
    eligibleWinners,
    top5WinnersPool,
    totalPlanned,
    activeTotal,
    scoredCount,
    queuedCount,
    absentCount,
    specialNoScoreCount,
    completionPct,
    totalLockedJudgeEntries,
    overallAvg,
    highestScore: Math.round(highestScore * 100) / 100,
    winnersTotalCount: eligibleWinners.length,
    prizesGivenCount,
    prizesPendingCount,
    prizeProgressPct,
    firstPrizeCount,
    secondPrizeCount,
    thirdPrizeCount,
    fourthPrizeCount,
    fifthPrizeCount,
    specialOrOtherPrizeCount,
    top5RankCounts,
    groupProgressBars,
  };
}
