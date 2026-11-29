import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Cloud,
  CreditCard,
  FileText,
  Home,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Megaphone,
  Palette,
  QrCode,
  Radio,
  Settings,
  Type,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  signInWithGoogleCloudSync,
} from '../firebase';
import {
  adminApproveOperatorRequest,
  adminRejectOperatorRequest,
  type CloudOperatorRequestRecord,
  subscribeOperatorRequests,
} from '../services/firestoreSync';
import { showToast } from './ToastNotification';
import { AdminAccountSecurityPanel } from './AdminAccountSecurityPanel';
import {
  DEFAULT_STAGE_STATE,
  getEventAccountBalanceSummary,
  sanitizeRegPrefix,
} from '../data/eventDefaults';
import {
  EventConfig,
  ParticipantRecord,
  PassTier,
  StageState,
} from '../types/event';
import {
  SettingsCategoryGroup,
  SettingsCategoryNavigator,
} from './ConsoleDropdownSection';
import { EventSettingsPanel } from './EventSettingsPanel';
import { FormPdfTemplatePanel } from './FormPdfTemplatePanel';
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
  type ScrutinyTab,
} from './RegistrationScrutinyPanel';
import { ReportsPanel } from './ReportsPanel';
import { StageAnnouncerPanel } from './StageAnnouncerPanel';
import { TeamRolesPanel } from './TeamRolesPanel';
import { UiTextCustomizerPanel } from './UiTextCustomizerPanel';
import { CloudSyncBadge, type CloudSyncStatus } from './CloudSyncBadge';

interface OrganizerConsoleProps {
  event: EventConfig;
  participants: ParticipantRecord[];
  nextSerialNo: number;
  loggedInUsername: string;
  initialAdminToken?: string | null;
  cloudStatus?: CloudSyncStatus;
  stageState?: StageState;
  stageServerNow?: number;
  onStageStateChange?: (nextState: StageState) => void;
  onAdminTokenChange?: (token: string | null) => void;
  onAdminIdentitySaved?: (username: string, deskName: string) => void;
  onUpdateEvent: (updater: (prev: EventConfig) => EventConfig) => void;
  onRegisterByAdmin: (
    data: RegistrationSubmission
  ) => { ok: true; record: ParticipantRecord } | { ok: false; error: string };
  onConfirmPayment: (participantId: string) => void;
  onUpdateFormStatus: (participantId: string, formStatus: string) => void;
  onUpdateParticipant: (
    participantId: string,
    updates: Partial<ParticipantRecord>
  ) => void;
  onDeleteParticipant: (participantId: string) => void;
  onAddWalkIn: (
    fullName: string,
    phone: string,
    email: string,
    tier: PassTier
  ) => void;
  onSignOut: () => void;
  onBackHome: () => void;
}

