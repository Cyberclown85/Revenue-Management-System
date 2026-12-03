import type {
  BarTierDefinition,
  BookingPace,
  ChannelMarginRow,
  ComputedBarTier,
  ComputedChannelRow,
  CostAndMarketInput,
  DayType,
  LocalEventLevel,
  MarketSegment,
  NetReceiveInput,
  NetReceiveResult,
  NetReceiveRoomInput,
  NetReceiveRoomRow,
  NetReceiveScenarioRow,
  NumericValidationResult,
  OtaChannelInput,
  OtaParityResult,
  ProfitMarketResult,
  ReverseTargetScenario,
  RoomTypeConfig,
  RoundingMode,
  SeasonType,
  TierMarginSensitivityRow,
} from '../types/pricing';

/**
 * ============================================================================
 * KONFIGURASI TIER BAR BY OCCUPANCY (WAJIB KUMULATIF)
 * ============================================================================
 * Struktur tier yang telah ditetapkan untuk Bidakara Hospitality.
 * Jangan ubah persentase kenaikan tanpa konfirmasi eksplisit user.
 *
 * Rumus kumulatif wajib:
 *   rate_tier_n = rate_tier_(n-1) × (1 + persentase_kenaikan_tier_n / 100)
 *
 * Contoh audit dengan Base Rate Rp200.000:
 *   0-20%  : Rp200.000 (Base)
 *   21-30% : Rp200.000 × 1.20 = Rp240.000
 *   31-45% : Rp240.000 × 1.20 = Rp288.000
 *   46-65% : Rp288.000 × 1.25 = Rp360.000
 *   66-75% : Rp360.000 × 1.30 = Rp468.000
 *   76-90% : Rp468.000 × 1.35 = Rp631.800
 *   91%+   : Rp631.800 × 1.50 = Rp947.700
 */
export const BAR_TIER_DEFINITIONS: readonly BarTierDefinition[] = [
  {
    index: 0,
    label: '0–20%',
    shortLabel: '0–20%',
    minOccupancy: 0,
    maxOccupancy: 20,
    incrementPct: 0,
    solidColor: '#64748B',
  },
  {
    index: 1,
    label: '21–30%',
    shortLabel: '21–30%',
    minOccupancy: 21,
    maxOccupancy: 30,
    incrementPct: 20,
    solidColor: '#2563EB',
  },
  {
    index: 2,
    label: '31–45%',
    shortLabel: '31–45%',
    minOccupancy: 31,
    maxOccupancy: 45,
    incrementPct: 20,
    solidColor: '#0284C7',
  },
  {
    index: 3,
    label: '46–65%',
    shortLabel: '46–65%',
    minOccupancy: 46,
    maxOccupancy: 65,
    incrementPct: 25,
    solidColor: '#0D9488',
  },
  {
    index: 4,
    label: '66–75%',
    shortLabel: '66–75%',
    minOccupancy: 66,
    maxOccupancy: 75,
    incrementPct: 30,
    solidColor: '#CA8A04',
  },
  {
    index: 5,
    label: '76–90%',
    shortLabel: '76–90%',
    minOccupancy: 76,
    maxOccupancy: 90,
    incrementPct: 35,
    solidColor: '#EA580C',
  },
  {
    index: 6,
    label: '91%+',
    shortLabel: '91%+',
    minOccupancy: 91,
    maxOccupancy: 100,
    incrementPct: 50,
    solidColor: '#B91C1C',
  },
] as const;

export const DEFAULT_BASE_RATE = 200_000;
export const DEFAULT_DIRECT_DISCOUNT_PCT = 7;
export const MIN_DIRECT_DISCOUNT_PCT = 5;
export const MAX_DIRECT_DISCOUNT_PCT = 10;

export const DEFAULT_ROOM_TYPES: RoomTypeConfig[] = [
  {
    id: 'superior-default',
    name: 'Superior Room',
    code: 'SUP',
    baseRate: DEFAULT_BASE_RATE,
    note: 'Default Contoh (Okupansi 0–20% = Rp200.000)',
    roomCount: null,
  },
  {
    id: 'deluxe-custom',
    name: 'Deluxe Room',
    code: 'DLX',
    baseRate: 300_000,
    note: 'Contoh Custom Base Rate Tipe Kamar',
    roomCount: null,
  },
  {
    id: 'executive-mice',
    name: 'Executive Suite (MICE)',
    code: 'EXE',
    baseRate: 450_000,
    note: 'Contoh Segmen Corporate & Government',
    roomCount: null,
  },
];

/**
 * Daftar channel OTA standar.
 * PENTING: commissionPct WAJIB null secara default (jangan diasumsikan tanpa input user).
 */
export const DEFAULT_OTA_CHANNELS: OtaChannelInput[] = [
  { id: 'traveloka', name: 'Traveloka', commissionPct: null },
  { id: 'agoda', name: 'Agoda', commissionPct: null },
  { id: 'booking', name: 'Booking.com', commissionPct: null },
  { id: 'tiket', name: 'tiket.com', commissionPct: null },
  { id: 'expedia', name: 'Expedia', commissionPct: null },
];

export const INITIAL_COST_MARKET_INPUT: CostAndMarketInput = {
  cpor: null,
  dailyFixedCost: null,
  totalAvailableRooms: null,
  targetMarginPct: null,
  competitors: [
    { id: 'comp-1', name: 'Kompetitor A (Setara 4★ MICE)', rate: null },
    { id: 'comp-2', name: 'Kompetitor B (Korporasi/Gov)', rate: null },
    { id: 'comp-3', name: 'Kompetitor C (Area Sekitar)', rate: null },
  ],
  marketOccupancyPct: null,
  season: 'shoulder',
  dayType: 'weekday',
  segment: 'corporate',
  localEvent: 'none',
  bookingPace: 'normal',
  marketDemandAdjustmentPct: 0,
  directSharePct: 30,
};

/**
 * Validasi input numerik secara ketat agar tidak pernah menghasilkan NaN
 * atau kegagalan diam-diam pada formula pricing & revenue.
 */
export function validateNumberInput(
  raw: string,
  options: {
    label: string;
    min?: number;
    max?: number;
    allowEmpty?: boolean;
    integerOnly?: boolean;
  }
): NumericValidationResult {
  const trimmed = raw.trim();
  if (trimmed === '') {
    if (options.allowEmpty) {
      return { valid: true, value: null, error: null };
    }
    return { valid: false, value: null, error: `${options.label} wajib diisi.` };
  }

  // Izinkan angka dengan pemisah titik/koma minimal; tolak karakter non-numerik
  const normalized = trimmed.replace(/,/g, '.');
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return {
      valid: false,
      value: null,
      error: `${options.label} harus berupa angka yang valid.`,
    };
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) {
    return {
      valid: false,
      value: null,
      error: `${options.label} bukan angka yang valid.`,
    };
  }

  if (options.integerOnly && !Number.isInteger(parsed)) {
    return {
      valid: false,
      value: null,
      error: `${options.label} harus berupa bilangan bulat.`,
    };
  }

  if (options.min !== undefined && parsed < options.min) {
    return {
      valid: false,
      value: null,
      error: `${options.label} minimal ${formatPlainNumber(options.min)}.`,
    };
  }

  if (options.max !== undefined && parsed > options.max) {
    return {
      valid: false,
      value: null,
      error: `${options.label} maksimal ${formatPlainNumber(options.max)}.`,
    };
  }

  return { valid: true, value: parsed, error: null };
}

/**
 * Format angka polos (lokal Indonesia) untuk pesan validasi & rumus audit.
 */
export function formatPlainNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * Format mata uang Rupiah (IDR) dengan pembulatan tampilan presisi.
 */
export function formatIDR(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  const isNegative = value < 0;
  const absFormatted = new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Math.round(Math.abs(value)));
  return `${isNegative ? '-' : ''}Rp${absFormatted}`;
}

/**
 * Format persentase dengan 1 desimal standar audit revenue management.
 */
export function formatPct(value: number | null | undefined, signed = false): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  const sign = signed && value > 0 ? '+' : '';
  return `${sign}${value.toFixed(1).replace('.', ',')}%`;
}

/**
 * Pembulatan harga sesuai preferensi operasional hotel:
 * - 'none': dibulatkan ke Rupiah terdekat (Math.round)
 * - '1000': kelipatan Rp1.000 terdekat
 * - '5000': kelipatan Rp5.000 terdekat
 */
export function roundCurrency(amount: number, mode: RoundingMode): number {
  if (!Number.isFinite(amount)) return 0;
  if (mode === '1000') {
    return Math.round(amount / 1000) * 1000;
  }
  if (mode === '5000') {
    return Math.round(amount / 5000) * 5000;
  }
  return Math.round(amount);
}

