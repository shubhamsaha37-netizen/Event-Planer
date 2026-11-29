import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Edit3,
  KeyRound,
  Lock,
  Power,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Unlock,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ADMIN_CATEGORY_PERMISSION_TREE,
  deriveCategoryAccessFromLegacy,
  deriveLegacyPermissionsFromCategoryAccess,
  getCategoryHeaderAccess,
  ROLE_CATEGORY_PRESETS,
  ROLE_PRESETS,
} from '../data/eventDefaults';
import {
  CategoryAccessMap,
  EventConfig,
  StaffRolePreset,
  TeamUser,
} from '../types/event';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  signInWithGoogleCloudSync,
  signOutGoogleCloudSync,
} from '../firebase';
import type { CloudSyncStatus } from './CloudSyncBadge';
import {
  adminApproveOperatorRequest,
  adminRejectOperatorRequest,
  adminRemoveOperator,
  adminToggleOperatorActive,
  type CloudOperatorRequestRecord,
  type CloudOperatorRoleRecord,
  subscribeOperatorRequests,
  subscribeOperatorsList,
} from '../services/firestoreSync';
import { showToast } from './ToastNotification';
import { CategoryPermissionEditor } from './CategoryPermissionEditor';

interface TeamRolesPanelProps {
  event: EventConfig;
  readOnly?: boolean;
  adminToken?: string | null;
  cloudStatus?: CloudSyncStatus;
  onUpdateEvent: (updater: (prev: EventConfig) => EventConfig) => void;
}

function summarizeCategoryAccess(accessMap: CategoryAccessMap): string {
  const parts: string[] = [];
  for (const cat of ADMIN_CATEGORY_PERMISSION_TREE) {
    const level = getCategoryHeaderAccess(accessMap, cat);
    if (level === 'edit') {
      parts.push(`${cat.label} (Edit)`);
    } else if (level === 'view') {
      parts.push(`${cat.label} (View)`);
    }
  }
  return parts.length > 0 ? parts.join(' · ') : 'None assigned';
}

