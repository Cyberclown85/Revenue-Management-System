import React, { useEffect, useState } from 'react';
import type {
  BookingPace,
  CostAndMarketInput,
  DayType,
  LocalEventLevel,
  MarketSegment,
  ProfitMarketResult,
  SeasonType,
} from '../types/pricing';
import {
  formatIDR,
  formatPct,
  validateNumberInput,
} from '../utils/pricingEngine';

interface ProfitMarketModuleProps {
  activeRoomLabel: string;
  activeBarRate: number;
  occupancyPct: number;
  marketInput: CostAndMarketInput;
  onChangeMarketInput: (updater: (prev: CostAndMarketInput) => CostAndMarketInput) => void;
  result: ProfitMarketResult;
  onLoadSimulationExample: () => void;
  onResetMarketInputs: () => void;
  onApplyRecommendedRateToOta: () => void;
}

export const ProfitMarketModule: React.FC<ProfitMarketModuleProps> = ({
  activeRoomLabel,
  activeBarRate,
  occupancyPct,
  marketInput,
  onChangeMarketInput,
  result,
  onLoadSimulationExample,
  onResetMarketInputs,
  onApplyRecommendedRateToOta,
}) => {
  const [cporRaw, setCporRaw] = useState(marketInput.cpor === null ? '' : String(marketInput.cpor));
  const [fixedRaw, setFixedRaw] = useState(
    marketInput.dailyFixedCost === null ? '' : String(marketInput.dailyFixedCost)
  );
  const [roomsRaw, setRoomsRaw] = useState(
    marketInput.totalAvailableRooms === null ? '' : String(marketInput.totalAvailableRooms)
  );
  const [targetMarginRaw, setTargetMarginRaw] = useState(
    marketInput.targetMarginPct === null ? '' : String(marketInput.targetMarginPct)
  );
  const [marketOccRaw, setMarketOccRaw] = useState(
    marketInput.marketOccupancyPct === null ? '' : String(marketInput.marketOccupancyPct)
  );
  const [compRawMap, setCompRawMap] = useState<Record<string, string>>(() => {
    const m: Record<string, string> = {};
    for (const c of marketInput.competitors) {
      m[c.id] = c.rate === null ? '' : String(c.rate);
    }
    return m;
  });

  const [errors, setErrors] = useState<Record<string, string | null>>({});

  // Sinkronkan input teks bila user menekan "Muat Simulasi Contoh" atau "Reset"
  useEffect(() => {
    setCporRaw(marketInput.cpor === null ? '' : String(marketInput.cpor));
    setFixedRaw(marketInput.dailyFixedCost === null ? '' : String(marketInput.dailyFixedCost));
    setRoomsRaw(
      marketInput.totalAvailableRooms === null ? '' : String(marketInput.totalAvailableRooms)
    );
    setTargetMarginRaw(
      marketInput.targetMarginPct === null ? '' : String(marketInput.targetMarginPct)
    );
    setMarketOccRaw(
      marketInput.marketOccupancyPct === null ? '' : String(marketInput.marketOccupancyPct)
    );
    const nextCompMap: Record<string, string> = {};
    for (const c of marketInput.competitors) {
      nextCompMap[c.id] = c.rate === null ? '' : String(c.rate);
    }
    setCompRawMap(nextCompMap);
    setErrors({});
  }, [
    marketInput.cpor,
    marketInput.dailyFixedCost,
    marketInput.totalAvailableRooms,
    marketInput.targetMarginPct,
    marketInput.marketOccupancyPct,
    marketInput.competitors,
  ]);

  const handleNumericField = (
    fieldKey: keyof Pick<
      CostAndMarketInput,
      'cpor' | 'dailyFixedCost' | 'totalAvailableRooms' | 'targetMarginPct' | 'marketOccupancyPct'
    >,
    raw: string,
    setter: (v: string) => void,
    rules: { label: string; min: number; max: number; integerOnly?: boolean }
  ) => {
    setter(raw);
    const check = validateNumberInput(raw, { ...rules, allowEmpty: true });
    if (!check.valid) {
      setErrors((prev) => ({ ...prev, [fieldKey]: check.error }));
      return;
    }
    setErrors((prev) => ({ ...prev, [fieldKey]: null }));
    onChangeMarketInput((prev) => ({ ...prev, [fieldKey]: check.value }));
  };

  const handleCompetitorRateChange = (compId: string, compName: string, raw: string) => {
    setCompRawMap((prev) => ({ ...prev, [compId]: raw }));
    const check = validateNumberInput(raw, {
      label: `Rate ${compName}`,
      min: 50_000,
      max: 50_000_000,
      allowEmpty: true,
    });
    if (!check.valid) {
      setErrors((prev) => ({ ...prev, [compId]: check.error }));
      return;
    }
    setErrors((prev) => ({ ...prev, [compId]: null }));
    onChangeMarketInput((prev) => ({
      ...prev,
      competitors: prev.competitors.map((c) =>
        c.id === compId ? { ...c, rate: check.value } : c
      ),
    }));
  };

  const handleApplySuggestedAdjustment = () => {
    onChangeMarketInput((prev) => ({
      ...prev,
      marketDemandAdjustmentPct: result.suggestedDemandAdjustmentPct,
    }));
  };

  return (
    <div className="space-y-6">
      {/* Header Bagian */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Profitability & Demand Intelligence</span>
            <span aria-hidden="true">·</span>
            <span>CPOR & GOPPAR</span>
            <span aria-hidden="true">·</span>
            <span>CompSet Benchmarking (ARI / MPI / RGI)</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Analisis Margin Profit, Data Pasar & Tren Permintaan
          </h1>
          <p className="text-sm text-slate-600 max-w-3xl">
            Hitung margin kontribusi, operating profit, RevPAR, GOPPAR, Floor Rate, dan posisi pasar terhadap kompetitor secara otomatis. Tidak ada data finansial yang diasumsikan sebelum Anda mengisinya.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onLoadSimulationExample}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            🧪 Muat Simulasi Contoh
          </button>
          <button
            type="button"
            onClick={onResetMarketInputs}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            🔄 Reset Input
          </button>
          <button
            type="button"
            onClick={onApplyRecommendedRateToOta}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            ⚖️ Terapkan Rate ke OTA Parity
          </button>
        </div>
      </section>

      {/* Strip KPI Standar Industri Hospitality */}
      <section
        aria-label="Metrik Standar Industri Hospitality"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
      >
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">Dynamic ADR Rekomendasi</p>
          <p
            data-testid="recommended-dynamic-rate"
            className="mt-1.5 text-xl font-bold font-mono-num text-slate-900"
          >
            {formatIDR(result.recommendedDynamicRateFinal)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 font-mono-num">
            BAR {formatIDR(activeBarRate)} ({formatPct(result.appliedDemandAdjustmentPct, true)})
          </p>
        </div>

        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">RevPAR Proyeksi</p>
          <p className="mt-1.5 text-xl font-bold font-mono-num text-slate-900">
            {formatIDR(result.hotelRevPar)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Pada okupansi <span className="font-mono-num font-semibold">{occupancyPct}%</span>
          </p>
        </div>

        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">GOPPAR Proyeksi</p>
          <p
            data-testid="kpi-goppar"
            className={`mt-1.5 text-xl font-bold font-mono-num ${
              result.hotelGoppar === null
                ? 'text-slate-400'
                : result.hotelGoppar >= 0
                  ? 'text-emerald-700'
                  : 'text-red-700'
            }`}
          >
            {result.hotelGoppar === null ? 'Input Biaya' : formatIDR(result.hotelGoppar)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {result.hotelGoppar === null
              ? 'Butuh CPOR, Fixed Cost & Rooms'
              : 'Operating profit / avail. room'}
          </p>
        </div>

        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">Blended Gross Margin</p>
          <p
            data-testid="kpi-gross-margin"
            className={`mt-1.5 text-xl font-bold font-mono-num ${
              result.blendedGrossMarginPct === null
                ? 'text-slate-400'
                : result.blendedGrossMarginPct >= 40
                  ? 'text-emerald-700'
                  : result.blendedGrossMarginPct > 0
                    ? 'text-amber-700'
                    : 'text-red-700'
            }`}
          >
            {result.blendedGrossMarginPct === null
              ? 'Input CPOR'
              : formatPct(result.blendedGrossMarginPct)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Direct share {marketInput.directSharePct}% · OTA {100 - marketInput.directSharePct}%
          </p>
        </div>

        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">RevPAR Index (RGI / ARI)</p>
          <p className="mt-1.5 text-xl font-bold font-mono-num text-slate-900">
            {result.rgiIndex !== null
              ? result.rgiIndex.toFixed(1)
              : result.ariIndex !== null
                ? `ARI ${result.ariIndex.toFixed(1)}`
                : 'Input CompSet'}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 truncate" title={result.marketPositionLabel}>
            {result.compSetAvgRate !== null
              ? `CompSet: ${formatIDR(result.compSetAvgRate)}`
              : 'Belum ada data kompetitor'}
          </p>
        </div>

        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">Minimum Floor Rate</p>
          <p
            className={`mt-1.5 text-xl font-bold font-mono-num ${
              result.minimumFloorRate === null
                ? 'text-slate-400'
                : result.isBelowFloorRate
                  ? 'text-red-700'
                  : 'text-slate-900'
            }`}
          >
            {result.minimumFloorRate === null ? 'Input CPOR' : formatIDR(result.minimumFloorRate)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {result.breakEvenOccupancyPct !== null
              ? `Break-even Occ: ${formatPct(result.breakEvenOccupancyPct)}`
              : 'Guardrail batas bawah profit'}
          </p>
        </div>
      </section>

      {/* Peringatan Guardrail Bila Rate di Bawah Floor Rate */}
      {result.isBelowFloorRate && result.minimumFloorRate !== null && (
        <div
          role="alert"
          className="p-4 bg-red-50 border border-red-300 rounded-lg text-sm text-red-900 flex flex-wrap items-center justify-between gap-3"
        >
          <span>
            ⚠️ <strong>Peringatan Guardrail Margin:</strong> Dynamic Rate saat ini (
            <strong className="font-mono-num">{formatIDR(result.recommendedDynamicRateFinal)}</strong>) berada di bawah Minimum Floor Rate (
            <strong className="font-mono-num">{formatIDR(result.minimumFloorRate)}</strong>) untuk menutup CPOR, komisi OTA tertinggi, dan target margin.
          </span>
        </div>
      )}

      {/* 3 Kolom Input Terstruktur: Struktur Biaya | Data Pasar CompSet | Tren Permintaan */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Kolom 1: Struktur Biaya & Inventaris */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              1. Struktur Biaya & Inventaris ({activeRoomLabel})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Masukkan biaya operasional aktual hotel untuk kalkulasi profitabilitas.
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <label htmlFor="input-cpor" className="block text-xs font-medium text-slate-700 mb-1">
                CPOR — Biaya Variabel per Kamar Terisi (Rp)
              </label>
              <input
                id="input-cpor"
                type="text"
                inputMode="numeric"
                value={cporRaw}
                onChange={(e) =>
                  handleNumericField('cpor', e.target.value, setCporRaw, {
                    label: 'CPOR',
                    min: 0,
                    max: 20_000_000,
                  })
                }
                placeholder="misal: 145000 (housekeeping, amenities, breakfast)"
                className="w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              />
              {errors.cpor && (
                <p role="alert" className="text-xs text-red-700 mt-1">
                  ⚠️ {errors.cpor}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="input-fixed-cost" className="block text-xs font-medium text-slate-700 mb-1">
                Biaya Tetap Harian / Daily Fixed Cost (Rp, Opsional)
              </label>
              <input
                id="input-fixed-cost"
                type="text"
                inputMode="numeric"
                value={fixedRaw}
                onChange={(e) =>
                  handleNumericField('dailyFixedCost', e.target.value, setFixedRaw, {
                    label: 'Biaya Tetap Harian',
                    min: 0,
                    max: 1_000_000_000,
                  })
                }
                placeholder="misal: 15000000 (untuk GOPPAR & Break-even)"
                className="w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              />
              {errors.dailyFixedCost && (
                <p role="alert" className="text-xs text-red-700 mt-1">
                  ⚠️ {errors.dailyFixedCost}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="input-total-rooms" className="block text-xs font-medium text-slate-700 mb-1">
                  Total Kamar Tersedia
                </label>
                <input
                  id="input-total-rooms"
                  type="text"
                  inputMode="numeric"
                  value={roomsRaw}
                  onChange={(e) =>
                    handleNumericField('totalAvailableRooms', e.target.value, setRoomsRaw, {
                      label: 'Total Kamar Tersedia',
                      min: 1,
                      max: 5000,
                      integerOnly: true,
                    })
                  }
                  placeholder="misal: 120"
                  className="w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
                {errors.totalAvailableRooms && (
                  <p role="alert" className="text-xs text-red-700 mt-1">
                    ⚠️ {errors.totalAvailableRooms}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="input-target-margin" className="block text-xs font-medium text-slate-700 mb-1">
                  Target Margin (%)
                </label>
                <input
                  id="input-target-margin"
                  type="text"
                  inputMode="decimal"
                  value={targetMarginRaw}
                  onChange={(e) =>
                    handleNumericField('targetMarginPct', e.target.value, setTargetMarginRaw, {
                      label: 'Target Margin',
                      min: 0,
                      max: 85,
                    })
                  }
                  placeholder="misal: 45"
                  className="w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
                {errors.targetMarginPct && (
                  <p role="alert" className="text-xs text-red-700 mt-1">
                    ⚠️ {errors.targetMarginPct}
                  </p>
                )}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200">
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="direct-share-slider" className="font-medium text-slate-700">
                  Estimasi Bauran Direct Booking
                </label>
                <span className="font-mono-num font-semibold text-slate-900">
                  Direct {marketInput.directSharePct}% / OTA {100 - marketInput.directSharePct}%
                </span>
              </div>
              <input
                id="direct-share-slider"
                type="range"
                min={0}
                max={100}
                step={5}
                value={marketInput.directSharePct}
                onChange={(e) =>
                  onChangeMarketInput((prev) => ({
                    ...prev,
                    directSharePct: Number(e.target.value),
                  }))
                }
                className="w-full flat-slider"
              />
            </div>
          </div>
        </div>

        {/* Kolom 2: Data Pasar & Kompetitor (CompSet) */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              2. Data Pasar & Kompetitor (CompSet)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Input rate publik kompetitor setara untuk menghitung ARI, MPI, dan RGI (RevPAR Index).
            </p>
          </div>

          <div className="space-y-3">
            {marketInput.competitors.map((comp) => (
              <div key={comp.id}>
                <label
                  htmlFor={`comp-${comp.id}`}
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  {comp.name} (Rp)
                </label>
                <input
                  id={`comp-${comp.id}`}
                  type="text"
                  inputMode="numeric"
                  value={compRawMap[comp.id] ?? ''}
                  onChange={(e) =>
                    handleCompetitorRateChange(comp.id, comp.name, e.target.value)
                  }
                  placeholder="Input rate kompetitor (kosong jika belum ada)"
                  className="w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
                {errors[comp.id] && (
                  <p role="alert" className="text-xs text-red-700 mt-1">
                    ⚠️ {errors[comp.id]}
                  </p>
                )}
              </div>
            ))}

            <div>
              <label
                htmlFor="input-market-occ"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Rata-rata Okupansi Pasar / CompSet (%, Opsional)
              </label>
              <input
                id="input-market-occ"
                type="text"
                inputMode="decimal"
                value={marketOccRaw}
                onChange={(e) =>
                  handleNumericField('marketOccupancyPct', e.target.value, setMarketOccRaw, {
                    label: 'Okupansi Pasar',
                    min: 1,
                    max: 100,
                  })
                }
                placeholder="misal: 65 (untuk menghitung MPI & RGI)"
                className="w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              />
              {errors.marketOccupancyPct && (
                <p role="alert" className="text-xs text-red-700 mt-1">
                  ⚠️ {errors.marketOccupancyPct}
                </p>
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 grid grid-cols-3 gap-2 text-center bg-slate-50 p-3 rounded-md">
            <div>
              <p className="text-[11px] text-slate-500">ARI</p>
              <p className="text-sm font-bold font-mono-num text-slate-900">
                {result.ariIndex !== null ? result.ariIndex.toFixed(1) : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">MPI</p>
              <p className="text-sm font-bold font-mono-num text-slate-900">
                {result.mpiIndex !== null ? result.mpiIndex.toFixed(1) : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">RGI (RevPAR)</p>
              <p className="text-sm font-bold font-mono-num text-slate-900">
                {result.rgiIndex !== null ? result.rgiIndex.toFixed(1) : '—'}
              </p>
            </div>
          </div>
        </div>

        {/* Kolom 3: Driver Tren Permintaan & Dynamic Market Adjustment */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              3. Tren Permintaan & Konteks Segmen
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Faktor musim, hari, segmen MICE/Government, event lokal, dan booking pace.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="select-season" className="block text-xs font-medium text-slate-700 mb-1">
                Musim (Season)
              </label>
              <select
                id="select-season"
                value={marketInput.season}
                onChange={(e) =>
                  onChangeMarketInput((prev) => ({
                    ...prev,
                    season: e.target.value as SeasonType,
                  }))
                }
                className="w-full px-2 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              >
                <option value="low">Low (-8%)</option>
                <option value="shoulder">Shoulder (0%)</option>
                <option value="high">High (+10%)</option>
                <option value="peak">Peak (+18%)</option>
              </select>
            </div>

            <div>
              <label htmlFor="select-daytype" className="block text-xs font-medium text-slate-700 mb-1">
                Tipe Hari
              </label>
              <select
                id="select-daytype"
                value={marketInput.dayType}
                onChange={(e) =>
                  onChangeMarketInput((prev) => ({
                    ...prev,
                    dayType: e.target.value as DayType,
                  }))
                }
                className="w-full px-2 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              >
                <option value="weekday">Weekday</option>
                <option value="weekend">Weekend</option>
              </select>
            </div>

            <div>
              <label htmlFor="select-segment" className="block text-xs font-medium text-slate-700 mb-1">
                Segmen Utama
              </label>
              <select
                id="select-segment"
                value={marketInput.segment}
                onChange={(e) =>
                  onChangeMarketInput((prev) => ({
                    ...prev,
                    segment: e.target.value as MarketSegment,
                  }))
                }
                className="w-full px-2 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              >
                <option value="mice">MICE</option>
                <option value="government">Government</option>
                <option value="corporate">Corporate</option>
                <option value="leisure">Leisure</option>
              </select>
            </div>

            <div>
              <label htmlFor="select-event" className="block text-xs font-medium text-slate-700 mb-1">
                Event Lokal
              </label>
              <select
                id="select-event"
                value={marketInput.localEvent}
                onChange={(e) =>
                  onChangeMarketInput((prev) => ({
                    ...prev,
                    localEvent: e.target.value as LocalEventLevel,
                  }))
                }
                className="w-full px-2 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              >
                <option value="none">Tidak Ada (0%)</option>
                <option value="moderate">Meeting (+5%)</option>
                <option value="major">Event Besar (+12%)</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="select-pace" className="block text-xs font-medium text-slate-700 mb-1">
              Booking Pace / Tren Pickup Terkini
            </label>
            <select
              id="select-pace"
              value={marketInput.bookingPace}
              onChange={(e) =>
                onChangeMarketInput((prev) => ({
                  ...prev,
                  bookingPace: e.target.value as BookingPace,
                }))
              }
              className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
            >
              <option value="slow">Melambat dibanding periode lalu (-5%)</option>
              <option value="normal">Stabil sesuai forecast (0%)</option>
              <option value="surging">Meningkat tajam / High Pickup (+8%)</option>
            </select>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700">
                Saran Demand Adjustment:
              </span>
              <span className="font-mono-num font-bold text-slate-900">
                {formatPct(result.suggestedDemandAdjustmentPct, true)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="applied-demand-slider"
                className="text-xs font-medium text-slate-700"
              >
                Adjustment Diterapkan:
              </label>
              <span className="text-xs font-mono-num font-bold text-red-700">
                {formatPct(marketInput.marketDemandAdjustmentPct, true)}
              </span>
            </div>

            <input
              id="applied-demand-slider"
              type="range"
              min={-25}
              max={50}
              step={1}
              value={marketInput.marketDemandAdjustmentPct}
              onChange={(e) =>
                onChangeMarketInput((prev) => ({
                  ...prev,
                  marketDemandAdjustmentPct: Number(e.target.value),
                }))
              }
              className="w-full flat-slider"
            />

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleApplySuggestedAdjustment}
                className="px-2.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded cursor-pointer whitespace-nowrap"
              >
                Terapkan Saran ({formatPct(result.suggestedDemandAdjustmentPct, true)})
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeMarketInput((prev) => ({
                    ...prev,
                    marketDemandAdjustmentPct: 0,
                  }))
                }
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded cursor-pointer whitespace-nowrap"
              >
                0% (Murni BAR)
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Insight Operasional Singkat */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <h2 className="text-sm font-bold text-slate-900">
          🎯 Insight & Rekomendasi Operasional Otomatis
        </h2>
        <ul className="space-y-2 text-sm text-slate-700 list-disc pl-5">
          {result.insights.map((line, i) => (
            <li key={i} className="leading-relaxed">
              {line}
            </li>
          ))}
        </ul>
      </section>

      {/* Tabel Margin Profit Otomatis per Channel */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Breakdown Margin Profit per Channel (Direct vs OTA)
            </h2>
            <p className="text-xs text-slate-500">
              Gross Margin = Net Revenue − CPOR. Operating Profit memperhitungkan alokasi biaya tetap harian per kamar terjual.
            </p>
          </div>
          <span className="text-xs font-mono-num text-slate-600">
            Dynamic Rate: <strong>{formatIDR(result.recommendedDynamicRateFinal)}</strong>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-xs font-semibold text-slate-700">
                <th className="py-3 px-4 whitespace-nowrap">Channel</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Rate Ditampilkan</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Net Revenue</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">CPOR</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Gross Margin (Rp / %)</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Operating Profit / Kamar</th>
                <th className="py-3 px-4 whitespace-nowrap">Status Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {result.channelMargins.map((row) => (
                <tr
                  key={row.channelId}
                  className={
                    row.isDirect ? 'bg-emerald-50/60 font-medium' : 'hover:bg-slate-50'
                  }
                >
                  <td className="py-3 px-4 whitespace-nowrap font-semibold text-slate-900">
                    {row.channelName}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num whitespace-nowrap">
                    {formatIDR(row.displayedRate)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num whitespace-nowrap">
                    {row.netRevenue === null ? (
                      <span className="text-xs text-slate-400">Input komisi di OTA Parity</span>
                    ) : (
                      formatIDR(row.netRevenue)
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num whitespace-nowrap">
                    {row.cpor === null ? (
                      <span className="text-xs text-slate-400">Input CPOR</span>
                    ) : (
                      formatIDR(row.cpor)
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num whitespace-nowrap">
                    {row.grossMarginRp === null ? (
                      <span className="text-slate-400">—</span>
                    ) : (
                      <span
                        className={
                          row.grossMarginRp > 0
                            ? 'text-emerald-700 font-semibold'
                            : 'text-red-700 font-semibold'
                        }
                      >
                        {formatIDR(row.grossMarginRp)}{' '}
                        <span className="text-xs">({formatPct(row.grossMarginPct)})</span>
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num whitespace-nowrap">
                    {row.operatingProfitPerRoom === null ? (
                      <span className="text-xs text-slate-400">Butuh Fixed Cost & Rooms</span>
                    ) : (
                      <span
                        className={
                          row.operatingProfitPerRoom >= 0
                            ? 'text-slate-900 font-semibold'
                            : 'text-red-700 font-semibold'
                        }
                      >
                        {formatIDR(row.operatingProfitPerRoom)}{' '}
                        <span className="text-xs text-slate-500">
                          ({formatPct(row.operatingMarginPct)})
                        </span>
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-xs font-semibold">
                    {row.marginStatus === 'optimal' && (
                      <span className="text-emerald-700">✅ Sehat / Optimal</span>
                    )}
                    {row.marginStatus === 'below-target' && (
                      <span className="text-amber-700">⚠️ Di Bawah Target</span>
                    )}
                    {row.marginStatus === 'loss' && (
                      <span className="text-red-700">🛑 Rugi / Negatif</span>
                    )}
                    {row.marginStatus === 'incomplete' && (
                      <span className="text-slate-500 font-normal">Menunggu Input Data</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Matriks Sensitivitas Margin di Seluruh 7 Tier BAR */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">
            Matriks Sensitivitas Margin Profit per Tier Okupansi (7 Tier BAR)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Proyeksi otomatis margin kontribusi, RevPAR, dan GOPPAR pada titik tengah setiap tier okupansi dengan demand adjustment aktif ({formatPct(result.appliedDemandAdjustmentPct, true)}).
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-xs font-semibold text-slate-700">
                <th className="py-3 px-4 whitespace-nowrap">Tier Okupansi</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Midpoint Occ</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Dynamic BAR</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Direct Gross Margin</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Rata-rata OTA Margin</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Proyeksi RevPAR</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Proyeksi GOPPAR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {result.tierSensitivity.map((row) => (
                <tr
                  key={row.tierLabel}
                  className={
                    row.isCurrentTier ? 'bg-red-50 font-medium text-slate-900' : 'hover:bg-slate-50'
                  }
                >
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span className="inline-flex items-center gap-2 font-mono-num font-semibold">
                      <span
                        className="inline-block w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: row.solidColor }}
                        aria-hidden="true"
                      />
                      {row.tierLabel}
                      {row.isCurrentTier && (
                        <span className="text-xs font-sans font-bold text-red-700">
                          (Saat Ini)
                        </span>
                      )}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num whitespace-nowrap">
                    {row.midpointOccupancy}%
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num font-semibold whitespace-nowrap">
                    {formatIDR(row.barRate)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num whitespace-nowrap">
                    {row.directGrossMarginRp === null ? (
                      <span className="text-slate-400">—</span>
                    ) : (
                      <span
                        className={
                          row.directGrossMarginRp > 0 ? 'text-emerald-700' : 'text-red-700'
                        }
                      >
                        {formatIDR(row.directGrossMarginRp)} ({formatPct(row.directGrossMarginPct)})
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num whitespace-nowrap">
                    {row.avgOtaGrossMarginRp === null ? (
                      <span className="text-xs text-slate-400">Input komisi & CPOR</span>
                    ) : (
                      <span
                        className={
                          row.avgOtaGrossMarginRp > 0 ? 'text-slate-800' : 'text-red-700'
                        }
                      >
                        {formatIDR(row.avgOtaGrossMarginRp)} ({formatPct(row.avgOtaGrossMarginPct)})
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num font-semibold whitespace-nowrap">
                    {formatIDR(row.projectedRevPar)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num font-semibold whitespace-nowrap">
                    {row.projectedGoppar === null ? (
                      <span className="text-slate-400">—</span>
                    ) : (
                      <span
                        className={
                          row.projectedGoppar >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }
                      >
                        {formatIDR(row.projectedGoppar)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