/**
 * ============================================================================
 * LOGIKA TOOL 2: KALKULASI BAR BY OCCUPANCY (WAJIB KUMULATIF)
 * ============================================================================
 * Formula wajib:
 *   tier_0: rate = baseRate
 *   tier_n: rate_n = rate_(n-1) × (1 + incrementPct_n / 100)
 *
 * Setiap tier selalu mengalikan dari RATE TIER SEBELUMNYA (bukan baseRate).
 * Pembulatan presisi 2 desimal dilakukan untuk menghindari floating-point drift
 * (misal 631800 * 1.5 = 947700 persis).
 */
export function calculateCumulativeBarTiers(baseRate: number): ComputedBarTier[] {
  if (!Number.isFinite(baseRate) || baseRate <= 0) {
    throw new Error('Base rate harus berupa angka positif lebih dari 0.');
  }

  const results: ComputedBarTier[] = [];

  for (let i = 0; i < BAR_TIER_DEFINITIONS.length; i++) {
    const def = BAR_TIER_DEFINITIONS[i];
    if (i === 0) {
      const rate = Math.round(baseRate * 100) / 100;
      results.push({
        ...def,
        rate,
        previousRate: null,
        diffFromBaseRp: 0,
        diffFromBasePct: 0,
        diffFromPrevRp: 0,
        diffFromPrevPct: 0,
        auditFormula: `Base Rate = ${formatIDR(rate)}`,
      });
    } else {
      const prevRate = results[i - 1].rate;
      const multiplier = 1 + def.incrementPct / 100;
      // Kalkulasi kumulatif dari tier sebelumnya (BUKAN dari baseRate)
      const rate = Math.round(prevRate * multiplier * 100) / 100;
      const diffFromBaseRp = Math.round((rate - results[0].rate) * 100) / 100;
      const diffFromBasePct =
        results[0].rate > 0 ? (diffFromBaseRp / results[0].rate) * 100 : 0;
      const diffFromPrevRp = Math.round((rate - prevRate) * 100) / 100;
      const diffFromPrevPct = def.incrementPct;

      results.push({
        ...def,
        rate,
        previousRate: prevRate,
        diffFromBaseRp,
        diffFromBasePct,
        diffFromPrevRp,
        diffFromPrevPct,
        auditFormula: `${formatIDR(prevRate)} × (1 + ${def.incrementPct}%) = ${formatIDR(rate)}`,
      });
    }
  }

  return results;
}

/**
 * Menentukan tier BAR yang berlaku berdasarkan persentase okupansi aktual (0–100%).
 * Batas tier:
 *   0–20%  -> tier 0
 *   21–30% -> tier 1 (okupansi > 20 s.d. <= 30)
 *   31–45% -> tier 2 (> 30 s.d. <= 45)
 *   46–65% -> tier 3 (> 45 s.d. <= 65)
 *   66–75% -> tier 4 (> 65 s.d. <= 75)
 *   76–90% -> tier 5 (> 75 s.d. <= 90)
 *   91%+   -> tier 6 (> 90)
 */
export function getActiveBarTier(
  tiers: ComputedBarTier[],
  occupancyPct: number
): ComputedBarTier {
  const clamped = Math.max(0, Math.min(100, occupancyPct));
  if (clamped <= 20) return tiers[0];
  if (clamped <= 30) return tiers[1];
  if (clamped <= 45) return tiers[2];
  if (clamped <= 65) return tiers[3];
  if (clamped <= 75) return tiers[4];
  if (clamped <= 90) return tiers[5];
  return tiers[6];
}

/**
 * ============================================================================
 * LOGIKA TOOL 1: KALKULATOR PRICING OTA PARITY
 * ============================================================================
 * Aturan utama:
 * 1. Publish Rate HARUS SAMA di seluruh channel OTA (rate parity).
 * 2. Direct Web Rate = Publish Rate × (1 - diskon 5% s.d. 10%, default 7%).
 * 3. Direct Web Rate TIDAK PERNAH lebih mahal daripada OTA Publish Rate.
 * 4. Komisi OTA tidak diasumsikan bila null — kolom Net Revenue tetap null
 *    sampai user mengisi komisi eksplisit.
 * 5. Net Revenue OTA = Publish Rate × (1 - komisi% / 100).
 */
export function calculateOtaParity(params: {
  publishRate: number;
  directDiscountPct: number;
  roundingMode: RoundingMode;
  otaChannels: OtaChannelInput[];
  occupancyPct?: number | null;
  totalAvailableRooms?: number | null;
}): OtaParityResult {
  const { publishRate, roundingMode, otaChannels } = params;

  if (!Number.isFinite(publishRate) || publishRate <= 0) {
    throw new Error('Publish Rate harus berupa angka positif lebih dari 0.');
  }

  // Jaga agar diskon direct web selalu berada pada koridor kebijakan 5% - 10%
  const clampedDiscount = Math.max(
    MIN_DIRECT_DISCOUNT_PCT,
    Math.min(MAX_DIRECT_DISCOUNT_PCT, params.directDiscountPct)
  );

  const publishRateFinal = roundCurrency(publishRate, roundingMode);

  // Hitung direct rate dengan jaminan tidak pernah melebihi Publish Rate OTA
  const computeDirectRate = (discountPct: number): number => {
    const raw = publishRateFinal * (1 - discountPct / 100);
    const rounded = roundCurrency(raw, roundingMode);
    // Guardrail: jika pembulatan menaikkan harga direct hingga >= OTA, turunkan 1 langkah atau pakai floor
    if (rounded >= publishRateFinal) {
      if (roundingMode === '5000') return Math.max(0, publishRateFinal - 5000);
      if (roundingMode === '1000') return Math.max(0, publishRateFinal - 1000);
      return Math.max(0, Math.floor(raw));
    }
    return rounded;
  };

  const directRateMin5 = computeDirectRate(5);
  const directRateDefault7 = computeDirectRate(7);
  const directRateSelected = computeDirectRate(clampedDiscount);
  const directRateMax10 = computeDirectRate(10);

  const gapOtaVsDirectRp = publishRateFinal - directRateSelected;
  const gapOtaVsDirectPct =
    publishRateFinal > 0 ? (gapOtaVsDirectRp / publishRateFinal) * 100 : 0;

  // Baris Direct Website (komisi OTA = 0%, Net Revenue = Direct Web Rate)
  const directRow: ComputedChannelRow = {
    id: 'direct-web',
    name: 'Direct Website (Bidakara Official)',
    isDirect: true,
    displayedRate: directRateSelected,
    commissionPct: 0,
    commissionRp: 0,
    netRevenue: directRateSelected,
    netDiffVsDirectRp: 0,
    isHighestNet: false,
  };

  // Baris seluruh OTA — semua menampilkan Publish Rate yang SAMA persis (Rate Parity)
  const otaRows: ComputedChannelRow[] = otaChannels.map((ch) => {
    const hasCommission =
      ch.commissionPct !== null &&
      Number.isFinite(ch.commissionPct) &&
      ch.commissionPct >= 0 &&
      ch.commissionPct <= 60;

    if (!hasCommission) {
      return {
        id: ch.id,
        name: ch.name,
        isDirect: false,
        displayedRate: publishRateFinal,
        commissionPct: null,
        commissionRp: null,
        netRevenue: null,
        netDiffVsDirectRp: null,
        isHighestNet: false,
      };
    }

    const commPct = ch.commissionPct as number;
    const commissionRp = Math.round(publishRateFinal * (commPct / 100));
    const netRevenue = Math.round(publishRateFinal * (1 - commPct / 100));
    const netDiffVsDirectRp = netRevenue - directRateSelected;

    return {
      id: ch.id,
      name: ch.name,
      isDirect: false,
      displayedRate: publishRateFinal,
      commissionPct: commPct,
      commissionRp,
      netRevenue,
      netDiffVsDirectRp,
      isHighestNet: false,
    };
  });

  const allRows: ComputedChannelRow[] = [directRow, ...otaRows];

  // Cari channel dengan Net Revenue tertinggi di antara channel yang datanya lengkap
  const rowsWithNet = allRows.filter((r) => r.netRevenue !== null);
  let maxNet = -Infinity;
  for (const r of rowsWithNet) {
    if ((r.netRevenue as number) > maxNet) {
      maxNet = r.netRevenue as number;
    }
  }

  let bestNetChannelName: string | null = null;
  if (rowsWithNet.length > 0) {
    for (const r of allRows) {
      if (r.netRevenue !== null && r.netRevenue === maxNet) {
        r.isHighestNet = true;
        if (!bestNetChannelName) {
          bestNetChannelName = r.name;
        }
      }
    }
  }

  // Susun insight singkat mengenai yield (tanpa mengarang data jika komisi/okupansi belum diisi)
  const otaWithCommission = otaRows.filter((r) => r.netRevenue !== null);
  let yieldInsight = '';
  if (otaWithCommission.length === 0) {
    yieldInsight = `Rate parity terjaga di ${formatIDR(publishRateFinal)} untuk seluruh OTA dengan keunggulan Direct Website ${formatIDR(gapOtaVsDirectRp)} (${formatPct(gapOtaVsDirectPct)} lebih rendah). Masukkan persentase komisi masing-masing OTA untuk menghitung perbandingan Net Revenue ke hotel.`;
  } else {
    const avgOtaNet =
      otaWithCommission.reduce((acc, r) => acc + (r.netRevenue as number), 0) /
      otaWithCommission.length;
    const directAdvantageOverAvgOta = Math.round(directRateSelected - avgOtaNet);

    if (directAdvantageOverAvgOta > 0) {
      const occNote =
        params.occupancyPct !== null &&
        params.occupancyPct !== undefined &&
        params.totalAvailableRooms &&
        params.totalAvailableRooms > 0
          ? ` Pada estimasi okupansi ${params.occupancyPct}% (${Math.round(
              (params.occupancyPct / 100) * params.totalAvailableRooms
            )} kamar terisi), menggeser 20% transaksi OTA ke Direct Website menambah net yield sekitar ${formatIDR(
              Math.round(
                (params.occupancyPct / 100) *
                  params.totalAvailableRooms *
                  0.2 *
                  directAdvantageOverAvgOta
              )
            )}/hari.`
          : '';
      yieldInsight = `Meskipun Direct Website lebih murah ${formatPct(gapOtaVsDirectPct)} bagi tamu, Net Revenue ke hotel tetap lebih tinggi ${formatIDR(directAdvantageOverAvgOta)}/kamar dibanding rata-rata net OTA (${formatIDR(avgOtaNet)}).${occNote}`;
    } else {
      yieldInsight = `Perhatian yield: diskon Direct Website sebesar ${formatPct(gapOtaVsDirectPct)} menghasilkan net lebih rendah ${formatIDR(Math.abs(directAdvantageOverAvgOta))}/kamar dibanding rata-rata net OTA (${formatIDR(avgOtaNet)}). Pertimbangkan menurunkan diskon Direct ke 5% agar kontribusi margin tetap optimal.`;
    }
  }

  return {
    publishRateRaw: publishRate,
    publishRateFinal,
    directDiscountPct: clampedDiscount,
    directRateMin5,
    directRateDefault7,
    directRateSelected,
    directRateMax10,
    gapOtaVsDirectRp,
    gapOtaVsDirectPct,
    rows: allRows,
    bestNetChannelName,
    yieldInsight,
  };
}