export const TeamRolesPanel: React.FC<TeamRolesPanelProps> = ({
  event,
  readOnly = false,
  adminToken = null,
  cloudStatus,
  onUpdateEvent,
}) => {
  const [cloudRequests, setCloudRequests] = useState<
    CloudOperatorRequestRecord[]
  >([]);
  const [cloudOperators, setCloudOperators] = useState<
    CloudOperatorRoleRecord[]
  >([]);
  const [cloudActionBusyUid, setCloudActionBusyUid] = useState<string | null>(
    null
  );

  useEffect(() => {
    if (!cloudStatus?.authReady || !cloudStatus.user || !cloudStatus.isAdmin || readOnly) {
      return;
    }
    const unsubReqs = subscribeOperatorRequests(
      (list) => setCloudRequests(list.filter((r) => r.status === 'pending')),
      () => {}
    );
    const unsubOps = subscribeOperatorsList(
      (list) => setCloudOperators(list),
      () => {}
    );
    return () => {
      unsubReqs();
      unsubOps();
    };
  }, [cloudStatus?.authReady, cloudStatus?.user, cloudStatus?.isAdmin, readOnly]);
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [newStaffUsername, setNewStaffUsername] = useState('');
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffPin, setNewStaffPin] = useState('');
  const [newStaffRole, setNewStaffRole] =
    useState<StaffRolePreset>('front_office');
  const [newStaffRoleLabel, setNewStaffRoleLabel] = useState(
    ROLE_PRESETS.front_office.label
  );
  const [newStaffCategoryAccess, setNewStaffCategoryAccess] =
    useState<CategoryAccessMap>({ ...ROLE_CATEGORY_PRESETS.front_office });
  const [newStaffActive, setNewStaffActive] = useState(true);
  const [staffFormError, setStaffFormError] = useState('');
  const [staffPinStatusMsg, setStaffPinStatusMsg] = useState('');
  const [serverPinMap, setServerPinMap] = useState<Record<string, boolean>>({});
  const [staffLockouts, setStaffLockouts] = useState<
    Record<
      string,
      {
        failedAttempts: number;
        locked: boolean;
        lockedAt?: number;
        cooldownUntil: number;
      }
    >
  >({});
  const [unlockBusyUsername, setUnlockBusyUsername] = useState<string | null>(null);
  const [confirmSaveForm, setConfirmSaveForm] = useState(false);
  const [pendingRowAction, setPendingRowAction] = useState<{
    staffId: string;
    kind: 'toggle_active' | 'delete';
  } | null>(null);

  useEffect(() => {
    if (!adminToken || readOnly) return;
    let active = true;
    fetch('/api/admin/staff-pins', {
      headers: { Authorization: `Bearer ${adminToken}` },
      cache: 'no-store',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            configured?: Record<string, boolean>;
            lockouts?: Record<
              string,
              {
                failedAttempts: number;
                locked: boolean;
                lockedAt?: number;
                cooldownUntil: number;
              }
            >;
          } | null
        ) => {
          if (active && data) {
            if (data.configured) setServerPinMap(data.configured);
            if (data.lockouts) setStaffLockouts(data.lockouts);
          }
        }
      )
      .catch(() => {
        // Ignore if status unavailable
      });
    return () => {
      active = false;
    };
  }, [adminToken, readOnly]);

  const handleResetStaffLockout = async (username: string) => {
    if (!adminToken || readOnly) return;
    const uname = username.trim().toLowerCase();
    setUnlockBusyUsername(uname);
    setStaffFormError('');
    setStaffPinStatusMsg('');
    try {
      const res = await fetch('/api/admin/staff-unlock-reset', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ username: uname }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        lockouts?: Record<
          string,
          {
            failedAttempts: number;
            locked: boolean;
            lockedAt?: number;
            cooldownUntil: number;
          }
        >;
      };
      if (!res.ok || !data.ok) {
        setStaffFormError(data.error || 'Could not reset user login lock.');
        return;
      }
      if (data.lockouts) {
        setStaffLockouts(data.lockouts);
      } else {
        setStaffLockouts((prev) => {
          const next = { ...prev };
          delete next[uname];
          return next;
        });
      }
      setStaffPinStatusMsg(
        `Login lock & failed attempts reset for @${uname}. User can sign in again.`
      );
    } catch {
      setStaffFormError('Could not reach server to reset user login lock.');
    } finally {
      setUnlockBusyUsername(null);
    }
  };

  const resetStaffForm = () => {
    setEditingStaffId(null);
    setNewStaffUsername('');
    setNewStaffName('');
    setNewStaffPin('');
    setNewStaffRole('front_office');
    setNewStaffRoleLabel(ROLE_PRESETS.front_office.label);
    setNewStaffCategoryAccess({ ...ROLE_CATEGORY_PRESETS.front_office });
    setNewStaffActive(true);
    setStaffFormError('');
    setConfirmSaveForm(false);
  };

  const handleRolePresetChange = (preset: StaffRolePreset) => {
    setNewStaffRole(preset);
    setNewStaffRoleLabel(ROLE_PRESETS[preset].label);
    setNewStaffCategoryAccess({ ...ROLE_CATEGORY_PRESETS[preset] });
    setConfirmSaveForm(false);
  };

  const handleStartEditStaff = (staff: TeamUser) => {
    if (readOnly) return;
    setEditingStaffId(staff.id);
    setNewStaffUsername(staff.username);
    setNewStaffName(staff.fullName);
    setNewStaffPin('');
    const preset: StaffRolePreset =
      staff.role && staff.role in ROLE_PRESETS ? staff.role : 'front_office';
    setNewStaffRole(preset);
    setNewStaffRoleLabel(staff.roleLabel || ROLE_PRESETS[preset].label);
    setNewStaffCategoryAccess(
      staff.categoryAccess
        ? { ...staff.categoryAccess }
        : deriveCategoryAccessFromLegacy(staff.permissions || [], preset)
    );
    setNewStaffActive(staff.active !== false);
    setStaffFormError('');
    setStaffPinStatusMsg('');
    setConfirmSaveForm(false);
    setPendingRowAction(null);
  };

  const handleSaveTeamUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    setStaffFormError('');
    setStaffPinStatusMsg('');
    const cleanId = newStaffUsername.trim().toLowerCase().replace(/\s+/g, '');
    if (!cleanId) {
      setStaffFormError('Enter a username / login ID for this user.');
      return;
    }
    const adminId = (event.organizerUsername || 'admin').trim().toLowerCase();
    if (cleanId === adminId) {
      setStaffFormError('That username is already used for Admin.');
      return;
    }
    if (
      event.teamUsers.some(
        (u) => u.username.toLowerCase() === cleanId && u.id !== editingStaffId
      )
    ) {
      setStaffFormError('Another user already has this username.');
      return;
    }

    const trimmedPin = newStaffPin.trim();
    if (trimmedPin && (trimmedPin.length < 4 || trimmedPin.length > 64)) {
      setStaffFormError('Staff login PIN must be 4 to 64 characters long.');
      return;
    }

    if (!confirmSaveForm) {
      setConfirmSaveForm(true);
      return;
    }

    let pinConfiguredForUser: boolean | undefined;
    if (trimmedPin) {
      if (!adminToken) {
        setStaffFormError(
          'Admin session token is required to save a staff PIN. Sign out and sign back in as Admin.'
        );
        return;
      }
      try {
        const res = await fetch('/api/admin/staff-pin', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ username: cleanId, pin: trimmedPin }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          pinConfigured?: boolean;
          lockouts?: Record<
            string,
            {
              failedAttempts: number;
              locked: boolean;
              lockedAt?: number;
              cooldownUntil: number;
            }
          >;
          error?: string;
        };
        if (!res.ok) {
          setStaffFormError(data.error || 'Could not save staff PIN on server.');
          return;
        }
        pinConfiguredForUser = true;
        setServerPinMap((prev) => ({ ...prev, [cleanId]: true }));
        if (data.lockouts) {
          setStaffLockouts(data.lockouts);
        }
        setStaffPinStatusMsg(
          `Encrypted login PIN saved for @${cleanId} (any login lock cleared).`
        );
      } catch {
        setStaffFormError('Could not reach server to save staff PIN.');
        return;
      }
    }

    const finalRoleLabel =
      newStaffRoleLabel.trim() || ROLE_PRESETS[newStaffRole].label;
    const derivedPermissions = deriveLegacyPermissionsFromCategoryAccess(
      newStaffCategoryAccess
    );

    if (editingStaffId) {
      onUpdateEvent((prev) => ({
        ...prev,
        teamUsers: prev.teamUsers.map((u) =>
          u.id === editingStaffId
            ? {
                ...u,
                username: cleanId,
                fullName: newStaffName.trim() || finalRoleLabel,
                role: newStaffRole,
                roleLabel: finalRoleLabel,
                permissions: derivedPermissions,
                categoryAccess: { ...newStaffCategoryAccess },
                active: newStaffActive,
                pinConfigured:
                  pinConfiguredForUser !== undefined
                    ? pinConfiguredForUser
                    : u.pinConfigured || Boolean(serverPinMap[cleanId]),
              }
            : u
        ),
      }));
      resetStaffForm();
      return;
    }

    onUpdateEvent((prev) => {
      if (
        prev.teamUsers.some(
          (u) => u.username.trim().toLowerCase() === cleanId
        )
      ) {
        return prev;
      }
      const existingIds = new Set(prev.teamUsers.map((u) => u.id));
      let uniqueId = `staff-${cleanId}-${Date.now()}`;
      let suffix = 2;
      while (existingIds.has(uniqueId)) {
        uniqueId = `staff-${cleanId}-${Date.now()}-${suffix}`;
        suffix += 1;
      }
      const newUser: TeamUser = {
        id: uniqueId,
        username: cleanId,
        fullName: newStaffName.trim() || finalRoleLabel,
        role: newStaffRole,
        roleLabel: finalRoleLabel,
        permissions: derivedPermissions,
        categoryAccess: { ...newStaffCategoryAccess },
        pinConfigured: Boolean(pinConfiguredForUser || serverPinMap[cleanId]),
        active: newStaffActive,
        createdAt: Date.now(),
      };
      return {
        ...prev,
        teamUsers: [...prev.teamUsers, newUser],
      };
    });
    resetStaffForm();
  };

  const [cloudAuthBusy, setCloudAuthBusy] = useState(false);

  const handleConnectAdminGoogle = async (switchFirst = false) => {
    if (cloudAuthBusy) return;
    setCloudAuthBusy(true);
    try {
      if (switchFirst) {
        await signOutGoogleCloudSync();
      }
      await signInWithGoogleCloudSync();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        showToast({
          title: 'Google Sign-In Failed',
          message: msg,
          variant: 'warning',
          dedupeKey: 'team-roles-google-err',
        });
      }
    } finally {
      setCloudAuthBusy(false);
    }
  };

  return (
    <div className="p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-white/60">
          Assign exact Admin Categories &amp; Subcategories to each team user as{' '}
          <strong className="text-white">Off</strong>,{' '}
          <strong className="text-[#FFD60A]">View Only</strong>, or{' '}
          <strong className="text-[#30D158]">Edit</strong>.
        </p>
        {readOnly && (
          <span className="px-3 py-1 rounded-full bg-[#FF9F0A]/15 border border-[#FF9F0A]/35 text-[11px] font-semibold text-[#FFD60A] inline-flex items-center gap-1">
            <Lock className="h-3 w-3" />
            <span>View Only</span>
          </span>
        )}
      </div>

      {!readOnly && (
        <div className="ios-glass-card rounded-[24px] p-5 space-y-4 border border-[#389BFF]/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-white inline-flex items-center gap-2">
                <Cloud className="h-4 w-4 text-[#389BFF]" />
                <span>Google Cloud Sync Access (Multi-Device)</span>
              </h3>
              <p className="text-xs text-white/65 mt-0.5">
                Approve staff Google accounts so their tablets/phones sync registrations, stage lineup, and judge scores instantaneously.
              </p>
            </div>
            {cloudStatus?.isAdmin && cloudStatus.user && (
              <div className="flex flex-wrap items-center gap-2">
                {cloudRequests.length > 0 && (
                  <span className="px-3 py-1 rounded-full bg-[#FF9F0A]/20 border border-[#FF9F0A]/45 text-[11px] font-bold text-[#FFD60A]">
                    {cloudRequests.length} Pending
                  </span>
                )}
                <span className="px-3 py-1 rounded-full bg-[#30D158]/15 border border-[#30D158]/35 text-[11px] font-semibold text-[#30D158]">
                  {cloudOperators.filter((o) => o.active).length} Approved
                </span>
              </div>
            )}
          </div>

          {!cloudStatus?.authReady || cloudStatus.checking ? (
            <p className="text-xs text-white/60">
              Checking Google Cloud Sync connection...
            </p>
          ) : !cloudStatus.user ? (
            <div className="rounded-[16px] border border-[#389BFF]/35 bg-[#389BFF]/10 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white">
                  Connect Admin Google Account to View &amp; Approve Staff Requests
                </p>
                <p className="text-[11px] text-white/65 mt-0.5">
                  Sign in with <span className="font-mono text-[#8EC8FF]">{BOOTSTRAPPED_ADMIN_EMAIL}</span> to see incoming staff Cloud Sync requests here.
                </p>
              </div>
              <button
                type="button"
                disabled={cloudAuthBusy}
                onClick={() => void handleConnectAdminGoogle(false)}
                className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#389BFF] hover:bg-[#52A8FF] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Cloud className="h-3.5 w-3.5" />
                <span>
                  {cloudAuthBusy ? 'Connecting...' : 'Connect Admin Google'}
                </span>
              </button>
            </div>
          ) : !cloudStatus.isAdmin ? (
            <div className="rounded-[16px] border border-[#FF9F0A]/35 bg-[#FF9F0A]/10 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#FFD60A]">
                  Connected as {cloudStatus.user.email || 'another Google account'} (Not Admin)
                </p>
                <p className="text-[11px] text-white/70 mt-0.5">
                  Only the Admin Google account (<span className="font-mono text-white">{BOOTSTRAPPED_ADMIN_EMAIL}</span>) can view and approve multi-device staff Cloud Sync requests.
                </p>
              </div>
              <button
                type="button"
                disabled={cloudAuthBusy}
                onClick={() => void handleConnectAdminGoogle(true)}
                className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#FF9F0A] hover:bg-[#FFB340] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Cloud className="h-3.5 w-3.5" />
                <span>
                  {cloudAuthBusy ? 'Switching...' : 'Switch to Admin Google'}
                </span>
              </button>
            </div>
          ) : (
            <>
              {cloudRequests.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#FFD60A]">
                    Pending Approval Requests ({cloudRequests.length})
                  </p>
                  <div className="space-y-2">
                    {cloudRequests.map((reqItem) => (
                      <div
                        key={reqItem.uid}
                        className="rounded-[16px] border border-[#FF9F0A]/35 bg-[#FF9F0A]/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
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
                                    dedupeKey: `approve-${reqItem.uid}`,
                                  });
                                })
                                .catch(() => {
                                  showToast({
                                    title: 'Approval Failed',
                                    message:
                                      'Could not approve request. Check internet and try again.',
                                    variant: 'error',
                                    dedupeKey: `approve-err-${reqItem.uid}`,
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
                                    dedupeKey: `reject-${reqItem.uid}`,
                                  });
                                })
                                .catch(() => {
                                  showToast({
                                    title: 'Reject Failed',
                                    message: 'Could not reject request.',
                                    variant: 'error',
                                    dedupeKey: `reject-err-${reqItem.uid}`,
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
              ) : (
                <div className="rounded-[14px] border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs text-white/65">
                  No pending staff Cloud Sync requests right now. On a staff device, ask them to log in and click{' '}
                  <strong className="text-[#8EC8FF]">Cloud Sync</strong> -&gt;{' '}
                  <strong className="text-[#FFD60A]">Request Cloud Sync</strong>; their request will appear here automatically.
                </div>
              )}

              {cloudOperators.length > 0 && (
                <div className="divide-y divide-white/10 rounded-[16px] border border-white/10 bg-black/20">
                  {cloudOperators.map((op) => (
                    <div
                      key={op.uid}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-white truncate">
                            {op.displayName || op.email}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              op.active
                                ? 'bg-[#30D158]/15 border-[#30D158]/35 text-[#30D158]'
                                : 'bg-[#FF453A]/15 border-[#FF453A]/35 text-[#FF6961]'
                            }`}
                          >
                            {op.active ? 'Sync Active' : 'Paused'}
                          </span>
                        </div>
                        <p className="text-xs text-white/60 truncate">
                          {op.email}
                          {op.staffUsername ? ` · @${op.staffUsername}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={cloudActionBusyUid === op.uid}
                          onClick={() => {
                            if (!cloudStatus.user) return;
                            setCloudActionBusyUid(op.uid);
                            void adminToggleOperatorActive(
                              cloudStatus.user,
                              op,
                              !op.active
                            )
                              .catch(() => {
                                showToast({
                                  title: 'Update Failed',
                                  message: 'Could not update operator sync status.',
                                  variant: 'error',
                                  dedupeKey: `toggle-op-err-${op.uid}`,
                                });
                              })
                              .finally(() => setCloudActionBusyUid(null));
                          }}
                          className="min-h-[32px] px-3 py-1 rounded-full bg-white/10 hover:bg-white/16 border border-white/15 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
                        >
                          {op.active ? 'Pause Sync' : 'Resume Sync'}
                        </button>
                        <button
                          type="button"
                          disabled={cloudActionBusyUid === op.uid}
                          onClick={() => {
                            setCloudActionBusyUid(op.uid);
                            void adminRemoveOperator(op.uid)
                              .catch(() => {
                                showToast({
                                  title: 'Remove Failed',
                                  message: 'Could not remove operator cloud access.',
                                  variant: 'error',
                                  dedupeKey: `remove-op-err-${op.uid}`,
                                });
                              })
                              .finally(() => setCloudActionBusyUid(null));
                          }}
                          aria-label={`Remove ${op.email} cloud access`}
                          className="min-h-[32px] px-2.5 py-1 rounded-full border border-white/15 hover:bg-[#FF453A]/20 text-white/65 hover:text-[#FF6961] cursor-pointer disabled:opacity-60"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {!readOnly && (
        <form
          onSubmit={(e) => void handleSaveTeamUser(e)}
          className="ios-glass-subcard rounded-[20px] p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">
              {editingStaffId
                ? 'Edit User, Login PIN & Category Permissions'
                : 'Add New Role User'}
            </h3>
            {editingStaffId && (
              <button
                type="button"
                onClick={resetStaffForm}
                className="text-xs text-[#389BFF] hover:underline cursor-pointer"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <label className="block">
              <span className="text-xs text-white/75">
                Username (Login ID)
              </span>
              <input
                type="text"
                required
                value={newStaffUsername}
                onChange={(e) => setNewStaffUsername(e.target.value)}
                placeholder="e.g. desk1"
                className="ios-input mt-1 w-full min-h-[42px] px-3 text-xs font-mono"
              />
            </label>

            <label className="block">
              <span className="text-xs text-[#FFD60A] flex items-center gap-1">
                <KeyRound className="h-3 w-3" />
                <span>Login PIN (Hashed)</span>
              </span>
              <input
                type="password"
                autoComplete="new-password"
                value={newStaffPin}
                onChange={(e) => setNewStaffPin(e.target.value)}
                placeholder={
                  editingStaffId
                    ? 'Leave blank to keep'
                    : 'Min 4 chars (else Admin PIN)'
                }
                className="ios-input mt-1 w-full min-h-[42px] px-3 text-xs font-mono placeholder:font-sans"
              />
            </label>

            <label className="block">
              <span className="text-xs text-white/75">
                Person / Desk Name
              </span>
              <input
                type="text"
                value={newStaffName}
                onChange={(e) => setNewStaffName(e.target.value)}
                placeholder="e.g. Counter 1"
                className="ios-input mt-1 w-full min-h-[42px] px-3 text-xs"
              />
            </label>

            <label className="block">
              <span className="text-xs text-white/75">Role Preset</span>
              <select
                value={newStaffRole}
                onChange={(e) =>
                  handleRolePresetChange(e.target.value as StaffRolePreset)
                }
                className="ios-input mt-1 w-full min-h-[42px] px-3 text-xs bg-[#161a24]"
              >
                <option value="front_office">Front Office Team</option>
                <option value="announcer">Stage Announcer</option>
                <option value="judge">Judge (Scoring)</option>
                <option value="view_only">View-Only Reviewer</option>
                <option value="event_manager">Event Manager</option>
                <option value="custom">Custom Role</option>
              </select>
            </label>

            <label className="block">
              <span className="text-xs text-white/75">Role Title</span>
              <input
                type="text"
                value={newStaffRoleLabel}
                onChange={(e) => setNewStaffRoleLabel(e.target.value)}
                placeholder="Front Office Team"
                className="ios-input mt-1 w-full min-h-[42px] px-3 text-xs"
              />
            </label>
          </div>

          {newStaffRole === 'judge' && (
            <div className="px-3.5 py-2.5 rounded-[14px] bg-[#30D158]/10 border border-[#30D158]/30 text-xs text-[#30D158]">
              Judge login opens an ultra-simple category scoring screen (Category Marks -&gt; OK -&gt; Confirm &amp; Lock). Set Scoring Categories and active Judge seats in <strong>Dashboard -&gt; Stage, Announcer &amp; Judges</strong>.
            </div>
          )}

          {newStaffRole === 'announcer' && (
            <div className="px-3.5 py-2.5 rounded-[14px] bg-[#389BFF]/10 border border-[#389BFF]/30 text-xs text-[#389BFF]">
              Announcer receives all registration forms, plans Subject &amp; Class/Division lineup, sees Active vs Offline Judges, and broadcasts each performer to all active Judges.
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-white/[0.04] border border-white/10 px-3.5 py-2.5">
            <div>
              <span className="text-xs font-semibold text-white block">
                User ID Login Status
              </span>
              <span className="text-[11px] text-white/55">
                Disabled user IDs cannot log in or access any desk until re-enabled.
              </span>
            </div>
            <div className="inline-flex items-center gap-1 rounded-full bg-black/35 border border-white/15 p-1">
              <button
                type="button"
                onClick={() => setNewStaffActive(true)}
                className={`min-h-[30px] px-3 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                  newStaffActive
                    ? 'bg-[#30D158] text-neutral-950'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                Enable ID
              </button>
              <button
                type="button"
                onClick={() => setNewStaffActive(false)}
                className={`min-h-[30px] px-3 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                  !newStaffActive
                    ? 'bg-[#FF453A] text-white'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                Disable ID
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-white/10 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-white/85">
                Admin Categories &amp; Subcategories Access (Off / View Only / Edit):
              </span>
              <span className="text-[11px] text-white/50">
                Matches Admin Panel 1-to-1
              </span>
            </div>

            <CategoryPermissionEditor
              value={newStaffCategoryAccess}
              onChange={setNewStaffCategoryAccess}
            />
          </div>

          {staffFormError && (
            <p className="text-xs text-[#FF453A]" role="alert">
              {staffFormError}
            </p>
          )}
          {staffPinStatusMsg && (
            <p className="text-xs text-[#30D158]">{staffPinStatusMsg}</p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            {confirmSaveForm ? (
              <div className="w-full rounded-[16px] bg-black/40 border border-[#30D158]/40 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-white">
                  <strong>Confirm:</strong>{' '}
                  {editingStaffId
                    ? `Save updated role & permissions for @${newStaffUsername.trim().toLowerCase()}?`
                    : `Create user @${newStaffUsername.trim().toLowerCase()} with these category permissions?`}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmSaveForm(false)}
                    className="ios-glass-pill min-h-[36px] px-4 py-1.5 rounded-full text-xs font-semibold text-white cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    className="min-h-[36px] px-4 py-1.5 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>
                      {editingStaffId ? 'Confirm Save Role' : 'Confirm Add User'}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="submit"
                className="min-h-[42px] px-5 rounded-full bg-[#30D158] hover:bg-[#34D85D] text-neutral-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>
                  {editingStaffId ? 'Save User Role' : 'Add User & Role'}
                </span>
              </button>
            )}
          </div>
        </form>
      )}

      <div className="ios-glass-subcard rounded-[20px] divide-y divide-white/[0.08] overflow-hidden">
        <div className="px-4 py-3 sm:px-5 bg-white/[0.03] flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-white">
            Team User IDs ({event.teamUsers.length})
          </span>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="px-2.5 py-0.5 rounded-full bg-[#30D158]/15 border border-[#30D158]/30 text-[#30D158] font-semibold">
              {event.teamUsers.filter((u) => u.active).length} Enabled
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-[#FF453A]/15 border border-[#FF453A]/30 text-[#FF6961] font-semibold">
              {event.teamUsers.filter((u) => !u.active).length} Disabled
            </span>
            {Object.values(staffLockouts).some((l) => l.locked) && (
              <span className="px-2.5 py-0.5 rounded-full bg-[#FF453A]/20 border border-[#FF453A]/45 text-[#FF8A80] font-bold inline-flex items-center gap-1">
                <Lock className="h-3 w-3" />
                <span>
                  {Object.values(staffLockouts).filter((l) => l.locked).length} Locked
                </span>
              </span>
            )}
          </div>
        </div>
        {(staffPinStatusMsg || staffFormError) && (
          <div className="px-4 py-2.5 sm:px-5 bg-white/[0.02]">
            {staffFormError && (
              <p className="text-xs text-[#FF453A]" role="alert">
                {staffFormError}
              </p>
            )}
            {staffPinStatusMsg && (
              <p className="text-xs text-[#30D158] font-medium">
                {staffPinStatusMsg}
              </p>
            )}
          </div>
        )}
        {event.teamUsers.map((staff) => {
          const effectiveMap =
            staff.categoryAccess ||
            deriveCategoryAccessFromLegacy(
              staff.permissions || [],
              staff.role || 'front_office'
            );
          const hasDedicatedPin = Boolean(
            serverPinMap[staff.username.toLowerCase()] || staff.pinConfigured
          );
          const lockInfo = staffLockouts[staff.username.toLowerCase()];
          const isLockedByAttempts = Boolean(lockInfo?.locked);
          const failedAttemptCount = lockInfo?.failedAttempts || 0;
          return (
            <div
              key={staff.id}
              className={`p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                !staff.active || isLockedByAttempts ? 'bg-[#FF453A]/[0.04]' : ''
              }`}
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className={`font-mono text-xs font-semibold ${
                      staff.active
                        ? 'text-[#30D158]'
                        : 'text-white/45 line-through'
                    }`}
                  >
                    @{staff.username}
                  </span>
                  <span
                    className={`text-sm font-semibold truncate ${
                      staff.active ? 'text-white' : 'text-white/55'
                    }`}
                  >
                    {staff.fullName}
                  </span>
                  <span className="text-xs font-medium text-[#FFD60A]">
                    ·{' '}
                    {staff.roleLabel ||
                      ROLE_PRESETS[staff.role]?.label ||
                      'Staff'}
                  </span>
                  {hasDedicatedPin ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#30D158]/15 border border-[#30D158]/35 text-[10px] font-semibold text-[#30D158] inline-flex items-center gap-1">
                      <ShieldCheck className="h-3 w-3" />
                      <span>PIN Set</span>
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-[10px] text-white/55">
                      Uses Admin Passcode
                    </span>
                  )}
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                      staff.active
                        ? 'bg-[#30D158]/15 border-[#30D158]/35 text-[#30D158]'
                        : 'bg-[#FF453A]/20 border-[#FF453A]/35 text-[#FF6961]'
                    }`}
                  >
                    {staff.active ? 'ID Enabled' : 'ID Disabled'}
                  </span>
                  {isLockedByAttempts ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#FF453A]/20 border border-[#FF453A]/45 text-[10px] font-bold text-[#FF8A80] inline-flex items-center gap-1">
                      <Lock className="h-3 w-3" />
                      <span>Locked (5/5 Wrong PIN)</span>
                    </span>
                  ) : failedAttemptCount > 0 ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#FF9F0A]/20 border border-[#FF9F0A]/40 text-[10px] font-semibold text-[#FFD60A] tabular-nums">
                      {failedAttemptCount}/5 Failed Attempts
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-white/55 leading-relaxed">
                  Access: {summarizeCategoryAccess(effectiveMap)}
                </p>
              </div>

              {!readOnly && (
                pendingRowAction?.staffId === staff.id ? (
                  <div className="flex flex-wrap items-center gap-2 shrink-0 rounded-[14px] bg-black/40 border border-white/15 px-3 py-2">
                    <span className="text-[11px] font-semibold text-white">
                      {pendingRowAction.kind === 'delete'
                        ? `Remove @${staff.username}?`
                        : staff.active
                        ? `Disable ID @${staff.username}?`
                        : `Enable ID @${staff.username}?`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (pendingRowAction.kind === 'delete') {
                          if (editingStaffId === staff.id) resetStaffForm();
                          onUpdateEvent((prev) => ({
                            ...prev,
                            teamUsers: prev.teamUsers.filter(
                              (u) => u.id !== staff.id
                            ),
                          }));
                        } else {
                          onUpdateEvent((prev) => ({
                            ...prev,
                            teamUsers: prev.teamUsers.map((u) =>
                              u.id === staff.id
                                ? { ...u, active: !u.active }
                                : u
                            ),
                          }));
                        }
                        setPendingRowAction(null);
                      }}
                      className={`min-h-[30px] px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                        pendingRowAction.kind === 'delete' ||
                        (pendingRowAction.kind === 'toggle_active' &&
                          staff.active)
                          ? 'bg-[#FF453A] hover:bg-[#FF6961] text-white'
                          : 'bg-[#30D158] hover:bg-[#34D85D] text-neutral-950'
                      }`}
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingRowAction(null)}
                      className="ios-glass-pill min-h-[30px] px-3 py-1 rounded-full text-[11px] font-semibold text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {(isLockedByAttempts || failedAttemptCount > 0) && (
                      <button
                        type="button"
                        disabled={
                          unlockBusyUsername === staff.username.toLowerCase()
                        }
                        onClick={() => void handleResetStaffLockout(staff.username)}
                        className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-[#FF9F0A]/20 hover:bg-[#FF9F0A]/30 border border-[#FF9F0A]/45 text-xs font-semibold text-[#FFD60A] inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {isLockedByAttempts ? (
                          <Unlock className="h-3.5 w-3.5" />
                        ) : (
                          <RotateCcw className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {unlockBusyUsername === staff.username.toLowerCase()
                            ? 'Resetting...'
                            : isLockedByAttempts
                            ? 'Reset & Unlock'
                            : 'Reset Attempts'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleStartEditStaff(staff)}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-white/[0.1] hover:bg-white/[0.16] border border-white/15 text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setPendingRowAction({
                          staffId: staff.id,
                          kind: 'toggle_active',
                        })
                      }
                      className={`min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        staff.active
                          ? 'bg-[#FF453A]/15 hover:bg-[#FF453A]/25 text-[#FF6961] border border-[#FF453A]/35'
                          : 'bg-[#30D158]/20 hover:bg-[#30D158]/30 text-[#30D158] border border-[#30D158]/40'
                      }`}
                    >
                      <Power className="h-3.5 w-3.5" />
                      <span>{staff.active ? 'Disable ID' : 'Enable ID'}</span>
                    </button>

                    <button
                      type="button"
                      aria-label={`Remove ${staff.username}`}
                      onClick={() =>
                        setPendingRowAction({
                          staffId: staff.id,
                          kind: 'delete',
                        })
                      }
                      className="min-h-[36px] px-2.5 py-1.5 rounded-full border border-white/15 hover:bg-[#FF453A]/20 text-white/65 hover:text-[#FF6961] transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