export const OrganizerConsole: React.FC<OrganizerConsoleProps> = ({
  event,
  participants,
  nextSerialNo,
  loggedInUsername,
  initialAdminToken = null,
  cloudStatus,
  stageState = DEFAULT_STAGE_STATE,
  stageServerNow = Date.now(),
  onStageStateChange = () => {},
  onAdminTokenChange,
  onAdminIdentitySaved,
  onUpdateEvent,
  onRegisterByAdmin,
  onConfirmPayment,
  onUpdateFormStatus,
  onUpdateParticipant,
  onDeleteParticipant,
  onSignOut,
  onBackHome,
}) => {
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [activeDashboardId, setActiveDashboardId] = useState<string | null>(null);
  const [activeSettingId, setActiveSettingId] = useState<string | null>(null);
  const [activeStageSectionId, setActiveStageSectionId] = useState<
    string | null
  >(null);
  const [adminToken, setInternalAdminToken] = useState<string | null>(
    initialAdminToken
  );
  const [pendingCloudRequests, setPendingCloudRequests] = useState<
    CloudOperatorRequestRecord[]
  >([]);
  const [cloudActionBusyUid, setCloudActionBusyUid] = useState<string | null>(
    null
  );
  const [cloudConnectBusy, setCloudConnectBusy] = useState(false);
  const [scrutinyFocusBucket, setScrutinyFocusBucket] =
    useState<ScrutinyTab | null>(null);
  const [scrutinyFocusPassCode, setScrutinyFocusPassCode] = useState<
    string | null
  >(null);
  const [prizeActionBusyId, setPrizeActionBusyId] = useState<string | null>(
    null
  );

  useEffect(() => {
    setInternalAdminToken(initialAdminToken);
  }, [initialAdminToken]);

  useEffect(() => {
    if (!cloudStatus?.authReady || !cloudStatus.user || !cloudStatus.isAdmin) {
      setPendingCloudRequests([]);
      return;
    }
    const unsub = subscribeOperatorRequests(
      (list) => setPendingCloudRequests(list.filter((r) => r.status === 'pending')),
      () => {}
    );
    return () => unsub();
  }, [cloudStatus?.authReady, cloudStatus?.user, cloudStatus?.isAdmin]);

  const setAdminToken = (next: string | null) => {
    setInternalAdminToken(next);
    if (onAdminTokenChange) {
      onAdminTokenChange(next);
    }
  };

  const handleSelectTopCategory = (id: string | null) => {
    setActiveCategoryId(id);
    if (id !== 'dashboard') {
      setActiveDashboardId(null);
      setActiveStageSectionId(null);
      setScrutinyFocusBucket(null);
      setScrutinyFocusPassCode(null);
    }
    if (id !== 'settings') {
      setActiveSettingId(null);
    }
  };

  const handleSelectDashboardCategory = (id: string | null) => {
    setActiveDashboardId(id);
    if (id !== 'stage_announcer') {
      setActiveStageSectionId(null);
    }
    if (id !== 'registration') {
      setScrutinyFocusBucket(null);
      setScrutinyFocusPassCode(null);
    }
  };

  const handleReportsTogglePrizeGiven = async (
    lineupItemId: string,
    prizeTitle: string,
    nextGiven: boolean
  ) => {
    if (!adminToken) {
      showToast({
        title: 'Admin Session Required',
        message: 'Please sign in again to update prize handover.',
        variant: 'warning',
        dedupeKey: 'reports-prize-auth',
      });
      return;
    }
    setPrizeActionBusyId(lineupItemId);
    try {
      const res = await fetch('/api/admin/stage/prize-award', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          lineupItemId,
          prizeTitle,
          given: nextGiven,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        stageState?: StageState;
      };
      if (!res.ok || !data.ok || !data.stageState) {
        showToast({
          title: 'Prize Update Failed',
          message: data.error || 'Could not update prize handover.',
          variant: 'error',
          dedupeKey: `reports-prize-err-${lineupItemId}`,
        });
        return;
      }
      onStageStateChange(data.stageState);
      showToast({
        title: nextGiven ? 'Prize Marked Given' : 'Prize Marked Pending',
        message: `${prizeTitle} updated.`,
        variant: 'success',
        dedupeKey: `reports-prize-ok-${lineupItemId}`,
      });
    } catch {
      showToast({
        title: 'Network Error',
        message: 'Could not reach server to update prize handover.',
        variant: 'error',
        dedupeKey: `reports-prize-net-${lineupItemId}`,
      });
    } finally {
      setPrizeActionBusyId(null);
    }
  };

  const [cashFormError, setCashFormError] = useState('');
  const [lastCreatedCash, setLastCreatedCash] =
    useState<ParticipantRecord | null>(null);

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

  const expectedAdminUsername = (
    event.organizerUsername ||
    loggedInUsername ||
    'admin'
  ).trim();

  const defaultCashDisplay =
    (event.defaultCashAmount || event.registrationFee || '100').trim() ||
    '100';

  const handleAdminCashSubmit = (data: RegistrationSubmission) => {
    setCashFormError('');
    const res = onRegisterByAdmin(data);
    if (!res.ok) {
      setCashFormError(res.error);
      return res;
    }
    setLastCreatedCash(res.record);
    return res;
  };

  const settingsGroups: SettingsCategoryGroup[] = [
    {
      id: 'appearance',
      heading: 'Appearance & Home Screen',
      hint: 'Poster & Theme',
      items: [
        {
          id: 'home_appearance',
          title: 'Home Poster, Colors & Labels',
          subtitle: 'Hero poster image, backdrop color, text sizes & switch labels',
          icon: <Palette className="h-5 w-5" />,
          iconToneClassName:
            'bg-[#389BFF]/18 border-[#389BFF]/35 text-[#389BFF]',
          badge:
            event.backdropMode === 'poster'
              ? event.customPosterUrl
                ? 'Custom Poster'
                : 'Poster On'
              : event.backdropMode === 'solid'
              ? 'Solid Color'
              : 'Gradient',
          content: (
            <EventSettingsPanel
              section="appearance"
              event={event}
              participants={participants}
              adminUsername={expectedAdminUsername}
              onUpdateEvent={onUpdateEvent}
              onConfirmPayment={onConfirmPayment}
              onUpdateFormStatus={onUpdateFormStatus}
              onUpdateParticipant={onUpdateParticipant}
              onDeleteParticipant={onDeleteParticipant}
              onBackHome={onBackHome}
            />
          ),
        },
        {
          id: 'ui_texts',
          title: 'Complete UI Text & Labels Editor',
          subtitle:
            'Edit every label, form question (#1–#10), button, placeholder, payment text, pass portal & PDF caption',
          icon: <Type className="h-5 w-5" />,
          iconToneClassName:
            'bg-[#389BFF]/18 border-[#389BFF]/35 text-[#389BFF]',
          badge: `${
            Object.keys(event.uiTexts || {}).length > 0
              ? `${Object.keys(event.uiTexts || {}).length} Edited`
              : 'All Texts'
          }`,
          badgeToneClassName:
            'bg-[#389BFF]/18 border-[#389BFF]/35 text-[#389BFF]',
          content: (
            <UiTextCustomizerPanel
              event={event}
              onUpdateEvent={onUpdateEvent}
            />
          ),
        },
      ],
    },
    {
      id: 'event_live',
      heading: 'Event, Schedule & Community',
      hint: 'Program & Links',
      items: [
        {
          id: 'event_schedule',
          title: 'Event Date, Venue & Program Schedule',
          subtitle: `${event.dateLabel} · ${event.timeLabel} · ${event.schedule.length} schedule items`,
          icon: <Calendar className="h-5 w-5" />,
          iconToneClassName:
            'bg-[#FF9F0A]/18 border-[#FF9F0A]/35 text-[#FFD60A]',
          badge: `${event.schedule.length} Items`,
          content: (
            <ProgramScheduleEditor
              event={event}
              onUpdateEvent={onUpdateEvent}
            />
          ),
        },
        {
          id: 'live_whatsapp',
          title: 'Facebook Live & WhatsApp Community',
          subtitle: `Live: ${
            event.facebookLiveUrl ? 'Link Set' : 'Not set'
          } · Community: ${
            event.whatsappCommunityUrl || event.whatsappNumber
              ? 'Ready'
              : 'Optional'
          }`,
          icon: <Radio className="h-5 w-5" />,
          iconToneClassName:
            'bg-[#30D158]/18 border-[#30D158]/35 text-[#30D158]',
          badge: event.facebookLiveUrl ? 'Live Ready' : 'Configure',
          content: (
            <EventSettingsPanel
              section="live_whatsapp"
              showEventVenueInLiveTab={false}
              showRegPrefixInLiveTab={false}
              allowAdminIdentityEdit={false}
              event={event}
              participants={participants}
              adminUsername={expectedAdminUsername}
              onUpdateEvent={onUpdateEvent}
              onConfirmPayment={onConfirmPayment}
              onUpdateFormStatus={onUpdateFormStatus}
              onUpdateParticipant={onUpdateParticipant}
              onDeleteParticipant={onDeleteParticipant}
              onBackHome={onBackHome}
            />
          ),
        },
      ],
    },
    {
      id: 'registration_pdf',
      heading: 'Registration, PDF & Sharing',
      hint: 'Prefix, QR & PDF',
      items: [
        {
          id: 'reg_qr',
          title: 'Unique Reg. Prefix & Public Scan QR',
          subtitle: `Prefix: ${sanitizeRegPrefix(
            event.uniqueRegPrefix
          )}-xxxx · Shareable portal link & printable QR`,
          icon: <QrCode className="h-5 w-5" />,
          iconToneClassName:
            'bg-[#30D158]/18 border-[#30D158]/35 text-[#30D158]',
          badge: sanitizeRegPrefix(event.uniqueRegPrefix),
          badgeToneClassName:
            'bg-[#FF9F0A]/18 border-[#FF9F0A]/35 text-[#FFD60A]',
          content: (
            <EventSettingsPanel
              section="reg_qr"
              allowAdminIdentityEdit={true}
              event={event}
              participants={participants}
              adminUsername={expectedAdminUsername}
              onUpdateEvent={onUpdateEvent}
              onConfirmPayment={onConfirmPayment}
              onUpdateFormStatus={onUpdateFormStatus}
              onUpdateParticipant={onUpdateParticipant}
              onDeleteParticipant={onDeleteParticipant}
              onBackHome={onBackHome}
            />
          ),
        },
        {
          id: 'form_pdf',
          title: 'Form PDF Auto-Fill Template',
          subtitle:
            'Upload multi-page PDF · Page 1 auto-fills form · Pages 2–N stamp Unique Reg. No.',
          icon: <FileText className="h-5 w-5" />,
          iconToneClassName:
            'bg-[#30D158]/18 border-[#30D158]/35 text-[#30D158]',
          badge: 'PDF Auto-Fill',
          badgeToneClassName:
            'bg-[#30D158]/18 border-[#30D158]/35 text-[#30D158]',
          content: (
            <FormPdfTemplatePanel
              event={event}
              sampleParticipant={participants[0]}
              adminToken={adminToken}
              onAdminTokenChange={setAdminToken}
            />
          ),
        },
      ],
    },
    {
      id: 'payments',
      heading: 'Payments & Form Status',
      hint: 'Fees, Gateway & Cash',
      items: [
        {
          id: 'payment_mode',
          title: 'Payment Mode, Subject Fees & Razorpay',
          subtitle: `Pricing: ${
            event.subjectPricingMode === 'count_tier'
              ? 'Custom Count Slab'
              : event.subjectPricingMode === 'per_subject'
              ? 'Per-Subject Sum'
              : 'Paired Slab'
          } · Online: ${
            event.upiEnabled
              ? event.activeOnlinePaymentMode === 'qr'
                ? 'Custom QR'
                : event.activeOnlinePaymentMode === 'gateway'
                ? `Razorpay ${event.razorpayMode === 'live' ? 'LIVE' : 'TEST'}`
                : 'UPI Redirect'
              : 'Off'
          } · Cash: ${
            event.cashUseCalculatedFee !== false
              ? 'Auto Fee'
              : `₹${defaultCashDisplay}`
          }`,
          icon: <Banknote className="h-5 w-5" />,
          iconToneClassName:
            'bg-[#30D158]/18 border-[#30D158]/35 text-[#30D158]',
          badge:
            event.subjectPricingMode === 'count_tier'
              ? 'Count Slab'
              : event.subjectPricingMode === 'per_subject'
              ? 'Per-Subject'
              : 'Paired Slab',
          content: (
            <PaymentSettingsPanel
              event={event}
              externalAdminToken={adminToken}
              hidePasscodeChange={true}
              onAdminTokenChange={setAdminToken}
              onUpdateEvent={onUpdateEvent}
            />
          ),
        },
      ],
    },
    {
      id: 'team_security',
      heading: 'Team & Admin Security',
      hint: 'Access & Keys',
      items: [
        {
          id: 'team_roles',
          title: 'Team Usernames & Role Permissions',
          subtitle: `${
            event.teamUsers.filter((u) => u.active).length
          } active role user${
            event.teamUsers.filter((u) => u.active).length === 1 ? '' : 's'
          } · Google Cloud Sync Approvals & Category Access`,
          icon: <Users className="h-5 w-5" />,
          iconToneClassName:
            pendingCloudRequests.length > 0
              ? 'bg-[#FF9F0A]/18 border-[#FF9F0A]/45 text-[#FFD60A]'
              : 'bg-[#30D158]/18 border-[#30D158]/35 text-[#30D158]',
          badge:
            pendingCloudRequests.length > 0
              ? `${pendingCloudRequests.length} Pending Approval`
              : `${event.teamUsers.filter((u) => u.active).length} Active`,
          badgeToneClassName:
            pendingCloudRequests.length > 0
              ? 'bg-[#FF9F0A]/25 border-[#FF9F0A]/50 text-[#FFD60A]'
              : undefined,
          content: (
            <TeamRolesPanel
              event={event}
              adminToken={adminToken}
              cloudStatus={cloudStatus}
              onUpdateEvent={onUpdateEvent}
            />
          ),
        },
        {
          id: 'admin_security',
          title: 'Admin Name, Passcode & Master Key',
          subtitle: `Name: ${
            event.organizerDeskName?.trim() || 'Admin Control Desk'
          } · ID: @${expectedAdminUsername} · Master Recovery Key`,
          icon: <KeyRound className="h-5 w-5" />,
          iconToneClassName:
            'bg-[#FF9F0A]/18 border-[#FF9F0A]/35 text-[#FFD60A]',
          badge: 'Security',
          badgeToneClassName:
            'bg-[#FF9F0A]/18 border-[#FF9F0A]/35 text-[#FFD60A]',
          content: (
            <AdminAccountSecurityPanel
              event={event}
              adminToken={adminToken}
              onAdminTokenChange={setAdminToken}
              onUpdateEvent={onUpdateEvent}
              onAdminIdentitySaved={onAdminIdentitySaved}
            />
          ),
        },
      ],
    },
  ];

  const dashboardGroups: SettingsCategoryGroup[] = [
    {
      id: 'analytics_reports',
      heading: 'Reports & Insights',
      hint: 'All Reports & Excel',
      items: [
        {
          id: 'reports',
          title: 'Reports & Analytics',
          subtitle: `${participants.length} entries · Account Balance, Income & Expenses, Division, Subject (#9 & #10) & Desk Reports`,
          icon: <BarChart3 className="h-5 w-5" />,
          iconToneClassName:
            'bg-[#389BFF]/18 border-[#389BFF]/35 text-[#389BFF]',
          badge: 'All Reports',
          badgeToneClassName:
            'bg-[#389BFF]/18 border-[#389BFF]/35 text-[#389BFF]',
          content: (
            <ReportsPanel
              event={event}
              participants={participants}
              stageState={stageState}
              isAdmin={true}
              onNavigateToBucket={(bucket) => {
                setScrutinyFocusPassCode(null);
                setScrutinyFocusBucket(bucket);
                setActiveDashboardId('registration');
              }}
              onOpenParticipant={(passCode) => {
                setScrutinyFocusBucket(null);
                setScrutinyFocusPassCode(passCode);
                setActiveDashboardId('registration');
              }}
              onOpenStageResults={() => {
                setActiveDashboardId('stage_announcer');
                setActiveStageSectionId('results_scores');
              }}
              onOpenStagePlan={() => {
                setActiveDashboardId('stage_announcer');
                setActiveStageSectionId('plan_event');
              }}
              onTogglePrizeGiven={handleReportsTogglePrizeGiven}
              prizeActionBusyId={prizeActionBusyId}
            />
          ),
        },
      ],
    },
    {
      id: 'records_payments',
      heading: 'Registrations & Payments',
      hint: 'Scrutiny & Verification',
      items: [
        {
          id: 'registration',
          title: 'Registration',
          subtitle: `Processing (${scrutinyCounts.processing}) · Verified (${scrutinyCounts.verified}) · Correction (${scrutinyCounts.correction}) · Rejected (${scrutinyCounts.rejected})`,
          icon: <ClipboardCheck className="h-5 w-5" />,
          iconToneClassName:
            scrutinyCounts.processing > 0
              ? 'bg-[#FF453A]/18 border-[#FF453A]/35 text-[#FF6961]'
              : 'bg-[#30D158]/18 border-[#30D158]/35 text-[#30D158]',
          badge:
            scrutinyCounts.processing > 0
              ? `${scrutinyCounts.processing} Processing`
              : `${participants.length} Forms`,
          badgeToneClassName:
            scrutinyCounts.processing > 0
              ? 'bg-[#FF453A]/20 border-[#FF453A]/40 text-[#FF6961]'
              : 'bg-[#30D158]/18 border-[#30D158]/35 text-[#30D158]',
          content: (
            <RegistrationScrutinyPanel
              event={event}
              participants={participants}
              adminUsername={expectedAdminUsername}
              focusedBucket={scrutinyFocusBucket}
              focusedPassCode={scrutinyFocusPassCode}
              onClearFocusFilter={() => {
                setScrutinyFocusBucket(null);
                setScrutinyFocusPassCode(null);
              }}
              onConfirmPayment={onConfirmPayment}
              onUpdateFormStatus={onUpdateFormStatus}
              onUpdateParticipant={onUpdateParticipant}
              onDeleteParticipant={onDeleteParticipant}
            />
          ),
        },
        {
          id: 'pending_payments',
          title: 'Payment Verification & Accounts',
          subtitle:
            'Account Balance · Online Auto-Verified · Cash Ledger · Income & Expenses',
          icon: <CreditCard className="h-5 w-5" />,
          iconToneClassName:
            accountBalance.netBalance < 0
              ? 'bg-[#FF453A]/18 border-[#FF453A]/35 text-[#FF6961]'
              : 'bg-[#30D158]/18 border-[#30D158]/35 text-[#30D158]',
          badge: `Balance ${formattedNetBalance}`,
          badgeToneClassName:
            accountBalance.netBalance < 0
              ? 'bg-[#FF453A]/20 border-[#FF453A]/40 text-[#FF6961]'
              : 'bg-[#30D158]/18 border-[#30D158]/35 text-[#30D158]',
          content: (
            <PendingPaymentsPanel
              event={event}
              participants={participants}
              allowExcelExport={true}
              currentOperatorLabel={`${
                event.organizerDeskName?.trim() || 'Admin Control Desk'
              } (@${expectedAdminUsername})`}
              onConfirmPayment={onConfirmPayment}
              onUpdateParticipant={onUpdateParticipant}
              onUpdateEvent={onUpdateEvent}
            />
          ),
        },
      ],
    },
    {
      id: 'stage_judging',
      heading: 'Live Stage, Announcer & Judges',
      hint: 'Lineup, Judges & Results',
      items: [
        {
          id: 'stage_announcer',
          title: 'Stage, Announcer & Judges',
          subtitle: `${
            stageState.config.eventEnded ? 'Event Ended · ' : ''
          }Subject/Class Lineup (${stageState.lineup.length}) · ${
            stageState.config.maxActiveJudges
          } Active Judge Seats · Results & Prize Giving`,
          icon: <Megaphone className="h-5 w-5" />,
          iconToneClassName: stageState.config.eventEnded
            ? 'bg-rose-500/20 border-rose-400/40 text-rose-200'
            : stageState.activeLineupId
            ? 'bg-[#30D158]/18 border-[#30D158]/35 text-[#30D158]'
            : 'bg-[#FF9F0A]/18 border-[#FF9F0A]/35 text-[#FFD60A]',
          badge: stageState.config.eventEnded
            ? 'Event Ended'
            : stageState.activeLineupId
            ? 'Live On Stage'
            : `${stageState.config.maxActiveJudges} Judges`,
          badgeToneClassName: stageState.config.eventEnded
            ? 'bg-rose-500/20 border-rose-400/40 text-rose-200'
            : stageState.activeLineupId
            ? 'bg-[#30D158]/20 border-[#30D158]/40 text-[#30D158]'
            : 'bg-[#FF9F0A]/18 border-[#FF9F0A]/35 text-[#FFD60A]',
          content: (
            <StageAnnouncerPanel
              event={event}
              participants={participants}
              stageState={stageState}
              serverNow={stageServerNow}
              authToken={adminToken}
              isAdmin={true}
              allowExcelExport={true}
              activeSectionId={activeStageSectionId}
              onSelectSection={setActiveStageSectionId}
              onStageStateChange={onStageStateChange}
            />
          ),
        },
      ],
    },
  ];

  const topLevelGroups: SettingsCategoryGroup[] = [
    {
      id: 'operations',
      heading: 'Dashboard & Desk',
      hint: 'Daily Operations',
      items: [
        {
          id: 'dashboard',
          title: 'Dashboard',
          subtitle: `Reports · Registration (${participants.length}) · Accounts (${formattedNetBalance}) · Stage & Judges`,
          icon: <LayoutDashboard className="h-5 w-5" />,
          iconToneClassName:
            'bg-[#389BFF]/18 border-[#389BFF]/35 text-[#389BFF]',
          badge: '4 Sub-categories',
          badgeToneClassName:
            'bg-[#389BFF]/18 border-[#389BFF]/35 text-[#389BFF]',
          content: (
            <SettingsCategoryNavigator
              nested={true}
              backLabel="Dashboard"
              activeCategoryId={activeDashboardId}
              onSelectCategory={handleSelectDashboardCategory}
              hideActiveHeader={
                activeDashboardId === 'stage_announcer' &&
                Boolean(activeStageSectionId)
              }
              groups={dashboardGroups}
            />
          ),
        },
        {
          id: 'register_participant',
          title: 'Register Participant (Cash)',
          subtitle: `Cash Payment (₹${defaultCashDisplay})`,
          icon: <UserPlus className="h-5 w-5" />,
          iconToneClassName:
            'bg-[#30D158]/18 border-[#30D158]/35 text-[#30D158]',
          badge: `Cash ₹${defaultCashDisplay}`,
          badgeToneClassName:
            'bg-[#30D158]/18 border-[#30D158]/35 text-[#30D158]',
          content: (
            <div className="p-4 sm:p-6 max-w-2xl">
              {lastCreatedCash && (
                <div className="ios-glass-subcard mb-5 p-4 rounded-[20px] bg-[#30D158]/[0.1] border-[#30D158]/35 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#30D158]">
                      Registered Successfully · {lastCreatedCash.passCode}
                    </p>
                    <p className="text-sm text-white font-medium mt-0.5">
                      {lastCreatedCash.fullName} ({lastCreatedCash.passCode}) ·{' '}
                      Cash ₹{lastCreatedCash.cashAmount || defaultCashDisplay}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCategoryId('dashboard');
                      setActiveDashboardId('registration');
                    }}
                    className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold cursor-pointer"
                  >
                    Open Registration
                  </button>
                </div>
              )}

              <RegistrationForm
                event={event}
                nextSerialNo={nextSerialNo}
                allowCashPayment={true}
                submittedByLabel={`${
                  event.organizerDeskName?.trim() || 'Admin Control Desk'
                } (@${expectedAdminUsername})`}
                submitLabel="Register & Collect Cash"
                externalError={cashFormError}
                onSubmit={handleAdminCashSubmit}
              />
            </div>
          ),
        },
        {
          id: 'kill_switch',
          title: 'Registration Kill Switch',
          subtitle: event.registrationOpen
            ? 'Status: Registration Open · Accepting entries'
            : 'Status: Registration Closed (Killed) · Entries locked',
          icon: event.registrationOpen ? (
            <Unlock className="h-5 w-5" />
          ) : (
            <Lock className="h-5 w-5" />
          ),
          iconToneClassName: event.registrationOpen
            ? 'bg-[#30D158]/18 border-[#30D158]/35 text-[#30D158]'
            : 'bg-[#FF453A]/18 border-[#FF453A]/35 text-[#FF6961]',
          badge: event.registrationOpen ? 'Open' : 'Closed',
          badgeToneClassName: event.registrationOpen
            ? 'bg-[#30D158]/20 border-[#30D158]/40 text-[#30D158]'
            : 'bg-[#FF453A]/20 border-[#FF453A]/40 text-[#FF6961]',
          content: (
            <div className="p-4 sm:p-6">
              <div className="ios-glass-subcard rounded-[20px] p-5 space-y-5">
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
                    className={`min-h-[46px] pl-4 pr-2.5 py-2 rounded-full text-sm font-semibold inline-flex items-center justify-between gap-3 whitespace-nowrap transition-all active:scale-[0.97] cursor-pointer shrink-0 border ${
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
                          event.registrationOpen
                            ? 'translate-x-[18px]'
                            : 'translate-x-0'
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
                      placeholder="Registration Closed"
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
                      placeholder="Registration timeline has ended."
                      className="ios-input mt-1.5 w-full min-h-[44px] px-3.5 text-sm"
                    />
                  </label>
                </div>
              </div>
            </div>
          ),
        },
      ],
    },
    {
      id: 'configuration',
      heading: 'Settings & System',
      hint: 'All Settings in 1 Place',
      items: [
        {
          id: 'settings',
          title: 'Settings',
          subtitle:
            'Appearance · UI Texts · Schedule & Venue · Live & WhatsApp · Reg. Prefix & QR · PDF · Payments · Team & Cloud Approvals · Admin Security',
          icon: <Settings className="h-5 w-5" />,
          iconToneClassName:
            pendingCloudRequests.length > 0
              ? 'bg-[#FF9F0A]/18 border-[#FF9F0A]/45 text-[#FFD60A]'
              : 'bg-[#389BFF]/18 border-[#389BFF]/35 text-[#389BFF]',
          badge:
            pendingCloudRequests.length > 0
              ? `${pendingCloudRequests.length} Cloud Request${
                  pendingCloudRequests.length > 1 ? 's' : ''
                }`
              : '9 Categories',
          badgeToneClassName:
            pendingCloudRequests.length > 0
              ? 'bg-[#FF9F0A]/25 border-[#FF9F0A]/50 text-[#FFD60A]'
              : 'bg-[#389BFF]/18 border-[#389BFF]/35 text-[#389BFF]',
          content: (
            <SettingsCategoryNavigator
              nested={true}
              backLabel="Settings"
              activeCategoryId={activeSettingId}
              onSelectCategory={setActiveSettingId}
              groups={settingsGroups}
            />
          ),
        },
      ],
    },
  ];

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 pb-14 pt-4 sm:pt-6">
      <div className="mb-6">
        {/* Top Organizer Login Identity & Controls Bar */}
        <div className="ios-glass-card rounded-[26px] bg-gradient-to-r from-[#FF9F0A]/14 via-white/[0.04] to-[#30D158]/10 px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="h-12 w-12 rounded-[15px] bg-gradient-to-br from-[#FF9F0A]/30 to-[#FF9F0A]/10 border border-[#FF9F0A]/40 flex items-center justify-center text-[#FFD60A] shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]">
              <Building2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#FFD60A]">
                  Organizer Admin
                </p>
                <span className="px-2.5 py-0.5 rounded-full bg-white/[0.08] border border-white/15 font-mono text-[11px] font-semibold text-[#FFD60A]">
                  @{expectedAdminUsername}
                </span>
              </div>
              <h1 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate mt-0.5">
                {event.organizerDeskName?.trim() || 'Admin Control Desk'}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {cloudStatus && <CloudSyncBadge status={cloudStatus} />}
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

      {cloudStatus?.authReady && !cloudStatus.checking && !cloudStatus.user && (
        <div className="mb-5 ios-glass-card rounded-[22px] border border-[#389BFF]/35 bg-[#389BFF]/[0.09] px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-semibold text-white inline-flex items-center gap-2">
              <Cloud className="h-4 w-4 text-[#389BFF] shrink-0" />
              <span>Connect Admin Google for Instant Multi-Device Sync &amp; Staff Approvals</span>
            </p>
            <p className="text-[11px] sm:text-xs text-white/70 mt-0.5">
              Sign in with <span className="font-mono text-[#8EC8FF]">{BOOTSTRAPPED_ADMIN_EMAIL}</span> so you can see and approve staff Cloud Sync requests directly from here.
            </p>
          </div>
          <button
            type="button"
            disabled={cloudConnectBusy}
            onClick={() => {
              setCloudConnectBusy(true);
              void signInWithGoogleCloudSync()
                .catch((err) => {
                  const msg = err instanceof Error ? err.message : 'Google sign-in cancelled.';
                  if (!msg.includes('popup-closed-by-user')) {
                    showToast({
                      title: 'Google Sign-In Failed',
                      message: msg,
                      variant: 'warning',
                      dedupeKey: 'org-connect-google-err',
                    });
                  }
                })
                .finally(() => setCloudConnectBusy(false));
            }}
            className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#389BFF] hover:bg-[#52A8FF] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Cloud className="h-3.5 w-3.5" />
            <span>{cloudConnectBusy ? 'Connecting...' : 'Connect Admin Google'}</span>
          </button>
        </div>
      )}

      {cloudStatus?.isAdmin &&
        cloudStatus.user &&
        pendingCloudRequests.length > 0 && (
          <div className="mb-5 ios-glass-card rounded-[24px] border border-[#FF9F0A]/45 bg-[#FF9F0A]/[0.12] p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold text-[#FFD60A] inline-flex items-center gap-2">
                  <Cloud className="h-4 w-4 shrink-0" />
                  <span>
                    {pendingCloudRequests.length} Staff Cloud Sync Request
                    {pendingCloudRequests.length > 1 ? 's' : ''} Waiting for Approval
                  </span>
                </p>
                <p className="text-[11px] text-white/75 mt-0.5">
                  Approve below to turn on instant live sync on their device, or open Team Roles to manage all connected devices.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveCategoryId('settings');
                  setActiveSettingId('team_roles');
                }}
                className="ios-glass-pill min-h-[34px] px-3.5 py-1 rounded-full text-xs font-semibold text-white cursor-pointer"
              >
                Open Team Roles
              </button>
            </div>

            <div className="space-y-2">
              {pendingCloudRequests.map((reqItem) => (
                <div
                  key={reqItem.uid}
                  className="rounded-[16px] border border-white/15 bg-black/35 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">
                      {reqItem.displayName || reqItem.email}
                    </p>
                    <p className="text-xs text-white/70 truncate">
                      {reqItem.email}
                      {reqItem.requestedStaffUsername
                        ? ` · @${reqItem.requestedStaffUsername}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={cloudActionBusyUid === reqItem.uid}
                      onClick={() => {
                        if (!cloudStatus.user) return;
                        setCloudActionBusyUid(reqItem.uid);
                        void adminApproveOperatorRequest(
                          cloudStatus.user,
                          reqItem
                        )
                          .then(() => {
                            showToast({
                              title: 'Cloud Sync Approved',
                              message: `${reqItem.email} can now sync live across devices.`,
                              variant: 'success',
                              dedupeKey: `org-approve-${reqItem.uid}`,
                            });
                          })
                          .catch(() => {
                            showToast({
                              title: 'Approval Failed',
                              message: 'Could not approve request. Please retry.',
                              variant: 'error',
                              dedupeKey: `org-approve-err-${reqItem.uid}`,
                            });
                          })
                          .finally(() => setCloudActionBusyUid(null));
                      }}
                      className="min-h-[36px] px-4 py-1.5 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>
                        {cloudActionBusyUid === reqItem.uid
                          ? 'Approving...'
                          : 'Approve Cloud Sync'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={cloudActionBusyUid === reqItem.uid}
                      onClick={() => {
                        setCloudActionBusyUid(reqItem.uid);
                        void adminRejectOperatorRequest(reqItem.uid)
                          .then(() => {
                            showToast({
                              title: 'Request Rejected',
                              message: `${reqItem.email} was rejected.`,
                              variant: 'info',
                              dedupeKey: `org-reject-${reqItem.uid}`,
                            });
                          })
                          .catch(() => {
                            showToast({
                              title: 'Reject Failed',
                              message: 'Could not reject request.',
                              variant: 'error',
                              dedupeKey: `org-reject-err-${reqItem.uid}`,
                            });
                          })
                          .finally(() => setCloudActionBusyUid(null));
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-full bg-[#FF453A]/15 hover:bg-[#FF453A]/25 border border-[#FF453A]/35 text-[#FF6961] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

      <SettingsCategoryNavigator
        activeCategoryId={activeCategoryId}
        onSelectCategory={handleSelectTopCategory}
        hideActiveHeader={
          (activeCategoryId === 'dashboard' && Boolean(activeDashboardId)) ||
          (activeCategoryId === 'settings' && Boolean(activeSettingId))
        }
        groups={topLevelGroups}
      />
    </div>
  );
};

