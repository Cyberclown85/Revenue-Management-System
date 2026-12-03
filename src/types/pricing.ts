export type ModuleTab = 'bar' | 'ota' | 'profit' | 'summary' | 'cloud';

export type RoundingMode = 'none' | '1000' | '5000';

export type SeasonType = 'low' | 'shoulder' | 'high' | 'peak';

export type DayType = 'weekday' | 'weekend';

export type MarketSegment = 'mice' | 'government' | 'corporate' | 'leisure';

export type LocalEventLevel = 'none' | 'moderate' | 'major';

export type BookingPace = 'slow' | 'normal' | 'surging';

export interface RoomTypeConfig {
  id: string;
  name: string;
  code: string;
  /** Base rate untuk tier okupansi 0-20% (dalam IDR) */
  baseRate: number;
  /** Catatan periode/segmen, misal "Default Contoh" atau "High Season MICE" */
  note: string;
  /** Jumlah inventaris kamar untuk tipe ini (opsional, null jika belum diisi) */
  roomCount: number | null;
}

export interface BarTierDefinition {
  index: number;
  label: string;
  minOccupancy: number;
  maxOccupancy: number;
  /** Persentase kenaikan KUMULATIF terhadap rate tier sebelumnya (misal 20 untuk +20%) */
  incrementPct: number;
  /** Warna solid flat untuk visualisasi chart (tanpa gradient) */
  solidColor: string;
  /** Label singkat untuk axis chart */
  shortLabel: string;
}

export interface ComputedBarTier extends BarTierDefinition {
  /** Rate final tier ini (dihitung kumulatif dari tier sebelumnya) */
  rate: number;
  /** Rate dari tier sebelumnya (null untuk tier base) */
  previousRate: number | null;
  /** Kenaikan dalam Rupiah dibanding Base Rate (tier 0) */
  diffFromBaseRp: number;
  /** Kenaikan dalam persen dibanding Base Rate (tier 0) */
  diffFromBasePct: number;
  /** Kenaikan dalam Rupiah dibanding tier tepat sebelumnya */
  diffFromPrevRp: number;
  /** Kenaikan dalam persen dibanding tier tepat sebelumnya */
  diffFromPrevPct: number;
  /** Rumus audit terbuka agar user dapat memverifikasi manual */
  auditFormula: string;
}

export interface OtaChannelInput {
  id: string;
  name: string;
  /** Persentase komisi OTA (0-60). WAJIB null jika belum diisi user — tidak boleh diasumsikan! */
  commissionPct: number | null;
}

export interface ComputedChannelRow {
  id: string;
  name: string;
  isDirect: boolean;
  displayedRate: number;
  commissionPct: number | null;
  commissionRp: number | null;
  netRevenue: number | null;
  /** Selisih Net Revenue dibanding Direct Website (Rp) */
  netDiffVsDirectRp: number | null;
  isHighestNet: boolean;
}

export interface OtaParityResult {
  publishRateRaw: number;
  publishRateFinal: number;
  directDiscountPct: number;
  directRateMin5: number;
  directRateDefault7: number;
  directRateSelected: number;
  directRateMax10: number;
  gapOtaVsDirectRp: number;
  gapOtaVsDirectPct: number;
  rows: ComputedChannelRow[];
  bestNetChannelName: string | null;
  yieldInsight: string;
}

export interface CompetitorInput {
  id: string;
  name: string;
  /** Rate publik kompetitor (IDR), null bila belum diinput */
  rate: number | null;
}

export interface CostAndMarketInput {
  /** Cost Per Occupied Room (biaya variabel per kamar terisi, IDR). Null bila belum diisi. */
  cpor: number | null;
  /** Biaya tetap operasional harian (IDR, opsional untuk GOPPAR). */
  dailyFixedCost: number | null;
  /** Total inventaris kamar tersedia (Available Rooms). */
  totalAvailableRooms: number | null;
  /** Target net profit margin (%) untuk menghitung Floor Rate. */
  targetMarginPct: number | null;
  /** Daftar harga kompetitor (CompSet). */
  competitors: CompetitorInput[];
  /** Estimasi okupansi rata-rata pasar / CompSet (%) opsional untuk MPI & RGI. */
  marketOccupancyPct: number | null;
  /** Driver tren permintaan terkini */
  season: SeasonType;
  dayType: DayType;
  segment: MarketSegment;
  localEvent: LocalEventLevel;
  bookingPace: BookingPace;
  /** Penyesuaian dinamis berbasis tren pasar/permintaan (% manual atau dari preset driver) */
  marketDemandAdjustmentPct: number;
  /** Persentase bauran direct booking (%) untuk estimasi blended net ADR */
  directSharePct: number;
}

