/**
 * Phase 0 TDD Security Rules Verification Spec
 * Maps the 12 "Dirty Dozen" adversarial payloads against firestore.rules.
 * Run against Firebase Emulator Suite (@firebase/rules-unit-testing) when testing locally.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: {
    uid: string;
    email?: string;
    email_verified?: boolean;
  } | null;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Email spoof with email_verified=false cannot read private state',
    collectionPath: 'event_private/state',
    operation: 'get',
    auth: {
      uid: 'spoof-uid-1',
      email: 'shubhamsaha37@gmail.com',
      email_verified: false,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Non-admin cannot self-register in /admins',
    collectionPath: 'admins/attacker-uid',
    operation: 'create',
    auth: {
      uid: 'attacker-uid',
      email: 'attacker@example.com',
      email_verified: true,
    },
    payload: {
      uid: 'attacker-uid',
      email: 'attacker@example.com',
      grantedBy: 'attacker-uid',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Requester cannot self-approve operator_requests status=approved',
    collectionPath: 'operator_requests/staff-uid-1',
    operation: 'update',
    auth: {
      uid: 'staff-uid-1',
      email: 'staff@example.com',
      email_verified: true,
    },
    payload: {
      status: 'approved',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow field injection rejected on /event_public/config',
    collectionPath: 'event_public/config',
    operation: 'update',
    auth: {
      uid: 'admin-uid',
      email: 'shubhamsaha37@gmail.com',
      email_verified: true,
    },
    payload: {
      ghostAdminFlag: true,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Non-operator signed-in user blocked from listing /registrations PII',
    collectionPath: 'registrations',
    operation: 'list',
    auth: {
      uid: 'random-user',
      email: 'random@example.com',
      email_verified: true,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Invalid doc ID (>128 chars or bad chars) rejected on /registrations',
    collectionPath: `registrations/${'a'.repeat(140)}`,
    operation: 'create',
    auth: {
      uid: 'admin-uid',
      email: 'shubhamsaha37@gmail.com',
      email_verified: true,
    },
    payload: {
      id: 'bad',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Client-forged createdAt timestamp rejected on /registrations',
    collectionPath: 'registrations/reg-forged-time',
    operation: 'create',
    auth: {
      uid: 'admin-uid',
      email: 'shubhamsaha37@gmail.com',
      email_verified: true,
    },
    payload: {
      id: 'reg-forged-time',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Spoofed updatedByUid rejected on /registrations update',
    collectionPath: 'registrations/reg-1',
    operation: 'update',
    auth: {
      uid: 'operator-uid-1',
      email: 'op@example.com',
      email_verified: true,
    },
    payload: {
      scrutinyNote: 'checked',
      updatedByUid: 'someone-else',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Non-admin operator cannot modify teamUsers in /event_private/state',
    collectionPath: 'event_private/state',
    operation: 'update',
    auth: {
      uid: 'operator-uid-1',
      email: 'op@example.com',
      email_verified: true,
    },
    payload: {
      teamUsers: [],
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Non-admin operator cannot modify a locked /stage_scores document',
    collectionPath: 'stage_scores/score-locked-1',
    operation: 'update',
    auth: {
      uid: 'operator-uid-1',
      email: 'op@example.com',
      email_verified: true,
    },
    payload: {
      score: 99,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Orphaned StageScore referencing non-existent lineupItemId rejected',
    collectionPath: 'stage_scores/orphan-score-1',
    operation: 'create',
    auth: {
      uid: 'admin-uid',
      email: 'shubhamsaha37@gmail.com',
      email_verified: true,
    },
    payload: {
      id: 'orphan-score-1',
      lineupItemId: 'non-existent-lineup',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Oversized scrutinyNote (>500 chars) rejected on /registrations',
    collectionPath: 'registrations/reg-oversized',
    operation: 'update',
    auth: {
      uid: 'admin-uid',
      email: 'shubhamsaha37@gmail.com',
      email_verified: true,
    },
    payload: {
      scrutinyNote: 'x'.repeat(600),
    },
    expectedResult: 'PERMISSION_DENIED',
  },
];
