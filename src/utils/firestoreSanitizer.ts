import type {
  CostAndMarketInput,
  OtaChannelInput,
  RoomTypeConfig,
  RoundingMode,
} from '../types/pricing';

/**
 * Konstanta batas skema yang disinkronkan langsung dengan `firebase-blueprint.json`
 * dan `firestore.rules` (Validation Synchronicity).
 */
export const SCHEMA_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX_LENGTH: 128,
  SELECTED_ROOM_ID_MAX: 64,
  DISPLAY_NAME_MAX: 120,
  EMAIL_MIN: 3,
  EMAIL_MAX: 254,
  SCENARIO_TITLE_MAX: 120,
  SCENARIO_NOTES_MAX: 500,
  ROOM_NAME_MAX: 80,
  ROOM_CODE_MAX: 10,
  ACTIVE_TIER_LABEL_MAX: 20,
  ROOM_TYPES_MIN: 1,
  ROOM_TYPES_MAX: 20,
  OTA_CHANNELS_MAX: 20,
  COMPETITORS_MAX: 15,
  MIN_RATE: 10_000,
  MAX_BASE_RATE: 50_000_000,
  MAX_COMPUTED_RATE: 500_000_000,
  MIN_DIRECT_DISCOUNT: 5,
  MAX_DIRECT_DISCOUNT: 10,
  MIN_DEMAND_ADJ: -25,
  MAX_DEMAND_ADJ: 50,
} as const;

export type ScenarioStatus = 'draft' | 'approved' | 'archived';

export interface SavedPricingScenario {
  id: string;
  ownerId: string;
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
  status: ScenarioStatus;
  snapshotPayload: {
    selectedRoomId: string;
    roomTypes: RoomTypeConfig[];
    otaChannels: OtaChannelInput[];
    marketInput: CostAndMarketInput;
  };
  createdAtMs: number | null;
  updatedAtMs: number | null;
}

export function isValidFirestoreId(id: string): boolean {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= SCHEMA_LIMITS.ID_MAX_LENGTH &&
    SCHEMA_LIMITS.ID_PATTERN.test(id)
  );
}

export function sanitizeIdToken(raw: string, fallback: string, maxLen = 64): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function sanitizeNullableNumber(
  val: number | null,
  min: number,
  max: number,
  integerOnly = false
): number | null {
  if (val === null || !Number.isFinite(val)) return null;
  const bounded = clamp(val, min, max);
  return integerOnly ? Math.round(bounded) : bounded;
}

export function sanitizeRoomTypes(roomTypes: RoomTypeConfig[]): RoomTypeConfig[] {
  const bounded = roomTypes.slice(0, SCHEMA_LIMITS.ROOM_TYPES_MAX);
  return bounded.map((room, idx) => ({
    id: sanitizeIdToken(room.id, `room-${idx + 1}`, SCHEMA_LIMITS.SELECTED_ROOM_ID_MAX),
    name: room.name.trim().slice(0, SCHEMA_LIMITS.ROOM_NAME_MAX) || `Room ${idx + 1}`,
    code: sanitizeIdToken(
      room.code.trim().toUpperCase(),
      `RM${idx + 1}`,
      SCHEMA_LIMITS.ROOM_CODE_MAX
    ),
    baseRate: clamp(room.baseRate, SCHEMA_LIMITS.MIN_RATE, SCHEMA_LIMITS.MAX_BASE_RATE),
    note: room.note.trim().slice(0, 120),
    roomCount: sanitizeNullableNumber(room.roomCount, 1, 5000, true),
  }));
}

export function sanitizeOtaChannels(channels: OtaChannelInput[]): OtaChannelInput[] {
  return channels.slice(0, SCHEMA_LIMITS.OTA_CHANNELS_MAX).map((ch, idx) => ({
    id: sanitizeIdToken(ch.id, `ota-${idx + 1}`, 48),
    name: ch.name.trim().slice(0, 60) || `OTA ${idx + 1}`,
    commissionPct: sanitizeNullableNumber(ch.commissionPct, 0, 60, false),
  }));
}

