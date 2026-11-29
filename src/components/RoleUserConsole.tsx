import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  BarChart3,
  Building2,
  Calendar,
  ClipboardCheck,
  CreditCard,
  Home,
  LayoutDashboard,
  Lock,
  LogOut,
  Megaphone,
  Settings,
  Unlock,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  DEFAULT_STAGE_STATE,
  deriveCategoryAccessFromLegacy,
  getEffectiveAccess,
  getEventAccountBalanceSummary,
} from '../data/eventDefaults';
import {
  EventConfig,
  ParticipantRecord,
  StaffRolePreset,
  StageState,
  TeamUser,
  UserRole,
} from '../types/event';
import {
  SettingsCategoryGroup,
  SettingsCategoryItem,
  SettingsCategoryNavigator,
} from './ConsoleDropdownSection';
import { EventSettingsPanel } from './EventSettingsPanel';
import {
  JudgeScoringView,
  resolveJudgeSeatStatus,
} from './JudgeScoringView';
import { PaymentSettingsPanel } from './PaymentSettingsPanel';
import { PendingPaymentsPanel } from './PendingPaymentsPanel';
import { ProgramScheduleEditor } from './ProgramScheduleEditor';
import {
  RegistrationForm,
  RegistrationSubmission,
} from './RegistrationForm';
import {
  getScrutinyBucket,
  RegistrationScrutinyPanel,
} from './RegistrationScrutinyPanel';
import { ReportsPanel } from './ReportsPanel';
import { StageAnnouncerPanel } from './StageAnnouncerPanel';
import { TeamRolesPanel } from './TeamRolesPanel';
import { CloudSyncBadge, type CloudSyncStatus } from './CloudSyncBadge';

interface RoleUserConsoleProps {
  event: EventConfig;
  currentUser: TeamUser;
  participants: ParticipantRecord[];
  nextSerialNo: number;
  authToken?: string | null;
  cloudStatus?: CloudSyncStatus;
  stageState?: StageState;
  stageServerNow?: number;
  onStageStateChange?: (nextState: StageState) => void;
  onUpdateEvent: (updater: (prev: EventConfig) => EventConfig) => void;
  onRegisterByStaff: (
    data: RegistrationSubmission,
    collectedByUsername: string,
    role?: UserRole | StaffRolePreset,
    submittedByName?: string
  ) => { ok: true; record: ParticipantRecord } | { ok: false; error: string };
  onConfirmPayment: (participantId: string) => void;
  onUpdateFormStatus: (participantId: string, nextFormStatus: string) => void;
  onUpdateParticipant: (
    participantId: string,
    updates: Partial<ParticipantRecord>
  ) => void;
  onSignOut: () => void;
  onBackHome: () => void;
}

