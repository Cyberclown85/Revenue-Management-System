import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  CostAndMarketInput,
  OtaChannelInput,
  RoomTypeConfig,
  RoundingMode,
} from '../types/pricing';
import {
  buildSanitizedWorkspaceFields,
  isValidFirestoreId,
  sanitizeIdToken,
  SCHEMA_LIMITS,
  type SavedPricingScenario,
  type ScenarioStatus,
} from '../utils/firestoreSanitizer';

export interface CloudWorkspaceData {
  selectedRoomId: string;
  occupancyPct: number;
  publishRate: number;
  directDiscountPct: number;
  roundingMode: RoundingMode;
  roomTypes: RoomTypeConfig[];
  otaChannels: OtaChannelInput[];
  marketInput: CostAndMarketInput;
  updatedAtMs: number | null;
}

function timestampToMs(val: unknown): number | null {
  if (val instanceof Timestamp) {
    return val.toMillis();
  }
  if (val && typeof val === 'object' && 'seconds' in val && typeof (val as { seconds: unknown }).seconds === 'number') {
    return (val as { seconds: number }).seconds * 1000;
  }
  return null;
}

/**
 * Memastikan dokumen induk `/users/{uid}` (Master Gate) dan profil PII terisolasi
 * `/users/{uid}/private/profile` tersedia sebelum operasi subkoleksi dijalankan.
 */
