import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildSanitizedWorkspaceFields,
  isValidFirestoreId,
  SCHEMA_LIMITS,
  validateScenarioInput,
} from './src/utils/firestoreSanitizer';
import {
  DEFAULT_OTA_CHANNELS,
  DEFAULT_ROOM_TYPES,
  INITIAL_COST_MARKET_INPUT,
} from './src/utils/pricingEngine';

const rulesContent = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

/**
 * Pure rule-invariant evaluator mirroring the compiled logic gates in firestore.rules
 * to verify all "Dirty Dozen" adversarial payloads from security_spec.md return DENIED.
 */
interface SimulatedAuth {
  uid: string;
  email: string;
  email_verified: boolean;
}

function evaluateScenarioRule(params: {
  op: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: SimulatedAuth | null;
  userId: string;
  scenarioId?: string;
  parentUserExists: boolean;
  parentUserOwnerId?: string;
  existing?: Record<string, unknown>;
  incoming?: Record<string, unknown>;
  isServerTimestampCreatedAt?: boolean;
  isServerTimestampUpdatedAt?: boolean;
}): 'ALLOW' | 'PERMISSION_DENIED' {
  const { auth, userId, scenarioId, op } = params;
  if (!auth || auth.email_verified !== true || auth.uid !== userId) {
    return 'PERMISSION_DENIED';
  }
  if (!isValidFirestoreId(userId)) return 'PERMISSION_DENIED';

  if (op === 'list') {
    if (!params.existing || params.existing.ownerId !== auth.uid) {
      return 'PERMISSION_DENIED';
    }
    return 'ALLOW';
  }

  if (!scenarioId || !isValidFirestoreId(scenarioId)) return 'PERMISSION_DENIED';
  if (!params.parentUserExists || params.parentUserOwnerId !== auth.uid) {
    return 'PERMISSION_DENIED';
  }

  if (op === 'get' || op === 'delete') return 'ALLOW';

  const data = params.incoming;
  if (!data) return 'PERMISSION_DENIED';

  const allowedKeys = [
    'ownerId', 'title', 'notes', 'roomName', 'roomCode',
    'baseRate', 'occupancyPct', 'activeTierLabel', 'barRate',
    'publishRate', 'directWebRate', 'directDiscountPct', 'roundingMode',
    'appliedDemandAdjustmentPct', 'status', 'snapshotPayload',
    'createdAt', 'updatedAt',
  ];
  const dataKeys = Object.keys(data);
  if (!allowedKeys.every((k) => dataKeys.includes(k))) return 'PERMISSION_DENIED';
  if (!dataKeys.every((k) => allowedKeys.includes(k))) return 'PERMISSION_DENIED';

  if (data.ownerId !== auth.uid || data.ownerId !== userId) return 'PERMISSION_DENIED';
  if (typeof data.title !== 'string' || data.title.length < 1 || data.title.length > 120) {
    return 'PERMISSION_DENIED';
  }
  if (typeof data.notes !== 'string' || data.notes.length > 500) return 'PERMISSION_DENIED';
  if (typeof data.publishRate !== 'number' || typeof data.directWebRate !== 'number') {
    return 'PERMISSION_DENIED';
  }
  if (data.directWebRate > data.publishRate || data.directWebRate < 10_000) {
    return 'PERMISSION_DENIED';
  }
  if (
    typeof data.directDiscountPct !== 'number' ||
    data.directDiscountPct < 5 ||
    data.directDiscountPct > 10
  ) {
    return 'PERMISSION_DENIED';
  }

  const payload = data.snapshotPayload as Record<string, unknown> | undefined;
  if (!payload || !Array.isArray(payload.roomTypes) || payload.roomTypes.length < 1 || payload.roomTypes.length > 20) {
    return 'PERMISSION_DENIED';
  }

  if (op === 'create') {
    if (data.status !== 'draft') return 'PERMISSION_DENIED';
    if (!params.isServerTimestampCreatedAt || !params.isServerTimestampUpdatedAt) {
      return 'PERMISSION_DENIED';
    }
    return 'ALLOW';
  }

  // Update
  const existing = params.existing;
  if (!existing) return 'PERMISSION_DENIED';
  if (existing.status === 'archived') return 'PERMISSION_DENIED';
  if (data.ownerId !== existing.ownerId || data.createdAt !== existing.createdAt) {
    return 'PERMISSION_DENIED';
  }
  if (!params.isServerTimestampUpdatedAt) return 'PERMISSION_DENIED';

  const changedKeys = dataKeys.filter(
    (k) => JSON.stringify(data[k]) !== JSON.stringify(existing[k])
  );
  const isMetadataEdit = changedKeys.every((k) => ['title', 'notes', 'updatedAt'].includes(k));
  const isStatusEdit =
    changedKeys.every((k) => ['status', 'updatedAt'].includes(k)) &&
    ((existing.status === 'draft' && (data.status === 'approved' || data.status === 'archived')) ||
      (existing.status === 'approved' && data.status === 'archived'));

  return isMetadataEdit || isStatusEdit ? 'ALLOW' : 'PERMISSION_DENIED';
}