/**
 * ============================================================================
 * TRANSPARANSI FAKTOR TREN PERMINTAAN & KONTEKS PASAR (HOSPITALITY)
 * ============================================================================
 * Menghitung saran persentase penyesuaian demand berdasarkan konteks:
 * season, hari (weekday/weekend), segmen (MICE/Gov/Corp/Leisure),
 * event lokal, dan booking pace (pickup).
 * User tetap bebas mengatur nilai final marketDemandAdjustmentPct secara manual.
 */
export function calculateSuggestedDemandAdjustment(params: {
  season: SeasonType;
  dayType: DayType;
  segment: MarketSegment;
  localEvent: LocalEventLevel;
  bookingPace: BookingPace;
}): {
  totalPct: number;
  breakdown: Array<{ label: string; pct: number }>;
} {
  const seasonMap: Record<SeasonType, { label: string; pct: number }> = {
    low: { label: 'Low Season', pct: -8 },
    shoulder: { label: 'Shoulder Season', pct: 0 },
    high: { label: 'High Season', pct: 10 },
    peak: { label: 'Peak Season', pct: 18 },
  };

  // Untuk hotel segmen MICE & Government/Corporate (profil Bidakara),
  // weekday memiliki permintaan bisnis kuat sementara weekend lebih sensitif harga (leisure).
  const dayMap: Record<DayType, { label: string; pct: number }> = {
    weekday:
      params.segment === 'leisure'
        ? { label: 'Weekday (Segmen Leisure)', pct: -3 }
        : { label: 'Weekday (Puncak MICE/Corporate)', pct: 4 },
    weekend:
      params.segment === 'leisure'
        ? { label: 'Weekend (Puncak Leisure)', pct: 6 }
        : { label: 'Weekend (Off-Peak Corporate)', pct: -5 },
  };

  const eventMap: Record<LocalEventLevel, { label: string; pct: number }> = {
    none: { label: 'Tanpa Event Lokal Khusus', pct: 0 },
    moderate: { label: 'Event Instansi / Meeting Menengah', pct: 5 },
    major: { label: 'Konferensi Besar / Event MICE Utama', pct: 12 },
  };

  const paceMap: Record<BookingPace, { label: string; pct: number }> = {
    slow: { label: 'Booking Pace Melambat', pct: -5 },
    normal: { label: 'Booking Pace Stabil', pct: 0 },
    surging: { label: 'Booking Pace Meningkat Tajam', pct: 8 },
  };

  const breakdown = [
    seasonMap[params.season],
    dayMap[params.dayType],
    eventMap[params.localEvent],
    paceMap[params.bookingPace],
  ];

  const totalPct = breakdown.reduce((sum, item) => sum + item.pct, 0);
  return { totalPct, breakdown };
}

/**
 * ============================================================================
 * LOGIKA TOOL 3: ANALISIS MARGIN PROFIT, DATA PASAR & TREN PERMINTAAN
 * ============================================================================
 * Menghitung secara otomatis:
 * - Rekomendasi Dynamic Rate (BAR Aktif × (1 + marketDemandAdjustmentPct / 100))
 * - Gross Contribution Margin & Operating Profit per Channel (setelah komisi OTA & CPOR)
 * - Metrik Standar Industri: ADR, RevPAR, GOPPAR, ARI, MPI, RGI (RevPAR Index)
 * - Guardrail Profitabilitas: Minimum Floor Rate & Break-even Occupancy
 * - Sensitivitas Margin di seluruh 7 tier BAR
 */