export async function ensureUserAccountAndProfile(user: User): Promise<void> {
  const uid = user.uid;
  if (!isValidFirestoreId(uid)) {
    throw new Error('User ID tidak valid untuk Firestore.');
  }

  const userDocPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userDocPath);
  }

  // Simpan PII secara terisolasi di /users/{uid}/private/profile
  const email = (user.email ?? '').trim();
  if (email.length >= SCHEMA_LIMITS.EMAIL_MIN && email.length <= SCHEMA_LIMITS.EMAIL_MAX) {
    const profilePath = `users/${uid}/private/profile`;
    const profileRef = doc(db, 'users', uid, 'private', 'profile');
    const displayName = (user.displayName ?? '').trim().slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX);

    try {
      const profileSnap = await getDoc(profileRef);
      if (!profileSnap.exists()) {
        await setDoc(profileRef, {
          ownerId: uid,
          email,
          displayName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const existing = profileSnap.data();
        if (existing.email !== email || existing.displayName !== displayName) {
          await updateDoc(profileRef, {
            email,
            displayName,
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, profilePath);
    }
  }
}

/**
 * Berlangganan secara real-time ke workspace aktif user di `/users/{uid}/workspaces/default`.
 */
export function subscribeToWorkspace(
  userId: string,
  onData: (data: CloudWorkspaceData | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${userId}/workspaces/default`;
  const ref = doc(db, 'users', userId, 'workspaces', 'default');

  return onSnapshot(
    ref,
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      const raw = snapshot.data();
      onData({
        selectedRoomId: String(raw.selectedRoomId ?? ''),
        occupancyPct: Number(raw.occupancyPct ?? 55),
        publishRate: Number(raw.publishRate ?? 360_000),
        directDiscountPct: Number(raw.directDiscountPct ?? 7),
        roundingMode: (raw.roundingMode as RoundingMode) ?? '1000',
        roomTypes: Array.isArray(raw.roomTypes) ? (raw.roomTypes as RoomTypeConfig[]) : [],
        otaChannels: Array.isArray(raw.otaChannels) ? (raw.otaChannels as OtaChannelInput[]) : [],
        marketInput: raw.marketInput as CostAndMarketInput,
        updatedAtMs: timestampToMs(raw.updatedAt),
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

/**
 * Menyimpan state aktif Bidakara RMS ke `/users/{uid}/workspaces/default`.
 * Memisahkan `setDoc` (create) dan `updateDoc` (update) agar `createdAt` dan `ownerId` tetap immutable.
 */
export async function saveWorkspaceToCloud(
  userId: string,
  workspaceExists: boolean,
  state: {
    selectedRoomId: string;
    occupancyPct: number;
    publishRate: number;
    directDiscountPct: number;
    roundingMode: RoundingMode;
    roomTypes: RoomTypeConfig[];
    otaChannels: OtaChannelInput[];
    marketInput: CostAndMarketInput;
  }
): Promise<void> {
  const path = `users/${userId}/workspaces/default`;
  const ref = doc(db, 'users', userId, 'workspaces', 'default');
  const sanitized = buildSanitizedWorkspaceFields(state);

  if (!workspaceExists) {
    try {
      await setDoc(ref, {
        ownerId: userId,
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    try {
      await updateDoc(ref, {
        ...sanitized,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

/**
 * Berlangganan daftar skenario tersimpan milik user (`/users/{uid}/scenarios`).
 * Menggunakan single-field query `where('ownerId', '==', userId)` agar aman di Firestore Rules
 * dan tidak memerlukan composite index manual.
 */
export function subscribeToScenarios(
  userId: string,
  onData: (scenarios: SavedPricingScenario[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${userId}/scenarios`;
  const colRef = collection(db, 'users', userId, 'scenarios');
  const q = query(colRef, where('ownerId', '==', userId));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SavedPricingScenario[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? userId),
          title: String(data.title ?? ''),
          notes: String(data.notes ?? ''),
          roomName: String(data.roomName ?? ''),
          roomCode: String(data.roomCode ?? ''),
          baseRate: Number(data.baseRate ?? 0),
          occupancyPct: Number(data.occupancyPct ?? 0),
          activeTierLabel: String(data.activeTierLabel ?? ''),
          barRate: Number(data.barRate ?? 0),
          publishRate: Number(data.publishRate ?? 0),
          directWebRate: Number(data.directWebRate ?? 0),
          directDiscountPct: Number(data.directDiscountPct ?? 7),
          roundingMode: (data.roundingMode as RoundingMode) ?? '1000',
          appliedDemandAdjustmentPct: Number(data.appliedDemandAdjustmentPct ?? 0),
          status: (data.status as ScenarioStatus) ?? 'draft',
          snapshotPayload: data.snapshotPayload as SavedPricingScenario['snapshotPayload'],
          createdAtMs: timestampToMs(data.createdAt),
          updatedAtMs: timestampToMs(data.updatedAt),
        };
      });

      // Urutkan terbaru di atas secara deterministik di sisi client
      items.sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

/**
 * Membuat skenario pricing baru (`status: 'draft'`) di `/users/{uid}/scenarios/{scenarioId}`.
 */
export async function createPricingScenario(
  userId: string,
  params: {
    title: string;
    notes: string;
    roomName: string;
    roomCode: string;
    baseRate: number;
    occupancyPct: number;
    activeTierLabel: string;
    barRate: number;
    publishRate: number;
    directWebRate: number;
    directDiscountPct: number;
    roundingMode: RoundingMode;
    appliedDemandAdjustmentPct: number;
    selectedRoomId: string;
    roomTypes: RoomTypeConfig[];
    otaChannels: OtaChannelInput[];
    marketInput: CostAndMarketInput;
  }
): Promise<string> {
  const scenarioId = `sc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `users/${userId}/scenarios/${scenarioId}`;
  const ref = doc(db, 'users', userId, 'scenarios', scenarioId);

  const sanitizedWorkspace = buildSanitizedWorkspaceFields({
    selectedRoomId: params.selectedRoomId,
    occupancyPct: params.occupancyPct,
    publishRate: params.publishRate,
    directDiscountPct: params.directDiscountPct,
    roundingMode: params.roundingMode,
    roomTypes: params.roomTypes,
    otaChannels: params.otaChannels,
    marketInput: params.marketInput,
  });

  const safePublish = Math.max(
    SCHEMA_LIMITS.MIN_RATE,
    Math.min(SCHEMA_LIMITS.MAX_COMPUTED_RATE, Math.round(params.publishRate))
  );
  const safeDirect = Math.max(
    SCHEMA_LIMITS.MIN_RATE,
    Math.min(safePublish, Math.round(params.directWebRate))
  );

  try {
    await setDoc(ref, {
      ownerId: userId,
      title: params.title.trim().slice(0, SCHEMA_LIMITS.SCENARIO_TITLE_MAX),
      notes: params.notes.trim().slice(0, SCHEMA_LIMITS.SCENARIO_NOTES_MAX),
      roomName: params.roomName.trim().slice(0, SCHEMA_LIMITS.ROOM_NAME_MAX) || 'Room',
      roomCode: sanitizeIdToken(
        params.roomCode.trim().toUpperCase(),
        'RM',
        SCHEMA_LIMITS.ROOM_CODE_MAX
      ),
      baseRate: Math.max(
        SCHEMA_LIMITS.MIN_RATE,
        Math.min(SCHEMA_LIMITS.MAX_BASE_RATE, Math.round(params.baseRate))
      ),
      occupancyPct: sanitizedWorkspace.occupancyPct,
      activeTierLabel: params.activeTierLabel
        .trim()
        .slice(0, SCHEMA_LIMITS.ACTIVE_TIER_LABEL_MAX),
      barRate: Math.max(
        SCHEMA_LIMITS.MIN_RATE,
        Math.min(SCHEMA_LIMITS.MAX_COMPUTED_RATE, Math.round(params.barRate))
      ),
      publishRate: safePublish,
      directWebRate: safeDirect,
      directDiscountPct: sanitizedWorkspace.directDiscountPct,
      roundingMode: sanitizedWorkspace.roundingMode,
      appliedDemandAdjustmentPct: sanitizedWorkspace.marketInput.marketDemandAdjustmentPct,
      status: 'draft',
      snapshotPayload: {
        selectedRoomId: sanitizedWorkspace.selectedRoomId,
        roomTypes: sanitizedWorkspace.roomTypes,
        otaChannels: sanitizedWorkspace.otaChannels,
        marketInput: sanitizedWorkspace.marketInput,
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return scenarioId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Mengubah status skenario (`draft -> approved` atau `draft/approved -> archived`).
 * Status `archived` bersifat terminal terkunci di Firestore Rules.
 */
export async function updateScenarioStatus(
  userId: string,
  scenarioId: string,
  nextStatus: 'approved' | 'archived'
): Promise<void> {
  const path = `users/${userId}/scenarios/${scenarioId}`;
  const ref = doc(db, 'users', userId, 'scenarios', scenarioId);
  try {
    await updateDoc(ref, {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Menghapus skenario tersimpan dari Firestore.
 */
export async function deletePricingScenario(
  userId: string,
  scenarioId: string
): Promise<void> {
  const path = `users/${userId}/scenarios/${scenarioId}`;
  const ref = doc(db, 'users', userId, 'scenarios', scenarioId);
  try {
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