const VALID_AUTH: SimulatedAuth = {
  uid: 'user_bidakara_01',
  email: 'revenue@bidakara.co.id',
  email_verified: true,
};

function makeValidScenario(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ownerId: VALID_AUTH.uid,
    title: 'High Season MICE — 70% Occ',
    notes: 'Rate sheet harian weekday',
    roomName: 'Superior Room',
    roomCode: 'SUP',
    baseRate: 200_000,
    occupancyPct: 70,
    activeTierLabel: '66–75%',
    barRate: 468_000,
    publishRate: 468_000,
    directWebRate: 435_000,
    directDiscountPct: 7,
    roundingMode: '1000',
    appliedDemandAdjustmentPct: 0,
    status: 'draft',
    snapshotPayload: {
      selectedRoomId: 'superior-default',
      roomTypes: DEFAULT_ROOM_TYPES,
      otaChannels: DEFAULT_OTA_CHANNELS,
      marketInput: INITIAL_COST_MARKET_INPUT,
    },
    createdAt: 'SERVER_TIME_1',
    updatedAt: 'SERVER_TIME_1',
    ...overrides,
  };
}

test('firestore.rules contains all Eight Pillars structural gates verbatim', () => {
  assert.ok(rulesContent.includes("rules_version = '2';"));
  assert.ok(rulesContent.includes('match /{document=**} {\n      allow read, write: if false;'));
  assert.ok(rulesContent.includes('request.auth.token.email_verified == true'));
  assert.ok(rulesContent.includes('function isValidId(id)'));
  assert.ok(rulesContent.includes('function hasValidParentUser(userId)'));
  assert.ok(rulesContent.includes('function isValidUserPrivateProfile('));
  assert.ok(rulesContent.includes('function isValidPricingWorkspace('));
  assert.ok(rulesContent.includes('function isValidPricingScenario('));
  assert.ok(rulesContent.includes("existing().status != 'archived'"));
  assert.ok(rulesContent.includes('data.email == request.auth.token.email'));
  assert.ok(rulesContent.includes('incoming().createdAt == request.time'));
  assert.ok(rulesContent.includes('incoming().updatedAt == request.time'));
});