export function calculateProfitAndMarketMetrics(params: {
  activeBarTier: ComputedBarTier;
  allBarTiers: ComputedBarTier[];
  occupancyPct: number;
  directDiscountPct: number;
  roundingMode: RoundingMode;
  otaChannels: OtaChannelInput[];
  marketInput: CostAndMarketInput;
}): ProfitMarketResult {
  const {
    activeBarTier,
    allBarTiers,
    occupancyPct,
    directDiscountPct,
    roundingMode,
    otaChannels,
    marketInput,
  } = params;

  const clampedOcc = Math.max(0, Math.min(100, occupancyPct));

  // 1. Hitung rekomendasi penyesuaian demand berdasarkan konteks pasar
  const demandSuggestion = calculateSuggestedDemandAdjustment({
    season: marketInput.season,
    dayType: marketInput.dayType,
    segment: marketInput.segment,
    localEvent: marketInput.localEvent,
    bookingPace: marketInput.bookingPace,
  });

  const appliedDemandAdjustmentPct = Number.isFinite(
    marketInput.marketDemandAdjustmentPct
  )
    ? marketInput.marketDemandAdjustmentPct
    : 0;

  // Dynamic Rate Final = Active BAR × (1 + appliedDemandAdjustmentPct / 100)
  const recommendedDynamicRateRaw = Math.max(
    10_000,
    activeBarTier.rate * (1 + appliedDemandAdjustmentPct / 100)
  );
  const recommendedDynamicRateFinal = roundCurrency(
    recommendedDynamicRateRaw,
    roundingMode
  );

  // Hitung OTA Parity menggunakan Dynamic Rate Final
  const parityAtDynamic = calculateOtaParity({
    publishRate: recommendedDynamicRateFinal,
    directDiscountPct,
    roundingMode,
    otaChannels,
    occupancyPct: clampedOcc,
    totalAvailableRooms: marketInput.totalAvailableRooms,
  });

  // 2. Analisis Data Pasar & Kompetitor (CompSet)
  const validCompRates = marketInput.competitors
    .map((c) => c.rate)
    .filter((r): r is number => r !== null && Number.isFinite(r) && r > 0);

  const compSetAvgRate =
    validCompRates.length > 0
      ? Math.round(
          validCompRates.reduce((sum, r) => sum + r, 0) / validCompRates.length
        )
      : null;

  // ARI (Average Rate Index) = (Hotel ADR / CompSet Avg ADR) × 100
  const ariIndex =
    compSetAvgRate !== null && compSetAvgRate > 0
      ? (recommendedDynamicRateFinal / compSetAvgRate) * 100
      : null;

  // MPI (Market Penetration Index) = (Hotel Occupancy / Market Occupancy) × 100
  const hasMarketOcc =
    marketInput.marketOccupancyPct !== null &&
    Number.isFinite(marketInput.marketOccupancyPct) &&
    marketInput.marketOccupancyPct > 0;

  const mpiIndex = hasMarketOcc
    ? (clampedOcc / (marketInput.marketOccupancyPct as number)) * 100
    : null;

  // RevPAR Hotel & Pasar -> RGI (RevPAR Index) = (Hotel RevPAR / Market RevPAR) × 100
  const hotelAdr = recommendedDynamicRateFinal;
  const hotelRevPar = Math.round(hotelAdr * (clampedOcc / 100));

  const marketRevPar =
    compSetAvgRate !== null && hasMarketOcc
      ? compSetAvgRate * ((marketInput.marketOccupancyPct as number) / 100)
      : null;

  const rgiIndex =
    marketRevPar !== null && marketRevPar > 0
      ? (hotelRevPar / marketRevPar) * 100
      : null;

  let marketPositionLabel = 'Belum ada data CompSet';
  if (ariIndex !== null) {
    if (ariIndex < 92) {
      marketPositionLabel = 'Underpriced vs CompSet (Potensi naikkan rate)';
    } else if (ariIndex <= 108) {
      marketPositionLabel = 'Kompetitif / Sejajar Pasar';
    } else {
      marketPositionLabel = 'Premium Positioning di Atas CompSet';
    }
  }

  // 3. Struktur Biaya & Profitabilitas
  const hasCpor =
    marketInput.cpor !== null &&
    Number.isFinite(marketInput.cpor) &&
    marketInput.cpor >= 0;
  const cpor = hasCpor ? (marketInput.cpor as number) : null;

  const hasRooms =
    marketInput.totalAvailableRooms !== null &&
    Number.isFinite(marketInput.totalAvailableRooms) &&
    marketInput.totalAvailableRooms > 0;
  const totalRooms = hasRooms ? (marketInput.totalAvailableRooms as number) : null;

  const hasFixedCost =
    marketInput.dailyFixedCost !== null &&
    Number.isFinite(marketInput.dailyFixedCost) &&
    marketInput.dailyFixedCost >= 0;
  const dailyFixedCost = hasFixedCost ? (marketInput.dailyFixedCost as number) : null;

  const targetMarginPct =
    marketInput.targetMarginPct !== null &&
    Number.isFinite(marketInput.targetMarginPct)
      ? marketInput.targetMarginPct
      : null;

  const soldRoomsEstimate =
    totalRooms !== null ? Math.round((clampedOcc / 100) * totalRooms) : null;

  const allocatedFixedCostPerSoldRoom =
    dailyFixedCost !== null &&
    soldRoomsEstimate !== null &&
    soldRoomsEstimate > 0
      ? Math.round(dailyFixedCost / soldRoomsEstimate)
      : null;

  // Hitung margin per channel (Direct Website + setiap OTA)
  const channelMargins: ChannelMarginRow[] = parityAtDynamic.rows.map((row) => {
    if (row.netRevenue === null || cpor === null) {
      return {
        channelId: row.id,
        channelName: row.name,
        isDirect: row.isDirect,
        displayedRate: row.displayedRate,
        commissionPct: row.commissionPct,
        netRevenue: row.netRevenue,
        cpor,
        grossMarginRp: null,
        grossMarginPct: null,
        allocatedFixedCostPerSoldRoom,
        operatingProfitPerRoom: null,
        operatingMarginPct: null,
        marginStatus: 'incomplete',
      };
    }

    // Gross Contribution Margin per kamar = Net Revenue - CPOR
    const grossMarginRp = Math.round(row.netRevenue - cpor);
    const grossMarginPct =
      row.netRevenue > 0 ? (grossMarginRp / row.netRevenue) * 100 : 0;

    const operatingProfitPerRoom =
      allocatedFixedCostPerSoldRoom !== null
        ? Math.round(grossMarginRp - allocatedFixedCostPerSoldRoom)
        : null;
    const operatingMarginPct =
      operatingProfitPerRoom !== null && row.netRevenue > 0
        ? (operatingProfitPerRoom / row.netRevenue) * 100
        : null;

    const evaluatedMargin =
      operatingMarginPct !== null ? operatingMarginPct : grossMarginPct;

    let marginStatus: ChannelMarginRow['marginStatus'] = 'optimal';
    if (
      grossMarginRp <= 0 ||
      (operatingProfitPerRoom !== null && operatingProfitPerRoom < 0)
    ) {
      marginStatus = 'loss';
    } else if (targetMarginPct !== null && evaluatedMargin < targetMarginPct) {
      marginStatus = 'below-target';
    }

    return {
      channelId: row.id,
      channelName: row.name,
      isDirect: row.isDirect,
      displayedRate: row.displayedRate,
      commissionPct: row.commissionPct,
      netRevenue: row.netRevenue,
      cpor,
      grossMarginRp,
      grossMarginPct,
      allocatedFixedCostPerSoldRoom,
      operatingProfitPerRoom,
      operatingMarginPct,
      marginStatus,
    };
  });

  // Rata-rata komisi OTA yang terisi (untuk proyeksi blended & floor rate)
  const filledOtaCommissions = otaChannels
    .map((c) => c.commissionPct)
    .filter((v): v is number => v !== null && Number.isFinite(v) && v >= 0);

  const avgOtaCommissionPct =
    filledOtaCommissions.length > 0
      ? filledOtaCommissions.reduce((a, b) => a + b, 0) /
        filledOtaCommissions.length
      : null;

  const maxOtaCommissionPct =
    filledOtaCommissions.length > 0 ? Math.max(...filledOtaCommissions) : null;

  // Blended Net Revenue per room terjual (berdasarkan directSharePct)
  const clampedDirectShare = Math.max(
    0,
    Math.min(100, marketInput.directSharePct)
  );
  const directWeight = clampedDirectShare / 100;
  const otaWeight = 1 - directWeight;

  const avgOtaNetRate =
    avgOtaCommissionPct !== null
      ? recommendedDynamicRateFinal * (1 - avgOtaCommissionPct / 100)
      : null;

  const blendedNetRatePerSoldRoom =
    avgOtaNetRate !== null
      ? Math.round(
          directWeight * parityAtDynamic.directRateSelected +
            otaWeight * avgOtaNetRate
        )
      : parityAtDynamic.directRateSelected;

  // Proyeksi Harian & GOPPAR
  const dailyGrossRoomRevenue =
    soldRoomsEstimate !== null
      ? Math.round(
          soldRoomsEstimate *
            (directWeight * parityAtDynamic.directRateSelected +
              otaWeight * recommendedDynamicRateFinal)
        )
      : null;

  const dailyNetRoomRevenue =
    soldRoomsEstimate !== null
      ? Math.round(soldRoomsEstimate * blendedNetRatePerSoldRoom)
      : null;

  const dailyContributionProfit =
    dailyNetRoomRevenue !== null && soldRoomsEstimate !== null && cpor !== null
      ? Math.round(dailyNetRoomRevenue - soldRoomsEstimate * cpor)
      : null;

  const dailyOperatingProfit =
    dailyContributionProfit !== null && dailyFixedCost !== null
      ? Math.round(dailyContributionProfit - dailyFixedCost)
      : null;

  // GOPPAR = Daily Operating Profit / Total Available Rooms
  const hotelGoppar =
    dailyOperatingProfit !== null && totalRooms !== null && totalRooms > 0
      ? Math.round(dailyOperatingProfit / totalRooms)
      : null;

  const blendedGrossMarginPct =
    dailyContributionProfit !== null &&
    dailyNetRoomRevenue !== null &&
    dailyNetRoomRevenue > 0
      ? (dailyContributionProfit / dailyNetRoomRevenue) * 100
      : cpor !== null && blendedNetRatePerSoldRoom > 0
        ? ((blendedNetRatePerSoldRoom - cpor) / blendedNetRatePerSoldRoom) * 100
        : null;

  const blendedOperatingMarginPct =
    dailyOperatingProfit !== null &&
    dailyNetRoomRevenue !== null &&
    dailyNetRoomRevenue > 0
      ? (dailyOperatingProfit / dailyNetRoomRevenue) * 100
      : null;

  // Guardrail 1: Minimum Profitable Floor Rate
  // Floor Rate menjamin bahkan di channel dengan komisi OTA tertinggi,
  // Gross Margin masih memenuhi Target Margin (atau minimal menutup CPOR bila target kosong).
  // Rumus:
  //   Net_Required = CPOR / (1 - targetMarginPct / 100)
  //   Publish_Floor = Net_Required / (1 - worstCommissionPct / 100)
  let minimumFloorRate: number | null = null;
  if (cpor !== null) {
    const safeTarget =
      targetMarginPct !== null && targetMarginPct >= 0 && targetMarginPct < 85
        ? targetMarginPct
        : 0;
    const requiredNet = cpor / (1 - safeTarget / 100);
    const worstCommission = maxOtaCommissionPct ?? 0;
    const rawFloor =
      worstCommission < 90
        ? requiredNet / (1 - worstCommission / 100)
        : requiredNet;
    minimumFloorRate = roundCurrency(rawFloor, roundingMode);
  }

  const isBelowFloorRate =
    minimumFloorRate !== null &&
    recommendedDynamicRateFinal < minimumFloorRate;

  // Guardrail 2: Break-even Occupancy (%)
  // Rumus: BreakEven_Rooms = DailyFixedCost / (BlendedNetRate - CPOR)
  //        BreakEven_Occ%  = (BreakEven_Rooms / TotalAvailableRooms) × 100
  let breakEvenOccupancyPct: number | null = null;
  if (
    dailyFixedCost !== null &&
    cpor !== null &&
    totalRooms !== null &&
    totalRooms > 0
  ) {
    const contributionPerRoom = blendedNetRatePerSoldRoom - cpor;
    if (contributionPerRoom > 0) {
      const breakEvenRooms = dailyFixedCost / contributionPerRoom;
      breakEvenOccupancyPct = (breakEvenRooms / totalRooms) * 100;
    }
  }

  // 4. Matriks Sensitivitas Margin di seluruh 7 Tier BAR
  const tierSensitivity: TierMarginSensitivityRow[] = allBarTiers.map((tier) => {
    const midpointOcc =
      tier.maxOccupancy === 100
        ? 95
        : Math.round((tier.minOccupancy + tier.maxOccupancy) / 2);

    const adjustedBar = roundCurrency(
      Math.max(10_000, tier.rate * (1 + appliedDemandAdjustmentPct / 100)),
      roundingMode
    );

    const directRate = calculateOtaParity({
      publishRate: adjustedBar,
      directDiscountPct,
      roundingMode,
      otaChannels: [],
    }).directRateSelected;

    const directGrossMarginRp = cpor !== null ? Math.round(directRate - cpor) : null;
    const directGrossMarginPct =
      directGrossMarginRp !== null && directRate > 0
        ? (directGrossMarginRp / directRate) * 100
        : null;

    const avgOtaNetTier =
      avgOtaCommissionPct !== null
        ? Math.round(adjustedBar * (1 - avgOtaCommissionPct / 100))
        : null;

    const avgOtaGrossMarginRp =
      avgOtaNetTier !== null && cpor !== null
        ? Math.round(avgOtaNetTier - cpor)
        : null;

    const avgOtaGrossMarginPct =
      avgOtaGrossMarginRp !== null && avgOtaNetTier !== null && avgOtaNetTier > 0
        ? (avgOtaGrossMarginRp / avgOtaNetTier) * 100
        : null;

    const projectedRevPar = Math.round(adjustedBar * (midpointOcc / 100));

    let projectedGoppar: number | null = null;
    if (
      cpor !== null &&
      dailyFixedCost !== null &&
      totalRooms !== null &&
      totalRooms > 0
    ) {
      const tierBlendedNet =
        avgOtaNetTier !== null
          ? directWeight * directRate + otaWeight * avgOtaNetTier
          : directRate;
      const tierSoldRooms = (midpointOcc / 100) * totalRooms;
      const tierOperatingProfit =
        tierSoldRooms * (tierBlendedNet - cpor) - dailyFixedCost;
      projectedGoppar = Math.round(tierOperatingProfit / totalRooms);
    }

    return {
      tierLabel: tier.label,
      solidColor: tier.solidColor,
      midpointOccupancy: midpointOcc,
      barRate: adjustedBar,
      directRate,
      directGrossMarginRp,
      directGrossMarginPct,
      avgOtaGrossMarginRp,
      avgOtaGrossMarginPct,
      projectedRevPar,
      projectedGoppar,
      isCurrentTier: tier.index === activeBarTier.index,
    };
  });

  // 5. Susun insight singkat berbasis data aktual yang diinput user
  const insights: string[] = [];

  if (cpor === null) {
    insights.push(
      'Masukkan CPOR (biaya variabel per kamar terisi) untuk mengaktifkan perhitungan Gross Margin, Minimum Floor Rate, dan proyeksi GOPPAR otomatis.'
    );
  } else {
    if (isBelowFloorRate && minimumFloorRate !== null) {
      insights.push(
        `Peringatan Margin: Dynamic Rate (${formatIDR(recommendedDynamicRateFinal)}) berada di bawah Minimum Floor Rate (${formatIDR(minimumFloorRate)}). Naikkan base rate atau kurangi diskon agar target margin terjaga.`
      );
    } else if (blendedGrossMarginPct !== null) {
      insights.push(
        `Struktur harga sehat: Blended Gross Margin mencapai ${formatPct(blendedGrossMarginPct)} dengan kontribusi per kamar sebesar ${formatIDR(blendedNetRatePerSoldRoom - cpor)} (CPOR ${formatIDR(cpor)}).`
      );
    }
  }

  if (breakEvenOccupancyPct !== null) {
    if (clampedOcc >= breakEvenOccupancyPct) {
      insights.push(
        `Okupansi aktual (${clampedOcc}%) telah melampaui titik impas / Break-even Occupancy (${formatPct(breakEvenOccupancyPct)}), menghasilkan proyeksi GOPPAR positif ${formatIDR(hotelGoppar)}.`
      );
    } else {
      insights.push(
        `Okupansi aktual (${clampedOcc}%) masih di bawah Break-even Occupancy (${formatPct(breakEvenOccupancyPct)}). Fokuskan akuisisi grup MICE/Government atau paket weekday untuk menutup biaya tetap harian.`
      );
    }
  }

  if (ariIndex !== null && compSetAvgRate !== null) {
    const rgiPart =
      rgiIndex !== null
        ? ` dan RGI (RevPAR Index) di angka ${rgiIndex.toFixed(1)}`
        : '';
    insights.push(
      `Posisi pasar: ARI berada di ${ariIndex.toFixed(1)} dibanding rata-rata CompSet ${formatIDR(compSetAvgRate)}${rgiPart} (${marketPositionLabel}).`
    );
  } else {
    insights.push(
      'Tambahkan minimal 1 harga kompetitor (CompSet) untuk menghitung ARI dan RevPAR Index (RGI) secara otomatis.'
    );
  }

  return {
    recommendedDynamicRateRaw,
    recommendedDynamicRateFinal,
    suggestedDemandAdjustmentPct: demandSuggestion.totalPct,
    appliedDemandAdjustmentPct,
    demandAdjustmentBreakdown: demandSuggestion.breakdown,
    compSetAvgRate,
    ariIndex,
    mpiIndex,
    rgiIndex,
    marketPositionLabel,
    hotelAdr,
    hotelRevPar,
    hotelGoppar,
    soldRoomsEstimate,
    dailyGrossRoomRevenue,
    dailyNetRoomRevenue,
    dailyContributionProfit,
    dailyOperatingProfit,
    blendedGrossMarginPct,
    blendedOperatingMarginPct,
    minimumFloorRate,
    breakEvenOccupancyPct,
    isBelowFloorRate,
    channelMargins,
    tierSensitivity,
    insights,
  };
}

