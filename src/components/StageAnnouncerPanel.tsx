import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Award,
  BarChart3,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  CornerDownRight,
  Download,
  Edit3,
  Gavel,
  Gift,
  ListOrdered,
  Lock,
  Megaphone,
  Plus,
  Power,
  Radio,
  RotateCcw,
  Save,
  Search,
  SkipForward,
  Sparkles,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  SettingsCategoryGroup,
  SettingsCategoryNavigator,
} from './ConsoleDropdownSection';
import {
  CLASS_DIVISION_OPTIONS,
  DEFAULT_STAGE_SCORING_CATEGORIES,
  DIVISION_OPTIONS,
  getDivisionForClass,
  SPECIAL_SUBJECT_OPTIONS,
  SUBJECT_OPTIONS,
} from '../data/eventDefaults';
import {
  AccessLevel,
  EventConfig,
  JudgeScoreEntry,
  ParticipantRecord,
  PrizeRankingBasis,
  PrizeTieRule,
  SpecialSubjectPrizeMode,
  StageLineupItem,
  StageScoringCategoryConfig,
  StageState,
} from '../types/event';
import {
  exportPlannedEventWorkbook,
  exportStageResultsWorkbook,
} from '../utils/exportParticipantsExcel';
import {
  computeStagePrizeAnalytics,
  StagePrizeResultGroup,
  StagePrizeResultRow,
} from '../utils/stageResultsHelper';
import { getScrutinyBucket } from './RegistrationScrutinyPanel';

export interface StageSectionAccessMap {
  liveBroadcast?: AccessLevel;
  planEvent?: AccessLevel;
  plannedLineup?: AccessLevel;
  judgesPanel?: AccessLevel;
  results?: AccessLevel;
}

interface StageAnnouncerPanelProps {
  event: EventConfig;
  participants: ParticipantRecord[];
  stageState: StageState;
  serverNow: number;
  authToken: string | null;
  isAdmin: boolean;
  readOnly?: boolean;
  sectionAccess?: StageSectionAccessMap;
  judgePanelAccess?: AccessLevel;
  allowExcelExport?: boolean;
  activeSectionId?: string | null;
  onSelectSection?: (sectionId: string | null) => void;
  onStageStateChange: (nextState: StageState) => void;
}

type PendingStageConfirm =
  | {
      kind: 'announce';
      targetKey: string;
      lineupId: string | null;
      title: string;
      description: string;
      confirmLabel: string;
      tone: 'green' | 'amber' | 'red' | 'blue';
      item?: StageLineupItem;
    }
  | {
      kind: 'lineup';
      targetKey: string;
      payload: Record<string, unknown>;
      busyKey: string;
      successMsg?: string;
      title: string;
      description: string;
      confirmLabel: string;
      tone: 'green' | 'amber' | 'red' | 'blue';
      item?: StageLineupItem;
    }
  | {
      kind: 'retake';
      targetKey: string;
      lineupItemId: string;
      judgeUsername: string;
      title: string;
      description: string;
      confirmLabel: string;
      tone: 'amber';
    }
  | {
      kind: 'save_config';
      targetKey: string;
      title: string;
      description: string;
      confirmLabel: string;
      tone: 'amber';
    };