export const RoleUserConsole: React.FC<RoleUserConsoleProps> = ({
  event,
  currentUser,
  participants,
  nextSerialNo,
  authToken = null,
  cloudStatus,
  stageState = DEFAULT_STAGE_STATE,
  stageServerNow = Date.now(),
  onStageStateChange = () => {},
  onUpdateEvent,
  onRegisterByStaff,
  onConfirmPayment,
  onUpdateFormStatus,
  onUpdateParticipant,
  onSignOut,
  onBackHome,
}) => {
  const accessMap = useMemo(
    () =>
      currentUser.categoryAccess ||
      deriveCategoryAccessFromLegacy(
        currentUser.permissions || [],
        currentUser.role || 'front_office'
      ),
    [currentUser]
  );

  // Registration & Scrutiny tab levels
  const regProcessingAccess = getEffectiveAccess(
    accessMap,
    'registration_processing',
    'registration'
  );
  const regVerifiedAccess = getEffectiveAccess(
    accessMap,
    'registration_verified',
    'registration'
  );
  const regCorrectionAccess = getEffectiveAccess(
    accessMap,
    'registration_correction',
    'registration'
  );
  const regRejectedAccess = getEffectiveAccess(
    accessMap,
    'registration_rejected',
    'registration'
  );
  const regAllAccess = getEffectiveAccess(
    accessMap,
    'registration_all',
    'registration'
  );
  const showRegistrationCategory =
    regProcessingAccess !== 'none' ||
    regVerifiedAccess !== 'none' ||
    regCorrectionAccess !== 'none' ||
    regRejectedAccess !== 'none' ||
    regAllAccess !== 'none';
  const hasAnyRegEdit =
    regProcessingAccess === 'edit' ||
    regVerifiedAccess === 'edit' ||
    regCorrectionAccess === 'edit' ||
    regRejectedAccess === 'edit' ||
    regAllAccess === 'edit';

  // Top-level & Dashboard categories matching Admin Console 1-to-1
  const reportsAccess = getEffectiveAccess(accessMap, 'reports');
  const pendingPaymentsAccess = getEffectiveAccess(
    accessMap,
    'pending_payments'
  );
  const showDashboardCategory =
    reportsAccess !== 'none' ||
    showRegistrationCategory ||
    pendingPaymentsAccess !== 'none';
  const stageAnnouncerAccess = getEffectiveAccess(accessMap, 'stage_announcer');
  const stageLiveAccess = getEffectiveAccess(
    accessMap,
    'stage_live_broadcast',
    'stage_announcer'
  );
  const stagePlanAccess = getEffectiveAccess(
    accessMap,
    'stage_plan_event',
    'stage_announcer'
  );
  const stageLineupAccess = getEffectiveAccess(
    accessMap,
    'stage_planned_lineup',
    'stage_announcer'
  );
  const stageJudgesPanelAccess = getEffectiveAccess(
    accessMap,
    'stage_judges_panel',
    'stage_announcer'
  );
  const judgePanelAccess = getEffectiveAccess(accessMap, 'judge_panel');
  const showStageCategory =
    stageLiveAccess !== 'none' ||
    stagePlanAccess !== 'none' ||
    stageLineupAccess !== 'none' ||
    stageJudgesPanelAccess !== 'none' ||
    stageAnnouncerAccess !== 'none';
  const hasAnyStageEdit =
    stageLiveAccess === 'edit' ||
    stagePlanAccess === 'edit' ||
    stageLineupAccess === 'edit' ||
    stageJudgesPanelAccess === 'edit';
  const registerParticipantAccess = getEffectiveAccess(
    accessMap,
    'register_participant'
  );
  const killSwitchAccess = getEffectiveAccess(accessMap, 'kill_switch');
  const teamRolesAccess = getEffectiveAccess(accessMap, 'team_roles');
  const scheduleAccess = getEffectiveAccess(accessMap, 'schedule');

  // Payment Mode & Form Status subcategories
  const paymentOnlineAccess = getEffectiveAccess(
    accessMap,
    'payment_online',
    'payment_mode'
  );
  const paymentCashPresetAccess = getEffectiveAccess(
    accessMap,
    'payment_cash_preset',
    'payment_mode'
  );
  const paymentFormStatusAccess = getEffectiveAccess(
    accessMap,
    'payment_form_status',
    'payment_mode'
  );
  const showPaymentModeCategory =
    paymentOnlineAccess !== 'none' ||
    paymentCashPresetAccess !== 'none' ||
    paymentFormStatusAccess !== 'none';
  const hasAnyPaymentEdit =
    paymentOnlineAccess === 'edit' ||
    paymentCashPresetAccess === 'edit' ||
    paymentFormStatusAccess === 'edit';

  // Settings subcategories
  const settingsSwitchBgAccess = getEffectiveAccess(
    accessMap,
    'settings_switch_bg',
    'settings'
  );
  const settingsLiveWhatsappAccess = getEffectiveAccess(
    accessMap,
    'settings_live_whatsapp',
    'settings'
  );
  const settingsScanQrAccess = getEffectiveAccess(
    accessMap,
    'settings_scan_qr',
    'settings'
  );
  const settingsParticipantsAccess = getEffectiveAccess(
    accessMap,
    'settings_participants',
    'settings'
  );
  const showSettingsCategory =
    settingsSwitchBgAccess !== 'none' ||
    settingsLiveWhatsappAccess !== 'none' ||
    settingsScanQrAccess !== 'none' ||
    settingsParticipantsAccess !== 'none';
  const hasAnySettingsEdit =
    settingsSwitchBgAccess === 'edit' ||
    settingsLiveWhatsappAccess === 'edit' ||
    settingsScanQrAccess === 'edit' ||
    settingsParticipantsAccess === 'edit';

  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [activeDashboardId, setActiveDashboardId] = useState<string | null>(null);
  const [activeStageSectionId, setActiveStageSectionId] = useState<
    string | null
  >(null);
  const [formError, setFormError] = useState('');
  const [lastCreated, setLastCreated] = useState<ParticipantRecord | null>(
    null
  );

  const handleSelectTopCategory = (id: string | null) => {
    setActiveCategoryId(id);
    if (id !== 'dashboard') {
      setActiveDashboardId(null);
    }
    if (id !== 'stage_announcer') {
      setActiveStageSectionId(null);
    }
  };

  const scrutinyCounts = useMemo(() => {
    let processing = 0;
    let verified = 0;
    let correction = 0;
    let rejected = 0;
    for (const p of participants) {
      const b = getScrutinyBucket(p, event);
      if (b === 'processing') processing += 1;
      else if (b === 'verified') verified += 1;
      else if (b === 'correction') correction += 1;
      else rejected += 1;
    }
    return { processing, verified, correction, rejected };
  }, [participants, event]);

  const accountBalance = useMemo(
    () => getEventAccountBalanceSummary(event),
    [event]
  );

  const formattedNetBalance =
    accountBalance.netBalance < 0
      ? `-₹${Math.abs(accountBalance.netBalance).toLocaleString('en-IN')}`
      : `₹${accountBalance.netBalance.toLocaleString('en-IN')}`;

  const defaultCashDisplay =
    (event.defaultCashAmount || event.registrationFee || '100').trim() ||
    '100';

  const handleStaffSubmit = (data: RegistrationSubmission) => {
    if (registerParticipantAccess !== 'edit') {
      return { ok: false as const, error: 'View Only access.' };
    }
    setFormError('');
    const res = onRegisterByStaff(
      data,
      currentUser.username,
      currentUser.role,
      currentUser.fullName || currentUser.roleLabel
    );
    if (!res.ok) {
      setFormError(res.error);
      return res;
    }
    setLastCreated(res.record);
    return res;
  };

  const dashboardGroups: SettingsCategoryGroup[] = [
    ...(reportsAccess !== 'none'
      ? [
          {
            id: 'analytics_reports',
            heading: 'Reports & Insights',
            hint: 'Event Reports',
            items: [
              {
                id: 'reports',
                title: 'Reports & Analytics',
                subtitle: `${
                  reportsAccess === 'view' ? 'View Only · ' : ''
                }${participants.length} entries · Account Balance, Income & Expenses, Division, Subject & Collector Reports`,
                icon: <BarChart3 className="h-5 w-5" />,
                iconToneClassName:
                  'bg-[#389BFF]/18 border-[#389BFF]/35 text-[#389BFF]',
                badge: reportsAccess === 'view' ? 'View Only' : 'All Reports',
                badgeToneClassName:
                  reportsAccess === 'view'
                    ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                    : 'bg-[#389BFF]/18 border-[#389BFF]/35 text-[#389BFF]',
                content: (
                  <ReportsPanel
                    event={event}
                    participants={participants}
                    readOnly={reportsAccess === 'view'}
                    allowExcelExport={
                      currentUser.role !== 'front_office' &&
                      reportsAccess === 'edit'
                    }
                    onNavigateToBucket={
                      showRegistrationCategory
                        ? () => setActiveDashboardId('registration')
                        : undefined
                    }
                  />
                ),
              } satisfies SettingsCategoryItem,
            ],
          } satisfies SettingsCategoryGroup,
        ]
      : []),
    ...(showRegistrationCategory || pendingPaymentsAccess !== 'none'
      ? [
          {
            id: 'records_payments',
            heading: 'Registrations & Payments',
            hint: 'Scrutiny & Verification',
            items: [
              ...(showRegistrationCategory
                ? [
                    {
                      id: 'registration',
                      title: 'Registration',
                      subtitle: `${
                        hasAnyRegEdit ? '' : 'View Only · '
                      }Processing (${scrutinyCounts.processing}) · Verified (${scrutinyCounts.verified}) · Correction (${scrutinyCounts.correction}) · Rejected (${scrutinyCounts.rejected})`,
                      icon: <ClipboardCheck className="h-5 w-5" />,
                      iconToneClassName:
                        scrutinyCounts.processing > 0
                          ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                          : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300',
                      badge: !hasAnyRegEdit
                        ? 'View Only'
                        : scrutinyCounts.processing > 0
                        ? `${scrutinyCounts.processing} Processing`
                        : `${participants.length} Forms`,
                      badgeToneClassName: !hasAnyRegEdit
                        ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                        : scrutinyCounts.processing > 0
                        ? 'bg-rose-500/20 border-rose-400/40 text-rose-200'
                        : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200',
                      content: (
                        <RegistrationScrutinyPanel
                          event={event}
                          participants={participants}
                          tabAccess={{
                            processing: regProcessingAccess,
                            verified: regVerifiedAccess,
                            correction: regCorrectionAccess,
                            rejected: regRejectedAccess,
                            all: regAllAccess,
                          }}
                          allowExcelExport={
                            currentUser.role !== 'front_office' && hasAnyRegEdit
                          }
                          onConfirmPayment={onConfirmPayment}
                          onUpdateFormStatus={onUpdateFormStatus}
                          onUpdateParticipant={onUpdateParticipant}
                        />
                      ),
                    } satisfies SettingsCategoryItem,
                  ]
                : []),
              ...(pendingPaymentsAccess !== 'none'
                ? [
                    {
                      id: 'pending_payments',
                      title: 'Payment Verification & Accounts',
                      subtitle:
                        pendingPaymentsAccess === 'view'
                          ? 'View Only · Account Balance · Online Auto-Verified · Cash Ledger · Income & Expenses'
                          : 'Account Balance · Online Auto-Verified · Cash Ledger · Income & Expenses',
                      icon: <CreditCard className="h-5 w-5" />,
                      iconToneClassName:
                        accountBalance.netBalance < 0
                          ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                          : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300',
                      badge:
                        pendingPaymentsAccess === 'view'
                          ? 'View Only'
                          : `Balance ${formattedNetBalance}`,
                      badgeToneClassName:
                        pendingPaymentsAccess === 'view'
                          ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                          : accountBalance.netBalance < 0
                          ? 'bg-rose-500/20 border-rose-400/40 text-rose-200'
                          : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200',
                      content: (
                        <PendingPaymentsPanel
                          event={event}
                          participants={participants}
                          readOnly={pendingPaymentsAccess === 'view'}
                          allowExcelExport={
                            currentUser.role !== 'front_office' &&
                            pendingPaymentsAccess === 'edit'
                          }
                          currentOperatorLabel={`${
                            currentUser.fullName || currentUser.roleLabel
                          } (@${currentUser.username})`}
                          onConfirmPayment={onConfirmPayment}
                          onUpdateParticipant={onUpdateParticipant}
                          onUpdateEvent={onUpdateEvent}
                        />
                      ),
                    } satisfies SettingsCategoryItem,
                  ]
                : []),
            ],
          } satisfies SettingsCategoryGroup,
        ]
      : []),
  ];

  const dashboardItemCount = dashboardGroups.reduce(
    (sum, g) => sum + g.items.length,
    0
  );

  const categories: SettingsCategoryItem[] = [
    ...(showDashboardCategory
      ? [
          {
            id: 'dashboard',
            title: 'Dashboard',
            subtitle: [
              reportsAccess !== 'none' ? 'Reports & Analytics' : '',
              showRegistrationCategory
                ? `Registration (${participants.length})`
                : '',
              pendingPaymentsAccess !== 'none'
                ? `Accounts (${formattedNetBalance})`
                : '',
            ]
              .filter(Boolean)
              .join(' · '),
            icon: <LayoutDashboard className="h-5 w-5" />,
            iconToneClassName:
              'bg-[#389BFF]/18 border-[#389BFF]/35 text-[#389BFF]',
            badge: `${dashboardItemCount} Sub-categor${
              dashboardItemCount === 1 ? 'y' : 'ies'
            }`,
            badgeToneClassName:
              'bg-[#389BFF]/18 border-[#389BFF]/35 text-[#389BFF]',
            content: (
              <SettingsCategoryNavigator
                nested={true}
                backLabel="Dashboard"
                activeCategoryId={activeDashboardId}
                onSelectCategory={setActiveDashboardId}
                groups={dashboardGroups}
              />
            ),
          } satisfies SettingsCategoryItem,
        ]
      : []),
    ...(showStageCategory
      ? [
          {
            id: 'stage_announcer',
            title: 'Stage & Announcer Desk',
            subtitle: `${
              !hasAnyStageEdit ? 'View Only · ' : ''
            }Subject/Class Lineup (${stageState.lineup.length}) · Live Judges Status & Results`,
            icon: <Megaphone className="h-5 w-5" />,
            iconToneClassName:
              stageState.activeLineupId
                ? 'bg-[#30D158]/18 border-[#30D158]/35 text-[#30D158]'
                : 'bg-[#FF9F0A]/18 border-[#FF9F0A]/35 text-[#FFD60A]',
            badge: stageState.activeLineupId
              ? 'Live On Stage'
              : !hasAnyStageEdit
              ? 'View Only'
              : 'Stage Live',
            badgeToneClassName: stageState.activeLineupId
              ? 'bg-[#30D158]/20 border-[#30D158]/40 text-[#30D158]'
              : !hasAnyStageEdit
              ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
              : 'bg-[#FF9F0A]/18 border-[#FF9F0A]/35 text-[#FFD60A]',
            content: (
              <StageAnnouncerPanel
                event={event}
                participants={participants}
                stageState={stageState}
                serverNow={stageServerNow}
                authToken={authToken}
                isAdmin={false}
                readOnly={!hasAnyStageEdit}
                sectionAccess={{
                  liveBroadcast: stageLiveAccess,
                  planEvent: stagePlanAccess,
                  plannedLineup: stageLineupAccess,
                  judgesPanel: stageJudgesPanelAccess,
                  results: 'none',
                }}
                judgePanelAccess={judgePanelAccess}
                allowExcelExport={
                  currentUser.role !== 'front_office' &&
                  (stagePlanAccess === 'edit' || stageLineupAccess === 'edit')
                }
                activeSectionId={activeStageSectionId}
                onSelectSection={setActiveStageSectionId}
                onStageStateChange={onStageStateChange}
              />
            ),
          } satisfies SettingsCategoryItem,
        ]
      : []),
    ...(registerParticipantAccess !== 'none'
      ? [
          {
            id: 'register_participant',
            title: 'Register Participant (Cash)',
            subtitle:
              registerParticipantAccess === 'view'
                ? `View Only · Cash Preset ₹${defaultCashDisplay}`
                : `Cash Payment (₹${defaultCashDisplay})`,
            icon: <UserPlus className="h-5 w-5" />,
            iconToneClassName:
              'bg-emerald-500/15 border-emerald-500/30 text-emerald-300',
            badge:
              registerParticipantAccess === 'view'
                ? 'View Only'
                : `Cash ₹${defaultCashDisplay}`,
            badgeToneClassName:
              registerParticipantAccess === 'view'
                ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200',
            content: (
              <div className="p-6 max-w-2xl">
                {lastCreated && (
                  <div className="mb-5 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-emerald-300">
                        Registered Successfully · {lastCreated.passCode}
                      </p>
                      <p className="text-sm text-white font-medium mt-0.5">
                        {lastCreated.fullName} ({lastCreated.passCode}) · Cash ₹
                        {lastCreated.cashAmount || defaultCashDisplay}
                      </p>
                    </div>
                    {showRegistrationCategory && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveCategoryId('dashboard');
                          setActiveDashboardId('registration');
                        }}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-500 text-neutral-950 text-xs font-semibold cursor-pointer"
                      >
                        View in Registration
                      </button>
                    )}
                  </div>
                )}

                <RegistrationForm
                  event={event}
                  nextSerialNo={nextSerialNo}
                  allowCashPayment={true}
                  readOnly={registerParticipantAccess === 'view'}
                  submittedByLabel={`${
                    currentUser.fullName || currentUser.roleLabel
                  } (@${currentUser.username})`}
                  submitLabel="Register & Collect Cash"
                  externalError={formError}
                  onSubmit={handleStaffSubmit}
                />
              </div>
            ),
          } satisfies SettingsCategoryItem,
        ]
      : []),
    ...(killSwitchAccess !== 'none'
      ? [
          {
            id: 'kill_switch',
            title: 'Registration Kill Switch',
            subtitle: `${
              killSwitchAccess === 'view' ? 'View Only · ' : ''
            }${
              event.registrationOpen
                ? 'Status: Registration Open · Accepting entries'
                : 'Status: Registration Closed (Killed) · Entries locked'
            }`,
            icon: event.registrationOpen ? (
              <Unlock className="h-5 w-5" />
            ) : (
              <Lock className="h-5 w-5" />
            ),
            iconToneClassName: event.registrationOpen
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/15 border-rose-500/30 text-rose-300',
            badge:
              killSwitchAccess === 'view'
                ? 'View Only'
                : event.registrationOpen
                ? 'Open'
                : 'Closed',
            badgeToneClassName:
              killSwitchAccess === 'view'
                ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                : event.registrationOpen
                ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                : 'bg-rose-500/20 border-rose-400/40 text-rose-200',
            content: (
              <fieldset
                disabled={killSwitchAccess !== 'edit'}
                className="p-6 space-y-5 disabled:opacity-90"
              >
                {killSwitchAccess === 'view' && (
                  <div className="px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200 flex items-center gap-2">
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      View Only Mode — You can view Kill Switch status, but toggling or editing messages is locked.
                    </span>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-white/10">
                  <p className="text-xs sm:text-sm text-white/75">
                    Turn off registration once the deadline passes so nobody can register on the home screen.
                  </p>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={event.registrationOpen}
                    onClick={() =>
                      onUpdateEvent((prev) => ({
                        ...prev,
                        registrationOpen: !prev.registrationOpen,
                      }))
                    }
                    className={`min-h-[46px] pl-4 pr-2.5 py-2 rounded-full text-sm font-semibold inline-flex items-center justify-between gap-3 whitespace-nowrap transition-all shrink-0 border ${
                      killSwitchAccess === 'edit'
                        ? 'cursor-pointer active:scale-[0.97]'
                        : 'cursor-not-allowed'
                    } ${
                      event.registrationOpen
                        ? 'bg-[#30D158]/20 border-[#30D158]/50 text-[#30D158]'
                        : 'bg-[#FF453A]/20 border-[#FF453A]/50 text-[#FF453A]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      {event.registrationOpen ? (
                        <Unlock className="h-4 w-4" />
                      ) : (
                        <Lock className="h-4 w-4" />
                      )}
                      <span>
                        {event.registrationOpen
                          ? 'Registration: Open'
                          : 'Registration: Closed (Killed)'}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={`w-[46px] h-[28px] rounded-full p-[2px] flex items-center transition-colors ${
                        event.registrationOpen ? 'bg-[#30D158]' : 'bg-[#FF453A]'
                      }`}
                    >
                      <span
                        className={`h-[24px] w-[24px] rounded-full bg-white shadow-md transition-transform ${
                          event.registrationOpen ? 'translate-x-[18px]' : 'translate-x-0'
                        }`}
                      />
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block">
                    <span className="text-xs font-medium text-white/75">
                      Closed Button Label
                    </span>
                    <input
                      type="text"
                      value={event.registrationClosedLabel}
                      onChange={(e) =>
                        onUpdateEvent((prev) => ({
                          ...prev,
                          registrationClosedLabel: e.target.value,
                        }))
                      }
                      className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-white/75">
                      Closed Message Notice
                    </span>
                    <input
                      type="text"
                      value={event.registrationClosedMessage}
                      onChange={(e) =>
                        onUpdateEvent((prev) => ({
                          ...prev,
                          registrationClosedMessage: e.target.value,
                        }))
                      }
                      className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
                    />
                  </label>
                </div>
              </fieldset>
            ),
          } satisfies SettingsCategoryItem,
        ]
      : []),
    ...(teamRolesAccess !== 'none'
      ? [
          {
            id: 'team_roles',
            title: 'Team Usernames & Role Permissions',
            subtitle: `${
              teamRolesAccess === 'view' ? 'View Only · ' : ''
            }${event.teamUsers.filter((u) => u.active).length} active role user${
              event.teamUsers.filter((u) => u.active).length === 1 ? '' : 's'
            }`,
            icon: <Users className="h-5 w-5" />,
            iconToneClassName:
              'bg-emerald-500/15 border-emerald-500/30 text-emerald-300',
            badge:
              teamRolesAccess === 'view'
                ? 'View Only'
                : `${event.teamUsers.filter((u) => u.active).length} Active`,
            badgeToneClassName:
              teamRolesAccess === 'view'
                ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                : undefined,
            content: (
              <TeamRolesPanel
                event={event}
                readOnly={teamRolesAccess === 'view'}
                onUpdateEvent={onUpdateEvent}
              />
            ),
          } satisfies SettingsCategoryItem,
        ]
      : []),
    ...(scheduleAccess !== 'none'
      ? [
          {
            id: 'schedule',
            title: 'Event Date, Time & Schedule',
            subtitle: `${scheduleAccess === 'view' ? 'View Only · ' : ''}${
              event.dateLabel
            } · ${event.timeLabel} · ${event.schedule.length} schedule items`,
            icon: <Calendar className="h-5 w-5" />,
            iconToneClassName:
              'bg-amber-500/15 border-amber-500/30 text-amber-300',
            badge:
              scheduleAccess === 'view'
                ? 'View Only'
                : `${event.schedule.length} Items`,
            badgeToneClassName:
              scheduleAccess === 'view'
                ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                : undefined,
            content: (
              <ProgramScheduleEditor
                event={event}
                readOnly={scheduleAccess === 'view'}
                onUpdateEvent={onUpdateEvent}
              />
            ),
          } satisfies SettingsCategoryItem,
        ]
      : []),
    ...(showPaymentModeCategory
      ? [
          {
            id: 'payment_mode',
            title: 'Payment Mode, Subject Fees & Razorpay',
            subtitle: `${
              !hasAnyPaymentEdit ? 'View Only · ' : ''
            }Razorpay ${
              event.razorpayMode === 'live' ? 'LIVE' : 'TEST'
            } · Cash: ${
              event.cashUseCalculatedFee !== false
                ? 'Auto Subject Fee'
                : `₹${defaultCashDisplay}`
            } · Form Status: ${event.formStatusLabel || 'Form Status'}`,
            icon: <Banknote className="h-5 w-5" />,
            iconToneClassName:
              'bg-emerald-500/15 border-emerald-500/30 text-emerald-300',
            badge: !hasAnyPaymentEdit
              ? 'View Only'
              : event.subjectPricingMode === 'count_tier'
              ? 'Count Slab'
              : event.subjectPricingMode === 'per_subject'
              ? 'Per-Subject'
              : 'Paired Slab',
            badgeToneClassName: !hasAnyPaymentEdit
              ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
              : undefined,
            content: (
              <PaymentSettingsPanel
                event={event}
                onlineAccess={paymentOnlineAccess}
                cashPresetAccess={paymentCashPresetAccess}
                formStatusAccess={paymentFormStatusAccess}
                onUpdateEvent={onUpdateEvent}
              />
            ),
          } satisfies SettingsCategoryItem,
        ]
      : []),
    ...(showSettingsCategory
      ? [
          {
            id: 'settings',
            title: 'Settings',
            subtitle: `${!hasAnySettingsEdit ? 'View Only · ' : ''}${[
              settingsSwitchBgAccess !== 'none' ? 'Switch & Background' : '',
              settingsLiveWhatsappAccess !== 'none' ? 'Live & WhatsApp' : '',
              settingsScanQrAccess !== 'none' ? 'Scan Link QR' : '',
              settingsParticipantsAccess !== 'none' ? 'Participants' : '',
            ]
              .filter(Boolean)
              .join(' · ')}`,
            icon: <Settings className="h-5 w-5" />,
            badge: !hasAnySettingsEdit ? 'View Only' : undefined,
            badgeToneClassName: !hasAnySettingsEdit
              ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
              : undefined,
            content: (
              <EventSettingsPanel
                event={event}
                participants={participants}
                switchBgAccess={settingsSwitchBgAccess}
                liveWhatsappAccess={settingsLiveWhatsappAccess}
                scanQrAccess={settingsScanQrAccess}
                participantsAccess={settingsParticipantsAccess}
                allowAdminIdentityEdit={false}
                allowExcelExport={
                  currentUser.role !== 'front_office' &&
                  settingsParticipantsAccess === 'edit'
                }
                onUpdateEvent={onUpdateEvent}
                onConfirmPayment={onConfirmPayment}
                onUpdateFormStatus={onUpdateFormStatus}
                onUpdateParticipant={onUpdateParticipant}
                onBackHome={onBackHome}
              />
            ),
          } satisfies SettingsCategoryItem,
        ]
      : []),
  ];

  const isJudgeLiveFocus = useMemo(() => {
    if (currentUser.role !== 'judge') return false;
    if (!stageState.activeLineupId) return false;
    const seat = resolveJudgeSeatStatus(
      event,
      stageState,
      currentUser.username
    );
    return seat.isActiveSeat;
  }, [currentUser.role, currentUser.username, event, stageState]);

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 pb-14 pt-4 sm:pt-6">
      {!isJudgeLiveFocus && (
        <div className="mb-6">
          {/* Top Staff Login Identity & Controls Bar */}
          <div className="ios-glass-card rounded-[26px] bg-gradient-to-r from-[#30D158]/14 via-white/[0.04] to-[#FF9F0A]/10 px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="h-12 w-12 rounded-[15px] bg-gradient-to-br from-[#30D158]/30 to-[#30D158]/10 border border-[#30D158]/40 flex items-center justify-center text-[#30D158] shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]">
                <Building2 className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#30D158]">
                    {currentUser.roleLabel}
                  </p>
                  <span className="px-2.5 py-0.5 rounded-full bg-white/[0.08] border border-white/15 font-mono text-[11px] font-semibold text-[#FFD60A]">
                    @{currentUser.username}
                  </span>
                </div>
                <h1 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate mt-0.5">
                  {currentUser.fullName || currentUser.roleLabel}
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {cloudStatus && (
                <CloudSyncBadge
                  status={cloudStatus}
                  staffUsername={currentUser.username}
                  compact
                />
              )}
              <button
                type="button"
                onClick={onBackHome}
                aria-label="Back to Home"
                className="ios-glass-pill inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-full text-white text-xs font-semibold cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5 text-[#389BFF]" />
                <Home className="h-3.5 w-3.5 text-white/80" />
                <span>Home</span>
              </button>

              <button
                type="button"
                onClick={onSignOut}
                className="ios-glass-pill min-h-[40px] px-3.5 py-1.5 rounded-full text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5 text-[#FF453A]" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {currentUser.role === 'judge' ? (
        <JudgeScoringView
          event={event}
          currentUser={currentUser}
          stageState={stageState}
          serverNow={stageServerNow}
          authToken={authToken || ''}
          onStageStateChange={onStageStateChange}
          onSignOut={onSignOut}
        />
      ) : categories.length === 0 ? (
        <div className="ios-glass-card rounded-[26px] p-8 text-center">
          <p className="text-sm text-white/75">
            No categories or permissions are enabled for{' '}
            <strong className="text-white">@{currentUser.username}</strong>. Please contact Admin.
          </p>
        </div>
      ) : (
        <SettingsCategoryNavigator
          activeCategoryId={activeCategoryId}
          onSelectCategory={handleSelectTopCategory}
          hideActiveHeader={
            (activeCategoryId === 'dashboard' && Boolean(activeDashboardId)) ||
            (activeCategoryId === 'stage_announcer' &&
              Boolean(activeStageSectionId))
          }
          listHeading={`${currentUser.roleLabel || 'Desk'} Controls`}
          categories={categories}
        />
      )}
    </div>
  );
};