/**
 * Menghasilkan konten CSV terstruktur untuk ekspor ringkasan operasional
 * ke Excel / Power BI internal Bidakara Hospitality.
 */
export function generateExecutiveCsv(params: {
  roomTypes: RoomTypeConfig[];
  occupancyPct: number;
  directDiscountPct: number;
  roundingMode: RoundingMode;
  appliedDemandAdjustmentPct: number;
  cpor: number | null;
  otaChannels: OtaChannelInput[];
}): string {
  const headers = [
    'Kode Kamar',
    'Tipe Kamar',
    'Base Rate (0-20%)',
    'Okupansi Aktual (%)',
    'Tier Aktif',
    'BAR Kumulatif',
    'Adjustment Pasar (%)',
    'Publish Rate OTA Final',
    'Direct Web Rate',
    'Selisih OTA vs Direct (Rp)',
    'CPOR (Rp)',
    'Direct Gross Margin (Rp)',
    'Direct Gross Margin (%)',
  ];

  const rows = params.roomTypes.map((room) => {
    const tiers = calculateCumulativeBarTiers(room.baseRate);
    const activeTier = getActiveBarTier(tiers, params.occupancyPct);
    const adjustedRate = roundCurrency(
      Math.max(
        10_000,
        activeTier.rate * (1 + params.appliedDemandAdjustmentPct / 100)
      ),
      params.roundingMode
    );
    const parity = calculateOtaParity({
      publishRate: adjustedRate,
      directDiscountPct: params.directDiscountPct,
      roundingMode: params.roundingMode,
      otaChannels: params.otaChannels,
    });

    const directMarginRp =
      params.cpor !== null
        ? Math.round(parity.directRateSelected - params.cpor)
        : '';
    const directMarginPct =
      params.cpor !== null && parity.directRateSelected > 0
        ? (
            ((parity.directRateSelected - params.cpor) /
              parity.directRateSelected) *
            100
          ).toFixed(1)
        : '';

    return [
      room.code,
      `"${room.name.replace(/"/g, '""')}"`,
      room.baseRate,
      params.occupancyPct,
      `"${activeTier.label}"`,
      activeTier.rate,
      params.appliedDemandAdjustmentPct,
      parity.publishRateFinal,
      parity.directRateSelected,
      parity.gapOtaVsDirectRp,
      params.cpor ?? '',
      directMarginRp,
      directMarginPct,
    ].join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}

/**
 * ============================================================================
 * LOGIKA TOOL 1B: NET RECEIVE, PROMO STACKING (YCS) & REVERSE MARKUP
 * ============================================================================
 * Mengaudit secara transparan alur harga dari Base BAR (++) hingga Final Net
 * Receive & True Room Revenue (++), serta menyediakan Reverse Markup otomatis:
 *
 * 1. Pajak & Service (Aditif sesuai standar operasional hotel Indonesia):
 *    Total_TaxService% = Service_Charge% + PB1%   (default 10% + 11% = 21%)
 *    Public_BAR_Nett   = Base_BAR_(++) × (1 + Total_TaxService% / 100)
 *
 * 2. Diskon Promo Stacking (WAJIB Multiplikatif, bukan penjumlahan langsung):
 *    Effective_Factor    = (1 - d1) × (1 - d2) × (1 - d3)
 *    Effective_Discount% = (1 - Effective_Factor) × 100%
 *    Guest_Display_Nett  = Public_BAR_Nett × Effective_Factor
 *
 * 3. Komisi OTA & Booster (Komisi Booster = Aditif di atas Komisi Dasar):
 *    Komisi_Booster%   = Komisi_Dasar% + Tambahan_Booster%  (batas maksimal 60%)
 *    Commission_IDR    = Guest_Display_Nett × (Komisi_Efektif% / 100)
 *    Final_Net_Receive = Guest_Display_Nett - Commission_IDR
 *
 * 4. Pemisahan Kewajiban Pajak & True Room Revenue (++):
 *    True_Room_Revenue_(++) = Final_Net_Receive / (1 + Total_TaxService% / 100)
 *    Tax_Service_Payable    = Final_Net_Receive - True_Room_Revenue_(++)
 *    Effective_Yield%       = (Final_Net_Receive / Public_BAR_Nett) × 100%
 *
 * 5. Reverse Markup (Hitung Balik):
 *    - Dari Target Net Receive:
 *      Req_Guest_Display = Target_Net / (1 - Komisi_Efektif% / 100)
 *      Req_Public_BAR    = Req_Guest_Display / Effective_Factor
 *      Req_Base_BAR_(++) = Req_Public_BAR / (1 + Total_TaxService% / 100)
 *    - Dari Target Harga Tampil Tamu:
 *      Req_Public_BAR    = Target_Guest_Display / Effective_Factor
 *      Req_Base_BAR_(++) = Req_Public_BAR / (1 + Total_TaxService% / 100)
 */
export const MAX_EFFECTIVE_COMMISSION_PCT = 60;

/**
 * State awal bersih Sub-Mode 2:
 * Komisi dasar, tambahan booster, dan floor rate sengaja dibiarkan null
 * (tidak diasumsikan diam-diam tanpa input user).
 */
export const INITIAL_NET_RECEIVE_INPUT: NetReceiveInput = {
  calcMode: 'forward',
  baseBarPlusPlus: 300_000,
  targetNetReceive: 350_000,
  targetGuestDisplay: 402_600,
  activeScenario: 'stacked',
  serviceChargePct: 10,
  pb1TaxPct: 11,
  promo1Pct: 0,
  promo2Pct: 0,
  promo3Pct: 0,
  baseCommissionPct: null,
  boosterAddonPct: null,
  floorRateNett: null,
  directDiscountPct: DEFAULT_DIRECT_DISCOUNT_PCT,
  roundingMode: '1000',
};

/**
 * Contoh referensi audit Bidakara Hospitality (hanya dimuat saat user klik tombol
 * "Muat Contoh Referensi"):
 * Base BAR ++ Rp457.829 -> Public BAR Nett Rp553.973 -> Guest Display Rp402.600
 * -> Komisi 18% Rp72.468 -> Final Net Receive Rp330.132 -> True Revenue ++ Rp272.836
 * -> Booster +3% (total 21%), Floor Rate Nett Rp350.000.
 */
export const REFERENCE_NET_RECEIVE_EXAMPLE: NetReceiveInput = {
  calcMode: 'forward',
  baseBarPlusPlus: 457_829,
  targetNetReceive: 350_000,
  targetGuestDisplay: 402_600,
  activeScenario: 'stacked',
  serviceChargePct: 10,
  pb1TaxPct: 11,
  promo1Pct: 10,
  promo2Pct: 15,
  promo3Pct: 5,
  baseCommissionPct: 18,
  boosterAddonPct: 3,
  floorRateNett: 350_000,
  directDiscountPct: DEFAULT_DIRECT_DISCOUNT_PCT,
  roundingMode: 'none',
};

export function calculateNetReceiveAndReverseMarkup(
  input: NetReceiveInput,
  rooms: NetReceiveRoomInput[] = []
): NetReceiveResult {
  // Sanitasi persentase pajak, service, dan promo dalam batas aman
  const serviceChargePct = Math.max(
    0,
    Math.min(50, Number.isFinite(input.serviceChargePct) ? input.serviceChargePct : 0)
  );
  const pb1TaxPct = Math.max(
    0,
    Math.min(50, Number.isFinite(input.pb1TaxPct) ? input.pb1TaxPct : 0)
  );
  const totalTaxServicePct = Math.round((serviceChargePct + pb1TaxPct) * 100) / 100;
  const taxMultiplier = 1 + totalTaxServicePct / 100;

  const promo1Pct = Math.max(
    0,
    Math.min(90, Number.isFinite(input.promo1Pct) ? input.promo1Pct : 0)
  );
  const promo2Pct = Math.max(
    0,
    Math.min(90, Number.isFinite(input.promo2Pct) ? input.promo2Pct : 0)
  );
  const promo3Pct = Math.max(
    0,
    Math.min(90, Number.isFinite(input.promo3Pct) ? input.promo3Pct : 0)
  );

  // Rumus promo stacking multiplikatif: (1 - d1) × (1 - d2) × (1 - d3)
  const singleFactor = 1 - promo1Pct / 100;
  const stackedFactor =
    (1 - promo1Pct / 100) * (1 - promo2Pct / 100) * (1 - promo3Pct / 100);
  const effectiveStackingDiscountPct = (1 - stackedFactor) * 100;

  const clampedDirectDiscount = Math.max(
    MIN_DIRECT_DISCOUNT_PCT,
    Math.min(MAX_DIRECT_DISCOUNT_PCT, input.directDiscountPct)
  );

  // Validasi komisi dasar OTA dan tambahan Booster (aditif di atas komisi dasar)
  const hasValidBaseComm =
    input.baseCommissionPct !== null &&
    Number.isFinite(input.baseCommissionPct) &&
    input.baseCommissionPct >= 0 &&
    input.baseCommissionPct <= MAX_EFFECTIVE_COMMISSION_PCT;
  const baseComm = hasValidBaseComm ? (input.baseCommissionPct as number) : null;

  const hasValidBoosterAddon =
    input.boosterAddonPct !== null &&
    Number.isFinite(input.boosterAddonPct) &&
    input.boosterAddonPct >= 0 &&
    input.boosterAddonPct <= MAX_EFFECTIVE_COMMISSION_PCT;
  const boosterAddon = hasValidBoosterAddon ? (input.boosterAddonPct as number) : null;

  let boosterEffectiveCommissionPct: number | null = null;
  let statusMessage: string | null = null;

  if (baseComm !== null && boosterAddon !== null) {
    const combined = Math.round((baseComm + boosterAddon) * 100) / 100;
    if (combined > MAX_EFFECTIVE_COMMISSION_PCT) {
      statusMessage = `Total komisi Booster (${formatPct(combined)}) melebihi batas maksimal ${MAX_EFFECTIVE_COMMISSION_PCT}%. Kurangi komisi dasar atau tambahan booster.`;
      boosterEffectiveCommissionPct = null;
    } else {
      boosterEffectiveCommissionPct = combined;
    }
  }

  const floorRateNett =
    input.floorRateNett !== null &&
    Number.isFinite(input.floorRateNett) &&
    input.floorRateNett > 0
      ? Math.round(input.floorRateNett)
      : null;

  const getScenarioFactor = (scenario: ReverseTargetScenario): number => {
    if (scenario === 'normal') return 1;
    if (scenario === 'single') return singleFactor;
    return stackedFactor;
  };

  const getScenarioCommissionPct = (
    scenario: ReverseTargetScenario
  ): number | null => {
    if (scenario === 'booster-stacked') return boosterEffectiveCommissionPct;
    return baseComm;
  };

  // Tentukan effectiveBaseBarPlusPlus & publicBarNett berdasarkan mode Forward / Reverse
  let isReverseReady = true;
  let effectiveBaseBarPlusPlus = Math.max(
    0,
    Math.round(Number.isFinite(input.baseBarPlusPlus) ? input.baseBarPlusPlus : 0)
  );
  let publicBarNett = roundCurrency(
    effectiveBaseBarPlusPlus * taxMultiplier,
    input.roundingMode
  );

  const activeFactor = getScenarioFactor(input.activeScenario);
  const activeCommPct = getScenarioCommissionPct(input.activeScenario);

  if (input.calcMode === 'reverse-guest') {
    const targetGuest = Number.isFinite(input.targetGuestDisplay)
      ? input.targetGuestDisplay
      : 0;
    if (targetGuest <= 0) {
      isReverseReady = false;
      statusMessage = 'Target Harga Tampil Tamu (Nett) harus lebih besar dari Rp0.';
    } else if (activeFactor <= 0.01) {
      isReverseReady = false;
      statusMessage = 'Kombinasi diskon promo terlalu besar sehingga Reverse Markup tidak dapat dihitung.';
    } else {
      const rawPublicBar = targetGuest / activeFactor;
      publicBarNett = roundCurrency(rawPublicBar, input.roundingMode);
      effectiveBaseBarPlusPlus =
        input.roundingMode === 'none'
          ? Math.round(rawPublicBar / taxMultiplier)
          : Math.round(publicBarNett / taxMultiplier);
    }
  } else if (input.calcMode === 'reverse-net') {
    const targetNet = Number.isFinite(input.targetNetReceive)
      ? input.targetNetReceive
      : 0;
    if (targetNet <= 0) {
      isReverseReady = false;
      statusMessage = 'Target Final Net Receive (Nett) harus lebih besar dari Rp0.';
    } else if (activeCommPct === null) {
      isReverseReady = false;
      if (!statusMessage) {
        statusMessage =
          input.activeScenario === 'booster-stacked'
            ? 'Masukkan Komisi Dasar OTA (%) dan Tambahan Booster (%) untuk menghitung Reverse Markup dari Target Net Receive.'
            : 'Masukkan Komisi Dasar OTA (%) terlebih dahulu untuk menghitung Reverse Markup dari Target Net Receive.';
      }
    } else if (activeFactor <= 0.01) {
      isReverseReady = false;
      statusMessage = 'Kombinasi diskon promo terlalu besar sehingga Reverse Markup tidak dapat dihitung.';
    } else {
      const requiredGuestRaw = targetNet / (1 - activeCommPct / 100);
      const rawPublicBar = requiredGuestRaw / activeFactor;
      publicBarNett = roundCurrency(rawPublicBar, input.roundingMode);
      effectiveBaseBarPlusPlus =
        input.roundingMode === 'none'
          ? Math.round(rawPublicBar / taxMultiplier)
          : Math.round(publicBarNett / taxMultiplier);
    }
  }

  const publicBarTaxServiceRp = Math.max(0, publicBarNett - effectiveBaseBarPlusPlus);

  const evaluateFloor = (
    finalNet: number | null
  ): { diffRp: number | null; status: NetReceiveScenarioRow['floorStatus'] } => {
    if (finalNet === null) return { diffRp: null, status: 'incomplete' };
    if (floorRateNett === null) return { diffRp: null, status: 'no-floor' };
    const diffRp = finalNet - floorRateNett;
    return { diffRp, status: diffRp >= 0 ? 'safe' : 'below-floor' };
  };

  // Hitung Direct Website dengan jaminan TIDAK PERNAH lebih mahal dari Public BAR OTA
  const computeDirectGuestPrice = (pubBar: number): number => {
    if (pubBar <= 0) return 0;
    const raw = pubBar * (1 - clampedDirectDiscount / 100);
    const rounded = roundCurrency(raw, input.roundingMode);
    if (rounded >= pubBar) {
      if (input.roundingMode === '5000') return Math.max(0, pubBar - 5000);
      if (input.roundingMode === '1000') return Math.max(0, pubBar - 1000);
      return Math.max(0, Math.floor(raw));
    }
    return rounded;
  };

  const buildScenarioRow = (config: {
    id: NetReceiveScenarioRow['id'];
    label: string;
    shortLabel: string;
    isDirect: boolean;
    solidColor: string;
    promoSummary: string;
    effectiveDiscountPct: number;
    guestDisplayNett: number;
    commissionPct: number | null;
  }): NetReceiveScenarioRow => {
    if (config.commissionPct === null) {
      return {
        ...config,
        commissionRp: null,
        finalNetReceiveNett: null,
        taxServicePayableRp: null,
        trueRoomRevenuePlusPlus: null,
        effectiveYieldPct: null,
        floorDiffRp: null,
        floorStatus: 'incomplete',
      };
    }

    const commissionRp = config.isDirect
      ? 0
      : Math.round(config.guestDisplayNett * (config.commissionPct / 100));
    const finalNetReceiveNett = config.guestDisplayNett - commissionRp;
    const trueRoomRevenuePlusPlus = Math.round(finalNetReceiveNett / taxMultiplier);
    const taxServicePayableRp = finalNetReceiveNett - trueRoomRevenuePlusPlus;
    const effectiveYieldPct =
      publicBarNett > 0 ? (finalNetReceiveNett / publicBarNett) * 100 : 0;
    const floorEval = evaluateFloor(finalNetReceiveNett);

    return {
      ...config,
      commissionRp,
      finalNetReceiveNett,
      taxServicePayableRp,
      trueRoomRevenuePlusPlus,
      effectiveYieldPct,
      floorDiffRp: floorEval.diffRp,
      floorStatus: floorEval.status,
    };
  };

  const directGuest = computeDirectGuestPrice(publicBarNett);
  const directActualDiscountPct =
    publicBarNett > 0 ? ((publicBarNett - directGuest) / publicBarNett) * 100 : clampedDirectDiscount;

  const scenarios: NetReceiveScenarioRow[] = [
    buildScenarioRow({
      id: 'direct',
      label: `Direct Website (Diskon -${clampedDirectDiscount}%)`,
      shortLabel: 'Direct Web',
      isDirect: true,
      solidColor: '#059669',
      promoSummary: `Diskon Direct ${clampedDirectDiscount}%`,
      effectiveDiscountPct: directActualDiscountPct,
      guestDisplayNett: directGuest,
      commissionPct: 0,
    }),
    buildScenarioRow({
      id: 'normal',
      label: 'OTA BAR Normal (Tanpa Promo)',
      shortLabel: 'OTA Normal',
      isDirect: false,
      solidColor: '#2563EB',
      promoSummary: 'Tanpa Promo (0%)',
      effectiveDiscountPct: 0,
      guestDisplayNett: publicBarNett,
      commissionPct: baseComm,
    }),
    buildScenarioRow({
      id: 'single',
      label: 'OTA Single Promo (Promo 1)',
      shortLabel: 'Single Promo',
      isDirect: false,
      solidColor: '#0284C7',
      promoSummary: promo1Pct > 0 ? `Promo 1 (${formatPct(promo1Pct)})` : 'Promo 1 (0%)',
      effectiveDiscountPct: promo1Pct,
      guestDisplayNett: roundCurrency(publicBarNett * singleFactor, input.roundingMode),
      commissionPct: baseComm,
    }),
    buildScenarioRow({
      id: 'stacked',
      label: 'OTA Stacked Promo (Promo 1 × 2 × 3)',
      shortLabel: 'Stacked Promo',
      isDirect: false,
      solidColor: '#EA580C',
      promoSummary: `Multiplikatif (${formatPct(effectiveStackingDiscountPct)})`,
      effectiveDiscountPct: effectiveStackingDiscountPct,
      guestDisplayNett: roundCurrency(publicBarNett * stackedFactor, input.roundingMode),
      commissionPct: baseComm,
    }),
    buildScenarioRow({
      id: 'booster-stacked',
      label: 'OTA Booster + Stacked Promo',
      shortLabel: 'Booster + Stack',
      isDirect: false,
      solidColor: '#B91C1C',
      promoSummary:
        boosterAddon !== null
          ? `Stacked + Booster (+${formatPct(boosterAddon)})`
          : 'Stacked + Booster (Input %)',
      effectiveDiscountPct: effectiveStackingDiscountPct,
      guestDisplayNett: roundCurrency(publicBarNett * stackedFactor, input.roundingMode),
      commissionPct: boosterEffectiveCommissionPct,
    }),
  ];

  const highlightedScenario =
    scenarios.find((s) => s.id === input.activeScenario) ?? scenarios[3];

  // Kalkulator Multi-Tipe Kamar (berdasarkan skenario aktif yang dipilih)
  const roomRows: NetReceiveRoomRow[] = rooms.map((room) => {
    const safeBase = Math.max(0, Math.round(room.baseBarPlusPlus));
    const roomPublicBar = roundCurrency(safeBase * taxMultiplier, input.roundingMode);
    const roomGuestDisplay = roundCurrency(
      roomPublicBar * activeFactor,
      input.roundingMode
    );

    if (activeCommPct === null) {
      return {
        id: room.id,
        code: room.code,
        name: room.name,
        baseBarPlusPlus: safeBase,
        publicBarNett: roomPublicBar,
        guestDisplayNett: roomGuestDisplay,
        commissionRp: null,
        finalNetReceiveNett: null,
        trueRoomRevenuePlusPlus: null,
        effectiveYieldPct: null,
        floorStatus: 'incomplete',
      };
    }

    const roomCommRp = Math.round(roomGuestDisplay * (activeCommPct / 100));
    const roomFinalNet = roomGuestDisplay - roomCommRp;
    const roomTrueRev = Math.round(roomFinalNet / taxMultiplier);
    const roomYieldPct =
      roomPublicBar > 0 ? (roomFinalNet / roomPublicBar) * 100 : 0;
    const roomFloor = evaluateFloor(roomFinalNet);

    return {
      id: room.id,
      code: room.code,
      name: room.name,
      baseBarPlusPlus: safeBase,
      publicBarNett: roomPublicBar,
      guestDisplayNett: roomGuestDisplay,
      commissionRp: roomCommRp,
      finalNetReceiveNett: roomFinalNet,
      trueRoomRevenuePlusPlus: roomTrueRev,
      effectiveYieldPct: roomYieldPct,
      floorStatus: roomFloor.status,
    };
  });

  // Baris Rata-Rata Portfolio seluruh tipe kamar
  let portfolioAverage: NetReceiveRoomRow | null = null;
  if (roomRows.length > 0) {
    const count = roomRows.length;
    const avgBase = Math.round(
      roomRows.reduce((s, r) => s + r.baseBarPlusPlus, 0) / count
    );
    const avgPublic = Math.round(
      roomRows.reduce((s, r) => s + r.publicBarNett, 0) / count
    );
    const avgGuest = Math.round(
      roomRows.reduce((s, r) => s + r.guestDisplayNett, 0) / count
    );
    const allHaveNet = roomRows.every((r) => r.finalNetReceiveNett !== null);

    if (allHaveNet) {
      const avgComm = Math.round(
        roomRows.reduce((s, r) => s + (r.commissionRp ?? 0), 0) / count
      );
      const avgNet = Math.round(
        roomRows.reduce((s, r) => s + (r.finalNetReceiveNett ?? 0), 0) / count
      );
      const avgTrueRev = Math.round(
        roomRows.reduce((s, r) => s + (r.trueRoomRevenuePlusPlus ?? 0), 0) / count
      );
      const avgYield = avgPublic > 0 ? (avgNet / avgPublic) * 100 : 0;
      const avgFloor = evaluateFloor(avgNet);

      portfolioAverage = {
        id: 'portfolio-avg',
        code: 'AVG',
        name: 'Rata-Rata Portfolio',
        baseBarPlusPlus: avgBase,
        publicBarNett: avgPublic,
        guestDisplayNett: avgGuest,
        commissionRp: avgComm,
        finalNetReceiveNett: avgNet,
        trueRoomRevenuePlusPlus: avgTrueRev,
        effectiveYieldPct: avgYield,
        floorStatus: avgFloor.status,
      };
    } else {
      portfolioAverage = {
        id: 'portfolio-avg',
        code: 'AVG',
        name: 'Rata-Rata Portfolio',
        baseBarPlusPlus: avgBase,
        publicBarNett: avgPublic,
        guestDisplayNett: avgGuest,
        commissionRp: null,
        finalNetReceiveNett: null,
        trueRoomRevenuePlusPlus: null,
        effectiveYieldPct: null,
        floorStatus: 'incomplete',
      };
    }
  }

  // Susun jejak audit rumus terbuka untuk verifikasi manual tim E-Commerce & Finance
  const auditSteps: Array<{ step: string; formula: string; result: string }> = [
    {
      step: '1. Pajak & Service (Aditif)',
      formula: `SC ${formatPct(serviceChargePct)} + PB1 ${formatPct(pb1TaxPct)} = ${formatPct(totalTaxServicePct)} (× ${taxMultiplier.toFixed(2).replace('.', ',')})`,
      result: `${formatIDR(effectiveBaseBarPlusPlus)} → ${formatIDR(publicBarNett)}`,
    },
    {
      step: '2. Promo Stacking Multiplikatif',
      formula: `(1 - ${promo1Pct}%) × (1 - ${promo2Pct}%) × (1 - ${promo3Pct}%) = ${stackedFactor.toFixed(5).replace('.', ',')} (Diskon ${formatPct(effectiveStackingDiscountPct)})`,
      result: formatIDR(highlightedScenario.guestDisplayNett),
    },
    {
      step: `3. Potongan Komisi (${highlightedScenario.shortLabel})`,
      formula:
        highlightedScenario.commissionPct !== null
          ? `${formatIDR(highlightedScenario.guestDisplayNett)} × ${formatPct(highlightedScenario.commissionPct)}`
          : 'Menunggu input persentase komisi OTA',
      result:
        highlightedScenario.commissionRp !== null
          ? `-${formatIDR(highlightedScenario.commissionRp)}`
          : '—',
    },
    {
      step: '4. Final Net Receive & True Revenue (++)',
      formula:
        highlightedScenario.finalNetReceiveNett !== null
          ? `${formatIDR(highlightedScenario.finalNetReceiveNett)} ÷ ${taxMultiplier.toFixed(2).replace('.', ',')} (Kewajiban Pajak: ${formatIDR(highlightedScenario.taxServicePayableRp)})`
          : 'Menunggu input persentase komisi OTA',
      result:
        highlightedScenario.trueRoomRevenuePlusPlus !== null
          ? formatIDR(highlightedScenario.trueRoomRevenuePlusPlus)
          : '—',
    },
  ];

  if (input.calcMode === 'reverse-guest') {
    auditSteps.unshift({
      step: '0. Reverse Markup (Target Harga Tamu)',
      formula: `${formatIDR(input.targetGuestDisplay)} ÷ ${activeFactor.toFixed(5).replace('.', ',')} ÷ ${taxMultiplier.toFixed(2).replace('.', ',')}`,
      result: `Base BAR ++ ${formatIDR(effectiveBaseBarPlusPlus)}`,
    });
  } else if (input.calcMode === 'reverse-net') {
    auditSteps.unshift({
      step: '0. Reverse Markup (Target Net Receive)',
      formula:
        activeCommPct !== null
          ? `${formatIDR(input.targetNetReceive)} ÷ (1 - ${formatPct(activeCommPct)}) ÷ ${activeFactor.toFixed(5).replace('.', ',')} ÷ ${taxMultiplier.toFixed(2).replace('.', ',')}`
          : 'Menunggu input komisi OTA',
      result:
        isReverseReady
          ? `Base BAR ++ ${formatIDR(effectiveBaseBarPlusPlus)}`
          : '—',
    });
  }

  return {
    calcMode: input.calcMode,
    activeScenario: input.activeScenario,
    isReverseReady,
    statusMessage,
    totalTaxServicePct,
    taxMultiplier,
    stackedFactor,
    effectiveStackingDiscountPct,
    effectiveBaseBarPlusPlus,
    publicBarTaxServiceRp,
    publicBarNett,
    boosterEffectiveCommissionPct,
    highlightedScenario,
    scenarios,
    roomRows,
    portfolioAverage,
    auditSteps,
  };
}

