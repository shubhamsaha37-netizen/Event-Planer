import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Lock,
  Mic,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import {
  EventConfig,
  StageCategoryScore,
  StageScoringCategoryConfig,
  StageState,
  TeamUser,
} from '../types/event';
import { DEFAULT_STAGE_SCORING_CATEGORIES } from '../data/eventDefaults';

interface JudgeScoringViewProps {
  event: EventConfig;
  currentUser: TeamUser;
  stageState: StageState;
  serverNow: number;
  authToken: string;
  onStageStateChange: (nextState: StageState) => void;
  onSignOut?: () => void;
}

export function resolveJudgeSeatStatus(
  event: EventConfig,
  stageState: StageState,
  username: string
): {
  isActiveSeat: boolean;
  seatNumber: number | null;
  totalSeats: number;
} {
  const myUsername = username.trim().toLowerCase();
  const maxActiveJudges = stageState.config.maxActiveJudges || 3;
  const assigned = stageState.config.assignedJudgeUsernames || [];
  if (assigned.length > 0) {
    const activeList = assigned
      .map((u) => u.trim().toLowerCase())
      .slice(0, maxActiveJudges);
    const seatIndex = activeList.indexOf(myUsername);
    return {
      isActiveSeat: seatIndex >= 0,
      seatNumber: seatIndex >= 0 ? seatIndex + 1 : null,
      totalSeats: activeList.length,
    };
  }

  const activeJudgeUsers = event.teamUsers
    .filter((u) => u.active && u.role === 'judge')
    .map((u) => u.username.trim().toLowerCase());
  if (activeJudgeUsers.length === 0) {
    return { isActiveSeat: true, seatNumber: 1, totalSeats: maxActiveJudges };
  }
  const defaultActive = activeJudgeUsers.slice(0, maxActiveJudges);
  const seatIndex = defaultActive.indexOf(myUsername);
  return {
    isActiveSeat: seatIndex >= 0,
    seatNumber: seatIndex >= 0 ? seatIndex + 1 : null,
    totalSeats: defaultActive.length,
  };
}