export function sanitizeMarketInput(input: CostAndMarketInput): CostAndMarketInput {
  return {
    cpor: sanitizeNullableNumber(input.cpor, 0, 20_000_000),
    dailyFixedCost: sanitizeNullableNumber(input.dailyFixedCost, 0, 1_000_000_000),
    totalAvailableRooms: sanitizeNullableNumber(input.totalAvailableRooms, 1, 5000, true),
    targetMarginPct: sanitizeNullableNumber(input.targetMarginPct, 0, 85),
    competitors: input.competitors.slice(0, SCHEMA_LIMITS.COMPETITORS_MAX).map((c, idx) => ({
      id: sanitizeIdToken(c.id, `comp-${idx + 1}`, 48),
      name: c.name.trim().slice(0, 80) || `Kompetitor ${idx + 1}`,
      rate: sanitizeNullableNumber(c.rate, 50_000, 50_000_000),
    })),
    marketOccupancyPct: sanitizeNullableNumber(input.marketOccupancyPct, 1, 100),
    season: input.season,
    dayType: input.dayType,
    segment: input.segment,
    localEvent: input.localEvent,
    bookingPace: input.bookingPace,
    marketDemandAdjustmentPct: clamp(
      input.marketDemandAdjustmentPct,
      SCHEMA_LIMITS.MIN_DEMAND_ADJ,
      SCHEMA_LIMITS.MAX_DEMAND_ADJ
    ),
    directSharePct: clamp(input.directSharePct, 0, 100),
  };
}

/**
 * Validasi client-side terhadap judul & catatan skenario sebelum dikirim ke Firestore.
 */
export function validateScenarioInput(title: string, notes: string): {
  valid: boolean;
  sanitizedTitle: string;
  sanitizedNotes: string;
  error: string | null;
} {
  const cleanTitle = title.trim();
  const cleanNotes = notes.trim();
  if (cleanTitle.length === 0) {
    return {
      valid: false,
      sanitizedTitle: '',
      sanitizedNotes: cleanNotes,
      error: 'Judul skenario wajib diisi (minimal 1 karakter).',
    };
  }
  if (cleanTitle.length > SCHEMA_LIMITS.SCENARIO_TITLE_MAX) {
    return {
      valid: false,
      sanitizedTitle: cleanTitle.slice(0, SCHEMA_LIMITS.SCENARIO_TITLE_MAX),
      sanitizedNotes: cleanNotes,
      error: `Judul skenario maksimal ${SCHEMA_LIMITS.SCENARIO_TITLE_MAX} karakter.`,
    };
  }
  if (cleanNotes.length > SCHEMA_LIMITS.SCENARIO_NOTES_MAX) {
    return {
      valid: false,
      sanitizedTitle: cleanTitle,
      sanitizedNotes: cleanNotes.slice(0, SCHEMA_LIMITS.SCENARIO_NOTES_MAX),
      error: `Catatan skenario maksimal ${SCHEMA_LIMITS.SCENARIO_NOTES_MAX} karakter.`,
    };
  }
  return {
    valid: true,
    sanitizedTitle: cleanTitle,
    sanitizedNotes: cleanNotes,
    error: null,
  };
}

export function buildSanitizedWorkspaceFields(params: {
  selectedRoomId: string;
  occupancyPct: number;
  publishRate: number;
  directDiscountPct: number;
  roundingMode: RoundingMode;
  roomTypes: RoomTypeConfig[];
  otaChannels: OtaChannelInput[];
  marketInput: CostAndMarketInput;
}) {
  const roomTypes = sanitizeRoomTypes(params.roomTypes);
  const resolvedSelectedId = roomTypes.some((r) => r.id === params.selectedRoomId)
    ? params.selectedRoomId
    : roomTypes[0].id;

  return {
    selectedRoomId: sanitizeIdToken(
      resolvedSelectedId,
      roomTypes[0].id,
      SCHEMA_LIMITS.SELECTED_ROOM_ID_MAX
    ),
    occupancyPct: clamp(params.occupancyPct, 0, 100),
    publishRate: clamp(
      params.publishRate,
      SCHEMA_LIMITS.MIN_RATE,
      SCHEMA_LIMITS.MAX_BASE_RATE
    ),
    directDiscountPct: clamp(
      params.directDiscountPct,
      SCHEMA_LIMITS.MIN_DIRECT_DISCOUNT,
      SCHEMA_LIMITS.MAX_DIRECT_DISCOUNT
    ),
    roundingMode: params.roundingMode,
    roomTypes,
    otaChannels: sanitizeOtaChannels(params.otaChannels),
    marketInput: sanitizeMarketInput(params.marketInput),
  };
}