export interface ChannelMarginRow {
  channelId: string;
  channelName: string;
  isDirect: boolean;
  displayedRate: number;
  commissionPct: number | null;
  netRevenue: number | null;
  cpor: number | null;
  /** Gross Contribution Margin = Net Revenue - CPOR */
  grossMarginRp: number | null;
  grossMarginPct: number | null;
  /** Alokasi biaya tetap per kamar terjual (jika fixed cost & occupancy tersedia) */
  allocatedFixedCostPerSoldRoom: number | null;
  /** Operating Profit per kamar terjual = Gross Margin - Allocated Fixed Cost */
  operatingProfitPerRoom: number | null;
  operatingMarginPct: number | null;
  marginStatus: 'optimal' | 'below-target' | 'loss' | 'incomplete';
}

export interface TierMarginSensitivityRow {
  tierLabel: string;
  solidColor: string;
  midpointOccupancy: number;
  barRate: number;
  directRate: number;
  directGrossMarginRp: number | null;
  directGrossMarginPct: number | null;
  avgOtaGrossMarginRp: number | null;
  avgOtaGrossMarginPct: number | null;
  projectedRevPar: number;
  projectedGoppar: number | null;
  isCurrentTier: boolean;
}

export interface ProfitMarketResult {
  recommendedDynamicRateRaw: number;
  recommendedDynamicRateFinal: number;
  suggestedDemandAdjustmentPct: number;
  appliedDemandAdjustmentPct: number;
  demandAdjustmentBreakdown: Array<{ label: string; pct: number }>;
  /** Rata-rata rate CompSet (null jika tidak ada kompetitor valid) */
  compSetAvgRate: number | null;
  /** Average Rate Index = (Hotel Rate / CompSet Avg Rate) * 100 */
  ariIndex: number | null;
  /** Market Penetration Index = (Hotel Occ / Market Occ) * 100 */
  mpiIndex: number | null;
  /** Revenue Generation Index (RevPAR Index) = (Hotel RevPAR / Market RevPAR) * 100 */
  rgiIndex: number | null;
  marketPositionLabel: string;
  /** Metrik standar industri hospitality */
  hotelAdr: number;
  hotelRevPar: number;
  hotelGoppar: number | null;
  soldRoomsEstimate: number | null;
  dailyGrossRoomRevenue: number | null;
  dailyNetRoomRevenue: number | null;
  dailyContributionProfit: number | null;
  dailyOperatingProfit: number | null;
  blendedGrossMarginPct: number | null;
  blendedOperatingMarginPct: number | null;
  /** Guardrail pricing */
  minimumFloorRate: number | null;
  breakEvenOccupancyPct: number | null;
  isBelowFloorRate: boolean;
  /** Breakdown margin per channel */
  channelMargins: ChannelMarginRow[];
  /** Sensitivitas margin di seluruh 7 tier BAR */
  tierSensitivity: TierMarginSensitivityRow[];
  /** Insight operasional singkat dalam Bahasa Indonesia */
  insights: string[];
}

export interface NumericValidationResult {
  valid: boolean;
  value: number | null;
  error: string | null;
}

export type OtaSubMode = 'parity' | 'net-receive';

export type NetReceiveCalcMode = 'forward' | 'reverse-net' | 'reverse-guest';

export type ReverseTargetScenario =
  | 'normal'
  | 'single'
  | 'stacked'
  | 'booster-stacked';

export type NetReceiveScenarioId = 'direct' | ReverseTargetScenario;

export interface NetReceiveRoomInput {
  id: string;
  code: string;
  name: string;
  /** Base BAR (++) sebelum Pajak & Service untuk tipe kamar ini */
  baseBarPlusPlus: number;
}

export interface NetReceiveInput {
  calcMode: NetReceiveCalcMode;
  /** Digunakan pada mode 'forward' (IDR, sebelum Service Charge & PB1) */
  baseBarPlusPlus: number;
  /** Digunakan pada mode 'reverse-net' (Target kas bersih hotel dalam IDR Nett) */
  targetNetReceive: number;
  /** Digunakan pada mode 'reverse-guest' (Target harga jual tampil ke tamu dalam IDR Nett) */
  targetGuestDisplay: number;
  /** Skenario OTA yang menjadi fokus KPI utama & acuan hitung balik Reverse Markup */
  activeScenario: ReverseTargetScenario;
  /** Service Charge (%) — default operasional Indonesia 10% */
  serviceChargePct: number;
  /** Pajak Daerah / PB1 (%) — default operasional Indonesia 11% */
  pb1TaxPct: number;
  /** Promo 1 (Early Bird / Basic Campaign %) */
  promo1Pct: number;
  /** Promo 2 (Mobile / VIP Member %) */
  promo2Pct: number;
  /** Promo 3 (Flash Sale / Special Event %) */
  promo3Pct: number;
  /** Komisi Dasar OTA (%). Null bila belum diinput user (tidak diasumsikan). */
  baseCommissionPct: number | null;
  /** Tambahan Komisi Program Booster / Visibilitas (+% di atas komisi dasar). Null bila belum diinput. */
  boosterAddonPct: number | null;
  /** Batas Minimum Floor Rate Hotel (Nett IDR) untuk guardrail profitabilitas. Null bila kosong. */
  floorRateNett: number | null;
  /** Diskon Direct Website (5% - 10%, default 7%) */
  directDiscountPct: number;
  /** Preferensi pembulatan harga */
  roundingMode: RoundingMode;
}