export const JudgeScoringView: React.FC<JudgeScoringViewProps> = ({
  event,
  currentUser,
  stageState,
  serverNow,
  authToken,
  onStageStateChange,
  onSignOut,
}) => {
  const myUsername = currentUser.username.trim().toLowerCase();
  const maxScore = Math.max(
    5,
    Math.min(100, stageState.config.maxScorePerJudge || 100)
  );

  const adminCategories: StageScoringCategoryConfig[] = useMemo(() => {
    const configured = stageState.config.scoringCategories;
    if (Array.isArray(configured) && configured.length > 0) {
      return configured
        .filter((c) => c && typeof c.label === 'string' && c.label.trim())
        .slice(0, 5)
        .map((c) => ({
          label: c.label.trim(),
          maxPoints:
            typeof c.maxPoints === 'number' &&
            Number.isFinite(c.maxPoints) &&
            c.maxPoints > 0
              ? Math.min(maxScore, c.maxPoints)
              : undefined,
        }));
    }
    return DEFAULT_STAGE_SCORING_CATEGORIES;
  }, [stageState.config.scoringCategories, maxScore]);

  const adminCategoriesSignature = useMemo(
    () =>
      adminCategories
        .map((c) => `${c.label}:${c.maxPoints ?? ''}`)
        .join('|'),
    [adminCategories]
  );

  const [categoryScoresInput, setCategoryScoresInput] = useState<string[]>(() =>
    adminCategories.map(() => '')
  );

  const [step, setStep] = useState<'input' | 'confirm'>('input');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [lastHeartbeatOk, setLastHeartbeatOk] = useState<boolean>(true);

  // Send Judge live presence heartbeat every 5s so Announcer & Admin see Active vs Offline
  useEffect(() => {
    if (!authToken) return;
    let cancelled = false;

    const sendBeat = async () => {
      try {
        const res = await fetch('/api/operator/stage/heartbeat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ offline: false }),
        });
        if (!cancelled) {
          setLastHeartbeatOk(res.ok);
        }
      } catch {
        if (!cancelled) {
          setLastHeartbeatOk(false);
        }
      }
    };

    void sendBeat();
    const timer = window.setInterval(() => {
      void sendBeat();
    }, 5000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [authToken]);

  const seatStatus = useMemo(
    () => resolveJudgeSeatStatus(event, stageState, currentUser.username),
    [event, stageState, currentUser.username]
  );

  const activePerformer = useMemo(() => {
    if (!stageState.activeLineupId) return null;
    return (
      stageState.lineup.find((item) => item.id === stageState.activeLineupId) ||
      null
    );
  }, [stageState.activeLineupId, stageState.lineup]);

  const myExistingScore = useMemo(() => {
    if (!activePerformer) return null;
    return (
      stageState.scores.find(
        (s) =>
          s.lineupItemId === activePerformer.id &&
          s.judgeUsername.trim().toLowerCase() === myUsername
      ) || null
    );
  }, [activePerformer, stageState.scores, myUsername]);

  const isLockedForMe = Boolean(
    myExistingScore && myExistingScore.locked && !myExistingScore.reopenedByAdmin
  );
  const isReopenedForMe = Boolean(
    myExistingScore && myExistingScore.reopenedByAdmin
  );

  // Reset input state whenever performer changes, retake opens, or Admin updates categories
  const performerResetKey = `${activePerformer?.id || 'none'}::${
    isReopenedForMe ? myExistingScore?.reopenedAt || 'reopen' : 'normal'
  }::${adminCategoriesSignature}`;

  useEffect(() => {
    setStep('input');
    setErrorMsg('');
    if (myExistingScore && myExistingScore.reopenedByAdmin) {
      setCategoryScoresInput(
        adminCategories.map((cat, idx) => {
          const byName = myExistingScore.categoryScores?.find(
            (cs) => cs.label.trim().toLowerCase() === cat.label.trim().toLowerCase()
          );
          const fallback = myExistingScore.categoryScores?.[idx];
          const matched = byName || fallback;
          return matched !== undefined ? String(matched.score) : '';
        })
      );
    } else {
      setCategoryScoresInput(adminCategories.map(() => ''));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [performerResetKey]);

  const parsedNumericScores = useMemo(
    () =>
      adminCategories.map((_, idx) => {
        const raw = (categoryScoresInput[idx] ?? '').trim();
        if (!raw) return 0;
        const n = Number(raw);
        return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
      }),
    [adminCategories, categoryScoresInput]
  );

  const categoryTotal = useMemo(() => {
    const sum = parsedNumericScores.reduce((acc, n) => acc + n, 0);
    return Math.round(sum * 100) / 100;
  }, [parsedNumericScores]);

  const handleFirstOk = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    for (let i = 0; i < adminCategories.length; i++) {
      const cat = adminCategories[i];
      const raw = (categoryScoresInput[i] ?? '').trim();
      if (!raw) {
        setErrorMsg(
          `Enter marks for "${cat.label}" (enter 0 if none).`
        );
        return;
      }
      const val = Number(raw);
      const rowMax = cat.maxPoints ? Math.min(maxScore, cat.maxPoints) : maxScore;
      if (!Number.isFinite(val) || val < 0 || val > rowMax) {
        setErrorMsg(
          `"${cat.label}" marks must be between 0 and ${rowMax}.`
        );
        return;
      }
    }

    if (categoryTotal > maxScore) {
      setErrorMsg(
        `Total points (${categoryTotal}) cannot exceed Max ${maxScore}.`
      );
      return;
    }

    setStep('confirm');
  };

  const handleFinalConfirm = async () => {
    if (!activePerformer || submitting) return;

    const payloadCategoryScores: StageCategoryScore[] = adminCategories.map(
      (cat, idx) => ({
        label: cat.label,
        score: Math.round((Number(categoryScoresInput[idx]) || 0) * 100) / 100,
      })
    );
    const finalScore =
      Math.round(
        payloadCategoryScores.reduce((sum, c) => sum + c.score, 0) * 100
      ) / 100;

    if (!Number.isFinite(finalScore) || finalScore < 0 || finalScore > maxScore) {
      setErrorMsg(`Total points must be between 0 and ${maxScore}.`);
      setStep('input');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/operator/stage/score', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          lineupItemId: activePerformer.id,
          score: finalScore,
          categoryScores: payloadCategoryScores,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        stageState?: StageState;
      };
      if (!res.ok || !data.ok || !data.stageState) {
        setErrorMsg(data.error || 'Could not save score. Please try again.');
        setStep('input');
        return;
      }
      onStageStateChange(data.stageState);
      setStep('input');
    } catch {
      setErrorMsg('Network error while saving score. Please try again.');
      setStep('input');
    } finally {
      setSubmitting(false);
    }
  };

  const myLastBeat = stageState.judgeHeartbeats[myUsername] || 0;
  const isOnline =
    lastHeartbeatOk || (myLastBeat > 0 && serverNow - myLastBeat <= 25000);

  const isEventEnded = Boolean(stageState.config.eventEnded);
  const isSpecialWithoutScore =
    stageState.config.specialSubjectPrizeMode === 'without_score' &&
    activePerformer?.subjectSection === 'Special (#10)';
  const isLiveScoringFocus =
    !isEventEnded && seatStatus.isActiveSeat && Boolean(activePerformer);

  return (
    <div
      className={`max-w-lg mx-auto ${
        isLiveScoringFocus ? 'pt-1 sm:pt-2' : 'space-y-5'
      }`}
    >
      {/* Show top presence strip ONLY when NOT in live full-focus scoring mode */}
      {!isLiveScoringFocus && (
        <div className="ios-glass-subcard rounded-[20px] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                isEventEnded
                  ? 'bg-[#FFD60A]'
                  : isOnline
                  ? 'bg-[#30D158] animate-pulse'
                  : 'bg-[#FF453A]'
              }`}
            />
            <span className="text-xs font-semibold text-white">
              {isEventEnded
                ? 'Event Ended'
                : isOnline
                ? 'Judge Seat Active'
                : 'Connecting...'}
            </span>
            {seatStatus.isActiveSeat && seatStatus.seatNumber && !isEventEnded && (
              <span className="px-2.5 py-0.5 rounded-full bg-[#30D158]/15 border border-[#30D158]/35 text-[11px] font-semibold text-[#30D158]">
                Seat #{seatStatus.seatNumber}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-white/60">
              Max Points: <strong className="text-[#FFD60A]">{maxScore}</strong>
            </span>
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                aria-label="Logout from Judge Panel"
                title="Logout from Judge Panel"
                className="h-7 w-7 rounded-full bg-[#FF453A]/15 hover:bg-[#FF453A]/30 border border-[#FF453A]/35 text-[#FF6961] inline-flex items-center justify-center cursor-pointer transition-colors shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Event Ended Screen */}
      {isEventEnded ? (
        <div className="ios-glass-card rounded-[28px] p-7 sm:p-10 text-center space-y-4 border-[#FFD60A]/35">
          <div className="h-16 w-16 mx-auto rounded-[20px] bg-[#FFD60A]/18 border border-[#FFD60A]/40 flex items-center justify-center text-[#FFD60A]">
            <Award className="h-8 w-8" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
              Event Concluded
            </h2>
            <p className="text-sm text-white/70 leading-relaxed">
              Admin has marked this event as Ended. Thank you for judging! Scoring is now closed for Prize Giving.
            </p>
          </div>
          {stageState.config.eventEndedAt && (
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.06] border border-white/10 text-xs text-white/65">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#30D158]" />
              <span>
                Ended {new Date(stageState.config.eventEndedAt).toLocaleString()}
              </span>
            </div>
          )}
        </div>
      ) : !seatStatus.isActiveSeat ? (
        <div className="ios-glass-card rounded-[28px] p-7 sm:p-9 text-center space-y-4">
          <div className="h-14 w-14 mx-auto rounded-2xl bg-[#FF9F0A]/15 border border-[#FF9F0A]/35 flex items-center justify-center text-[#FFD60A]">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-xl font-bold text-white">
              Standby Mode
            </h2>
            <p className="text-sm text-white/70 leading-relaxed">
              Your Judge ID (<strong className="text-white">@{myUsername}</strong>) is currently on standby. Only Admin can activate your Judge seat for live scoring.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.06] border border-white/10 text-xs text-white/65">
            <Clock className="h-3.5 w-3.5 text-[#389BFF]" />
            <span>Screen updates automatically when Admin activates you</span>
          </div>
        </div>
      ) : !activePerformer ? (
        /* Waiting for Announcer to Call Next Performer */
        <div className="ios-glass-card rounded-[28px] p-7 sm:p-10 text-center space-y-4">
          <div className="h-16 w-16 mx-auto rounded-[20px] bg-[#389BFF]/15 border border-[#389BFF]/35 flex items-center justify-center text-[#389BFF]">
            <Mic className="h-8 w-8" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
              Waiting for Next Performer
            </h2>
            <p className="text-sm text-white/70 leading-relaxed">
              As soon as the Announcer calls the next contestant onto the stage, only their score page will open here automatically.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#30D158]/15 border border-[#30D158]/30 text-xs font-semibold text-[#30D158]">
            <Radio className="h-3.5 w-3.5 animate-pulse" />
            <span>Listening Live</span>
          </div>
        </div>
      ) : (
        /* Active Performer Card — Focused Admin-Configured Category Scoring */
        <div className="ios-glass-card rounded-[28px] p-5 sm:p-7 space-y-5 border-[#389BFF]/35">
          {/* Now Performing Header */}
          <div className="space-y-3 pb-4 border-b border-white/12">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="px-3 py-1 rounded-full bg-[#30D158]/18 border border-[#30D158]/40 text-[11px] font-bold uppercase tracking-wider text-[#30D158] inline-flex items-center gap-1.5">
                <Radio className="h-3 w-3 animate-pulse" />
                <span>Now On Stage · Order #{activePerformer.orderNo}</span>
              </span>

              <div className="flex items-center gap-1.5">
                {seatStatus.seatNumber && (
                  <span className="px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/12 text-[11px] font-semibold text-white/80">
                    Seat #{seatStatus.seatNumber} · Max {maxScore}
                  </span>
                )}
                <span className="px-3 py-1 rounded-full bg-white/[0.08] border border-white/15 font-mono text-xs font-bold text-[#FFD60A]">
                  {activePerformer.passCode}
                </span>
                {onSignOut && (
                  <button
                    type="button"
                    onClick={onSignOut}
                    aria-label="Logout from Judge Panel"
                    title="Logout from Judge Panel"
                    className="h-7 w-7 rounded-full bg-[#FF453A]/15 hover:bg-[#FF453A]/30 border border-[#FF453A]/35 text-[#FF6961] inline-flex items-center justify-center cursor-pointer transition-colors shrink-0"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                {activePerformer.participantName}
              </h2>
              {activePerformer.nameBengali && (
                <p className="text-base text-white/80 mt-0.5">
                  {activePerformer.nameBengali}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <div className="ios-glass-subcard rounded-[14px] px-3.5 py-2.5">
                <p className="text-[11px] uppercase tracking-wider text-white/50">
                  Subject
                </p>
                <p className="text-sm font-semibold text-[#389BFF] mt-0.5">
                  {activePerformer.subject}
                </p>
              </div>
              <div className="ios-glass-subcard rounded-[14px] px-3.5 py-2.5">
                <p className="text-[11px] uppercase tracking-wider text-white/50">
                  Division &amp; Class
                </p>
                <p className="text-sm font-semibold text-[#FFD60A] mt-0.5">
                  {activePerformer.division}
                  {activePerformer.studentClass
                    ? ` · ${activePerformer.studentClass}`
                    : ''}
                </p>
              </div>
            </div>

            {activePerformer.schoolName && (
              <p className="text-xs text-white/65">
                School:{' '}
                <span className="text-white/90 font-medium">
                  {activePerformer.schoolName}
                </span>
              </p>
            )}
          </div>

          {/* Score Input / Confirm Review / Locked Complete */}
          {isLockedForMe && myExistingScore ? (
            <div className="ios-glass-subcard rounded-[22px] p-6 text-center space-y-3 bg-[#30D158]/[0.1] border-[#30D158]/35">
              <div className="h-14 w-14 mx-auto rounded-full bg-[#30D158]/20 border border-[#30D158]/40 flex items-center justify-center text-[#30D158]">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#30D158]">
                  Score Confirmed &amp; Locked
                </p>
                <p className="font-display text-4xl font-bold text-white mt-1">
                  {myExistingScore.score}{' '}
                  <span className="text-lg font-normal text-white/55">
                    / {myExistingScore.maxScore}
                  </span>
                </p>
                {myExistingScore.categoryScores &&
                  myExistingScore.categoryScores.length > 0 && (
                    <div className="flex flex-wrap justify-center gap-1.5 mt-3">
                      {myExistingScore.categoryScores.map((cs, i) => (
                        <span
                          key={`${cs.label}-${i}`}
                          className="px-2.5 py-1 rounded-full bg-white/[0.08] border border-white/12 text-[11px] text-white/85"
                        >
                          {cs.label}:{' '}
                          <strong className="text-[#FFD60A]">{cs.score}</strong>
                        </span>
                      ))}
                    </div>
                  )}
                {myExistingScore.adminEditedBy && (
                  <p className="text-xs text-[#FFD60A] mt-2">
                    Updated by Admin (@{myExistingScore.adminEditedBy})
                  </p>
                )}
              </div>
              <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/[0.06] border border-white/10 text-xs text-white/70">
                <Lock className="h-3.5 w-3.5 text-[#30D158]" />
                <span>Done — Waiting for Announcer to call next performer</span>
              </div>
            </div>
          ) : step === 'confirm' ? (
            <div className="ios-glass-subcard rounded-[22px] p-6 space-y-5 bg-[#FF9F0A]/[0.1] border-[#FF9F0A]/40 text-center">
              <div className="space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-[#FFD60A]">
                  Confirm Score
                </p>
                <p className="font-display text-5xl font-bold text-white py-1 tabular-nums">
                  {categoryTotal}
                  <span className="text-xl font-normal text-white/55">
                    {' '}
                    / {maxScore}
                  </span>
                </p>

                <div className="flex flex-wrap justify-center gap-1.5 pt-1 pb-2">
                  {adminCategories.map((c, idx) => (
                    <span
                      key={`${c.label}-${idx}`}
                      className="px-2.5 py-1 rounded-full bg-black/35 border border-white/15 text-[11px] text-white"
                    >
                      {c.label}:{' '}
                      <strong className="text-[#30D158] tabular-nums">
                        {parsedNumericScores[idx] ?? 0}
                      </strong>
                    </span>
                  ))}
                </div>

                <p className="text-xs text-white/75">
                  Lock points for{' '}
                  <strong className="text-white">
                    {activePerformer.participantName}
                  </strong>
                  ? Once locked, only Admin or Announcer retake can unlock.
                </p>
              </div>

              {errorMsg && (
                <p className="text-xs text-[#FF6961]" role="alert">
                  {errorMsg}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setStep('input')}
                  className="ios-glass-pill min-h-[50px] px-4 py-3 rounded-full text-sm font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="h-4 w-4 text-white/75" />
                  <span>Change Marks</span>
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleFinalConfirm()}
                  className="min-h-[50px] px-5 py-3 rounded-full bg-[#30D158] hover:bg-[#34D85D] active:scale-[0.98] text-neutral-950 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-60 shadow-[0_10px_28px_rgba(48,209,88,0.35)]"
                >
                  {submitting ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  <span>{submitting ? 'Saving...' : 'Confirm & Lock'}</span>
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleFirstOk} className="space-y-4">
              {isSpecialWithoutScore && (
                <div className="px-4 py-3 rounded-[16px] bg-[#389BFF]/15 border border-[#389BFF]/40 text-xs text-[#70B5FF] flex items-center gap-2">
                  <Award className="h-4 w-4 shrink-0 text-[#FFD60A]" />
                  <span>
                    Special Subject (#10) — Admin set{' '}
                    <strong className="text-white">Without Score Prize Mode</strong>.
                    Points are optional; you may wait for Announcer or submit remarks score if instructed.
                  </span>
                </div>
              )}

              {isReopenedForMe && (
                <div className="px-4 py-3 rounded-[16px] bg-[#FF9F0A]/15 border border-[#FF9F0A]/40 text-xs text-[#FFD60A] flex items-center gap-2">
                  <Sparkles className="h-4 w-4 shrink-0" />
                  <span>
                    Retake Open — Enter updated marks (Max {maxScore}) and press OK.
                  </span>
                </div>
              )}

              {/* Automatic Top Total Points Display (live sum of all categories) */}
              <div
                className={`rounded-[20px] border p-4 text-center space-y-1 transition-colors ${
                  categoryTotal > maxScore
                    ? 'bg-[#FF453A]/12 border-[#FF453A]/45'
                    : 'bg-[#30D158]/10 border-[#30D158]/35'
                }`}
              >
                <p className="text-[11px] font-bold uppercase tracking-wider text-white/70">
                  Total Points (Auto +)
                </p>
                <p
                  className={`font-display text-4xl sm:text-5xl font-bold tabular-nums ${
                    categoryTotal > maxScore ? 'text-[#FF6961]' : 'text-[#30D158]'
                  }`}
                >
                  {categoryTotal}
                  <span className="text-lg sm:text-xl font-normal text-white/55">
                    {' '}
                    / {maxScore}
                  </span>
                </p>
                <p className="text-[11px] font-mono text-white/65 tabular-nums">
                  {parsedNumericScores.join(' + ')} = {categoryTotal}
                </p>
              </div>

              {/* Admin-Configured Categories: Category Name on Left + Mark Box on Right */}
              <div className="space-y-2.5">
                {adminCategories.map((cat, idx) => {
                  const rowMax = cat.maxPoints
                    ? Math.min(maxScore, cat.maxPoints)
                    : maxScore;
                  return (
                    <div
                      key={`${cat.label}-${idx}`}
                      className="rounded-[16px] bg-white/[0.06] border border-white/14 px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="h-7 w-7 rounded-full bg-white/10 text-xs font-bold text-white/80 flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white truncate">
                            {cat.label}
                          </p>
                          <p className="text-[11px] text-white/50 tabular-nums">
                            {cat.maxPoints ? `Max ${rowMax} pts` : `0 – ${rowMax} pts`}
                          </p>
                        </div>
                      </div>

                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={rowMax}
                        step="0.5"
                        autoFocus={idx === 0}
                        required
                        aria-label={`Marks for ${cat.label}`}
                        value={categoryScoresInput[idx] ?? ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCategoryScoresInput((prev) =>
                            adminCategories.map((_, rIdx) =>
                              rIdx === idx ? val : prev[rIdx] ?? ''
                            )
                          );
                          if (errorMsg) setErrorMsg('');
                        }}
                        placeholder="0"
                        className="ios-input w-24 sm:w-28 min-h-[48px] px-3 text-center font-display text-xl font-bold text-[#FFD60A] shrink-0"
                      />
                    </div>
                  );
                })}
              </div>

              {errorMsg && (
                <p className="text-xs text-[#FF6961] text-center" role="alert">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                className="ios-primary-cta w-full min-h-[54px] px-6 py-3.5 rounded-full text-base font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="h-5 w-5" />
                <span>OK</span>
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