test('Dirty Dozen #1–#12: All adversarial payloads return PERMISSION_DENIED', () => {
  // 1. Identity Spoofing (ownerId mismatch)
  assert.equal(
    evaluateScenarioRule({
      op: 'create',
      auth: VALID_AUTH,
      userId: VALID_AUTH.uid,
      scenarioId: 'sc_1',
      parentUserExists: true,
      parentUserOwnerId: VALID_AUTH.uid,
      incoming: makeValidScenario({ ownerId: 'other_uid' }),
      isServerTimestampCreatedAt: true,
      isServerTimestampUpdatedAt: true,
    }),
    'PERMISSION_DENIED'
  );

  // 2. Unverified Email Bypass
  assert.equal(
    evaluateScenarioRule({
      op: 'create',
      auth: { ...VALID_AUTH, email_verified: false },
      userId: VALID_AUTH.uid,
      scenarioId: 'sc_2',
      parentUserExists: true,
      parentUserOwnerId: VALID_AUTH.uid,
      incoming: makeValidScenario(),
      isServerTimestampCreatedAt: true,
      isServerTimestampUpdatedAt: true,
    }),
    'PERMISSION_DENIED'
  );

  // 3. Shadow Field Injection (ghost key isAdmin)
  assert.equal(
    evaluateScenarioRule({
      op: 'create',
      auth: VALID_AUTH,
      userId: VALID_AUTH.uid,
      scenarioId: 'sc_3',
      parentUserExists: true,
      parentUserOwnerId: VALID_AUTH.uid,
      incoming: makeValidScenario({ isAdmin: true }),
      isServerTimestampCreatedAt: true,
      isServerTimestampUpdatedAt: true,
    }),
    'PERMISSION_DENIED'
  );

  // 4. Cross-User Read / PII Isolation
  assert.equal(
    evaluateScenarioRule({
      op: 'get',
      auth: { uid: 'attacker_uid', email: 'a@b.com', email_verified: true },
      userId: VALID_AUTH.uid,
      scenarioId: 'sc_4',
      parentUserExists: true,
      parentUserOwnerId: VALID_AUTH.uid,
    }),
    'PERMISSION_DENIED'
  );

  // 5. Path ID Poisoning (invalid characters or > 128 chars)
  assert.equal(
    evaluateScenarioRule({
      op: 'create',
      auth: VALID_AUTH,
      userId: VALID_AUTH.uid,
      scenarioId: 'bad$id..' + 'a'.repeat(150),
      parentUserExists: true,
      parentUserOwnerId: VALID_AUTH.uid,
      incoming: makeValidScenario(),
      isServerTimestampCreatedAt: true,
      isServerTimestampUpdatedAt: true,
    }),
    'PERMISSION_DENIED'
  );

  // 6. Orphaned Subcollection Write (missing parent /users/{userId})
  assert.equal(
    evaluateScenarioRule({
      op: 'create',
      auth: VALID_AUTH,
      userId: VALID_AUTH.uid,
      scenarioId: 'sc_6',
      parentUserExists: false,
      incoming: makeValidScenario(),
      isServerTimestampCreatedAt: true,
      isServerTimestampUpdatedAt: true,
    }),
    'PERMISSION_DENIED'
  );

  // 7. Immutable Field Tampering (modifying createdAt on update)
  const existingDraft = makeValidScenario();
  assert.equal(
    evaluateScenarioRule({
      op: 'update',
      auth: VALID_AUTH,
      userId: VALID_AUTH.uid,
      scenarioId: 'sc_7',
      parentUserExists: true,
      parentUserOwnerId: VALID_AUTH.uid,
      existing: existingDraft,
      incoming: makeValidScenario({ createdAt: 'FORGED_TIME', updatedAt: 'SERVER_TIME_2' }),
      isServerTimestampUpdatedAt: true,
    }),
    'PERMISSION_DENIED'
  );

  // 8. Client-Forged Timestamp on Create
  assert.equal(
    evaluateScenarioRule({
      op: 'create',
      auth: VALID_AUTH,
      userId: VALID_AUTH.uid,
      scenarioId: 'sc_8',
      parentUserExists: true,
      parentUserOwnerId: VALID_AUTH.uid,
      incoming: makeValidScenario(),
      isServerTimestampCreatedAt: false,
      isServerTimestampUpdatedAt: false,
    }),
    'PERMISSION_DENIED'
  );

  // 9. Terminal State Mutation (updating an archived scenario)
  const existingArchived = makeValidScenario({ status: 'archived' });
  assert.equal(
    evaluateScenarioRule({
      op: 'update',
      auth: VALID_AUTH,
      userId: VALID_AUTH.uid,
      scenarioId: 'sc_9',
      parentUserExists: true,
      parentUserOwnerId: VALID_AUTH.uid,
      existing: existingArchived,
      incoming: makeValidScenario({ status: 'draft', updatedAt: 'SERVER_TIME_2' }),
      isServerTimestampUpdatedAt: true,
    }),
    'PERMISSION_DENIED'
  );

  // 10. Direct Price Policy Violation (directWebRate > publishRate)
  assert.equal(
    evaluateScenarioRule({
      op: 'create',
      auth: VALID_AUTH,
      userId: VALID_AUTH.uid,
      scenarioId: 'sc_10',
      parentUserExists: true,
      parentUserOwnerId: VALID_AUTH.uid,
      incoming: makeValidScenario({ publishRate: 500_000, directWebRate: 550_000 }),
      isServerTimestampCreatedAt: true,
      isServerTimestampUpdatedAt: true,
    }),
    'PERMISSION_DENIED'
  );

  // 11. Value Poisoning on Update (oversized title > 120 chars)
  assert.equal(
    evaluateScenarioRule({
      op: 'update',
      auth: VALID_AUTH,
      userId: VALID_AUTH.uid,
      scenarioId: 'sc_11',
      parentUserExists: true,
      parentUserOwnerId: VALID_AUTH.uid,
      existing: existingDraft,
      incoming: makeValidScenario({ title: 'X'.repeat(121), updatedAt: 'SERVER_TIME_2' }),
      isServerTimestampUpdatedAt: true,
    }),
    'PERMISSION_DENIED'
  );

  // 12. Unbounded Array (> 20 roomTypes) & Cross-User List Scraping
  assert.equal(
    evaluateScenarioRule({
      op: 'create',
      auth: VALID_AUTH,
      userId: VALID_AUTH.uid,
      scenarioId: 'sc_12',
      parentUserExists: true,
      parentUserOwnerId: VALID_AUTH.uid,
      incoming: makeValidScenario({
        snapshotPayload: {
          selectedRoomId: 'superior-default',
          roomTypes: Array.from({ length: 25 }, () => DEFAULT_ROOM_TYPES[0]),
          otaChannels: DEFAULT_OTA_CHANNELS,
          marketInput: INITIAL_COST_MARKET_INPUT,
        },
      }),
      isServerTimestampCreatedAt: true,
      isServerTimestampUpdatedAt: true,
    }),
    'PERMISSION_DENIED'
  );
  assert.equal(
    evaluateScenarioRule({
      op: 'list',
      auth: VALID_AUTH,
      userId: VALID_AUTH.uid,
      parentUserExists: true,
      existing: makeValidScenario({ ownerId: 'someone_else' }),
    }),
    'PERMISSION_DENIED'
  );
});