export const StageAnnouncerPanel: React.FC<StageAnnouncerPanelProps> = ({
  event,
  participants,
  stageState,
  serverNow,
  authToken,
  isAdmin,
  readOnly = false,
  sectionAccess,
  allowExcelExport = false,
  activeSectionId: controlledActiveSectionId,
  onSelectSection,
  onStageStateChange,
}) => {
  const resolveAccess = (key: keyof StageSectionAccessMap): AccessLevel => {
    if (isAdmin) return 'edit';
    const v = sectionAccess?.[key];
    if (v === 'none' || v === 'view' || v === 'edit') return v;
    return readOnly ? 'view' : 'edit';
  };
  const liveAccess = resolveAccess('liveBroadcast');
  const planAccess = resolveAccess('planEvent');
  const lineupAccess = resolveAccess('plannedLineup');
  const judgesPanelAccess = resolveAccess('judgesPanel');
  // Confidential Results & Score Corrections are strictly Admin-only
  const resultsAccess: AccessLevel = isAdmin ? 'edit' : 'none';

  const [internalSectionId, setInternalSectionId] = useState<string | null>(
    null
  );
  const activeSectionId =
    controlledActiveSectionId !== undefined
      ? controlledActiveSectionId
      : internalSectionId;

  const handleSelectSection = (id: string | null) => {
    setPendingStageConfirm(null);
    setEditingScore(null);
    setConfirmEditScoreSave(false);
    setReopeningScore(null);
    setReschedulingItemId(null);
    setSelectedResultItemId(null);
    setActionMsg(null);
    if (onSelectSection) {
      onSelectSection(id);
    } else {
      setInternalSectionId(id);
    }
  };

  // Subject & Division/Class Planner filters
  const regularSubjects = useMemo(
    () =>
      event.subjectOptions && event.subjectOptions.length > 0
        ? event.subjectOptions
        : SUBJECT_OPTIONS,
    [event.subjectOptions]
  );
  const specialSubjects = useMemo(
    () =>
      Array.isArray(event.specialSubjectOptions)
        ? event.specialSubjectOptions
        : SPECIAL_SUBJECT_OPTIONS,
    [event.specialSubjectOptions]
  );

  const subjectChoices = useMemo(() => {
    const out: Array<{ label: string; section: 'Regular (#9)' | 'Special (#10)' }> = [];
    for (const s of regularSubjects) {
      out.push({ label: s, section: 'Regular (#9)' });
    }
    for (const sp of specialSubjects) {
      if (!out.some((x) => x.label === sp && x.section === 'Special (#10)')) {
        out.push({ label: sp, section: 'Special (#10)' });
      }
    }
    return out;
  }, [regularSubjects, specialSubjects]);

  const [selectedSectionFilter, setSelectedSectionFilter] = useState<
    'all' | 'Regular (#9)' | 'Special (#10)'
  >('all');
  const [selectedSubject, setSelectedSubject] = useState<string>(
    () => subjectChoices[0]?.label || ''
  );
  const [selectedDivision, setSelectedDivision] = useState<string>('all');
  const [selectedClass, setSelectedClass] = useState<string>('all');
  const [formScope, setFormScope] = useState<'all_valid' | 'verified_only'>(
    'all_valid'
  );
  const [showAllLineup, setShowAllLineup] = useState<boolean>(false);

  // Event Date, Time & Stage planning state (for scheduling everything ahead of time)
  const [planDate, setPlanDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [planStartTime, setPlanStartTime] = useState<string>('10:00');
  const [planEndTime, setPlanEndTime] = useState<string>('12:00');
  const [planStageName, setPlanStageName] = useState<string>(
    () => event.venue || 'Main Stage'
  );
  const [selectedDateFilter, setSelectedDateFilter] = useState<string>('all');

  // Inline reschedule editor state per planned row
  const [reschedulingItemId, setReschedulingItemId] = useState<string | null>(
    null
  );
  const [editSchedDate, setEditSchedDate] = useState<string>('');
  const [editSchedStart, setEditSchedStart] = useState<string>('');
  const [editSchedEnd, setEditSchedEnd] = useState<string>('');
  const [editSchedStage, setEditSchedStage] = useState<string>('');

  // Results tab filters, prize ceremony & detail selection
  const [resultsSubjectFilter, setResultsSubjectFilter] =
    useState<string>('all');
  const [resultsDivisionFilter, setResultsDivisionFilter] =
    useState<string>('all');
  const [resultsSearchQuery, setResultsSearchQuery] = useState<string>('');
  const [selectedResultItemId, setSelectedResultItemId] = useState<
    string | null
  >(null);
  const [ceremonyFilter, setCeremonyFilter] = useState<
    'all' | 'pending' | 'given' | 'top5' | 'special'
  >('all');
  const [confirmEndEvent, setConfirmEndEvent] = useState<boolean>(false);
  const [detailPrizeTitle, setDetailPrizeTitle] = useState<string>('');
  const [detailPrizeNote, setDetailPrizeNote] = useState<string>('');

  // Admin Judge & Prize Config draft state (Max capped at 100)
  const [draftMaxJudges, setDraftMaxJudges] = useState<number>(
    stageState.config.maxActiveJudges || 3
  );
  const [draftMaxScore, setDraftMaxScore] = useState<number>(
    Math.min(100, stageState.config.maxScorePerJudge || 100)
  );
  const [draftAssignedJudges, setDraftAssignedJudges] = useState<string[]>(
    stageState.config.assignedJudgeUsernames || []
  );
  const [draftSpecialSubjectPrizeMode, setDraftSpecialSubjectPrizeMode] =
    useState<SpecialSubjectPrizeMode>(
      stageState.config.specialSubjectPrizeMode || 'score_based'
    );
  const [draftPrizeRankingBasis, setDraftPrizeRankingBasis] =
    useState<PrizeRankingBasis>(
      stageState.config.prizeRankingBasis || 'total_score'
    );
  const [draftPrizeTieRule, setDraftPrizeTieRule] = useState<PrizeTieRule>(
    stageState.config.prizeTieRule || 'order_tiebreak'
  );
  const [draftPrizeTopCount, setDraftPrizeTopCount] = useState<number>(
    stageState.config.prizeTopCount || 3
  );
  const [draftPrizeCustomNote, setDraftPrizeCustomNote] = useState<string>(
    stageState.config.prizeCustomNote || ''
  );
  const [draftScoringCategories, setDraftScoringCategories] = useState<
    Array<{ label: string; maxPoints: string }>
  >(() => {
    const src =
      stageState.config.scoringCategories &&
      stageState.config.scoringCategories.length > 0
        ? stageState.config.scoringCategories
        : DEFAULT_STAGE_SCORING_CATEGORIES;
    return src.slice(0, 5).map((c) => ({
      label: c.label,
      maxPoints:
        typeof c.maxPoints === 'number' && c.maxPoints > 0
          ? String(c.maxPoints)
          : '',
    }));
  });

  // Admin Score Edit / Add / Reopen modal states
  const [editingScore, setEditingScore] = useState<JudgeScoreEntry | null>(
    null
  );
  const [editScoreValue, setEditScoreValue] = useState<string>('');
  const [editScoreNote, setEditScoreNote] = useState<string>('');
  const [editCategoryInputs, setEditCategoryInputs] = useState<
    Array<{ label: string; score: string; maxPoints?: number }>
  >([]);
  const [useCategoryEdit, setUseCategoryEdit] = useState<boolean>(false);
  const [confirmEditScoreSave, setConfirmEditScoreSave] =
    useState<boolean>(false);
  const [addingScoreLineupId, setAddingScoreLineupId] = useState<string | null>(
    null
  );
  const [addScoreJudgeUsername, setAddScoreJudgeUsername] =
    useState<string>('admin_desk');
  const [addScoreValue, setAddScoreValue] = useState<string>('');
  const [addScoreNote, setAddScoreNote] = useState<string>('');
  const [addCategoryInputs, setAddCategoryInputs] = useState<
    Array<{ label: string; score: string; maxPoints?: number }>
  >([]);
  const [useCategoryAdd, setUseCategoryAdd] = useState<boolean>(false);
  const [reopeningScore, setReopeningScore] = useState<JudgeScoreEntry | null>(
    null
  );
  const [reopenMakeActive, setReopenMakeActive] = useState<boolean>(true);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [pendingStageConfirm, setPendingStageConfirm] =
    useState<PendingStageConfirm | null>(null);
  const [actionMsg, setActionMsg] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Sync config draft when server stage config changes and not actively editing
  useEffect(() => {
    setDraftMaxJudges(stageState.config.maxActiveJudges || 3);
    setDraftMaxScore(Math.min(100, stageState.config.maxScorePerJudge || 100));
    setDraftAssignedJudges(stageState.config.assignedJudgeUsernames || []);
    setDraftSpecialSubjectPrizeMode(
      stageState.config.specialSubjectPrizeMode || 'score_based'
    );
    setDraftPrizeRankingBasis(
      stageState.config.prizeRankingBasis || 'total_score'
    );
    setDraftPrizeTieRule(stageState.config.prizeTieRule || 'order_tiebreak');
    setDraftPrizeTopCount(stageState.config.prizeTopCount || 3);
    setDraftPrizeCustomNote(stageState.config.prizeCustomNote || '');
    const src =
      stageState.config.scoringCategories &&
      stageState.config.scoringCategories.length > 0
        ? stageState.config.scoringCategories
        : DEFAULT_STAGE_SCORING_CATEGORIES;
    setDraftScoringCategories(
      src.slice(0, 5).map((c) => ({
        label: c.label,
        maxPoints:
          typeof c.maxPoints === 'number' && c.maxPoints > 0
            ? String(c.maxPoints)
            : '',
      }))
    );
  }, [
    stageState.config.maxActiveJudges,
    stageState.config.maxScorePerJudge,
    stageState.config.assignedJudgeUsernames,
    stageState.config.scoringCategories,
    stageState.config.specialSubjectPrizeMode,
    stageState.config.prizeRankingBasis,
    stageState.config.prizeTieRule,
    stageState.config.prizeTopCount,
    stageState.config.prizeCustomNote,
  ]);

  const filteredSubjectChoices = useMemo(() => {
    if (selectedSectionFilter === 'all') return subjectChoices;
    return subjectChoices.filter((c) => c.section === selectedSectionFilter);
  }, [subjectChoices, selectedSectionFilter]);

  useEffect(() => {
    if (
      filteredSubjectChoices.length > 0 &&
      !filteredSubjectChoices.some((c) => c.label === selectedSubject)
    ) {
      setSelectedSubject(filteredSubjectChoices[0].label);
    }
  }, [filteredSubjectChoices, selectedSubject]);

  const activeSubjectSection = useMemo<'Regular (#9)' | 'Special (#10)'>(() => {
    const match = filteredSubjectChoices.find(
      (c) => c.label === selectedSubject
    );
    return match?.section || 'Regular (#9)';
  }, [filteredSubjectChoices, selectedSubject]);

  // All team users configured as Judges
  const allJudgeUsers = useMemo(
    () => event.teamUsers.filter((u) => u.active && u.role === 'judge'),
    [event.teamUsers]
  );

  // Effective Active Judges Panel (shows Active vs Offline heartbeats)
  const activePanelJudges = useMemo(() => {
    const maxSeats = stageState.config.maxActiveJudges || 3;
    const assigned = (stageState.config.assignedJudgeUsernames || [])
      .map((u) => u.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, maxSeats);

    const usernamesToShow =
      assigned.length > 0
        ? assigned
        : allJudgeUsers
            .slice(0, maxSeats)
            .map((u) => u.username.trim().toLowerCase());

    return usernamesToShow.map((uname, idx) => {
      const userObj = event.teamUsers.find(
        (u) => u.username.trim().toLowerCase() === uname
      );
      const lastBeat = stageState.judgeHeartbeats[uname] || 0;
      const isOnline = lastBeat > 0 && serverNow - lastBeat <= 20000;
      return {
        seatNumber: idx + 1,
        username: uname,
        fullName: userObj?.fullName || `@${uname}`,
        isOnline,
        lastBeat,
      };
    });
  }, [
    stageState.config.maxActiveJudges,
    stageState.config.assignedJudgeUsernames,
    stageState.judgeHeartbeats,
    allJudgeUsers,
    event.teamUsers,
    serverNow,
  ]);

  const activePerformer = useMemo(() => {
    if (!stageState.activeLineupId) return null;
    return (
      stageState.lineup.find((item) => item.id === stageState.activeLineupId) ||
      null
    );
  }, [stageState.activeLineupId, stageState.lineup]);

  const activePerformerScores = useMemo(() => {
    if (!activePerformer) return new Map<string, JudgeScoreEntry>();
    const map = new Map<string, JudgeScoreEntry>();
    for (const s of stageState.scores) {
      if (s.lineupItemId === activePerformer.id) {
        map.set(s.judgeUsername.trim().toLowerCase(), s);
      }
    }
    return map;
  }, [activePerformer, stageState.scores]);

  // Registered Participants matching selected Subject + Division + Class (all matching forms for filtered Excel export)
  const matchingAllFilteredParticipants = useMemo(() => {
    if (!selectedSubject) return [];

    return participants
      .filter((p) => {
        const bucket = getScrutinyBucket(p, event);
        if (bucket === 'rejected') return false;
        if (formScope === 'verified_only' && bucket !== 'verified') {
          return false;
        }

        const pDivision =
          p.division || getDivisionForClass(p.studentClass || '') || '';
        if (selectedDivision !== 'all' && pDivision !== selectedDivision) {
          return false;
        }
        if (
          selectedClass !== 'all' &&
          (p.studentClass || '').trim() !== selectedClass
        ) {
          return false;
        }

        const hasSubject =
          activeSubjectSection === 'Special (#10)'
            ? (p.specialSubjects || []).includes(selectedSubject)
            : (p.subjects || []).includes(selectedSubject) ||
              (selectedSectionFilter === 'all' &&
                (p.specialSubjects || []).includes(selectedSubject));

        return hasSubject;
      })
      .sort((a, b) => (a.serialNo || 0) - (b.serialNo || 0));
  }, [
    participants,
    event,
    selectedSubject,
    selectedDivision,
    selectedClass,
    formScope,
    activeSubjectSection,
    selectedSectionFilter,
  ]);

  // Registered Participants matching filter that are not yet queued for this Subject+Division
  const matchingAvailableParticipants = useMemo(() => {
    if (!selectedSubject) return [];
    const existingKeys = new Set(
      stageState.lineup.map(
        (l) => `${l.participantId}::${l.subject}::${l.division}`
      )
    );
    return matchingAllFilteredParticipants.filter((p) => {
      const pDivision =
        p.division || getDivisionForClass(p.studentClass || '') || '';
      return !existingKeys.has(`${p.id}::${selectedSubject}::${pDivision}`);
    });
  }, [matchingAllFilteredParticipants, stageState.lineup, selectedSubject]);

  // Distinct scheduled dates present in Planned Lineup
  const scheduledDateChoices = useMemo(() => {
    const dates = new Set<string>();
    for (const item of stageState.lineup) {
      if (item.scheduledDate && item.scheduledDate.trim()) {
        dates.add(item.scheduledDate.trim());
      }
    }
    return Array.from(dates).sort();
  }, [stageState.lineup]);

  // Planned Lineup filtered & sorted chronologically by Scheduled Date -> Time -> Subject -> Division -> Order
  const visibleLineup = useMemo(() => {
    const items = stageState.lineup.filter((item) => {
      if (
        selectedDateFilter !== 'all' &&
        (item.scheduledDate || '') !== selectedDateFilter
      ) {
        return false;
      }
      if (showAllLineup) return true;
      if (selectedSubject && item.subject !== selectedSubject) return false;
      if (selectedDivision !== 'all' && item.division !== selectedDivision) {
        return false;
      }
      if (
        selectedClass !== 'all' &&
        (item.studentClass || '') !== selectedClass
      ) {
        return false;
      }
      return true;
    });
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
  }, [
    stageState.lineup,
    selectedDateFilter,
    showAllLineup,
    selectedSubject,
    selectedDivision,
    selectedClass,
  ]);

  const nextQueuedPerformer = useMemo(() => {
    const fromVisible = visibleLineup.find((l) => l.status === 'queued');
    if (fromVisible) return fromVisible;
    return stageState.lineup.find((l) => l.status === 'queued') || null;
  }, [visibleLineup, stageState.lineup]);

  // Leaderboard, Visual Analytics & Prize Giving calculations
  const { resultGroups, selectedResultEntry, analyticsSummary } = useMemo(() => {
    const computed = computeStagePrizeAnalytics(stageState);
    let foundSelected: {
      group: StagePrizeResultGroup;
      row: StagePrizeResultRow;
    } | null = null;

    if (selectedResultItemId) {
      for (const g of computed.allGroups) {
        for (let idx = 0; idx < g.rows.length; idx++) {
          const r = g.rows[idx];
          if (r.item.id === selectedResultItemId) {
            foundSelected = { group: g, row: r };
            break;
          }
        }
        if (foundSelected) break;
      }
    }

    const query = resultsSearchQuery.trim().toLowerCase();
    const filteredGroups: StagePrizeResultGroup[] = [];

    for (const g of computed.allGroups) {
      if (
        resultsSubjectFilter !== 'all' &&
        g.subject !== resultsSubjectFilter
      ) {
        continue;
      }
      if (
        resultsDivisionFilter !== 'all' &&
        g.division !== resultsDivisionFilter
      ) {
        continue;
      }

      const matchingRows = query
        ? g.rows.filter((r) => {
            const haystack = [
              r.item.passCode,
              r.item.participantName,
              r.item.nameBengali || '',
              r.item.schoolName || '',
              r.item.studentClass || '',
              r.item.subject,
              r.item.division,
              `#${r.item.orderNo}`,
              String(r.item.orderNo),
              ...r.scores.map((s) => s.judgeName),
            ]
              .join(' ')
              .toLowerCase();
            return haystack.includes(query);
          })
        : g.rows;

      if (matchingRows.length > 0) {
        filteredGroups.push({
          ...g,
          rows: matchingRows,
        });
      }
    }

    return {
      resultGroups: filteredGroups,
      selectedResultEntry: foundSelected,
      analyticsSummary: computed,
    };
  }, [
    stageState,
    resultsSubjectFilter,
    resultsDivisionFilter,
    resultsSearchQuery,
    selectedResultItemId,
  ]);

  useEffect(() => {
    if (!selectedResultEntry) {
      setDetailPrizeTitle('');
      setDetailPrizeNote('');
      return;
    }
    const existingAward =
      stageState.prizeAwards?.[selectedResultEntry.row.item.id];
    setDetailPrizeTitle(
      existingAward?.prizeTitle ||
        selectedResultEntry.row.suggestedPrizeTitle ||
        (selectedResultEntry.row.isSpecialNoScore
          ? 'Special Appreciation Prize'
          : 'Special Mention')
    );
    setDetailPrizeNote(existingAward?.note || '');
  }, [selectedResultEntry, stageState.prizeAwards]);

  const callStageApi = async (
    url: string,
    payload: Record<string, unknown>,
    busyKey: string,
    successMsg?: string
  ) => {
    if (!authToken) {
      setActionMsg({
        kind: 'err',
        text: 'Session token missing. Please sign out and log back in.',
      });
      return false;
    }
    setBusyAction(busyKey);
    setActionMsg(null);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        stageState?: StageState;
      };
      if (!res.ok || !data.ok || !data.stageState) {
        setActionMsg({
          kind: 'err',
          text: data.error || 'Action failed. Please try again.',
        });
        return false;
      }
      onStageStateChange(data.stageState);
      if (successMsg) {
        setActionMsg({ kind: 'ok', text: successMsg });
      }
      return true;
    } catch {
      setActionMsg({
        kind: 'err',
        text: 'Network error communicating with server.',
      });
      return false;
    } finally {
      setBusyAction(null);
    }
  };

  const requestAddParticipantsToLineup = (
    list: ParticipantRecord[],
    targetKey: string
  ) => {
    if (planAccess !== 'edit' || list.length === 0 || !selectedSubject) return;
    const items = list.map((p) => {
      const pDivision =
        p.division || getDivisionForClass(p.studentClass || '') || '';
      const isSpecial =
        (p.specialSubjects || []).includes(selectedSubject) &&
        !(p.subjects || []).includes(selectedSubject);
      return {
        participantId: p.id,
        passCode: p.passCode,
        participantName: p.nameEnglish || p.fullName,
        nameBengali: p.nameBengali,
        schoolName: p.schoolName,
        studentClass: p.studentClass,
        division: pDivision,
        subject: selectedSubject,
        subjectSection: isSpecial ? 'Special (#10)' : 'Regular (#9)',
        scheduledDate: planDate.trim() || undefined,
        scheduledStartTime: planStartTime.trim() || undefined,
        scheduledEndTime: planEndTime.trim() || undefined,
        stageName: planStageName.trim() || undefined,
      };
    });
    const scheduleSummary = [
      planDate || 'No date',
      planStartTime
        ? planEndTime
          ? `${planStartTime}–${planEndTime}`
          : planStartTime
        : '',
      planStageName || '',
    ]
      .filter(Boolean)
      .join(' · ');

    setPendingStageConfirm({
      kind: 'lineup',
      targetKey,
      payload: { action: 'add_batch', items },
      busyKey: 'add_batch',
      successMsg: `Added ${items.length} participant${
        items.length === 1 ? '' : 's'
      } to planned schedule.`,
      title:
        items.length === 1
          ? `Confirm: Add ${items[0].participantName} to Lineup`
          : `Confirm: Add ${items.length} Participants to Lineup`,
      description: `Subject: ${selectedSubject} · Schedule: ${scheduleSummary}`,
      confirmLabel:
        items.length === 1 ? 'Confirm & Add' : `Confirm & Add All (${items.length})`,
      tone: 'blue',
    });
  };

  const handleAnnouncePerformer = async (lineupId: string | null) => {
    if (liveAccess !== 'edit') return;
    await callStageApi(
      '/api/operator/stage/announce',
      { lineupId },
      `announce_${lineupId || 'clear'}`,
      lineupId
        ? 'Performer announced & sent to all Active Judges.'
        : 'Stage cleared and marked complete.'
    );
  };

  const DEFAULT_ADMIN_CATEGORY_LABELS = [
    'Sur / Skill',
    'Taal / Rhythm',
    'Expression',
    'Presentation',
    'Overall',
  ];

  const handleChangeDraftCategoryCount = (count: number) => {
    const safeCount = Math.max(1, Math.min(5, count));
    setDraftScoringCategories((prev) => {
      const next: Array<{ label: string; maxPoints: string }> = [];
      for (let i = 0; i < safeCount; i++) {
        next.push(
          prev[i] || {
            label: DEFAULT_ADMIN_CATEGORY_LABELS[i] || `Category ${i + 1}`,
            maxPoints: '',
          }
        );
      }
      return next;
    });
  };

  const handleSplitCategoryMaxEqually = () => {
    const count = Math.max(1, draftScoringCategories.length);
    const total = Math.max(5, Math.min(100, draftMaxScore));
    const base = Math.floor(total / count);
    let remainder = total - base * count;
    setDraftScoringCategories((prev) =>
      prev.map((c) => {
        const extra = remainder > 0 ? 1 : 0;
        if (remainder > 0) remainder -= 1;
        return { ...c, maxPoints: String(base + extra) };
      })
    );
  };

  const buildCleanedDraftCategories = (
    maxLimit: number
  ): {
    categories: StageScoringCategoryConfig[];
    error?: string;
  } => {
    const categories: StageScoringCategoryConfig[] = [];
    let maxSum = 0;
    for (let i = 0; i < draftScoringCategories.length; i++) {
      const row = draftScoringCategories[i];
      const label = row.label.trim();
      if (!label) {
        return {
          categories: [],
          error: `Please enter a name for Scoring Category #${i + 1}.`,
        };
      }
      const rawMax = row.maxPoints.trim();
      let maxPoints: number | undefined;
      if (rawMax) {
        const n = Number(rawMax);
        if (!Number.isFinite(n) || n <= 0 || n > maxLimit) {
          return {
            categories: [],
            error: `Max marks for "${label}" must be between 1 and ${maxLimit}.`,
          };
        }
        maxPoints = Math.round(n * 100) / 100;
        maxSum += maxPoints;
      }
      categories.push(
        maxPoints !== undefined ? { label, maxPoints } : { label }
      );
    }
    if (maxSum > maxLimit) {
      return {
        categories: [],
        error: `Sum of category max marks (${maxSum}) exceeds Max Points Per Judge (${maxLimit}).`,
      };
    }
    return { categories };
  };

  const handleSaveJudgesConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const clampedCount = Math.max(1, Math.min(15, draftMaxJudges));
    const clampedScore = Math.max(5, Math.min(100, draftMaxScore));
    const { categories, error } = buildCleanedDraftCategories(clampedScore);
    if (error) {
      setActionMsg({ kind: 'err', text: error });
      return;
    }
    const catSummary = categories
      .map((c) => (c.maxPoints ? `${c.label} (${c.maxPoints})` : c.label))
      .join(' + ');
    setPendingStageConfirm({
      kind: 'save_config',
      targetKey: 'save_config',
      title: 'Confirm: Save Judges Panel Setup',
      description: `Set ${clampedCount} active Judge seat${
        clampedCount === 1 ? '' : 's'
      }, Max ${clampedScore} pts, and ${categories.length} Scoring Categor${
        categories.length === 1 ? 'y' : 'ies'
      }: ${catSummary}?`,
      confirmLabel: 'Confirm & Save Setup',
      tone: 'amber',
    });
  };

  const toggleDraftJudge = (username: string) => {
    if (!isAdmin) return;
    const lower = username.trim().toLowerCase();
    setDraftAssignedJudges((prev) => {
      if (prev.includes(lower)) {
        return prev.filter((u) => u !== lower);
      }
      if (prev.length >= draftMaxJudges) {
        return [...prev.slice(0, draftMaxJudges - 1), lower];
      }
      return [...prev, lower];
    });
  };

  const openAdminEditScoreForm = (sc: JudgeScoreEntry) => {
    setAddingScoreLineupId(null);
    setReopeningScore(null);
    setEditingScore(sc);
    setConfirmEditScoreSave(false);
    setEditScoreValue(String(sc.score));
    setEditScoreNote(sc.adminEditNote || '');

    const configuredCats =
      stageState.config.scoringCategories &&
      stageState.config.scoringCategories.length > 0
        ? stageState.config.scoringCategories
        : DEFAULT_STAGE_SCORING_CATEGORIES;
    if (sc.categoryScores && sc.categoryScores.length > 0) {
      setUseCategoryEdit(true);
      setEditCategoryInputs(
        sc.categoryScores.map((c, idx) => ({
          label: c.label,
          score: String(c.score),
          maxPoints: configuredCats[idx]?.maxPoints,
        }))
      );
    } else {
      setUseCategoryEdit(false);
      setEditCategoryInputs(
        configuredCats.map((c) => ({
          label: c.label,
          score: '',
          maxPoints: c.maxPoints,
        }))
      );
    }
  };

  const openAdminAddScoreForm = (lineupId: string) => {
    setEditingScore(null);
    setConfirmEditScoreSave(false);
    setReopeningScore(null);
    setAddingScoreLineupId(lineupId);
    const defaultJudge = activePanelJudges[0]?.username || 'admin_desk';
    setAddScoreJudgeUsername(defaultJudge);
    setAddScoreValue('');
    setAddScoreNote('');
    const configuredCats =
      stageState.config.scoringCategories &&
      stageState.config.scoringCategories.length > 0
        ? stageState.config.scoringCategories
        : DEFAULT_STAGE_SCORING_CATEGORIES;
    setUseCategoryAdd(configuredCats.length > 0);
    setAddCategoryInputs(
      configuredCats.map((c) => ({
        label: c.label,
        score: '',
        maxPoints: c.maxPoints,
      }))
    );
  };

  const handleSaveEditedScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editingScore) return;
    const maxScore = Math.min(
      100,
      stageState.config.maxScorePerJudge || 100
    );

    let categoryPayload: Array<{ label: string; score: number }> | undefined;
    let val = Number(editScoreValue);
    if (useCategoryEdit && editCategoryInputs.length > 0) {
      const parsed: Array<{ label: string; score: number }> = [];
      for (const row of editCategoryInputs) {
        const rowMax =
          row.maxPoints && row.maxPoints > 0
            ? Math.min(maxScore, row.maxPoints)
            : maxScore;
        const n = Number(row.score);
        if (!Number.isFinite(n) || n < 0 || n > rowMax) {
          setActionMsg({
            kind: 'err',
            text: `"${row.label}" must be between 0 and ${rowMax}.`,
          });
          return;
        }
        parsed.push({ label: row.label, score: Math.round(n * 100) / 100 });
      }
      categoryPayload = parsed;
      val = Math.round(parsed.reduce((s, c) => s + c.score, 0) * 100) / 100;
    }

    if (!Number.isFinite(val) || val < 0 || val > maxScore) {
      setActionMsg({
        kind: 'err',
        text: `Score must be between 0 and ${maxScore}.`,
      });
      return;
    }
    if (!confirmEditScoreSave) {
      setConfirmEditScoreSave(true);
      return;
    }
    const ok = await callStageApi(
      '/api/admin/stage/score/edit',
      {
        scoreId: editingScore.id,
        lineupItemId: editingScore.lineupItemId,
        judgeUsername: editingScore.judgeUsername,
        score: val,
        ...(categoryPayload ? { categoryScores: categoryPayload } : {}),
        note: editScoreNote.trim() || undefined,
      },
      'edit_score',
      `Updated ${editingScore.judgeName}'s score to ${val}.`
    );
    if (ok) {
      setEditingScore(null);
      setEditScoreValue('');
      setEditScoreNote('');
      setEditCategoryInputs([]);
      setConfirmEditScoreSave(false);
    }
  };

  const handleSaveNewAdminScore = async (
    e: React.FormEvent,
    lineupItemId: string
  ) => {
    e.preventDefault();
    if (!isAdmin) return;
    const maxScore = Math.min(
      100,
      stageState.config.maxScorePerJudge || 100
    );
    let categoryPayload: Array<{ label: string; score: number }> | undefined;
    let val = Number(addScoreValue);

    if (useCategoryAdd && addCategoryInputs.length > 0) {
      const parsed: Array<{ label: string; score: number }> = [];
      for (const row of addCategoryInputs) {
        const rowMax =
          row.maxPoints && row.maxPoints > 0
            ? Math.min(maxScore, row.maxPoints)
            : maxScore;
        const n = Number(row.score);
        if (!Number.isFinite(n) || n < 0 || n > rowMax) {
          setActionMsg({
            kind: 'err',
            text: `"${row.label}" must be between 0 and ${rowMax}.`,
          });
          return;
        }
        parsed.push({ label: row.label, score: Math.round(n * 100) / 100 });
      }
      categoryPayload = parsed;
      val = Math.round(parsed.reduce((s, c) => s + c.score, 0) * 100) / 100;
    }

    if (!Number.isFinite(val) || val < 0 || val > maxScore) {
      setActionMsg({
        kind: 'err',
        text: `Score must be between 0 and ${maxScore}.`,
      });
      return;
    }

    const cleanJudge = addScoreJudgeUsername.trim().toLowerCase() || 'admin_desk';
    const matchedJudge =
      allJudgeUsers.find((u) => u.username.trim().toLowerCase() === cleanJudge) ||
      event.teamUsers.find((u) => u.username.trim().toLowerCase() === cleanJudge);

    const ok = await callStageApi(
      '/api/admin/stage/score/edit',
      {
        lineupItemId,
        judgeUsername: cleanJudge,
        judgeName:
          cleanJudge === 'admin_desk'
            ? 'Admin Desk'
            : matchedJudge?.fullName || `@${cleanJudge}`,
        score: val,
        ...(categoryPayload ? { categoryScores: categoryPayload } : {}),
        note: addScoreNote.trim() || 'Entered by Admin',
      },
      'add_score',
      `Saved ${val} points for ${cleanJudge === 'admin_desk' ? 'Admin Desk' : `@${cleanJudge}`}.`
    );
    if (ok) {
      setAddingScoreLineupId(null);
      setAddScoreValue('');
      setAddScoreNote('');
      setAddCategoryInputs([]);
    }
  };

  const handleConfirmReopenScore = async () => {
    if (!isAdmin || !reopeningScore) return;
    const ok = await callStageApi(
      '/api/admin/stage/score/reopen',
      {
        scoreId: reopeningScore.id,
        alsoMakeActive: reopenMakeActive,
      },
      'reopen_score',
      `Unlocked ${reopeningScore.judgeName}'s score for retake.`
    );
    if (ok) {
      setReopeningScore(null);
    }
  };

  const handleConfirmPendingStageAction = async () => {
    if (!pendingStageConfirm || busyAction !== null) return;
    if (pendingStageConfirm.kind === 'announce') {
      await handleAnnouncePerformer(pendingStageConfirm.lineupId);
    } else if (pendingStageConfirm.kind === 'retake') {
      await callStageApi(
        '/api/operator/stage/retake',
        {
          lineupItemId: pendingStageConfirm.lineupItemId,
          judgeUsername: pendingStageConfirm.judgeUsername,
        },
        `retake_${pendingStageConfirm.judgeUsername}`,
        `Live Retake granted to @${pendingStageConfirm.judgeUsername}.`
      );
    } else if (pendingStageConfirm.kind === 'save_config') {
      const clampedCount = Math.max(1, Math.min(15, draftMaxJudges));
      const clampedScore = Math.max(5, Math.min(100, draftMaxScore));
      const trimmedAssigned = draftAssignedJudges.slice(0, clampedCount);
      const { categories, error } = buildCleanedDraftCategories(clampedScore);
      if (error) {
        setActionMsg({ kind: 'err', text: error });
        setPendingStageConfirm(null);
        return;
      }
      await callStageApi(
        '/api/admin/stage/config',
        {
          maxActiveJudges: clampedCount,
          maxScorePerJudge: clampedScore,
          assignedJudgeUsernames: trimmedAssigned,
          scoringCategories: categories,
          specialSubjectPrizeMode: draftSpecialSubjectPrizeMode,
        },
        'save_config',
        `Saved Judges Panel & Special Subject (${
          draftSpecialSubjectPrizeMode === 'without_score'
            ? 'Without Score'
            : 'Score Based'
        }) setup.`
      );
    } else {
      await callStageApi(
        '/api/operator/stage/lineup',
        pendingStageConfirm.payload,
        pendingStageConfirm.busyKey,
        pendingStageConfirm.successMsg
      );
      setReschedulingItemId(null);
    }
    setPendingStageConfirm(null);
  };

  const handleSavePrizeRules = async (
    overrides?: Partial<{
      specialSubjectPrizeMode: SpecialSubjectPrizeMode;
      prizeRankingBasis: PrizeRankingBasis;
      prizeTieRule: PrizeTieRule;
      prizeTopCount: number;
      prizeCustomNote: string;
    }>
  ) => {
    if (!isAdmin) return;
    await callStageApi(
      '/api/admin/stage/config',
      {
        specialSubjectPrizeMode:
          overrides?.specialSubjectPrizeMode ?? draftSpecialSubjectPrizeMode,
        prizeRankingBasis:
          overrides?.prizeRankingBasis ?? draftPrizeRankingBasis,
        prizeTieRule: overrides?.prizeTieRule ?? draftPrizeTieRule,
        prizeTopCount: overrides?.prizeTopCount ?? draftPrizeTopCount,
        prizeCustomNote: overrides?.prizeCustomNote ?? draftPrizeCustomNote,
      },
      'save_prize_rules',
      'Prize Giving & Special Subject rules saved.'
    );
  };

  const handleUpdatePrizeAward = async (
    lineupItemId: string,
    payload: { prizeTitle?: string; given?: boolean; note?: string; clear?: boolean },
    successMsg?: string
  ) => {
    if (!isAdmin) return;
    await callStageApi(
      '/api/admin/stage/prize-award',
      {
        lineupItemId,
        ...payload,
      },
      `prize_${lineupItemId}`,
      successMsg
    );
  };

  const handleToggleEventEnded = async (ended: boolean) => {
    if (!isAdmin) return;
    const ok = await callStageApi(
      '/api/admin/stage/event-status',
      { ended },
      'event_status',
      ended
        ? 'Event marked as Ended. Live scoring & stage announcements are now locked.'
        : 'Event reopened. Live stage announcements & judging can resume.'
    );
    if (ok) {
      setConfirmEndEvent(false);
    }
  };

  const handleExportFilteredPlan = () => {
    exportPlannedEventWorkbook({
      event,
      stageState,
      participants,
      plannedLineup: visibleLineup,
      filteredRegisteredParticipants: matchingAllFilteredParticipants,
      filters: {
        section:
          selectedSectionFilter === 'all'
            ? 'All Subjects (#9 & #10)'
            : selectedSectionFilter,
        subject: selectedSubject || 'All Subjects',
        division: selectedDivision,
        studentClass: selectedClass,
        formScope,
        showAllPlanned: showAllLineup,
        scheduledDate: selectedDateFilter,
      },
      includeScores: isAdmin,
    });
  };

  const onlinePanelCount = activePanelJudges.filter((j) => j.isOnline).length;
  const lockedOnStageCount = activePanelJudges.filter((j) => {
    const sc = activePerformerScores.get(j.username);
    return sc && sc.locked && !sc.reopenedByAdmin;
  }).length;

  const queuedCount = stageState.lineup.filter(
    (l) => l.status === 'queued'
  ).length;
  const completedCount = stageState.lineup.filter(
    (l) => l.status === 'completed'
  ).length;
  const skippedCount = stageState.lineup.filter(
    (l) => l.status === 'skipped'
  ).length;
  const absentCount = stageState.lineup.filter(
    (l) => l.status === 'absent'
  ).length;

  const renderStatusBanners = (sectionLevel: AccessLevel) => (
    <>
      {sectionLevel === 'view' && (
        <div className="px-3.5 py-2 rounded-[14px] bg-[#FF9F0A]/12 border border-[#FF9F0A]/30 text-xs text-[#FFD60A] flex items-center gap-2">
          <Lock className="h-3.5 w-3.5 shrink-0" />
          <span>
            View Only Mode — You can view this stage section, but edits are locked.
          </span>
        </div>
      )}

      {actionMsg && (
        <div
          role={actionMsg.kind === 'err' ? 'alert' : 'status'}
          className={`px-4 py-2.5 rounded-[14px] text-xs font-medium flex items-center justify-between gap-2 ${
            actionMsg.kind === 'err'
              ? 'bg-[#FF453A]/15 border border-[#FF453A]/35 text-[#FF6961]'
              : 'bg-[#30D158]/15 border border-[#30D158]/35 text-[#30D158]'
          }`}
        >
          <span>{actionMsg.text}</span>
          <button
            type="button"
            onClick={() => setActionMsg(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </>
  );

  const renderPlannerFilterCard = (withDateFilter = false) => (
    <div className="ios-glass-subcard rounded-[20px] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h3 className="text-sm font-semibold text-white">
          Filter by Subject &amp; Class / Division
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 bg-white/[0.06] rounded-full p-1">
            <button
              type="button"
              onClick={() => setFormScope('all_valid')}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                formScope === 'all_valid'
                  ? 'bg-[#389BFF] text-neutral-950'
                  : 'text-white/70 hover:text-white'
              }`}
            >
              All Valid Forms
            </button>
            <button
              type="button"
              onClick={() => setFormScope('verified_only')}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                formScope === 'verified_only'
                  ? 'bg-[#30D158] text-neutral-950'
                  : 'text-white/70 hover:text-white'
              }`}
            >
              Verified Only
            </button>
          </div>

          {allowExcelExport && (
            <button
              type="button"
              onClick={handleExportFilteredPlan}
              className="min-h-[34px] px-3.5 py-1 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download Filtered Excel</span>
            </button>
          )}
        </div>
      </div>

      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          withDateFilter ? 'lg:grid-cols-5' : 'lg:grid-cols-4'
        } gap-3`}
      >
        <label className="block">
          <span className="text-[11px] text-white/65">
            Subject Section (#9 / #10)
          </span>
          <select
            value={selectedSectionFilter}
            onChange={(e) =>
              setSelectedSectionFilter(
                e.target.value as 'all' | 'Regular (#9)' | 'Special (#10)'
              )
            }
            className="ios-input mt-1 w-full min-h-[42px] px-3 text-xs bg-[#161a24]"
          >
            <option value="all">All Subjects (#9 &amp; #10)</option>
            <option value="Regular (#9)">Regular Subjects (#9)</option>
            <option value="Special (#10)">Special Bishay (#10)</option>
          </select>
        </label>

        <label className="block">
          <span className="text-[11px] text-white/65">Subject (Bisay)</span>
          <select
            value={selectedSubject}
            onChange={(e) => setSelectedSubject(e.target.value)}
            className="ios-input mt-1 w-full min-h-[42px] px-3 text-xs bg-[#161a24]"
          >
            {filteredSubjectChoices.map((c) => (
              <option key={`${c.section}::${c.label}`} value={c.label}>
                {c.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="text-[11px] text-white/65">Division (Bibhag)</span>
          <select
            value={selectedDivision}
            onChange={(e) => {
              setSelectedDivision(e.target.value);
              setSelectedClass('all');
            }}
            className="ios-input mt-1 w-full min-h-[42px] px-3 text-xs bg-[#161a24]"
          >
            <option value="all">All Divisions</option>
            {DIVISION_OPTIONS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="text-[11px] text-white/65">Class</span>
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="ios-input mt-1 w-full min-h-[42px] px-3 text-xs bg-[#161a24]"
          >
            <option value="all">All Classes</option>
            {CLASS_DIVISION_OPTIONS.filter(
              (c) =>
                selectedDivision === 'all' || c.division === selectedDivision
            ).map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>

        {withDateFilter && (
          <label className="block">
            <span className="text-[11px] text-white/65">Scheduled Date</span>
            <select
              value={selectedDateFilter}
              onChange={(e) => setSelectedDateFilter(e.target.value)}
              className="ios-input mt-1 w-full min-h-[42px] px-3 text-xs bg-[#161a24]"
            >
              <option value="all">All Dates</option>
              {scheduledDateChoices.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </div>
  );

  const stageGroups: SettingsCategoryGroup[] = [
    ...(liveAccess !== 'none'
      ? [
          {
            id: 'stage_broadcast',
            heading: 'Live Stage & Broadcast',
            hint: 'Now Performing & Next Call',
            items: [
              {
                id: 'live_stage',
                title: 'Live Stage & Broadcast',
                subtitle: activePerformer
                  ? `On Stage: ${activePerformer.participantName} (${activePerformer.passCode}) · ${lockedOnStageCount}/${activePanelJudges.length} Scored`
                  : nextQueuedPerformer
                  ? `Stage Clear · Next Ready: ${nextQueuedPerformer.participantName} (${nextQueuedPerformer.passCode})`
                  : `Stage Clear · ${onlinePanelCount}/${stageState.config.maxActiveJudges} Judges Online`,
                icon: <Radio className="h-5 w-5" />,
                iconToneClassName: activePerformer
                  ? 'bg-[#30D158]/18 border-[#30D158]/35 text-[#30D158]'
                  : 'bg-[#389BFF]/18 border-[#389BFF]/35 text-[#389BFF]',
                badge: activePerformer
                  ? activePerformer.passCode
                  : 'Stage Ready',
                badgeToneClassName: activePerformer
                  ? 'bg-[#30D158]/20 border-[#30D158]/40 text-[#30D158]'
                  : 'bg-[#389BFF]/18 border-[#389BFF]/35 text-[#389BFF]',
                content: (
                  <div className="p-4 sm:p-6 space-y-5">
                    {stageState.config.eventEnded && (
                      <div className="px-4 py-3 rounded-[16px] bg-rose-500/15 border border-rose-400/40 text-xs text-rose-200 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Power className="h-4 w-4 shrink-0 text-rose-300" />
                          <span>
                            <strong>Event Ended by Admin</strong> — Live stage announcements and judge scoring are closed.
                          </span>
                        </div>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleSelectSection('results_scores')}
                            className="px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white cursor-pointer"
                          >
                            Manage in Results
                          </button>
                        )}
                      </div>
                    )}
                    {renderStatusBanners(liveAccess)}

                    {/* Active Judges Panel Status Strip + Live Retake Control */}
                    <div className="ios-glass-subcard rounded-[20px] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Users className="h-4 w-4 text-[#FFD60A]" />
                          <span className="text-xs font-semibold text-white">
                            Active Judges Panel (
                            {stageState.config.maxActiveJudges} Seats)
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="text-[11px] text-white/65">
                            <strong className="text-[#30D158]">
                              {onlinePanelCount}
                            </strong>{' '}
                            Active
                            {' · '}
                            <strong className="text-white/75">
                              {Math.max(
                                0,
                                activePanelJudges.length - onlinePanelCount
                              )}
                            </strong>{' '}
                            Offline
                          </span>
                        </div>
                      </div>

                      {activePanelJudges.length === 0 ? (
                        <p className="text-xs text-white/55">
                          No Judge accounts created yet. Ask Admin to create
                          Judge users in Team Roles and activate them in Judges
                          Panel Setup.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {activePanelJudges.map((j) => {
                            const sc = activePerformerScores.get(j.username);
                            const scoredLocked = Boolean(
                              sc && sc.locked && !sc.reopenedByAdmin
                            );
                            const reopened = Boolean(sc && sc.reopenedByAdmin);
                            const isConfirmingRetake =
                              pendingStageConfirm?.targetKey ===
                              `retake:${j.username}`;

                            return (
                              <div
                                key={j.username}
                                className={`rounded-[14px] px-3 py-2.5 border space-y-2 ${
                                  j.isOnline
                                    ? 'bg-[#30D158]/[0.08] border-[#30D158]/30'
                                    : 'bg-white/[0.03] border-white/10'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span
                                        className={`h-2 w-2 rounded-full shrink-0 ${
                                          j.isOnline
                                            ? 'bg-[#30D158] animate-pulse'
                                            : 'bg-[#FF453A]/80'
                                        }`}
                                      />
                                      <span className="text-xs font-semibold text-white truncate">
                                        {j.fullName}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-white/50 font-mono truncate pl-3.5">
                                      Seat #{j.seatNumber} · @{j.username} ·{' '}
                                      {j.isOnline ? 'Active' : 'Offline'}
                                    </p>
                                  </div>

                                  {activePerformer && (
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      {scoredLocked ? (
                                        <>
                                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#30D158]/20 text-[#30D158] border border-[#30D158]/35">
                                            Scored ✓
                                          </span>
                                          {liveAccess === 'edit' &&
                                            !isConfirmingRetake && (
                                              <button
                                                type="button"
                                                disabled={busyAction !== null}
                                                onClick={() =>
                                                  setPendingStageConfirm({
                                                    kind: 'retake',
                                                    targetKey: `retake:${j.username}`,
                                                    lineupItemId:
                                                      activePerformer.id,
                                                    judgeUsername: j.username,
                                                    title: `Confirm Live Retake for ${j.fullName}`,
                                                    description: `Allow @${j.username} to re-enter score for ${activePerformer.participantName}?`,
                                                    confirmLabel:
                                                      'Confirm Retake',
                                                    tone: 'amber',
                                                  })
                                                }
                                                className="px-2.5 py-1 rounded-full bg-[#FF9F0A]/25 hover:bg-[#FF9F0A]/40 border border-[#FF9F0A]/50 text-[10px] font-bold text-[#FFD60A] inline-flex items-center gap-1 cursor-pointer"
                                              >
                                                <RotateCcw className="h-2.5 w-2.5" />
                                                <span>Retake</span>
                                              </button>
                                            )}
                                        </>
                                      ) : reopened ? (
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FF9F0A]/20 text-[#FFD60A] border border-[#FF9F0A]/35">
                                          Retake Open
                                        </span>
                                      ) : (
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/[0.07] text-white/65 border border-white/10">
                                          Pending
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>

                                {isConfirmingRetake && (
                                  <div className="rounded-[10px] bg-black/45 border border-[#FF9F0A]/40 p-2 space-y-1.5">
                                    <p className="text-[11px] font-semibold text-[#FFD60A]">
                                      {pendingStageConfirm.description}
                                    </p>
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={busyAction !== null}
                                        onClick={() =>
                                          void handleConfirmPendingStageAction()
                                        }
                                        className="min-h-[26px] px-3 py-0.5 rounded-full bg-[#FF9F0A] text-neutral-950 text-[10px] font-bold cursor-pointer"
                                      >
                                        Confirm Retake
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPendingStageConfirm(null)
                                        }
                                        className="ios-glass-pill min-h-[26px] px-2.5 py-0.5 rounded-full text-[10px] text-white cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Now On Stage & Announce Next Broadcast Card */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {/* Currently On Stage */}
                      <div className="ios-glass-subcard rounded-[22px] p-5 border-[#30D158]/30 bg-gradient-to-br from-[#30D158]/[0.08] to-transparent flex flex-col justify-between gap-4">
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="px-3 py-1 rounded-full bg-[#30D158]/20 border border-[#30D158]/40 text-[11px] font-bold uppercase tracking-wider text-[#30D158] inline-flex items-center gap-1.5">
                              <Radio className="h-3 w-3 animate-pulse" />
                              <span>Now On Stage (Live with Judges)</span>
                            </span>
                            {activePerformer && (
                              <span className="text-xs font-semibold text-[#FFD60A]">
                                {lockedOnStageCount} / {activePanelJudges.length}{' '}
                                Scored
                              </span>
                            )}
                          </div>

                          {activePerformer ? (
                            <div className="space-y-1.5 pt-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="px-2.5 py-0.5 rounded-full bg-white/[0.08] font-mono text-xs font-bold text-[#FFD60A]">
                                  {activePerformer.passCode}
                                </span>
                                <span className="text-xs text-white/60">
                                  Order #{activePerformer.orderNo}
                                </span>
                                {activePerformer.scheduledDate && (
                                  <span className="text-[11px] text-white/65">
                                    {activePerformer.scheduledDate}
                                    {activePerformer.scheduledStartTime
                                      ? ` · ${activePerformer.scheduledStartTime}`
                                      : ''}
                                  </span>
                                )}
                              </div>
                              <h3 className="font-display text-xl font-bold text-white">
                                {activePerformer.participantName}
                              </h3>
                              {activePerformer.nameBengali && (
                                <p className="text-sm text-white/75">
                                  {activePerformer.nameBengali}
                                </p>
                              )}
                              <p className="text-xs text-[#389BFF] font-medium">
                                {activePerformer.subject} ·{' '}
                                {activePerformer.division}
                                {activePerformer.studentClass
                                  ? ` (${activePerformer.studentClass})`
                                  : ''}
                              </p>
                            </div>
                          ) : (
                            <div className="py-4 text-sm text-white/55">
                              No performer currently on stage. Announce a
                              contestant from the queue to send them to all
                              Active Judges.
                            </div>
                          )}
                        </div>

                        {liveAccess === 'edit' &&
                          activePerformer &&
                          (pendingStageConfirm?.targetKey === 'clear_stage' ||
                          pendingStageConfirm?.targetKey ===
                            'postpone_active' ||
                          pendingStageConfirm?.targetKey ===
                            'absent_active' ? (
                            <div
                              className={`rounded-[16px] bg-black/35 border p-3 space-y-2 ${
                                pendingStageConfirm.tone === 'red'
                                  ? 'border-[#FF453A]/45'
                                  : pendingStageConfirm.tone === 'amber'
                                  ? 'border-[#FF9F0A]/45'
                                  : 'border-[#30D158]/40'
                              }`}
                            >
                              <p className="text-xs font-semibold text-white">
                                {pendingStageConfirm.title}
                              </p>
                              <p className="text-[11px] text-white/75">
                                {pendingStageConfirm.description}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                <button
                                  type="button"
                                  disabled={busyAction !== null}
                                  onClick={() =>
                                    void handleConfirmPendingStageAction()
                                  }
                                  className={`min-h-[34px] px-4 py-1 rounded-full text-xs font-bold cursor-pointer disabled:opacity-50 ${
                                    pendingStageConfirm.tone === 'red'
                                      ? 'bg-[#FF453A] hover:bg-[#FF6961] text-white'
                                      : pendingStageConfirm.tone === 'amber'
                                      ? 'bg-[#FF9F0A] hover:bg-[#FFB340] text-neutral-950'
                                      : 'bg-[#30D158] hover:bg-[#34D85D] text-neutral-950'
                                  }`}
                                >
                                  {busyAction !== null
                                    ? 'Processing...'
                                    : pendingStageConfirm.confirmLabel}
                                </button>
                                <button
                                  type="button"
                                  disabled={busyAction !== null}
                                  onClick={() => setPendingStageConfirm(null)}
                                  className="ios-glass-pill min-h-[34px] px-3.5 py-1 rounded-full text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() =>
                                  setPendingStageConfirm({
                                    kind: 'announce',
                                    targetKey: 'clear_stage',
                                    lineupId: null,
                                    title:
                                      lockedOnStageCount > 0
                                        ? 'Confirm: Complete & Clear Stage'
                                        : 'Confirm: Return Unscored Performer to Queue',
                                    description:
                                      lockedOnStageCount > 0
                                        ? 'Mark the current performance as Completed and clear the stage screen for Judges?'
                                        : 'No Judge score has been submitted yet. This performer will remain in the Queue and the stage screen will be cleared.',
                                    confirmLabel:
                                      lockedOnStageCount > 0
                                        ? 'Confirm & Clear Stage'
                                        : 'Confirm Return to Queue',
                                    tone:
                                      lockedOnStageCount > 0
                                        ? 'green'
                                        : 'amber',
                                    item: activePerformer,
                                  })
                                }
                                className="ios-glass-pill min-h-[42px] px-4 py-2 rounded-full text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                <CheckCircle2
                                  className={`h-3.5 w-3.5 ${
                                    lockedOnStageCount > 0
                                      ? 'text-[#30D158]'
                                      : 'text-[#FFD60A]'
                                  }`}
                                />
                                <span>
                                  {lockedOnStageCount > 0
                                    ? 'Mark Performance Complete & Clear Stage'
                                    : 'Return to Queue & Clear Stage'}
                                </span>
                              </button>

                              {lockedOnStageCount === 0 &&
                                stageState.lineup.length > 1 && (
                                  <button
                                    type="button"
                                    disabled={busyAction !== null}
                                    onClick={() =>
                                      setPendingStageConfirm({
                                        kind: 'lineup',
                                        targetKey: 'postpone_active',
                                        payload: {
                                          action: 'postpone_to_end',
                                          lineupId: activePerformer.id,
                                        },
                                        busyKey: `postpone_${activePerformer.id}`,
                                        successMsg: `${activePerformer.participantName} postponed to the end of the order.`,
                                        title: 'Confirm: Postpone to End',
                                        description: `Performer not present right now? Move ${activePerformer.participantName} (${activePerformer.passCode}) to the very end (#${stageState.lineup.length}) and clear the stage?`,
                                        confirmLabel: 'Confirm Postpone to End',
                                        tone: 'amber',
                                        item: activePerformer,
                                      })
                                    }
                                    className="min-h-[42px] px-4 py-2 rounded-full bg-[#FF9F0A]/18 hover:bg-[#FF9F0A]/30 border border-[#FF9F0A]/45 text-xs font-bold text-[#FFD60A] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                  >
                                    <CornerDownRight className="h-3.5 w-3.5" />
                                    <span>Postpone to End</span>
                                  </button>
                                )}

                              {isAdmin && lockedOnStageCount === 0 && (
                                <button
                                  type="button"
                                  disabled={busyAction !== null}
                                  onClick={() =>
                                    setPendingStageConfirm({
                                      kind: 'lineup',
                                      targetKey: 'absent_active',
                                      payload: {
                                        action: 'set_status',
                                        lineupId: activePerformer.id,
                                        status: 'absent',
                                      },
                                      busyKey: `absent_${activePerformer.id}`,
                                      successMsg: `${activePerformer.participantName} marked Absent by Admin.`,
                                      title:
                                        'Confirm: Mark Performer Absent (Admin Only)',
                                      description: `Mark ${activePerformer.participantName} (${activePerformer.passCode}) as Absent and remove from active stage queue?`,
                                      confirmLabel: 'Confirm Mark Absent',
                                      tone: 'red',
                                      item: activePerformer,
                                    })
                                  }
                                  className="min-h-[42px] px-4 py-2 rounded-full bg-[#FF453A]/18 hover:bg-[#FF453A]/30 border border-[#FF453A]/45 text-xs font-bold text-[#FF6961] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                  <X className="h-3.5 w-3.5" />
                                  <span>Mark Absent</span>
                                </button>
                              )}
                            </div>
                          ))}
                      </div>

                      {/* Next Performer Up */}
                      <div className="ios-glass-subcard rounded-[22px] p-5 border-[#389BFF]/30 bg-gradient-to-br from-[#389BFF]/[0.08] to-transparent flex flex-col justify-between gap-4">
                        <div className="space-y-2.5">
                          <span className="px-3 py-1 rounded-full bg-[#389BFF]/20 border border-[#389BFF]/40 text-[11px] font-bold uppercase tracking-wider text-[#389BFF] inline-flex items-center gap-1.5">
                            <Megaphone className="h-3 w-3" />
                            <span>Next Performer Ready</span>
                          </span>

                          {nextQueuedPerformer ? (
                            <div className="space-y-1.5 pt-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="px-2.5 py-0.5 rounded-full bg-white/[0.08] font-mono text-xs font-bold text-[#FFD60A]">
                                  {nextQueuedPerformer.passCode}
                                </span>
                                <span className="text-xs text-white/60">
                                  Order #{nextQueuedPerformer.orderNo}
                                </span>
                                {nextQueuedPerformer.scheduledDate && (
                                  <span className="text-[11px] text-white/65">
                                    {nextQueuedPerformer.scheduledDate}
                                    {nextQueuedPerformer.scheduledStartTime
                                      ? ` · ${nextQueuedPerformer.scheduledStartTime}`
                                      : ''}
                                  </span>
                                )}
                              </div>
                              <h3 className="font-display text-xl font-bold text-white">
                                {nextQueuedPerformer.participantName}
                              </h3>
                              {nextQueuedPerformer.nameBengali && (
                                <p className="text-sm text-white/75">
                                  {nextQueuedPerformer.nameBengali}
                                </p>
                              )}
                              <p className="text-xs text-white/75">
                                {nextQueuedPerformer.subject} ·{' '}
                                {nextQueuedPerformer.division}
                                {nextQueuedPerformer.studentClass
                                  ? ` (${nextQueuedPerformer.studentClass})`
                                  : ''}
                              </p>
                            </div>
                          ) : (
                            <div className="py-4 text-sm text-white/55">
                              Queue is empty. Plan Subject &amp; Class
                              performers below and add them to the queue.
                            </div>
                          )}
                        </div>

                        {liveAccess === 'edit' &&
                          nextQueuedPerformer &&
                          (pendingStageConfirm?.targetKey === 'announce_next' ||
                          pendingStageConfirm?.targetKey === 'postpone_next' ||
                          pendingStageConfirm?.targetKey === 'absent_next' ? (
                            <div
                              className={`rounded-[16px] bg-black/35 border p-3 space-y-2 ${
                                pendingStageConfirm.tone === 'red'
                                  ? 'border-[#FF453A]/45'
                                  : pendingStageConfirm.tone === 'amber'
                                  ? 'border-[#FF9F0A]/45'
                                  : 'border-[#30D158]/40'
                              }`}
                            >
                              <p className="text-xs font-semibold text-white">
                                {pendingStageConfirm.title}
                              </p>
                              <p className="text-[11px] text-white/75">
                                {pendingStageConfirm.description}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                <button
                                  type="button"
                                  disabled={busyAction !== null}
                                  onClick={() =>
                                    void handleConfirmPendingStageAction()
                                  }
                                  className={`min-h-[34px] px-4 py-1 rounded-full text-xs font-bold cursor-pointer disabled:opacity-50 ${
                                    pendingStageConfirm.tone === 'red'
                                      ? 'bg-[#FF453A] hover:bg-[#FF6961] text-white'
                                      : pendingStageConfirm.tone === 'amber'
                                      ? 'bg-[#FF9F0A] hover:bg-[#FFB340] text-neutral-950'
                                      : 'bg-[#30D158] hover:bg-[#34D85D] text-neutral-950'
                                  }`}
                                >
                                  {busyAction !== null
                                    ? 'Processing...'
                                    : pendingStageConfirm.confirmLabel}
                                </button>
                                <button
                                  type="button"
                                  disabled={busyAction !== null}
                                  onClick={() => setPendingStageConfirm(null)}
                                  className="ios-glass-pill min-h-[34px] px-3.5 py-1 rounded-full text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2.5">
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() =>
                                  setPendingStageConfirm({
                                    kind: 'announce',
                                    targetKey: 'announce_next',
                                    lineupId: nextQueuedPerformer.id,
                                    title: 'Confirm: Announce Next Performer',
                                    description:
                                      activePerformer &&
                                      lockedOnStageCount === 0
                                        ? `Send ${nextQueuedPerformer.participantName} live to all Active Judges? (${activePerformer.participantName} has no score yet and will stay in the Queue.)`
                                        : 'Send this contestant live to all Active Judges on stage now?',
                                    confirmLabel: 'Confirm & Announce Live',
                                    tone: 'green',
                                    item: nextQueuedPerformer,
                                  })
                                }
                                className="min-h-[46px] px-5 py-2.5 rounded-full bg-[#30D158] hover:bg-[#34D85D] active:scale-[0.98] text-neutral-950 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50"
                              >
                                <Megaphone className="h-4 w-4" />
                                <span>
                                  Announce Next &amp; Send to All Active Judges
                                </span>
                              </button>

                              {stageState.lineup.length > 1 && (
                                <button
                                  type="button"
                                  disabled={busyAction !== null}
                                  onClick={() =>
                                    setPendingStageConfirm({
                                      kind: 'lineup',
                                      targetKey: 'postpone_next',
                                      payload: {
                                        action: 'postpone_to_end',
                                        lineupId: nextQueuedPerformer.id,
                                      },
                                      busyKey: `postpone_${nextQueuedPerformer.id}`,
                                      successMsg: `${nextQueuedPerformer.participantName} postponed to the end of the order.`,
                                      title: 'Confirm: Postpone to End',
                                      description: `Performer not present right now? Move ${nextQueuedPerformer.participantName} (${nextQueuedPerformer.passCode}) to the very end (#${stageState.lineup.length}) so the next performer can go on stage?`,
                                      confirmLabel: 'Confirm Postpone to End',
                                      tone: 'amber',
                                      item: nextQueuedPerformer,
                                    })
                                  }
                                  className="min-h-[46px] px-4 py-2.5 rounded-full bg-[#FF9F0A]/18 hover:bg-[#FF9F0A]/30 border border-[#FF9F0A]/45 text-xs font-bold text-[#FFD60A] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                  <CornerDownRight className="h-3.5 w-3.5" />
                                  <span>Postpone to End</span>
                                </button>
                              )}

                              {isAdmin && (
                                <button
                                  type="button"
                                  disabled={busyAction !== null}
                                  onClick={() =>
                                    setPendingStageConfirm({
                                      kind: 'lineup',
                                      targetKey: 'absent_next',
                                      payload: {
                                        action: 'set_status',
                                        lineupId: nextQueuedPerformer.id,
                                        status: 'absent',
                                      },
                                      busyKey: `absent_${nextQueuedPerformer.id}`,
                                      successMsg: `${nextQueuedPerformer.participantName} marked Absent by Admin.`,
                                      title:
                                        'Confirm: Mark Performer Absent (Admin Only)',
                                      description: `Mark ${nextQueuedPerformer.participantName} (${nextQueuedPerformer.passCode}) as Absent and remove from active queue?`,
                                      confirmLabel: 'Confirm Mark Absent',
                                      tone: 'red',
                                      item: nextQueuedPerformer,
                                    })
                                  }
                                  className="min-h-[46px] px-4 py-2.5 rounded-full bg-[#FF453A]/18 hover:bg-[#FF453A]/30 border border-[#FF453A]/45 text-xs font-bold text-[#FF6961] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                  <X className="h-3.5 w-3.5" />
                                  <span>Mark Absent</span>
                                </button>
                              )}
                            </div>
                          ))}
                      </div>
                    </div>
                  </div>
                ),
              },
            ],
          } satisfies SettingsCategoryGroup,
        ]
      : []),
    ...(planAccess !== 'none' || lineupAccess !== 'none'
      ? [
          {
            id: 'stage_planner',
            heading: 'Event Planner & Lineup',
            hint: 'Date/Time Schedule & Queue',
            items: [
              ...(planAccess !== 'none'
                ? [
                    {
                      id: 'plan_event',
                      title: 'Plan Event by Subject & Class',
                      subtitle: `${selectedSubject || 'Select Subject'} · ${matchingAvailableParticipants.length} waiting · Date & Time Schedule`,
                      icon: <Calendar className="h-5 w-5" />,
                      iconToneClassName:
                        'bg-[#389BFF]/18 border-[#389BFF]/35 text-[#389BFF]',
                      badge: `${matchingAvailableParticipants.length} Ready`,
                      badgeToneClassName:
                        'bg-[#389BFF]/18 border-[#389BFF]/35 text-[#389BFF]',
                      content: (
                        <div className="p-4 sm:p-6 space-y-5">
                          {renderStatusBanners(planAccess)}
                          {renderPlannerFilterCard(false)}

                          {/* Pre-Schedule Date, Start/End Time & Stage/Hall */}
                          {planAccess === 'edit' && (
                            <div className="ios-glass-subcard rounded-[20px] p-4 sm:p-5 space-y-3 border-[#389BFF]/25">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <h4 className="text-xs sm:text-sm font-semibold text-white">
                                  Set Event Date, Time &amp; Stage Before Adding
                                </h4>
                                <span className="text-[11px] text-[#389BFF]">
                                  Applied to Added Contestants
                                </span>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                <label className="block">
                                  <span className="text-[11px] text-white/65">
                                    Event Date
                                  </span>
                                  <input
                                    type="date"
                                    value={planDate}
                                    onChange={(e) =>
                                      setPlanDate(e.target.value)
                                    }
                                    className="ios-input mt-1 w-full min-h-[40px] px-3 text-xs bg-[#161a24]"
                                  />
                                </label>
                                <label className="block">
                                  <span className="text-[11px] text-white/65">
                                    Start Time
                                  </span>
                                  <input
                                    type="time"
                                    value={planStartTime}
                                    onChange={(e) =>
                                      setPlanStartTime(e.target.value)
                                    }
                                    className="ios-input mt-1 w-full min-h-[40px] px-3 text-xs bg-[#161a24]"
                                  />
                                </label>
                                <label className="block">
                                  <span className="text-[11px] text-white/65">
                                    End Time
                                  </span>
                                  <input
                                    type="time"
                                    value={planEndTime}
                                    onChange={(e) =>
                                      setPlanEndTime(e.target.value)
                                    }
                                    className="ios-input mt-1 w-full min-h-[40px] px-3 text-xs bg-[#161a24]"
                                  />
                                </label>
                                <label className="block">
                                  <span className="text-[11px] text-white/65">
                                    Stage / Hall Name
                                  </span>
                                  <input
                                    type="text"
                                    value={planStageName}
                                    onChange={(e) =>
                                      setPlanStageName(e.target.value)
                                    }
                                    placeholder="e.g. Main Stage / Hall A"
                                    className="ios-input mt-1 w-full min-h-[40px] px-3 text-xs"
                                  />
                                </label>
                              </div>
                            </div>
                          )}

                          {/* Registered Forms Matching Subject & Class */}
                          <div className="ios-glass-subcard rounded-[20px] p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
                              <div>
                                <h4 className="text-xs sm:text-sm font-semibold text-white">
                                  Registered Forms (
                                  {matchingAvailableParticipants.length})
                                </h4>
                                <p className="text-[11px] text-white/55">
                                  Ready to schedule for{' '}
                                  {selectedSubject || 'selected subject'}
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {lineupAccess !== 'none' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleSelectSection('planned_lineup')
                                    }
                                    className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <ListOrdered className="h-3.5 w-3.5 text-[#FFD60A]" />
                                    <span>
                                      Open Lineup ({visibleLineup.length})
                                    </span>
                                  </button>
                                )}

                                {planAccess === 'edit' &&
                                  matchingAvailableParticipants.length > 0 && (
                                    <button
                                      type="button"
                                      disabled={busyAction !== null}
                                      onClick={() =>
                                        requestAddParticipantsToLineup(
                                          matchingAvailableParticipants,
                                          'add_all_plan'
                                        )
                                      }
                                      className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-[#389BFF] hover:bg-[#52AAFF] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                    >
                                      <Plus className="h-3.5 w-3.5" />
                                      <span>
                                        Add All (
                                        {matchingAvailableParticipants.length})
                                      </span>
                                    </button>
                                  )}
                              </div>
                            </div>

                            {pendingStageConfirm?.targetKey ===
                              'add_all_plan' && (
                              <div className="rounded-[14px] bg-black/45 border border-[#389BFF]/45 p-3 space-y-2">
                                <p className="text-xs font-semibold text-white">
                                  {pendingStageConfirm.title}
                                </p>
                                <p className="text-[11px] text-white/75">
                                  {pendingStageConfirm.description}
                                </p>
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={busyAction !== null}
                                    onClick={() =>
                                      void handleConfirmPendingStageAction()
                                    }
                                    className="min-h-[32px] px-4 py-1 rounded-full bg-[#389BFF] hover:bg-[#52AAFF] text-neutral-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                                  >
                                    {busyAction !== null
                                      ? 'Adding...'
                                      : pendingStageConfirm.confirmLabel}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setPendingStageConfirm(null)}
                                    className="ios-glass-pill min-h-[32px] px-3 py-1 rounded-full text-xs font-semibold text-white cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            )}

                            {matchingAvailableParticipants.length === 0 ? (
                              <p className="text-xs text-white/50 py-6 text-center">
                                All matching participants are already in the
                                queue (or none registered for this filter).
                              </p>
                            ) : (
                              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                                {matchingAvailableParticipants.map((p) => {
                                  const pDiv =
                                    p.division ||
                                    getDivisionForClass(p.studentClass || '');
                                  const isConfirmingRow =
                                    pendingStageConfirm?.targetKey ===
                                    `add:${p.id}`;
                                  return (
                                    <div
                                      key={p.id}
                                      className="rounded-[14px] px-3 py-2.5 bg-white/[0.04] border border-white/10 space-y-2"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="min-w-0">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="font-mono text-[11px] font-bold text-[#FFD60A]">
                                              {p.passCode}
                                            </span>
                                            <span className="text-xs font-semibold text-white truncate">
                                              {p.nameEnglish || p.fullName}
                                            </span>
                                            {p.nameBengali && (
                                              <span className="text-[11px] text-white/70 truncate">
                                                ({p.nameBengali})
                                              </span>
                                            )}
                                          </div>
                                          <p className="text-[11px] text-white/55 truncate mt-0.5">
                                            {pDiv} · {p.studentClass || '—'} ·{' '}
                                            {p.schoolName || '—'}
                                          </p>
                                        </div>

                                        {planAccess === 'edit' &&
                                          !isConfirmingRow && (
                                            <button
                                              type="button"
                                              disabled={busyAction !== null}
                                              onClick={() =>
                                                requestAddParticipantsToLineup(
                                                  [p],
                                                  `add:${p.id}`
                                                )
                                              }
                                              className="min-h-[34px] px-3 py-1 rounded-full bg-[#30D158]/20 hover:bg-[#30D158]/30 border border-[#30D158]/40 text-xs font-semibold text-[#30D158] inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                                            >
                                              <Plus className="h-3.5 w-3.5" />
                                              <span>Add</span>
                                            </button>
                                          )}
                                      </div>

                                      {isConfirmingRow && (
                                        <div className="rounded-[12px] bg-black/45 border border-[#389BFF]/40 p-2.5 flex flex-wrap items-center justify-between gap-2">
                                          <p className="text-[11px] text-white/80">
                                            {pendingStageConfirm.description}
                                          </p>
                                          <div className="flex items-center gap-1.5">
                                            <button
                                              type="button"
                                              disabled={busyAction !== null}
                                              onClick={() =>
                                                void handleConfirmPendingStageAction()
                                              }
                                              className="min-h-[28px] px-3 py-1 rounded-full bg-[#30D158] text-neutral-950 text-[11px] font-bold cursor-pointer"
                                            >
                                              {busyAction !== null
                                                ? 'Adding...'
                                                : pendingStageConfirm.confirmLabel}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setPendingStageConfirm(null)
                                              }
                                              className="ios-glass-pill min-h-[28px] px-2.5 py-1 rounded-full text-[11px] text-white cursor-pointer"
                                            >
                                              Cancel
                                            </button>
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      ),
                    },
                  ]
                : []),
              ...(lineupAccess !== 'none'
                ? [
                    {
                      id: 'planned_lineup',
                      title: 'Planned Performance Lineup',
                      subtitle: `Queued (${queuedCount}) · Completed (${completedCount}) · Absent (${absentCount + skippedCount}) · Schedule, Reorder & Remove`,
                      icon: <ListOrdered className="h-5 w-5" />,
                      iconToneClassName:
                        'bg-[#FF9F0A]/18 border-[#FF9F0A]/35 text-[#FFD60A]',
                      badge: `${stageState.lineup.length} Planned`,
                      badgeToneClassName:
                        'bg-[#FF9F0A]/18 border-[#FF9F0A]/35 text-[#FFD60A]',
                      content: (
                        <div className="p-4 sm:p-6 space-y-5">
                          {renderStatusBanners(lineupAccess)}
                          {renderPlannerFilterCard(true)}

                          {/* Planned Performance Queue */}
                          <div className="ios-glass-subcard rounded-[20px] p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
                              <div>
                                <h4 className="text-xs sm:text-sm font-semibold text-white">
                                  Planned Performance Lineup (
                                  {visibleLineup.length})
                                </h4>
                                <p className="text-[11px] text-white/55">
                                  {showAllLineup
                                    ? 'Showing all subjects & divisions'
                                    : `${selectedSubject || 'Subject'} · ${
                                        selectedDivision === 'all'
                                          ? 'All Divisions'
                                          : selectedDivision
                                      }`}
                                  {selectedDateFilter !== 'all'
                                    ? ` · Date: ${selectedDateFilter}`
                                    : ''}
                                </p>
                              </div>

                              <button
                                type="button"
                                onClick={() => setShowAllLineup((v) => !v)}
                                className="px-3 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-[11px] font-semibold text-white cursor-pointer"
                              >
                                {showAllLineup
                                  ? 'Filter by Subject'
                                  : 'Show All Planned'}
                              </button>
                            </div>

                            {visibleLineup.length === 0 ? (
                              <p className="text-xs text-white/50 py-6 text-center">
                                No performers in queue yet. Open Plan Event by
                                Subject &amp; Class to add participants.
                              </p>
                            ) : (
                              <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1">
                                {visibleLineup.map((item) => {
                                  const isOnStage =
                                    item.id === stageState.activeLineupId;
                                  const isEditingSchedule =
                                    reschedulingItemId === item.id;
                                  return (
                                    <div
                                      key={item.id}
                                      className={`rounded-[14px] p-3 border space-y-2 ${
                                        isOnStage
                                          ? 'bg-[#30D158]/[0.12] border-[#30D158]/45'
                                          : item.status === 'completed'
                                          ? 'bg-white/[0.02] border-white/10 opacity-75'
                                          : 'bg-white/[0.04] border-white/12'
                                      }`}
                                    >
                                      <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="px-2 py-0.5 rounded-full bg-white/[0.08] text-[10px] font-bold text-white/80">
                                              Order #{item.orderNo}
                                            </span>
                                            <span className="font-mono text-[11px] font-bold text-[#FFD60A]">
                                              {item.passCode}
                                            </span>
                                            <span className="text-xs font-semibold text-white">
                                              {item.participantName}
                                            </span>
                                          </div>
                                          <p className="text-[11px] text-white/60 mt-0.5">
                                            {item.subject} · {item.division}
                                            {item.studentClass
                                              ? ` · ${item.studentClass}`
                                              : ''}
                                          </p>
                                          {(item.scheduledDate ||
                                            item.scheduledStartTime ||
                                            item.stageName) && (
                                            <p className="text-[11px] text-[#389BFF] mt-0.5 font-medium">
                                              {item.scheduledDate || 'Date TBD'}
                                              {item.scheduledStartTime
                                                ? ` · ${item.scheduledStartTime}${
                                                    item.scheduledEndTime
                                                      ? `–${item.scheduledEndTime}`
                                                      : ''
                                                  }`
                                                : ''}
                                              {item.stageName
                                                ? ` · ${item.stageName}`
                                                : ''}
                                            </p>
                                          )}
                                        </div>

                                        <span
                                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                                            isOnStage
                                              ? 'bg-[#30D158]/25 text-[#30D158] border border-[#30D158]/40'
                                              : item.status === 'completed'
                                              ? 'bg-white/[0.08] text-white/65'
                                              : item.status === 'absent'
                                              ? 'bg-[#FF453A]/20 text-[#FF6961] border border-[#FF453A]/35'
                                              : item.status === 'skipped'
                                              ? 'bg-[#FF9F0A]/20 text-[#FFD60A]'
                                              : 'bg-[#389BFF]/20 text-[#389BFF]'
                                          }`}
                                        >
                                          {isOnStage
                                            ? 'On Stage'
                                            : item.status === 'completed'
                                            ? 'Completed'
                                            : item.status === 'absent'
                                            ? 'Absent'
                                            : item.status === 'skipped'
                                            ? 'Skipped'
                                            : 'Queued'}
                                        </span>
                                      </div>

                                      {lineupAccess === 'edit' &&
                                        isEditingSchedule && (
                                          <div className="rounded-[12px] bg-black/40 border border-[#389BFF]/40 p-3 space-y-2.5">
                                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                                              <input
                                                type="date"
                                                value={editSchedDate}
                                                onChange={(e) =>
                                                  setEditSchedDate(
                                                    e.target.value
                                                  )
                                                }
                                                className="ios-input min-h-[36px] px-2.5 text-xs bg-[#161a24]"
                                              />
                                              <input
                                                type="time"
                                                value={editSchedStart}
                                                onChange={(e) =>
                                                  setEditSchedStart(
                                                    e.target.value
                                                  )
                                                }
                                                className="ios-input min-h-[36px] px-2.5 text-xs bg-[#161a24]"
                                              />
                                              <input
                                                type="time"
                                                value={editSchedEnd}
                                                onChange={(e) =>
                                                  setEditSchedEnd(
                                                    e.target.value
                                                  )
                                                }
                                                className="ios-input min-h-[36px] px-2.5 text-xs bg-[#161a24]"
                                              />
                                              <input
                                                type="text"
                                                value={editSchedStage}
                                                onChange={(e) =>
                                                  setEditSchedStage(
                                                    e.target.value
                                                  )
                                                }
                                                placeholder="Stage / Hall"
                                                className="ios-input min-h-[36px] px-2.5 text-xs"
                                              />
                                            </div>
                                            <div className="flex flex-wrap justify-end gap-2">
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setReschedulingItemId(null)
                                                }
                                                className="ios-glass-pill min-h-[30px] px-3 py-1 rounded-full text-[11px] font-semibold text-white cursor-pointer"
                                              >
                                                Cancel
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setPendingStageConfirm({
                                                    kind: 'lineup',
                                                    targetKey: `row:${item.id}`,
                                                    payload: {
                                                      action: 'update_schedule',
                                                      lineupId: item.id,
                                                      scheduledDate:
                                                        editSchedDate.trim() ||
                                                        undefined,
                                                      scheduledStartTime:
                                                        editSchedStart.trim() ||
                                                        undefined,
                                                      scheduledEndTime:
                                                        editSchedEnd.trim() ||
                                                        undefined,
                                                      stageName:
                                                        editSchedStage.trim() ||
                                                        undefined,
                                                    },
                                                    busyKey: `sched_${item.id}`,
                                                    successMsg: `Updated schedule for ${item.participantName}.`,
                                                    title:
                                                      'Confirm: Save Performance Schedule',
                                                    description: `Update schedule to ${
                                                      editSchedDate || 'No date'
                                                    }${
                                                      editSchedStart
                                                        ? ` · ${editSchedStart}${
                                                            editSchedEnd
                                                              ? `–${editSchedEnd}`
                                                              : ''
                                                          }`
                                                        : ''
                                                    }${
                                                      editSchedStage
                                                        ? ` · ${editSchedStage}`
                                                        : ''
                                                    }?`,
                                                    confirmLabel:
                                                      'Confirm Schedule',
                                                    tone: 'blue',
                                                    item,
                                                  })
                                                }
                                                className="min-h-[30px] px-3.5 py-1 rounded-full bg-[#389BFF] hover:bg-[#52AAFF] text-neutral-950 text-[11px] font-bold cursor-pointer"
                                              >
                                                Save Schedule
                                              </button>
                                            </div>
                                          </div>
                                        )}

                                      {lineupAccess === 'edit' &&
                                        (pendingStageConfirm?.targetKey ===
                                        `row:${item.id}` ? (
                                          <div className="rounded-[12px] bg-black/40 border border-white/15 px-3 py-2.5 space-y-2 mt-1">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                              <span className="text-xs font-semibold text-white">
                                                {pendingStageConfirm.title}
                                              </span>
                                            </div>
                                            <p className="text-[11px] text-white/70">
                                              {pendingStageConfirm.description}
                                            </p>
                                            <div className="flex flex-wrap items-center gap-2">
                                              <button
                                                type="button"
                                                disabled={busyAction !== null}
                                                onClick={() =>
                                                  void handleConfirmPendingStageAction()
                                                }
                                                className={`min-h-[30px] px-3.5 py-1 rounded-full text-[11px] font-bold cursor-pointer disabled:opacity-50 ${
                                                  pendingStageConfirm.tone ===
                                                  'red'
                                                    ? 'bg-[#FF453A] hover:bg-[#FF6961] text-white'
                                                    : pendingStageConfirm.tone ===
                                                      'amber'
                                                    ? 'bg-[#FF9F0A] hover:bg-[#FFB340] text-neutral-950'
                                                    : pendingStageConfirm.tone ===
                                                      'blue'
                                                    ? 'bg-[#389BFF] hover:bg-[#52AAFF] text-neutral-950'
                                                    : 'bg-[#30D158] hover:bg-[#34D85D] text-neutral-950'
                                                }`}
                                              >
                                                {busyAction !== null
                                                  ? 'Processing...'
                                                  : pendingStageConfirm.confirmLabel}
                                              </button>
                                              <button
                                                type="button"
                                                disabled={busyAction !== null}
                                                onClick={() =>
                                                  setPendingStageConfirm(null)
                                                }
                                                className="ios-glass-pill min-h-[30px] px-3 py-1 rounded-full text-[11px] font-semibold text-white cursor-pointer disabled:opacity-50"
                                              >
                                                Cancel
                                              </button>
                                            </div>
                                          </div>
                                        ) : (
                                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                            {!isOnStage &&
                                              liveAccess === 'edit' && (
                                                <button
                                                  type="button"
                                                  disabled={busyAction !== null}
                                                  onClick={() =>
                                                    setPendingStageConfirm({
                                                      kind: 'announce',
                                                      targetKey: `row:${item.id}`,
                                                      lineupId: item.id,
                                                      title:
                                                        'Confirm: Announce Performer',
                                                      description:
                                                        'Broadcast this performer live to all Active Judges right now?',
                                                      confirmLabel:
                                                        'Confirm & Announce',
                                                      tone: 'green',
                                                      item,
                                                    })
                                                  }
                                                  className="min-h-[30px] px-3 py-1 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                                >
                                                  <Megaphone className="h-3 w-3" />
                                                  <span>Announce Now</span>
                                                </button>
                                              )}

                                            <button
                                              type="button"
                                              disabled={busyAction !== null}
                                              onClick={() => {
                                                if (isEditingSchedule) {
                                                  setReschedulingItemId(null);
                                                } else {
                                                  setReschedulingItemId(
                                                    item.id
                                                  );
                                                  setEditSchedDate(
                                                    item.scheduledDate ||
                                                      planDate
                                                  );
                                                  setEditSchedStart(
                                                    item.scheduledStartTime ||
                                                      planStartTime
                                                  );
                                                  setEditSchedEnd(
                                                    item.scheduledEndTime ||
                                                      planEndTime
                                                  );
                                                  setEditSchedStage(
                                                    item.stageName ||
                                                      planStageName
                                                  );
                                                }
                                              }}
                                              className="min-h-[30px] px-2.5 py-1 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-[#389BFF] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                            >
                                              <Calendar className="h-3 w-3" />
                                              <span>Date/Time</span>
                                            </button>

                                            <button
                                              type="button"
                                              disabled={busyAction !== null}
                                              aria-label="Move Up"
                                              onClick={() =>
                                                setPendingStageConfirm({
                                                  kind: 'lineup',
                                                  targetKey: `row:${item.id}`,
                                                  payload: {
                                                    action: 'move',
                                                    lineupId: item.id,
                                                    direction: 'up',
                                                  },
                                                  busyKey: `up_${item.id}`,
                                                  successMsg: `Moved ${item.participantName} up in lineup.`,
                                                  title:
                                                    'Confirm: Move Performer Up',
                                                  description:
                                                    'Move this performer 1 spot earlier in the performance order?',
                                                  confirmLabel:
                                                    'Confirm Move Up',
                                                  tone: 'blue',
                                                  item,
                                                })
                                              }
                                              className="min-h-[30px] px-2.5 py-1 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-white text-[11px] inline-flex items-center cursor-pointer disabled:opacity-50"
                                            >
                                              <ArrowUp className="h-3 w-3" />
                                            </button>

                                            <button
                                              type="button"
                                              disabled={busyAction !== null}
                                              aria-label="Move Down"
                                              onClick={() =>
                                                setPendingStageConfirm({
                                                  kind: 'lineup',
                                                  targetKey: `row:${item.id}`,
                                                  payload: {
                                                    action: 'move',
                                                    lineupId: item.id,
                                                    direction: 'down',
                                                  },
                                                  busyKey: `down_${item.id}`,
                                                  successMsg: `Moved ${item.participantName} down in lineup.`,
                                                  title:
                                                    'Confirm: Move Performer Down',
                                                  description:
                                                    'Move this performer 1 spot later in the performance order?',
                                                  confirmLabel:
                                                    'Confirm Move Down',
                                                  tone: 'blue',
                                                  item,
                                                })
                                              }
                                              className="min-h-[30px] px-2.5 py-1 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-white text-[11px] inline-flex items-center cursor-pointer disabled:opacity-50"
                                            >
                                              <ArrowDown className="h-3 w-3" />
                                            </button>

                                            {(item.status === 'queued' ||
                                              isOnStage) &&
                                              stageState.lineup.length > 1 && (
                                                <button
                                                  type="button"
                                                  disabled={busyAction !== null}
                                                  onClick={() =>
                                                    setPendingStageConfirm({
                                                      kind: 'lineup',
                                                      targetKey: `row:${item.id}`,
                                                      payload: {
                                                        action:
                                                          'postpone_to_end',
                                                        lineupId: item.id,
                                                      },
                                                      busyKey: `postpone_${item.id}`,
                                                      successMsg: `${item.participantName} postponed to the end of the order.`,
                                                      title:
                                                        'Confirm: Postpone to End',
                                                      description: `Performer not present right now? Move ${item.participantName} (${item.passCode}) to the very end (#${stageState.lineup.length})?`,
                                                      confirmLabel:
                                                        'Confirm Postpone to End',
                                                      tone: 'amber',
                                                      item,
                                                    })
                                                  }
                                                  className="min-h-[30px] px-2.5 py-1 rounded-full bg-[#FF9F0A]/15 hover:bg-[#FF9F0A]/30 border border-[#FF9F0A]/35 text-[#FFD60A] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                                >
                                                  <CornerDownRight className="h-3 w-3" />
                                                  <span>Postpone to End</span>
                                                </button>
                                              )}

                                            {isAdmin && (
                                              <button
                                                type="button"
                                                disabled={busyAction !== null}
                                                onClick={() => {
                                                  const isCurrentlyOut =
                                                    item.status === 'absent' ||
                                                    item.status === 'skipped' ||
                                                    item.status === 'completed';
                                                  const nextStatus =
                                                    isCurrentlyOut
                                                      ? 'queued'
                                                      : 'absent';
                                                  setPendingStageConfirm({
                                                    kind: 'lineup',
                                                    targetKey: `row:${item.id}`,
                                                    payload: {
                                                      action: 'set_status',
                                                      lineupId: item.id,
                                                      status: nextStatus,
                                                    },
                                                    busyKey: `status_${item.id}`,
                                                    successMsg:
                                                      nextStatus === 'queued'
                                                        ? `Re-queued ${item.participantName}.`
                                                        : `${item.participantName} marked Absent by Admin.`,
                                                    title:
                                                      nextStatus === 'queued'
                                                        ? 'Confirm: Re-queue Performer'
                                                        : 'Confirm: Mark Performer Absent (Admin Only)',
                                                    description:
                                                      nextStatus === 'queued'
                                                        ? 'Put this performer back into the active Queued lineup?'
                                                        : 'Mark this performer as Absent and remove from active queue?',
                                                    confirmLabel:
                                                      nextStatus === 'queued'
                                                        ? 'Confirm Re-queue'
                                                        : 'Confirm Mark Absent',
                                                    tone:
                                                      nextStatus === 'queued'
                                                        ? 'amber'
                                                        : 'red',
                                                    item,
                                                  });
                                                }}
                                                className={`min-h-[30px] px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                                                  item.status === 'absent' ||
                                                  item.status === 'skipped' ||
                                                  item.status === 'completed'
                                                    ? 'bg-white/[0.07] hover:bg-white/[0.14] text-white/80'
                                                    : 'bg-[#FF453A]/15 hover:bg-[#FF453A]/25 border border-[#FF453A]/35 text-[#FF6961]'
                                                }`}
                                              >
                                                <SkipForward className="h-3 w-3" />
                                                <span>
                                                  {item.status === 'absent' ||
                                                  item.status === 'skipped' ||
                                                  item.status === 'completed'
                                                    ? 'Re-queue'
                                                    : 'Mark Absent'}
                                                </span>
                                              </button>
                                            )}

                                            <button
                                              type="button"
                                              disabled={busyAction !== null}
                                              aria-label="Remove from Queue"
                                              onClick={() =>
                                                setPendingStageConfirm({
                                                  kind: 'lineup',
                                                  targetKey: `row:${item.id}`,
                                                  payload: {
                                                    action: 'remove',
                                                    lineupId: item.id,
                                                  },
                                                  busyKey: `rm_${item.id}`,
                                                  successMsg: `Removed ${item.participantName} from lineup.`,
                                                  title:
                                                    'Confirm: Remove from Lineup',
                                                  description:
                                                    'Remove this performer from the Planned Performance Lineup? (You can re-add them from Registered Forms anytime.)',
                                                  confirmLabel:
                                                    'Confirm Remove',
                                                  tone: 'red',
                                                  item,
                                                })
                                              }
                                              className="min-h-[30px] px-2.5 py-1 rounded-full bg-[#FF453A]/15 hover:bg-[#FF453A]/25 text-[#FF6961] text-[11px] inline-flex items-center cursor-pointer disabled:opacity-50 ml-auto"
                                            >
                                              <Trash2 className="h-3 w-3" />
                                            </button>
                                          </div>
                                        ))}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      ),
                    },
                  ]
                : []),
            ],
          } satisfies SettingsCategoryGroup,
        ]
      : []),
    ...(judgesPanelAccess !== 'none' || resultsAccess !== 'none'
      ? [
          {
            id: 'stage_judges_results',
            heading: 'Judges & Results',
            hint: 'Seats, Scoring & Export',
            items: [
              ...(judgesPanelAccess !== 'none'
                ? [
                    {
                      id: 'judges_panel',
                      title: 'Judges Panel Setup & Live Status',
                      subtitle: `${onlinePanelCount} Active · ${Math.max(
                        0,
                        activePanelJudges.length - onlinePanelCount
                      )} Offline · ${
                        stageState.config.maxActiveJudges
                      } Seats (Max ${Math.min(
                        100,
                        stageState.config.maxScorePerJudge
                      )} pts)`,
                      icon: <Gavel className="h-5 w-5" />,
                      iconToneClassName:
                        'bg-[#FF9F0A]/18 border-[#FF9F0A]/35 text-[#FFD60A]',
                      badge: `${onlinePanelCount}/${stageState.config.maxActiveJudges} Active`,
                      badgeToneClassName:
                        onlinePanelCount > 0
                          ? 'bg-[#30D158]/18 border-[#30D158]/35 text-[#30D158]'
                          : 'bg-[#FF9F0A]/18 border-[#FF9F0A]/35 text-[#FFD60A]',
                      content: (
                        <div className="p-4 sm:p-6 space-y-5">
                          {renderStatusBanners(judgesPanelAccess)}
                          {isAdmin ? (
                            <form
                              onSubmit={handleSaveJudgesConfig}
                              className="ios-glass-subcard rounded-[20px] p-5 space-y-5"
                            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Admin Judges Panel Configuration
                  </h3>
                  <p className="text-xs text-white/60 mt-0.5">
                    Select how many Judges stay active at a time and assign which Judge accounts score simultaneously.
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full bg-[#FF9F0A]/15 border border-[#FF9F0A]/35 text-[11px] font-semibold text-[#FFD60A]">
                  Admin Only Control
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-xs font-medium text-white/80">
                    Active Judges at a Time (1 – 15)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={draftMaxJudges}
                    onChange={(e) =>
                      setDraftMaxJudges(
                        Math.max(1, Math.min(15, Number(e.target.value) || 1))
                      )
                    }
                    className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm font-semibold"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-white/80">
                    Max Total Points Per Judge (5 – 100)
                  </span>
                  <input
                    type="number"
                    min={5}
                    max={100}
                    value={draftMaxScore}
                    onChange={(e) =>
                      setDraftMaxScore(
                        Math.max(5, Math.min(100, Number(e.target.value) || 100))
                      )
                    }
                    className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm font-semibold"
                  />
                </label>
              </div>

              {/* Admin Scoring Categories Configuration (Judges only see these read-only names + mark boxes) */}
              <div className="rounded-[18px] bg-white/[0.04] border border-white/12 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#389BFF]">
                      Scoring Categories (Set by Admin)
                    </h4>
                    <p className="text-[11px] text-white/60 mt-0.5">
                      Judges only see these Category Names with mark boxes — total auto-calculates at the top.
                    </p>
                  </div>

                  <div className="flex items-center gap-1 bg-white/[0.06] rounded-full p-1">
                    {[1, 2, 3, 4, 5].map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => handleChangeDraftCategoryCount(cnt)}
                        className={`h-7 w-7 rounded-full text-xs font-bold transition-all cursor-pointer ${
                          draftScoringCategories.length === cnt
                            ? 'bg-[#FFD60A] text-neutral-950'
                            : 'text-white/75 hover:text-white'
                        }`}
                      >
                        {cnt}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  {draftScoringCategories.map((cat, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap sm:flex-nowrap items-center gap-2"
                    >
                      <span className="h-7 w-7 rounded-full bg-white/10 text-xs font-bold text-white/75 flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <input
                        type="text"
                        required
                        value={cat.label}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraftScoringCategories((prev) =>
                            prev.map((row, rIdx) =>
                              rIdx === idx ? { ...row, label: val } : row
                            )
                          );
                        }}
                        placeholder={`Category ${idx + 1} name`}
                        className="ios-input flex-1 min-w-[140px] min-h-[40px] px-3 text-xs font-semibold"
                      />
                      <input
                        type="number"
                        min={1}
                        max={draftMaxScore}
                        step="0.5"
                        value={cat.maxPoints}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraftScoringCategories((prev) =>
                            prev.map((row, rIdx) =>
                              rIdx === idx ? { ...row, maxPoints: val } : row
                            )
                          );
                        }}
                        placeholder="Max (opt)"
                        title="Optional max marks for this category"
                        className="ios-input w-24 min-h-[40px] px-2.5 text-center text-xs font-bold text-[#FFD60A]"
                      />
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                  <span className="text-white/60 tabular-nums">
                    {(() => {
                      const definedSum = draftScoringCategories.reduce(
                        (s, c) => s + (Number(c.maxPoints) > 0 ? Number(c.maxPoints) : 0),
                        0
                      );
                      return definedSum > 0
                        ? `Defined Category Max Sum: ${definedSum} / ${draftMaxScore} pts`
                        : `Auto Sum Total Cap: ${draftMaxScore} pts across ${draftScoringCategories.length} categories`;
                    })()}
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleSplitCategoryMaxEqually}
                      className="text-[#389BFF] font-semibold hover:underline cursor-pointer"
                    >
                      Split {draftMaxScore} Equally
                    </button>
                    {draftScoringCategories.some((c) => c.maxPoints.trim() !== '') && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraftScoringCategories((prev) =>
                            prev.map((c) => ({ ...c, maxPoints: '' }))
                          )
                        }
                        className="text-white/60 hover:text-white cursor-pointer"
                      >
                        Clear Max Caps
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">
                    Assign Judge Accounts ({draftAssignedJudges.length} /{' '}
                    {draftMaxJudges} selected)
                  </span>
                  {draftAssignedJudges.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setDraftAssignedJudges([])}
                      className="text-xs text-[#389BFF] hover:underline cursor-pointer"
                    >
                      Auto-assign First {draftMaxJudges} Judges
                    </button>
                  )}
                </div>

                {allJudgeUsers.length === 0 ? (
                  <div className="p-4 rounded-[16px] bg-white/[0.04] border border-white/10 text-xs text-white/65">
                    No Judge user accounts exist yet. Go to{' '}
                    <strong className="text-white">
                      Settings → Team Usernames &amp; Role Permissions
                    </strong>{' '}
                    and create users with Role Preset{' '}
                    <strong className="text-[#FFD60A]">
                      Judge (Scoring)
                    </strong>
                    .
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {allJudgeUsers.map((ju) => {
                      const uname = ju.username.trim().toLowerCase();
                      const selected = draftAssignedJudges.includes(uname);
                      const lastBeat = stageState.judgeHeartbeats[uname] || 0;
                      const online =
                        lastBeat > 0 && serverNow - lastBeat <= 20000;
                      return (
                        <button
                          key={ju.id}
                          type="button"
                          onClick={() => toggleDraftJudge(uname)}
                          className={`p-3 rounded-[16px] border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                            selected
                              ? 'bg-[#30D158]/15 border-[#30D158]/45'
                              : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.08]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`h-2 w-2 rounded-full shrink-0 ${
                                  online ? 'bg-[#30D158]' : 'bg-[#FF453A]/75'
                                }`}
                              />
                              <span className="text-xs font-semibold text-white truncate">
                                {ju.fullName}
                              </span>
                            </div>
                            <p className="text-[11px] font-mono text-white/55 truncate pl-3.5">
                              @{uname} · {online ? 'Active' : 'Offline'}
                            </p>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                              selected
                                ? 'bg-[#30D158] text-neutral-950'
                                : 'bg-white/[0.08] text-white/60'
                            }`}
                          >
                            {selected ? 'Active Seat' : 'Standby'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Admin Special Subject (#10 / বিশেষ বিষয়) Prize Mode Toggle */}
              <div className="rounded-[18px] bg-white/[0.04] border border-white/12 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#FFD60A]">
                      Special Subject (#10 / বিশেষ বিষয়) Prize Mode
                    </h4>
                    <p className="text-[11px] text-white/60 mt-0.5">
                      Choose whether Special Subjects are judged with scores or awarded prizes directly without scoring.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDraftSpecialSubjectPrizeMode('score_based')}
                    className={`p-3 rounded-[14px] border text-left transition-all cursor-pointer ${
                      draftSpecialSubjectPrizeMode === 'score_based'
                        ? 'bg-[#30D158]/15 border-[#30D158]/45 text-white'
                        : 'bg-white/[0.04] border-white/10 text-white/70 hover:bg-white/[0.08]'
                    }`}
                  >
                    <p className="text-xs font-bold">
                      With Score (Judge Points)
                    </p>
                    <p className="text-[11px] text-white/60 mt-0.5">
                      Judges score Special (#10) performances and winners rank by points.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftSpecialSubjectPrizeMode('without_score')}
                    className={`p-3 rounded-[14px] border text-left transition-all cursor-pointer ${
                      draftSpecialSubjectPrizeMode === 'without_score'
                        ? 'bg-[#FFD60A]/15 border-[#FFD60A]/45 text-white'
                        : 'bg-white/[0.04] border-white/10 text-white/70 hover:bg-white/[0.08]'
                    }`}
                  >
                    <p className="text-xs font-bold">
                      Without Score (Direct / Participation Prize)
                    </p>
                    <p className="text-[11px] text-white/60 mt-0.5">
                      Award Special (#10) performers directly without requiring judge marks.
                    </p>
                  </button>
                </div>
              </div>

              {pendingStageConfirm?.targetKey === 'save_config' ? (
                <div className="rounded-[16px] bg-black/45 border border-[#FF9F0A]/45 p-3.5 space-y-2">
                  <p className="text-xs font-semibold text-[#FFD60A]">
                    {pendingStageConfirm.title}
                  </p>
                  <p className="text-[11px] text-white/75">
                    {pendingStageConfirm.description}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleConfirmPendingStageAction()}
                      className="min-h-[34px] px-4 py-1 rounded-full bg-[#FF9F0A] hover:bg-[#FFB340] text-neutral-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {busyAction !== null
                        ? 'Saving...'
                        : pendingStageConfirm.confirmLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingStageConfirm(null)}
                      className="ios-glass-pill min-h-[34px] px-3.5 py-1 rounded-full text-xs font-semibold text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="min-h-[44px] px-5 py-2.5 rounded-full bg-[#FF9F0A] hover:bg-[#FFB340] text-neutral-950 text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  <span>Save Judges Panel Setup</span>
                </button>
              )}
            </form>
          ) : (
            <div className="ios-glass-subcard rounded-[20px] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white">
                  Active Judges Monitor
                </h3>
                <span className="px-3 py-1 rounded-full bg-white/[0.08] border border-white/15 text-[11px] text-white/75">
                  Configured by Admin ({stageState.config.maxActiveJudges}{' '}
                  Seats · Max {Math.min(100, stageState.config.maxScorePerJudge)}{' '}
                  pts)
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {activePanelJudges.map((j) => (
                  <div
                    key={j.username}
                    className={`p-3.5 rounded-[16px] border flex items-center justify-between gap-2 ${
                      j.isOnline
                        ? 'bg-[#30D158]/10 border-[#30D158]/35'
                        : 'bg-white/[0.03] border-white/10'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        Seat #{j.seatNumber} · {j.fullName}
                      </p>
                      <p className="text-[11px] font-mono text-white/55 truncate">
                        @{j.username}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                        j.isOnline
                          ? 'bg-[#30D158]/20 text-[#30D158]'
                          : 'bg-[#FF453A]/20 text-[#FF6961]'
                      }`}
                    >
                      {j.isOnline ? 'Active' : 'Offline'}
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1 border-t border-white/10">
                <span className="text-[11px] text-white/55 mr-1">
                  Scoring Categories:
                </span>
                {(stageState.config.scoringCategories &&
                stageState.config.scoringCategories.length > 0
                  ? stageState.config.scoringCategories
                  : DEFAULT_STAGE_SCORING_CATEGORIES
                ).map((c, idx) => (
                  <span
                    key={`${c.label}-${idx}`}
                    className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/12 text-[11px] text-white/85"
                  >
                    {c.label}
                    {c.maxPoints ? ` (${c.maxPoints})` : ''}
                  </span>
                ))}
              </div>
            </div>
          )}
            </div>
          ),
        },
                  ]
                : []),
              ...(resultsAccess !== 'none'
                ? [
        {
          id: 'results_scores',
          title: 'Results, Visual Analytics & Prize Giving',
          subtitle: `${analyticsSummary.scoredCount}/${analyticsSummary.activeTotal} scored · ${analyticsSummary.prizesGivenCount}/${analyticsSummary.winnersTotalCount} prizes given${
            stageState.config.eventEnded ? ' · Event Ended' : ''
          }`,
          icon: <BarChart3 className="h-5 w-5" />,
          iconToneClassName: stageState.config.eventEnded
            ? 'bg-rose-500/20 border-rose-400/40 text-rose-200'
            : 'bg-[#30D158]/18 border-[#30D158]/35 text-[#30D158]',
          badge: stageState.config.eventEnded
            ? 'Event Ended'
            : `${analyticsSummary.prizesGivenCount}/${analyticsSummary.winnersTotalCount} Prizes`,
          badgeToneClassName: stageState.config.eventEnded
            ? 'bg-rose-500/20 border-rose-400/40 text-rose-200'
            : 'bg-[#30D158]/18 border-[#30D158]/35 text-[#30D158]',
          content: (
            <div className="p-4 sm:p-6 space-y-5">
              {renderStatusBanners(resultsAccess)}
              {selectedResultEntry ? (
                (() => {
                  const { group, row } = selectedResultEntry;
                  const rowEditingScore =
                    isAdmin &&
                    editingScore &&
                    editingScore.lineupItemId === row.item.id
                      ? editingScore
                      : null;
                  const rowReopeningScore =
                    isAdmin &&
                    reopeningScore &&
                    reopeningScore.lineupItemId === row.item.id
                      ? reopeningScore
                      : null;

                  return (
                    <div className="space-y-4 settings-slide-in">
                      <div className="flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedResultItemId(null);
                            setEditingScore(null);
                            setConfirmEditScoreSave(false);
                            setReopeningScore(null);
                          }}
                          className="ios-glass-pill min-h-[40px] px-4 py-1.5 rounded-full text-xs font-semibold text-[#389BFF] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <ArrowLeft className="h-4 w-4" />
                          <span>Back to Results</span>
                        </button>
                        <span className="font-mono text-xs font-bold text-[#FFD60A] bg-black/35 px-3 py-1 rounded-full border border-white/15 tabular-nums">
                          {row.item.passCode}
                        </span>
                      </div>

                      <div className="ios-glass-subcard rounded-[22px] p-4 sm:p-6 space-y-4">
                        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-4 border-b border-white/10">
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                  row.item.status === 'absent'
                                    ? 'bg-rose-500/20 text-rose-200 border border-rose-400/40'
                                    : row.isSpecialNoScore
                                    ? 'bg-[#FFD60A]/20 text-[#FFD60A] border border-[#FFD60A]/40'
                                    : row.rank === 1
                                    ? 'bg-[#FFD60A]/25 text-[#FFD60A] border border-[#FFD60A]/45'
                                    : row.rank !== null
                                    ? 'bg-[#389BFF]/20 text-[#389BFF] border border-[#389BFF]/35'
                                    : 'bg-white/[0.08] text-white/60'
                                }`}
                              >
                                {row.item.status === 'absent'
                                  ? 'Absent'
                                  : row.isSpecialNoScore
                                  ? 'Special · No-Score Prize'
                                  : row.rank !== null
                                  ? `Rank #${row.rank}`
                                  : 'Pending'}
                              </span>
                              <span className="font-mono text-xs font-bold text-[#FFD60A]">
                                {row.item.passCode}
                              </span>
                              {row.prizeGiven && (
                                <span className="px-2.5 py-0.5 rounded-full bg-[#30D158]/20 border border-[#30D158]/40 text-[11px] font-bold text-[#30D158] inline-flex items-center gap-1">
                                  <Check className="h-3 w-3" />
                                  <span>{row.effectivePrizeTitle} Given</span>
                                </span>
                              )}
                            </div>

                            <h4 className="text-base sm:text-lg font-bold text-white">
                              {row.item.participantName}
                              {row.item.nameBengali && (
                                <span className="text-sm font-medium text-white/75 ml-2">
                                  ({row.item.nameBengali})
                                </span>
                              )}
                            </h4>

                            <p className="text-xs text-[#FFD60A]">
                              {group.subject} · {group.division}{' '}
                              <span className="text-white/55">
                                ({group.section})
                              </span>
                            </p>

                            <p className="text-[11px] text-white/60">
                              Order #{row.item.orderNo} ·{' '}
                              {row.item.studentClass || '—'} ·{' '}
                              {row.item.schoolName || '—'}
                            </p>
                          </div>

                          <div className="flex items-center gap-5 shrink-0 md:text-right bg-black/25 border border-white/10 rounded-[16px] px-4 py-3">
                            <div>
                              <p className="text-[10px] uppercase tracking-wider text-white/50">
                                Total
                              </p>
                              <p className="font-display text-2xl font-bold text-[#30D158]">
                                {row.lockedTotal}
                              </p>
                            </div>
                            <div className="h-8 w-px bg-white/10" />
                            <div>
                              <p className="text-[10px] uppercase tracking-wider text-white/50">
                                Avg ({row.lockedCount})
                              </p>
                              <p className="font-display text-xl font-semibold text-white">
                                {row.lockedAvg}
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Admin Prize Assignment & Handover Card */}
                        {isAdmin && (
                          <div className="rounded-[18px] bg-white/[0.04] border border-[#FFD60A]/25 p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-bold uppercase tracking-wider text-[#FFD60A] inline-flex items-center gap-1.5">
                                <Gift className="h-3.5 w-3.5" />
                                <span>Prize Giving &amp; Handover</span>
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                  row.prizeGiven
                                    ? 'bg-[#30D158]/20 text-[#30D158] border border-[#30D158]/35'
                                    : 'bg-white/[0.07] text-white/70 border border-white/12'
                                }`}
                              >
                                {row.prizeGiven
                                  ? 'Prize Given ✓'
                                  : 'Not Given Yet'}
                              </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <label className="block">
                                <span className="text-[11px] text-white/70">
                                  Prize Title / Position
                                </span>
                                <input
                                  type="text"
                                  value={detailPrizeTitle}
                                  onChange={(e) =>
                                    setDetailPrizeTitle(e.target.value)
                                  }
                                  placeholder="e.g. 1st–5th Prize / Special Honor"
                                  className="ios-input mt-1 w-full min-h-[38px] px-3 text-xs font-semibold"
                                />
                              </label>
                              <label className="block">
                                <span className="text-[11px] text-white/70">
                                  Prize Kit / Ceremony Note (Optional)
                                </span>
                                <input
                                  type="text"
                                  value={detailPrizeNote}
                                  onChange={(e) =>
                                    setDetailPrizeNote(e.target.value)
                                  }
                                  placeholder="e.g. Trophy + Certificate handed over"
                                  className="ios-input mt-1 w-full min-h-[38px] px-3 text-xs"
                                />
                              </label>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() =>
                                  void handleUpdatePrizeAward(
                                    row.item.id,
                                    {
                                      prizeTitle:
                                        detailPrizeTitle.trim() ||
                                        row.suggestedPrizeTitle ||
                                        'Special Prize',
                                      given: !row.prizeGiven,
                                      note: detailPrizeNote.trim() || undefined,
                                    },
                                    !row.prizeGiven
                                      ? `Marked prize given for ${row.item.passCode}.`
                                      : `Updated prize handover to Pending for ${row.item.passCode}.`
                                  )
                                }
                                className={`min-h-[36px] px-4 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                                  row.prizeGiven
                                    ? 'bg-white/[0.1] hover:bg-white/[0.18] text-white'
                                    : 'bg-[#30D158] hover:bg-[#34D85D] text-neutral-950'
                                }`}
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>
                                  {row.prizeGiven
                                    ? 'Mark as Pending'
                                    : 'Save & Mark Prize Given ✓'}
                                </span>
                              </button>

                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() =>
                                  void handleUpdatePrizeAward(
                                    row.item.id,
                                    {
                                      prizeTitle:
                                        detailPrizeTitle.trim() ||
                                        row.suggestedPrizeTitle ||
                                        'Special Prize',
                                      given: row.prizeGiven,
                                      note: detailPrizeNote.trim() || undefined,
                                    },
                                    `Saved prize label for ${row.item.passCode}.`
                                  )
                                }
                                className="ios-glass-pill min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                              >
                                Save Label Only
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-white/60">
                              Judge Scores ({row.scores.length})
                            </p>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => openAdminAddScoreForm(row.item.id)}
                                className="min-h-[30px] px-3 py-1 rounded-full bg-[#389BFF]/20 hover:bg-[#389BFF]/35 border border-[#389BFF]/40 text-[11px] font-bold text-[#8EC8FF] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Plus className="h-3 w-3" />
                                <span>Add / Enter Score (Admin)</span>
                              </button>
                            )}
                          </div>
                          {row.scores.length === 0 ? (
                            <p className="text-xs text-white/55 py-2">
                              {row.isSpecialNoScore
                                ? 'Special (#10) Without-Score mode is active — no judge points required.'
                                : 'No judge scores recorded for this performer yet. Click "Add / Enter Score (Admin)" above to record marks directly.'}
                            </p>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {row.scores.map((sc) => (
                                <div
                                  key={sc.id}
                                  className={`px-3 py-2 rounded-[14px] border text-xs inline-flex flex-wrap items-center gap-2 ${
                                    sc.reopenedByAdmin
                                      ? 'bg-[#FF9F0A]/15 border-[#FF9F0A]/40 text-[#FFD60A]'
                                      : 'bg-white/[0.05] border-white/15 text-white'
                                  }`}
                                >
                                  <span>
                                    <strong>{sc.judgeName}</strong>:{' '}
                                    <span className="font-bold text-[#30D158]">
                                      {sc.score}
                                    </span>
                                    /{sc.maxScore}
                                  </span>

                                  {sc.categoryScores &&
                                    sc.categoryScores.length > 0 && (
                                      <span className="text-[10px] text-white/70">
                                        (
                                        {sc.categoryScores
                                          .map((c) => `${c.label}: ${c.score}`)
                                          .join(' · ')}
                                        )
                                      </span>
                                    )}

                                  {sc.reopenedByAdmin && (
                                    <span className="text-[10px] font-semibold text-[#FFD60A]">
                                      (Retake Open)
                                    </span>
                                  )}

                                  {sc.adminEditedBy && (
                                    <span className="text-[10px] text-[#389BFF]">
                                      (Edited)
                                    </span>
                                  )}

                                  {isAdmin && (
                                    <span className="inline-flex items-center gap-1 pl-1 border-l border-white/15">
                                      <button
                                        type="button"
                                        onClick={() => openAdminEditScoreForm(sc)}
                                        className="px-2 py-0.5 rounded-full bg-white/[0.08] hover:bg-white/[0.18] text-[10px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Edit3 className="h-2.5 w-2.5" />
                                        <span>Edit</span>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingScore(null);
                                          setAddingScoreLineupId(null);
                                          setConfirmEditScoreSave(false);
                                          setReopeningScore(sc);
                                          setReopenMakeActive(true);
                                        }}
                                        className="px-2 py-0.5 rounded-full bg-[#FF9F0A]/20 hover:bg-[#FF9F0A]/35 text-[10px] font-semibold text-[#FFD60A] inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <RotateCcw className="h-2.5 w-2.5" />
                                        <span>Retake</span>
                                      </button>
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Compact Inline Admin Add / Enter New Score Form */}
                        {isAdmin && addingScoreLineupId === row.item.id && (
                          <form
                            onSubmit={(e) =>
                              void handleSaveNewAdminScore(e, row.item.id)
                            }
                            className="rounded-[16px] bg-black/40 border border-[#30D158]/40 p-3.5 space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-white">
                                Add / Enter Score directly ·{' '}
                                <span className="text-[#30D158]">
                                  {row.item.passCode}
                                </span>
                              </p>
                              <button
                                type="button"
                                onClick={() => setAddingScoreLineupId(null)}
                                className="text-white/60 hover:text-white cursor-pointer"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <label className="block">
                                <span className="text-[11px] text-white/75">
                                  Judge Seat / Entry Source
                                </span>
                                <select
                                  value={addScoreJudgeUsername}
                                  onChange={(e) =>
                                    setAddScoreJudgeUsername(e.target.value)
                                  }
                                  className="ios-input mt-1 w-full min-h-[38px] px-3 text-xs bg-[#161a24]"
                                >
                                  {activePanelJudges.map((j) => (
                                    <option key={j.username} value={j.username}>
                                      Judge #{j.seatNumber}: {j.fullName} (@
                                      {j.username})
                                    </option>
                                  ))}
                                  {allJudgeUsers
                                    .filter(
                                      (u) =>
                                        !activePanelJudges.some(
                                          (ap) =>
                                            ap.username ===
                                            u.username.trim().toLowerCase()
                                        )
                                    )
                                    .map((u) => (
                                      <option
                                        key={u.id}
                                        value={u.username.trim().toLowerCase()}
                                      >
                                        {u.fullName} (@{u.username})
                                      </option>
                                    ))}
                                  <option value="admin_desk">
                                    Admin Desk (Direct Entry)
                                  </option>
                                </select>
                              </label>

                              <div className="flex items-end">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setUseCategoryAdd((prev) => !prev)
                                  }
                                  className="ios-glass-pill min-h-[38px] px-3 py-1 rounded-full text-[11px] font-semibold text-[#8EC8FF] cursor-pointer"
                                >
                                  {useCategoryAdd
                                    ? 'Switch to Direct Total Score'
                                    : 'Enter Category-Wise Breakdown'}
                                </button>
                              </div>
                            </div>

                            {useCategoryAdd && addCategoryInputs.length > 0 ? (
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                {addCategoryInputs.map((cat, idx) => (
                                  <label key={cat.label} className="block">
                                    <span className="text-[11px] text-white/75">
                                      {cat.label}{' '}
                                      {cat.maxPoints ? `(0–${cat.maxPoints})` : ''}
                                    </span>
                                    <input
                                      type="number"
                                      step="0.5"
                                      min={0}
                                      max={
                                        cat.maxPoints ||
                                        Math.min(
                                          100,
                                          stageState.config.maxScorePerJudge || 100
                                        )
                                      }
                                      required
                                      value={cat.score}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setAddCategoryInputs((prev) => {
                                          const next = prev.map((r, i) =>
                                            i === idx ? { ...r, score: val } : r
                                          );
                                          const total = next.reduce(
                                            (s, r) => s + (Number(r.score) || 0),
                                            0
                                          );
                                          setAddScoreValue(
                                            String(Math.round(total * 100) / 100)
                                          );
                                          return next;
                                        });
                                      }}
                                      className="ios-input mt-1 w-full min-h-[36px] px-3 text-xs font-bold"
                                    />
                                  </label>
                                ))}
                              </div>
                            ) : (
                              <label className="block">
                                <span className="text-[11px] text-white/75">
                                  Total Points (0 –{' '}
                                  {Math.min(
                                    100,
                                    stageState.config.maxScorePerJudge || 100
                                  )}
                                  )
                                </span>
                                <input
                                  type="number"
                                  step="0.5"
                                  min={0}
                                  max={Math.min(
                                    100,
                                    stageState.config.maxScorePerJudge || 100
                                  )}
                                  required
                                  value={addScoreValue}
                                  onChange={(e) => setAddScoreValue(e.target.value)}
                                  className="ios-input mt-1 w-full min-h-[38px] px-3 text-sm font-bold"
                                />
                              </label>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                              <label className="block">
                                <span className="text-[11px] text-white/75">
                                  Admin Note (Optional)
                                </span>
                                <input
                                  type="text"
                                  value={addScoreNote}
                                  onChange={(e) => setAddScoreNote(e.target.value)}
                                  placeholder="e.g. Manual entry from score sheet"
                                  className="ios-input mt-1 w-full min-h-[38px] px-3 text-xs"
                                />
                              </label>

                              <div className="flex flex-wrap justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setAddingScoreLineupId(null)}
                                  className="ios-glass-pill min-h-[36px] px-3.5 py-1 rounded-full text-xs font-semibold text-white cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="submit"
                                  disabled={busyAction !== null}
                                  className="min-h-[36px] px-4 py-1 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                                >
                                  Save Score ({addScoreValue || 0})
                                </button>
                              </div>
                            </div>
                          </form>
                        )}

                        {/* Compact Inline Admin Edit Score Form */}
                        {rowEditingScore && (
                          <form
                            onSubmit={(e) => void handleSaveEditedScore(e)}
                            className="rounded-[16px] bg-black/40 border border-[#389BFF]/40 p-3.5 space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-white">
                                Edit Score ·{' '}
                                <span className="text-[#389BFF]">
                                  {rowEditingScore.judgeName}
                                </span>{' '}
                                ({rowEditingScore.passCode})
                              </p>
                              <div className="flex items-center gap-2">
                                {editCategoryInputs.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setUseCategoryEdit((prev) => !prev);
                                      setConfirmEditScoreSave(false);
                                    }}
                                    className="px-2.5 py-1 rounded-full bg-white/[0.08] text-[10px] font-semibold text-[#8EC8FF] cursor-pointer"
                                  >
                                    {useCategoryEdit
                                      ? 'Edit Direct Total'
                                      : 'Edit Category Marks'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingScore(null);
                                    setConfirmEditScoreSave(false);
                                  }}
                                  className="text-white/60 hover:text-white cursor-pointer"
                                >
                                  <X className="h-4 w-4" />
                                </button>
                              </div>
                            </div>

                            {useCategoryEdit && editCategoryInputs.length > 0 && (
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                {editCategoryInputs.map((cat, idx) => (
                                  <label key={cat.label} className="block">
                                    <span className="text-[11px] text-white/75">
                                      {cat.label}{' '}
                                      {cat.maxPoints ? `(0–${cat.maxPoints})` : ''}
                                    </span>
                                    <input
                                      type="number"
                                      step="0.5"
                                      min={0}
                                      max={
                                        cat.maxPoints ||
                                        Math.min(100, rowEditingScore.maxScore)
                                      }
                                      required
                                      value={cat.score}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setConfirmEditScoreSave(false);
                                        setEditCategoryInputs((prev) => {
                                          const next = prev.map((r, i) =>
                                            i === idx ? { ...r, score: val } : r
                                          );
                                          const sum = next.reduce(
                                            (s, r) => s + (Number(r.score) || 0),
                                            0
                                          );
                                          setEditScoreValue(
                                            String(Math.round(sum * 100) / 100)
                                          );
                                          return next;
                                        });
                                      }}
                                      className="ios-input mt-1 w-full min-h-[36px] px-3 text-xs font-bold"
                                    />
                                  </label>
                                ))}
                              </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <label className="block">
                                <span className="text-[11px] text-white/75">
                                  Corrected Points (0 –{' '}
                                  {Math.min(100, rowEditingScore.maxScore)})
                                </span>
                                <input
                                  type="number"
                                  step="0.5"
                                  min={0}
                                  max={Math.min(100, rowEditingScore.maxScore)}
                                  required
                                  readOnly={
                                    useCategoryEdit &&
                                    editCategoryInputs.length > 0
                                  }
                                  autoFocus
                                  value={editScoreValue}
                                  onChange={(e) => {
                                    setEditScoreValue(e.target.value);
                                    setConfirmEditScoreSave(false);
                                  }}
                                  className="ios-input mt-1 w-full min-h-[38px] px-3 text-sm font-bold"
                                />
                              </label>

                              <label className="block">
                                <span className="text-[11px] text-white/75">
                                  Correction Note (Optional)
                                </span>
                                <input
                                  type="text"
                                  value={editScoreNote}
                                  onChange={(e) => {
                                    setEditScoreNote(e.target.value);
                                    setConfirmEditScoreSave(false);
                                  }}
                                  placeholder="e.g. Judge typo fixed"
                                  className="ios-input mt-1 w-full min-h-[38px] px-3 text-xs"
                                />
                              </label>
                            </div>

                            {confirmEditScoreSave ? (
                              <div className="rounded-[12px] bg-[#30D158]/10 border border-[#30D158]/35 p-2.5 flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-white">
                                  Confirm: Save {editScoreValue} points for{' '}
                                  {rowEditingScore.judgeName}?
                                </span>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmEditScoreSave(false)
                                    }
                                    className="ios-glass-pill min-h-[32px] px-3 py-1 rounded-full text-xs font-semibold text-white cursor-pointer"
                                  >
                                    Back
                                  </button>
                                  <button
                                    type="submit"
                                    disabled={busyAction !== null}
                                    className="min-h-[32px] px-4 py-1 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                                  >
                                    Confirm &amp; Save Score
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-wrap justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingScore(null);
                                    setConfirmEditScoreSave(false);
                                  }}
                                  className="ios-glass-pill min-h-[34px] px-3.5 py-1 rounded-full text-xs font-semibold text-white cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="submit"
                                  disabled={busyAction !== null}
                                  className="min-h-[34px] px-4 py-1 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                                >
                                  Save Corrected Score
                                </button>
                              </div>
                            )}
                          </form>
                        )}

                        {/* Compact Inline Admin Retake Confirmation */}
                        {rowReopeningScore && (
                          <div className="rounded-[16px] bg-black/40 border border-[#FF9F0A]/40 p-3.5 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
                                <Sparkles className="h-3.5 w-3.5 text-[#FFD60A]" />
                                <span>
                                  Allow Retake for {rowReopeningScore.judgeName} (
                                  {rowReopeningScore.score}/
                                  {rowReopeningScore.maxScore})
                                </span>
                              </p>
                              <button
                                type="button"
                                onClick={() => setReopeningScore(null)}
                                className="text-white/60 hover:text-white cursor-pointer"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>

                            <label className="flex items-center gap-2 text-xs text-white/85 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={reopenMakeActive}
                                onChange={(e) =>
                                  setReopenMakeActive(e.target.checked)
                                }
                                className="h-4 w-4 accent-[#FF9F0A]"
                              />
                              <span>
                                Also put contestant back On Stage now so Judge
                                sees it immediately
                              </span>
                            </label>

                            <div className="flex flex-wrap justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setReopeningScore(null)}
                                className="ios-glass-pill min-h-[34px] px-3.5 py-1 rounded-full text-xs font-semibold text-white cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => void handleConfirmReopenScore()}
                                className="min-h-[34px] px-4 py-1 rounded-full bg-[#FF9F0A] hover:bg-[#FFB340] text-neutral-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                              >
                                Unlock for Retake
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()
              ) : (
                <>
                  {/* 1. Top Control Strip: Event Status, End Event & Excel Export */}
                  <div className="ios-glass-subcard rounded-[20px] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border inline-flex items-center gap-1.5 ${
                            stageState.config.eventEnded
                              ? 'bg-rose-500/20 border-rose-400/45 text-rose-200'
                              : 'bg-[#30D158]/18 border-[#30D158]/40 text-[#30D158]'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              stageState.config.eventEnded
                                ? 'bg-rose-400'
                                : 'bg-[#30D158] animate-pulse'
                            }`}
                          />
                          <span>
                            {stageState.config.eventEnded
                              ? 'Event Ended'
                              : 'Event Live'}
                          </span>
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/12 text-[11px] text-[#FFD60A] font-semibold">
                          Special (#10):{' '}
                          {stageState.config.specialSubjectPrizeMode ===
                          'without_score'
                            ? 'Without Score (Direct Prize)'
                            : 'Score Based'}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-[#389BFF]/15 border border-[#389BFF]/35 text-[11px] text-[#70B5FF] font-semibold">
                          Prize Pool: Top {analyticsSummary.prizeTopCount} (Top 5 Tracked)
                        </span>
                      </div>
                      <p className="text-xs text-white/60">
                        Visual Results Board · Configure how prizes are ranked, distribute Special/Regular awards &amp; close the event when ceremony finishes.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {allowExcelExport && (
                        <button
                          type="button"
                          onClick={() =>
                            exportStageResultsWorkbook(event, stageState)
                          }
                          className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Export Results &amp; Prizes Excel</span>
                        </button>
                      )}

                      {isAdmin &&
                        !confirmEndEvent &&
                        (stageState.config.eventEnded ? (
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => void handleToggleEventEnded(false)}
                            className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#389BFF]/20 hover:bg-[#389BFF]/35 border border-[#389BFF]/45 text-[#70B5FF] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Reopen Event</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => setConfirmEndEvent(true)}
                            className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#FF453A]/20 hover:bg-[#FF453A]/35 border border-[#FF453A]/45 text-[#FF6961] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Power className="h-3.5 w-3.5" />
                            <span>End Event</span>
                          </button>
                        ))}
                    </div>
                  </div>

                  {/* Inline Confirm End Event */}
                  {isAdmin && confirmEndEvent && !stageState.config.eventEnded && (
                    <div className="rounded-[18px] bg-rose-950/60 border border-rose-400/45 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <p className="text-xs font-bold text-rose-200">
                          Confirm End Event?
                        </p>
                        <p className="text-[11px] text-white/75">
                          This closes live stage announcements &amp; judge scoring immediately. Results, Prize Giving &amp; Excel Export remain available (and Admin can reopen anytime).
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmEndEvent(false)}
                          className="ios-glass-pill min-h-[34px] px-3.5 py-1 rounded-full text-xs font-semibold text-white cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleToggleEventEnded(true)}
                          className="min-h-[34px] px-4 py-1 rounded-full bg-[#FF453A] hover:bg-[#FF5E54] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          Confirm &amp; End Event
                        </button>
                      </div>
                    </div>
                  )}

                  {/* 2. Visual Analytics Board (KPIs + Stacked Progress + Ceremony Donut) */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="ios-glass-subcard rounded-[18px] p-3.5 space-y-1">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
                        Stage Scored
                      </p>
                      <p className="font-display text-xl sm:text-2xl font-bold text-[#30D158] tabular-nums">
                        {analyticsSummary.scoredCount}
                        <span className="text-xs font-normal text-white/55">
                          {' '}
                          / {analyticsSummary.activeTotal}
                        </span>
                      </p>
                      <p className="text-[11px] text-white/60 tabular-nums">
                        {analyticsSummary.completionPct}% complete ·{' '}
                        {analyticsSummary.absentCount} absent
                      </p>
                    </div>

                    <div className="ios-glass-subcard rounded-[18px] p-3.5 space-y-1">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
                        Prizes Given
                      </p>
                      <p className="font-display text-xl sm:text-2xl font-bold text-[#FFD60A] tabular-nums">
                        {analyticsSummary.prizesGivenCount}
                        <span className="text-xs font-normal text-white/55">
                          {' '}
                          / {analyticsSummary.winnersTotalCount}
                        </span>
                      </p>
                      <p className="text-[11px] text-white/60 tabular-nums">
                        {analyticsSummary.prizesPendingCount} pending ceremony
                      </p>
                    </div>

                    <div className="ios-glass-subcard rounded-[18px] p-3.5 space-y-1">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
                        Score Avg · Peak
                      </p>
                      <p className="font-display text-xl sm:text-2xl font-bold text-[#389BFF] tabular-nums">
                        {analyticsSummary.overallAvg}
                      </p>
                      <p className="text-[11px] text-white/60 tabular-nums">
                        Highest: {analyticsSummary.highestScore} ·{' '}
                        {analyticsSummary.totalLockedJudgeEntries} entries
                      </p>
                    </div>

                    <div className="ios-glass-subcard rounded-[18px] p-3.5 space-y-1">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
                        Winners Pool (Top {analyticsSummary.prizeTopCount})
                      </p>
                      <p className="font-display text-xl sm:text-2xl font-bold text-white tabular-nums">
                        {analyticsSummary.winnersTotalCount}
                      </p>
                      <p className="text-[11px] text-white/65 tabular-nums">
                        1st:{analyticsSummary.firstPrizeCount} · 2nd:
                        {analyticsSummary.secondPrizeCount} · 3rd:
                        {analyticsSummary.thirdPrizeCount} · 4th:
                        {analyticsSummary.fourthPrizeCount} · 5th:
                        {analyticsSummary.fifthPrizeCount}
                        {analyticsSummary.specialOrOtherPrizeCount > 0
                          ? ` · Sp:${analyticsSummary.specialOrOtherPrizeCount}`
                          : ''}
                      </p>
                    </div>
                  </div>

                  {/* Visual Charts Row */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* Left: Subject & Division Visual Progress Bars */}
                    <div className="ios-glass-subcard rounded-[20px] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-[#389BFF]">
                          Subject &amp; Division Progress
                        </h4>
                        <div className="flex items-center gap-2.5 text-[10px] text-white/65">
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2 w-2 rounded-full bg-[#30D158]" />
                            Scored / Ready
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2 w-2 rounded-full bg-[#389BFF]" />
                            Queued
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2 w-2 rounded-full bg-[#FF453A]" />
                            Absent
                          </span>
                        </div>
                      </div>

                      {analyticsSummary.groupProgressBars.length === 0 ? (
                        <p className="text-xs text-white/50 py-4 text-center">
                          No stage performances planned yet.
                        </p>
                      ) : (
                        <div className="space-y-2.5 max-h-[240px] overflow-y-auto pr-1">
                          {analyticsSummary.groupProgressBars.map((bar) => {
                            const safeMax = Math.max(1, bar.total);
                            const pctScored = (bar.scored / safeMax) * 100;
                            const pctQueued = (bar.queued / safeMax) * 100;
                            const pctAbsent = (bar.absent / safeMax) * 100;
                            return (
                              <button
                                key={`${bar.subject}|||${bar.division}`}
                                type="button"
                                onClick={() => {
                                  setResultsSubjectFilter(bar.subject);
                                  setResultsDivisionFilter(bar.division);
                                }}
                                className="w-full text-left space-y-1 rounded-[12px] p-2 hover:bg-white/[0.05] transition-colors cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                  <span className="font-semibold text-white truncate">
                                    {bar.subject}{' '}
                                    <span className="text-[#FFD60A]">
                                      · {bar.division}
                                    </span>
                                    {bar.isSpecialNoScore && (
                                      <span className="ml-1.5 text-[10px] text-[#389BFF]">
                                        (No-Score)
                                      </span>
                                    )}
                                  </span>
                                  <span className="font-mono text-white/70 shrink-0 tabular-nums">
                                    {bar.scored}/{bar.total}
                                  </span>
                                </div>
                                <svg
                                  viewBox="0 0 100 8"
                                  preserveAspectRatio="none"
                                  className="w-full h-2 rounded-full bg-white/[0.08] overflow-hidden block"
                                  aria-hidden="true"
                                >
                                  <rect
                                    x={0}
                                    y={0}
                                    width={pctScored}
                                    height={8}
                                    fill="#30D158"
                                  />
                                  <rect
                                    x={pctScored}
                                    y={0}
                                    width={pctQueued}
                                    height={8}
                                    fill="#389BFF"
                                  />
                                  <rect
                                    x={pctScored + pctQueued}
                                    y={0}
                                    width={pctAbsent}
                                    height={8}
                                    fill="#FF453A"
                                  />
                                </svg>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Right: Prize Ceremony Donut & Podium Summary */}
                    <div className="ios-glass-subcard rounded-[20px] p-4 space-y-3">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-[#FFD60A]">
                        Prize Ceremony Status
                      </h4>
                      <div className="flex flex-col sm:flex-row items-center gap-4">
                        {(() => {
                          const totalW = Math.max(
                            0,
                            analyticsSummary.winnersTotalCount
                          );
                          const givenW = analyticsSummary.prizesGivenCount;
                          const pendingW = analyticsSummary.prizesPendingCount;
                          const radius = 40;
                          const circ = 2 * Math.PI * radius;
                          const givenDash =
                            totalW > 0 ? (givenW / totalW) * circ : 0;
                          const pendingDash =
                            totalW > 0 ? (pendingW / totalW) * circ : 0;

                          return (
                            <svg
                              viewBox="0 0 110 110"
                              className="w-28 h-28 shrink-0"
                              role="img"
                              aria-label={`${analyticsSummary.prizeProgressPct}% prizes given`}
                            >
                              <circle
                                cx={55}
                                cy={55}
                                r={radius}
                                fill="none"
                                stroke="rgba(255,255,255,0.08)"
                                strokeWidth={13}
                              />
                              {givenDash > 0 && (
                                <circle
                                  cx={55}
                                  cy={55}
                                  r={radius}
                                  fill="none"
                                  stroke="#30D158"
                                  strokeWidth={13}
                                  strokeDasharray={`${givenDash} ${circ}`}
                                  strokeDashoffset={0}
                                  transform="rotate(-90 55 55)"
                                />
                              )}
                              {pendingDash > 0 && (
                                <circle
                                  cx={55}
                                  cy={55}
                                  r={radius}
                                  fill="none"
                                  stroke="#FFD60A"
                                  strokeWidth={13}
                                  strokeDasharray={`${pendingDash} ${circ}`}
                                  strokeDashoffset={-givenDash}
                                  transform="rotate(-90 55 55)"
                                />
                              )}
                              <text
                                x={55}
                                y={52}
                                textAnchor="middle"
                                fill="#FFFFFF"
                                fontSize="16"
                                fontWeight="800"
                              >
                                {analyticsSummary.prizeProgressPct}%
                              </text>
                              <text
                                x={55}
                                y={67}
                                textAnchor="middle"
                                fill="rgba(255,255,255,0.62)"
                                fontSize="8"
                                fontWeight="600"
                              >
                                GIVEN
                              </text>
                            </svg>
                          );
                        })()}

                        <div className="flex-1 w-full grid grid-cols-2 gap-2 text-xs">
                          <div className="rounded-[12px] bg-[#30D158]/10 border border-[#30D158]/30 px-3 py-2">
                            <p className="text-[10px] text-white/65">
                              Prizes Given
                            </p>
                            <p className="font-display text-lg font-bold text-[#30D158]">
                              {analyticsSummary.prizesGivenCount}
                            </p>
                          </div>
                          <div className="rounded-[12px] bg-[#FFD60A]/10 border border-[#FFD60A]/30 px-3 py-2">
                            <p className="text-[10px] text-white/65">
                              Pending Handover
                            </p>
                            <p className="font-display text-lg font-bold text-[#FFD60A]">
                              {analyticsSummary.prizesPendingCount}
                            </p>
                          </div>
                          <div className="rounded-[12px] bg-white/[0.05] border border-white/10 px-3 py-2">
                            <p className="text-[10px] text-white/65">
                              1st / 2nd / 3rd
                            </p>
                            <p className="font-mono text-xs font-bold text-white mt-0.5">
                              {analyticsSummary.firstPrizeCount} /{' '}
                              {analyticsSummary.secondPrizeCount} /{' '}
                              {analyticsSummary.thirdPrizeCount}
                            </p>
                          </div>
                          <div className="rounded-[12px] bg-white/[0.05] border border-white/10 px-3 py-2">
                            <p className="text-[10px] text-white/65">
                              4th / 5th · Special
                            </p>
                            <p className="font-mono text-xs font-bold text-[#389BFF] mt-0.5">
                              {analyticsSummary.fourthPrizeCount} /{' '}
                              {analyticsSummary.fifthPrizeCount} · Sp:{' '}
                              {analyticsSummary.specialOrOtherPrizeCount}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 3. Prize Giving Setup & Ceremony Distribution Board */}
                  <div className="ios-glass-subcard rounded-[20px] p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
                      <div>
                        <h4 className="text-sm font-bold text-white inline-flex items-center gap-2">
                          <Trophy className="h-4 w-4 text-[#FFD60A]" />
                          <span>Prize Giving Rules &amp; Ceremony Control</span>
                        </h4>
                        <p className="text-[11px] text-white/60 mt-0.5">
                          Set how winners are decided (Total vs Avg, Tie rule, Top N, and Special Subject With/Without Score) and mark prizes handed over.
                        </p>
                      </div>
                    </div>

                    {isAdmin && (
                      <div className="rounded-[16px] bg-black/30 border border-white/10 p-3.5 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          <label className="block">
                            <span className="text-[11px] text-white/65">
                              Rank Basis (Kis Hisab Se)
                            </span>
                            <select
                              value={draftPrizeRankingBasis}
                              onChange={(e) =>
                                setDraftPrizeRankingBasis(
                                  e.target.value as PrizeRankingBasis
                                )
                              }
                              className="ios-input mt-1 w-full min-h-[38px] px-3 text-xs bg-[#161a24]"
                            >
                              <option value="total_score">
                                Total Judge Points (Sum)
                              </option>
                              <option value="avg_score">
                                Average Judge Score
                              </option>
                            </select>
                          </label>

                          <label className="block">
                            <span className="text-[11px] text-white/65">
                              Tie-Break Rule
                            </span>
                            <select
                              value={draftPrizeTieRule}
                              onChange={(e) =>
                                setDraftPrizeTieRule(
                                  e.target.value as PrizeTieRule
                                )
                              }
                              className="ios-input mt-1 w-full min-h-[38px] px-3 text-xs bg-[#161a24]"
                            >
                              <option value="order_tiebreak">
                                Earlier Stage Order Wins Tie
                              </option>
                              <option value="shared_rank">
                                Shared Rank (Joint Prize)
                              </option>
                            </select>
                          </label>

                          <label className="block">
                            <span className="text-[11px] text-white/65">
                              Winners Per Group
                            </span>
                            <select
                              value={draftPrizeTopCount}
                              onChange={(e) =>
                                setDraftPrizeTopCount(Number(e.target.value) || 3)
                              }
                              className="ios-input mt-1 w-full min-h-[38px] px-3 text-xs bg-[#161a24]"
                            >
                              <option value={1}>Top 1 (1st Only)</option>
                              <option value={2}>Top 2 (1st &amp; 2nd)</option>
                              <option value={3}>Top 3 (1st, 2nd &amp; 3rd)</option>
                              <option value={4}>Top 4 (1st to 4th)</option>
                              <option value={5}>
                                Top 5 (1st to 5th · Full Top 5)
                              </option>
                            </select>
                          </label>

                          <label className="block">
                            <span className="text-[11px] text-[#FFD60A] font-semibold">
                              Special Subject (#10) Prize
                            </span>
                            <select
                              value={draftSpecialSubjectPrizeMode}
                              onChange={(e) =>
                                setDraftSpecialSubjectPrizeMode(
                                  e.target.value as SpecialSubjectPrizeMode
                                )
                              }
                              className="ios-input mt-1 w-full min-h-[38px] px-3 text-xs bg-[#161a24]"
                            >
                              <option value="score_based">
                                Score Based (Rank by Judges)
                              </option>
                              <option value="without_score">
                                Without Score (Direct Prize)
                              </option>
                            </select>
                          </label>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5">
                          <label className="block flex-1">
                            <span className="text-[11px] text-white/65">
                              Prize Kit / Ceremony Instruction (Optional)
                            </span>
                            <input
                              type="text"
                              value={draftPrizeCustomNote}
                              onChange={(e) =>
                                setDraftPrizeCustomNote(e.target.value)
                              }
                              placeholder="e.g. Trophy + Medal + Certificate on Main Stage"
                              className="ios-input mt-1 w-full min-h-[38px] px-3 text-xs"
                            />
                          </label>
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {analyticsSummary.prizeTopCount !== 5 && (
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => {
                                  setDraftPrizeTopCount(5);
                                  void handleSavePrizeRules({ prizeTopCount: 5 });
                                }}
                                className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-[#389BFF]/20 hover:bg-[#389BFF]/35 border border-[#389BFF]/45 text-[#70B5FF] text-xs font-bold cursor-pointer disabled:opacity-50"
                              >
                                Activate Top 5 Prizes
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleSavePrizeRules()}
                              className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#FF9F0A] hover:bg-[#FFB340] text-neutral-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <Save className="h-3.5 w-3.5" />
                              <span>Save Prize Rules</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Ceremony Winners Checklist */}
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">
                          Prize Ceremony Call List ({analyticsSummary.winnersTotalCount})
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(
                            [
                              { id: 'all', label: 'All Winners' },
                              {
                                id: 'pending',
                                label: `Pending (${analyticsSummary.prizesPendingCount})`,
                              },
                              {
                                id: 'given',
                                label: `Given (${analyticsSummary.prizesGivenCount})`,
                              },
                              {
                                id: 'top5',
                                label: 'Top 5 (1st–5th)',
                              },
                              { id: 'special', label: 'Special (#10)' },
                            ] as const
                          ).map((pill) => (
                            <button
                              key={pill.id}
                              type="button"
                              onClick={() => setCeremonyFilter(pill.id)}
                              className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                                ceremonyFilter === pill.id
                                  ? 'bg-[#FFD60A] text-neutral-950'
                                  : 'bg-white/[0.06] text-white/75 hover:text-white'
                              }`}
                            >
                              {pill.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {(() => {
                        const basePool =
                          ceremonyFilter === 'top5'
                            ? analyticsSummary.top5WinnersPool
                            : analyticsSummary.eligibleWinners;
                        const filteredCeremony = basePool.filter(
                          ({ group, row }) => {
                            if (
                              resultsSubjectFilter !== 'all' &&
                              group.subject !== resultsSubjectFilter
                            ) {
                              return false;
                            }
                            if (
                              resultsDivisionFilter !== 'all' &&
                              group.division !== resultsDivisionFilter
                            ) {
                              return false;
                            }
                            if (ceremonyFilter === 'pending')
                              return !row.prizeGiven;
                            if (ceremonyFilter === 'given')
                              return row.prizeGiven;
                            if (ceremonyFilter === 'top5') {
                              return row.isTop5Rank;
                            }
                            if (ceremonyFilter === 'special') {
                              return group.section === 'Special (#10)';
                            }
                            return true;
                          }
                        );

                        if (filteredCeremony.length === 0) {
                          return (
                            <p className="text-xs text-white/55 py-4 text-center">
                              No winners match this ceremony filter yet. Once judges lock scores (or Special #10 is set to Without Score), winners appear here automatically.
                            </p>
                          );
                        }

                        return (
                          <div className="divide-y divide-white/[0.08] rounded-[16px] border border-white/10 overflow-hidden bg-black/20 max-h-[320px] overflow-y-auto">
                            {filteredCeremony.map(({ group, row }) => (
                              <div
                                key={row.item.id}
                                className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
                              >
                                <div className="min-w-0 flex items-center gap-2.5">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                                      row.isSpecialNoScore
                                        ? 'bg-[#389BFF]/20 text-[#70B5FF] border border-[#389BFF]/40'
                                        : row.rank === 1
                                        ? 'bg-[#FFD60A]/25 text-[#FFD60A] border border-[#FFD60A]/45'
                                        : 'bg-white/[0.08] text-white/85 border border-white/15'
                                    }`}
                                  >
                                    {row.effectivePrizeTitle}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedResultItemId(row.item.id)}
                                    className="font-mono text-xs font-bold text-[#FFD60A] hover:underline cursor-pointer shrink-0"
                                  >
                                    {row.item.passCode}
                                  </button>
                                  <div className="min-w-0">
                                    <p className="text-xs font-semibold text-white truncate">
                                      {row.item.participantName}
                                    </p>
                                    <p className="text-[10px] text-white/55 truncate">
                                      {group.subject} · {group.division} ·{' '}
                                      {row.isSpecialNoScore
                                        ? 'Direct Award'
                                        : `Total ${row.lockedTotal} (Avg ${row.lockedAvg})`}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  {!row.isEligibleWinner && row.isTop5Rank && (
                                    <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/12 text-[10px] text-white/60">
                                      Top 5 (4th/5th)
                                    </span>
                                  )}
                                  {isAdmin && (
                                    <button
                                      type="button"
                                      disabled={busyAction !== null}
                                      onClick={() =>
                                        void handleUpdatePrizeAward(
                                          row.item.id,
                                          {
                                            prizeTitle: row.effectivePrizeTitle,
                                            given: !row.prizeGiven,
                                          },
                                          !row.prizeGiven
                                            ? `Prize marked Given for ${row.item.passCode}.`
                                            : `Prize marked Pending for ${row.item.passCode}.`
                                        )
                                      }
                                      className={`min-h-[30px] px-3 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50 ${
                                        row.prizeGiven
                                          ? 'bg-[#30D158]/20 border border-[#30D158]/40 text-[#30D158]'
                                          : 'bg-[#FFD60A] hover:bg-[#FFE042] text-neutral-950'
                                      }`}
                                    >
                                      <Check className="h-3 w-3" />
                                      <span>
                                        {row.prizeGiven ? 'Given ✓' : 'Give Prize'}
                                      </span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  {/* 4. Search + Filters + Compact Registration Code List (ONLY passCode + >) */}
                  <div className="ios-glass-subcard rounded-[20px] p-4 space-y-3">
                    {/* Search Bar */}
                    <div className="relative">
                      <Search className="h-4 w-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={resultsSearchQuery}
                        onChange={(e) => setResultsSearchQuery(e.target.value)}
                        placeholder="Search by Registration Code, Name, School, Class..."
                        className="ios-input w-full min-h-[42px] pl-10 pr-9 text-xs sm:text-sm"
                      />
                      {resultsSearchQuery && (
                        <button
                          type="button"
                          aria-label="Clear search"
                          onClick={() => setResultsSearchQuery('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-white/55 hover:text-white hover:bg-white/10 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="block">
                        <span className="text-[11px] text-white/65">
                          Filter Subject
                        </span>
                        <select
                          value={resultsSubjectFilter}
                          onChange={(e) =>
                            setResultsSubjectFilter(e.target.value)
                          }
                          className="ios-input mt-1 w-full min-h-[40px] px-3 text-xs bg-[#161a24]"
                        >
                          <option value="all">All Subjects</option>
                          {subjectChoices.map((c) => (
                            <option
                              key={`${c.section}::${c.label}`}
                              value={c.label}
                            >
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block">
                        <span className="text-[11px] text-white/65">
                          Filter Division
                        </span>
                        <select
                          value={resultsDivisionFilter}
                          onChange={(e) =>
                            setResultsDivisionFilter(e.target.value)
                          }
                          className="ios-input mt-1 w-full min-h-[40px] px-3 text-xs bg-[#161a24]"
                        >
                          <option value="all">All Divisions</option>
                          {DIVISION_OPTIONS.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>

                  {resultGroups.length === 0 ? (
                    <div className="ios-glass-subcard rounded-[20px] p-8 text-center text-sm text-white/65 space-y-3">
                      <p>
                        {stageState.lineup.length === 0
                          ? 'No contestants have been planned into Stage Lineup yet. Add participants in "Plan Event & Subjects" first so they appear in Result Score.'
                          : 'No planned performances or judge scores match this search or filter yet.'}
                      </p>
                      <div className="flex flex-wrap justify-center gap-2">
                        {stageState.lineup.length === 0 ? (
                          <button
                            type="button"
                            onClick={() => handleSelectSection('plan_event')}
                            className="min-h-[36px] px-4 py-1.5 rounded-full bg-[#389BFF] hover:bg-[#52A8FF] text-neutral-950 text-xs font-bold cursor-pointer"
                          >
                            Open Plan Event &amp; Subjects
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setResultsSearchQuery('');
                              setResultsSubjectFilter('all');
                              setResultsDivisionFilter('all');
                            }}
                            className="ios-glass-pill min-h-[36px] px-4 py-1.5 rounded-full text-xs font-semibold text-white cursor-pointer"
                          >
                            Reset Search &amp; Filters ({stageState.lineup.length} Total)
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {resultGroups.map((group) => (
                        <div
                          key={`${group.subject}|||${group.division}`}
                          className="ios-glass-subcard rounded-[20px] overflow-hidden"
                        >
                          <div className="px-4 py-3 bg-white/[0.04] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h4 className="text-sm font-semibold text-white">
                                {group.subject}{' '}
                                <span className="text-[#FFD60A]">
                                  · {group.division}
                                </span>
                              </h4>
                              <p className="text-[11px] text-white/55">
                                {group.section} · {group.rows.length} contestant
                                {group.rows.length === 1 ? '' : 's'}
                              </p>
                            </div>
                          </div>

                          <div className="divide-y divide-white/[0.08]">
                            {group.rows.map((row) => (
                              <button
                                key={row.item.id}
                                type="button"
                                onClick={() => {
                                  setEditingScore(null);
                                  setAddingScoreLineupId(null);
                                  setConfirmEditScoreSave(false);
                                  setReopeningScore(null);
                                  setSelectedResultItemId(row.item.id);
                                }}
                                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.06] active:bg-white/10 transition-colors cursor-pointer group"
                              >
                                <div className="min-w-0 flex items-center gap-3">
                                  <span
                                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                                      row.item.status === 'absent'
                                        ? 'bg-rose-500/20 text-rose-200 border border-rose-400/40'
                                        : row.isSpecialNoScore
                                        ? 'bg-[#389BFF]/20 text-[#70B5FF] border border-[#389BFF]/35'
                                        : row.rank === 1
                                        ? 'bg-[#FFD60A]/25 text-[#FFD60A] border border-[#FFD60A]/45'
                                        : row.rank !== null && row.rank <= 3
                                        ? 'bg-white/[0.12] text-white border border-white/25'
                                        : row.rank !== null
                                        ? 'bg-[#30D158]/15 text-[#30D158] border border-[#30D158]/35'
                                        : 'bg-white/[0.06] text-white/60 border border-white/15'
                                    }`}
                                  >
                                    {row.item.status === 'absent'
                                      ? 'Absent'
                                      : row.isSpecialNoScore
                                      ? 'Direct'
                                      : row.rank !== null
                                      ? `#${row.rank}`
                                      : 'Pending'}
                                  </span>

                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-mono text-xs font-bold text-[#FFD60A] tabular-nums">
                                        {row.item.passCode}
                                      </span>
                                      <span className="text-sm font-semibold text-white truncate">
                                        {row.item.participantName}
                                      </span>
                                      {row.item.nameBengali && (
                                        <span className="text-xs text-white/60 truncate">
                                          ({row.item.nameBengali})
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-white/55 truncate mt-0.5">
                                      Order #{row.item.orderNo} ·{' '}
                                      {row.item.studentClass || '—'} ·{' '}
                                      {row.item.schoolName || '—'}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2.5 shrink-0">
                                  <div className="text-right tabular-nums">
                                    {row.isSpecialNoScore ? (
                                      <span className="text-xs font-semibold text-[#70B5FF]">
                                        Direct Award
                                      </span>
                                    ) : row.lockedCount > 0 ? (
                                      <>
                                        <p className="text-xs font-bold text-[#30D158]">
                                          Total {row.lockedTotal}
                                        </p>
                                        <p className="text-[10px] text-white/60">
                                          Avg {row.lockedAvg} · {row.lockedCount}{' '}
                                          Judge{row.lockedCount === 1 ? '' : 's'}
                                        </p>
                                      </>
                                    ) : (
                                      <span className="text-[11px] text-white/50">
                                        Not Scored
                                      </span>
                                    )}
                                  </div>

                                  {row.prizeGiven && (
                                    <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-[#30D158]/20 border border-[#30D158]/40 text-[10px] font-bold text-[#30D158]">
                                      Given ✓
                                    </span>
                                  )}

                                  <span className="hidden sm:inline-flex text-[11px] font-semibold text-[#389BFF] group-hover:text-white">
                                    {isAdmin ? 'Edit' : 'View'}
                                  </span>
                                  <ChevronRight className="h-5 w-5 text-neutral-400 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0" />
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          ),
        },
                  ]
                : []),
            ],
          } satisfies SettingsCategoryGroup,
        ]
      : []),
  ];

  return (
    <SettingsCategoryNavigator
      nested={true}
      backLabel="Stage & Announcer"
      activeCategoryId={activeSectionId}
      onSelectCategory={handleSelectSection}
      groups={stageGroups}
    />
  );
};