export interface NetReceiveScenarioRow {
  id: NetReceiveScenarioId;
  label: string;
  shortLabel: string;
  isDirect: boolean;
  /** Warna solid flat untuk visualisasi chart (tanpa gradient) */
  solidColor: string;
  /** Keterangan promo yang aktif di skenario ini */
  promoSummary: string;
  /** Total diskon efektif dari Public BAR (Nett) dalam persen */
  effectiveDiscountPct: number;
  /** Harga Jual Tampil ke Tamu (Nett IDR) */
  guestDisplayNett: number;
  /** Persentase komisi efektif (null jika komisi OTA belum diinput) */
  commissionPct: number | null;
  /** Nominal potongan komisi OTA dalam IDR (null jika komisi belum diinput) */
  commissionRp: number | null;
  /** Final Net Receive yang diterima hotel (Nett IDR, sebelum setor pajak/service) */
  finalNetReceiveNett: number | null;
  /** Kewajiban setor Pajak & Service ke negara/karyawan (IDR) */
  taxServicePayableRp: number | null;
  /** True Room Revenue (++) murni kamar setelah mengeluarkan Pajak & Service */
  trueRoomRevenuePlusPlus: number | null;
  /** Persentase Yield Efektif dibanding Public BAR (Nett) */
  effectiveYieldPct: number | null;
  /** Selisih Final Net Receive terhadap Floor Rate Nett (positif = surplus, negatif = defisit) */
  floorDiffRp: number | null;
  /** Status kepatuhan terhadap Floor Rate */
  floorStatus: 'safe' | 'below-floor' | 'no-floor' | 'incomplete';
}

export interface NetReceiveRoomRow {
  id: string;
  code: string;
  name: string;
  baseBarPlusPlus: number;
  publicBarNett: number;
  guestDisplayNett: number;
  commissionRp: number | null;
  finalNetReceiveNett: number | null;
  trueRoomRevenuePlusPlus: number | null;
  effectiveYieldPct: number | null;
  floorStatus: 'safe' | 'below-floor' | 'no-floor' | 'incomplete';
}

export interface NetReceiveResult {
  calcMode: NetReceiveCalcMode;
  activeScenario: ReverseTargetScenario;
  /** True apabila skenario/mode saat ini valid untuk dihitung penuh */
  isReverseReady: boolean;
  /** Pesan informasi/validasi apabila reverse membutuhkan input komisi atau batas tak valid */
  statusMessage: string | null;
  /** Total persentase Pajak & Service secara aditif (SC% + PB1%) */
  totalTaxServicePct: number;
  /** Pengali Pajak & Service (1 + totalTaxServicePct / 100) */
  taxMultiplier: number;
  /** Faktor sisa harga setelah promo stacking multiplikatif (1-d1)(1-d2)(1-d3) */
  stackedFactor: number;
  /** Total diskon efektif promo stacking multiplikatif dalam % */
  effectiveStackingDiscountPct: number;
  /** Base BAR (++) efektif (hasil input langsung pada Forward, atau hasil hitung balik pada Reverse) */
  effectiveBaseBarPlusPlus: number;
  /** Nominal Pajak & Service pada Public BAR */
  publicBarTaxServiceRp: number;
  /** Public BAR (Nett) = Base BAR (++) × (1 + (SC% + PB1%)/100) */
  publicBarNett: number;
  /** Total Komisi Booster Efektif = Komisi Dasar + Tambahan Booster (null jika salah satu kosong) */
  boosterEffectiveCommissionPct: number | null;
  /** Baris skenario aktif yang dipakai sebagai KPI utama */
  highlightedScenario: NetReceiveScenarioRow;
  /** 5 skenario perbandingan lengkap (Direct Web, Normal, Single, Stacked, Booster+Stacked) */
  scenarios: NetReceiveScenarioRow[];
  /** Perhitungan otomatis seluruh tipe kamar + Rata-Rata Portfolio */
  roomRows: NetReceiveRoomRow[];
  portfolioAverage: NetReceiveRoomRow | null;
  /** Jejak rumus audit terbuka untuk verifikasi manual tim finance/revenue */
  auditSteps: Array<{ step: string; formula: string; result: string }>;
}