test('Legitimate scenario create, metadata edit, and status transition succeed', () => {
  const created = makeValidScenario();
  assert.equal(
    evaluateScenarioRule({
      op: 'create',
      auth: VALID_AUTH,
      userId: VALID_AUTH.uid,
      scenarioId: 'sc_valid_1',
      parentUserExists: true,
      parentUserOwnerId: VALID_AUTH.uid,
      incoming: created,
      isServerTimestampCreatedAt: true,
      isServerTimestampUpdatedAt: true,
    }),
    'ALLOW'
  );

  assert.equal(
    evaluateScenarioRule({
      op: 'update',
      auth: VALID_AUTH,
      userId: VALID_AUTH.uid,
      scenarioId: 'sc_valid_1',
      parentUserExists: true,
      parentUserOwnerId: VALID_AUTH.uid,
      existing: created,
      incoming: makeValidScenario({ status: 'approved', updatedAt: 'SERVER_TIME_2' }),
      isServerTimestampUpdatedAt: true,
    }),
    'ALLOW'
  );
});

test('Defensive payload sanitizer clamps fields within blueprint boundaries', () => {
  const sanitized = buildSanitizedWorkspaceFields({
    selectedRoomId: 'bad id!@#$',
    occupancyPct: 140,
    publishRate: 999_999_999,
    directDiscountPct: 2,
    roundingMode: '1000',
    roomTypes: Array.from({ length: 25 }, (_, i) => ({
      ...DEFAULT_ROOM_TYPES[0],
      id: `room-${i}`,
    })),
    otaChannels: DEFAULT_OTA_CHANNELS,
    marketInput: INITIAL_COST_MARKET_INPUT,
  });

  assert.equal(sanitized.occupancyPct, 100);
  assert.equal(sanitized.publishRate, SCHEMA_LIMITS.MAX_BASE_RATE);
  assert.equal(sanitized.directDiscountPct, 5);
  assert.equal(sanitized.roomTypes.length, 20);
  assert.ok(isValidFirestoreId(sanitized.selectedRoomId));

  assert.equal(validateScenarioInput('', '').valid, false);
  assert.equal(validateScenarioInput('X'.repeat(130), '').valid, false);
  assert.equal(validateScenarioInput('Weekday MICE', 'OK').valid, true);
});
