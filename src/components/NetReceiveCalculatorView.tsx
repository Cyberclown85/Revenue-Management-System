import React, { useEffect, useMemo, useState } from 'react';
import type {
  NetReceiveCalcMode,
  NetReceiveInput,
  NetReceiveRoomInput,
  ReverseTargetScenario,
  RoomTypeConfig,
  RoundingMode,
} from '../types/pricing';
import {
  calculateCumulativeBarTiers,
  calculateNetReceiveAndReverseMarkup,
  formatIDR,
  formatPct,
  getActiveBarTier,
  INITIAL_NET_RECEIVE_INPUT,
  MAX_EFFECTIVE_COMMISSION_PCT,
  REFERENCE_NET_RECEIVE_EXAMPLE,
  validateNumberInput,
} from '../utils/pricingEngine';

interface NetReceiveCalculatorViewProps {
  activeBarRate: number;
  activeRoomLabel: string;
  occupancyPct: number;
  roomTypes: RoomTypeConfig[];
  directDiscountPct: number;
  roundingMode: RoundingMode;
  onChangeRoundingMode: (mode: RoundingMode) => void;
  onApplyPublicBarToParity: (publicBarNett: number) => void;
  onNotify?: (message: string) => void;
}

const SCENARIO_OPTIONS: Array<{ value: ReverseTargetScenario; label: string }> = [
  { value: 'normal', label: 'OTA BAR Normal (0% Promo)' },
  { value: 'single', label: 'OTA Single Promo (Promo 1)' },
  { value: 'stacked', label: 'OTA Stacked Promo (1×2×3)' },
  { value: 'booster-stacked', label: 'OTA Booster + Stacked' },
];

export const NetReceiveCalculatorView: React.FC<NetReceiveCalculatorViewProps> = ({
  activeBarRate,
  activeRoomLabel,
  occupancyPct,
  roomTypes,
  directDiscountPct,
  roundingMode,
  onChangeRoundingMode,
  onApplyPublicBarToParity,
  onNotify,
}) => {
  // State kalkulator Net Receive & Reverse Markup (komisi & floor dimulai kosong/null)
  const [inputState, setInputState] = useState<Omit<NetReceiveInput, 'directDiscountPct' | 'roundingMode'>>(() => {
    const initialTaxMult =
      1 + (INITIAL_NET_RECEIVE_INPUT.serviceChargePct + INITIAL_NET_RECEIVE_INPUT.pb1TaxPct) / 100;
    return {
      calcMode: INITIAL_NET_RECEIVE_INPUT.calcMode,
      baseBarPlusPlus: Math.round(activeBarRate / initialTaxMult),
      targetNetReceive: INITIAL_NET_RECEIVE_INPUT.targetNetReceive,
      targetGuestDisplay: INITIAL_NET_RECEIVE_INPUT.targetGuestDisplay,
      activeScenario: INITIAL_NET_RECEIVE_INPUT.activeScenario,
      serviceChargePct: INITIAL_NET_RECEIVE_INPUT.serviceChargePct,
      pb1TaxPct: INITIAL_NET_RECEIVE_INPUT.pb1TaxPct,
      promo1Pct: INITIAL_NET_RECEIVE_INPUT.promo1Pct,
      promo2Pct: INITIAL_NET_RECEIVE_INPUT.promo2Pct,
      promo3Pct: INITIAL_NET_RECEIVE_INPUT.promo3Pct,
      baseCommissionPct: null,
      boosterAddonPct: null,
      floorRateNett: null,
    };
  });

  // Raw string state untuk validasi ketat tanpa gagal diam-diam
  const [rawFields, setRawFields] = useState<Record<string, string>>(() => {
    const initialTaxMult =
      1 + (INITIAL_NET_RECEIVE_INPUT.serviceChargePct + INITIAL_NET_RECEIVE_INPUT.pb1TaxPct) / 100;
    return {
      baseBarPlusPlus: String(Math.round(activeBarRate / initialTaxMult)),
      targetNetReceive: String(INITIAL_NET_RECEIVE_INPUT.targetNetReceive),
      targetGuestDisplay: String(INITIAL_NET_RECEIVE_INPUT.targetGuestDisplay),
      serviceChargePct: String(INITIAL_NET_RECEIVE_INPUT.serviceChargePct),
      pb1TaxPct: String(INITIAL_NET_RECEIVE_INPUT.pb1TaxPct),
      promo1Pct: String(INITIAL_NET_RECEIVE_INPUT.promo1Pct),
      promo2Pct: String(INITIAL_NET_RECEIVE_INPUT.promo2Pct),
      promo3Pct: String(INITIAL_NET_RECEIVE_INPUT.promo3Pct),
      baseCommissionPct: '',
      boosterAddonPct: '',
      floorRateNett: '',
    };
  });

  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});

  // Override Base BAR (++) opsional per tipe kamar untuk tabel Multi-Tipe Kamar
  const [roomBaseOverrides, setRoomBaseOverrides] = useState<Record<string, number>>({});
  const [roomRawInputs, setRoomRawInputs] = useState<Record<string, string>>({});
  const [roomErrors, setRoomErrors] = useState<Record<string, string | null>>({});

  // Hitung Base BAR (++) default tiap tipe kamar berdasarkan BAR kumulatif okupansi saat ini
  const taxMultForRooms = useMemo(
    () => 1 + (inputState.serviceChargePct + inputState.pb1TaxPct) / 100,
    [inputState.serviceChargePct, inputState.pb1TaxPct]
  );

  const syncedRoomsFromBar: NetReceiveRoomInput[] = useMemo(() => {
    return roomTypes.map((room) => {
      const tiers = calculateCumulativeBarTiers(room.baseRate);
      const activeTier = getActiveBarTier(tiers, occupancyPct);
      const defaultBasePlusPlus = Math.round(activeTier.rate / taxMultForRooms);
      const effectiveBase =
        room.id in roomBaseOverrides ? roomBaseOverrides[room.id] : defaultBasePlusPlus;
      return {
        id: room.id,
        code: room.code,
        name: room.name,
        baseBarPlusPlus: effectiveBase,
      };
    });
  }, [roomTypes, occupancyPct, taxMultForRooms, roomBaseOverrides]);

  // Sinkronkan tampilan teks input per kamar saat daftar kamar berubah
  useEffect(() => {
    setRoomRawInputs((prev) => {
      const next: Record<string, string> = {};
      for (const rm of syncedRoomsFromBar) {
        next[rm.id] =
          rm.id in prev && roomErrors[rm.id] ? prev[rm.id] : String(rm.baseBarPlusPlus);
      }
      return next;
    });
  }, [syncedRoomsFromBar, roomErrors]);

  // Eksekusi pure pricing engine
  const result = useMemo(
    () =>
      calculateNetReceiveAndReverseMarkup(
        {
          ...inputState,
          directDiscountPct,
          roundingMode,
        },
        syncedRoomsFromBar
      ),
    [inputState, directDiscountPct, roundingMode, syncedRoomsFromBar]
  );

  // Validasi gabungan komisi dasar + tambahan booster
  const boosterCombinedError = useMemo(() => {
    if (
      inputState.baseCommissionPct !== null &&
      inputState.boosterAddonPct !== null &&
      inputState.baseCommissionPct + inputState.boosterAddonPct > MAX_EFFECTIVE_COMMISSION_PCT
    ) {
      return `Total komisi (${(
        inputState.baseCommissionPct + inputState.boosterAddonPct
      ).toFixed(1)}%) melebihi batas maksimal ${MAX_EFFECTIVE_COMMISSION_PCT}%.`;
    }
    return null;
  }, [inputState.baseCommissionPct, inputState.boosterAddonPct]);

  const updateNumericField = (
    field: keyof typeof inputState,
    raw: string,
    opts: {
      label: string;
      min: number;
      max: number;
      allowEmpty?: boolean;
    }
  ) => {
    setRawFields((prev) => ({ ...prev, [field]: raw }));
    const check = validateNumberInput(raw, {
      label: opts.label,
      min: opts.min,
      max: opts.max,
      allowEmpty: opts.allowEmpty ?? false,
    });

    if (!check.valid) {
      setFieldErrors((prev) => ({ ...prev, [field]: check.error }));
      return;
    }

    setFieldErrors((prev) => ({ ...prev, [field]: null }));
    setInputState((prev) => ({
      ...prev,
      [field]: check.value === null ? (opts.allowEmpty ? null : 0) : check.value,
    }));
  };

  const handleLoadReferenceExample = () => {
    const ref = REFERENCE_NET_RECEIVE_EXAMPLE;
    setInputState({
      calcMode: 'forward',
      baseBarPlusPlus: ref.baseBarPlusPlus,
      targetNetReceive: ref.targetNetReceive,
      targetGuestDisplay: ref.targetGuestDisplay,
      activeScenario: ref.activeScenario,
      serviceChargePct: ref.serviceChargePct,
      pb1TaxPct: ref.pb1TaxPct,
      promo1Pct: ref.promo1Pct,
      promo2Pct: ref.promo2Pct,
      promo3Pct: ref.promo3Pct,
      baseCommissionPct: ref.baseCommissionPct,
      boosterAddonPct: ref.boosterAddonPct,
      floorRateNett: ref.floorRateNett,
    });
    setRawFields({
      baseBarPlusPlus: String(ref.baseBarPlusPlus),
      targetNetReceive: String(ref.targetNetReceive),
      targetGuestDisplay: String(ref.targetGuestDisplay),
      serviceChargePct: String(ref.serviceChargePct),
      pb1TaxPct: String(ref.pb1TaxPct),
      promo1Pct: String(ref.promo1Pct),
      promo2Pct: String(ref.promo2Pct),
      promo3Pct: String(ref.promo3Pct),
      baseCommissionPct: String(ref.baseCommissionPct ?? ''),
      boosterAddonPct: String(ref.boosterAddonPct ?? ''),
      floorRateNett: String(ref.floorRateNett ?? ''),
    });
    setFieldErrors({});
    // Terapkan juga contoh Base BAR ++ pada 3 kamar pertama agar tabel portfolio langsung ilustratif
    const sampleRates = [457_829, 600_000, 850_000, 1_250_000];
    const nextOverrides: Record<string, number> = {};
    roomTypes.forEach((rm, idx) => {
      if (idx < sampleRates.length) {
        nextOverrides[rm.id] = sampleRates[idx];
      }
    });
    setRoomBaseOverrides(nextOverrides);
    setRoomErrors({});
    // Set pembulatan ke Presisi agar cocok 100% dengan angka audit referensi (Rp553.973 / Rp402.600 / Rp330.132)
    onChangeRoundingMode('none');
    onNotify?.(
      'Contoh referensi audit Bidakara (Base BAR ++ Rp457.829, Promo 10%/15%/5%, Komisi 18% + Booster 3%, Floor Rp350.000) berhasil dimuat.'
    );
  };

  const handleResetClean = () => {
    const cleanTaxMult =
      1 + (INITIAL_NET_RECEIVE_INPUT.serviceChargePct + INITIAL_NET_RECEIVE_INPUT.pb1TaxPct) / 100;
    const syncedBase = Math.round(activeBarRate / cleanTaxMult);
    setInputState({
      calcMode: 'forward',
      baseBarPlusPlus: syncedBase,
      targetNetReceive: INITIAL_NET_RECEIVE_INPUT.targetNetReceive,
      targetGuestDisplay: INITIAL_NET_RECEIVE_INPUT.targetGuestDisplay,
      activeScenario: 'stacked',
      serviceChargePct: 10,
      pb1TaxPct: 11,
      promo1Pct: 0,
      promo2Pct: 0,
      promo3Pct: 0,
      baseCommissionPct: null,
      boosterAddonPct: null,
      floorRateNett: null,
    });
    setRawFields({
      baseBarPlusPlus: String(syncedBase),
      targetNetReceive: String(INITIAL_NET_RECEIVE_INPUT.targetNetReceive),
      targetGuestDisplay: String(INITIAL_NET_RECEIVE_INPUT.targetGuestDisplay),
      serviceChargePct: '10',
      pb1TaxPct: '11',
      promo1Pct: '0',
      promo2Pct: '0',
      promo3Pct: '0',
      baseCommissionPct: '',
      boosterAddonPct: '',
      floorRateNett: '',
    });
    setFieldErrors({});
    setRoomBaseOverrides({});
    setRoomErrors({});
    onNotify?.('Parameter Net Receive, komisi OTA, dan override kamar telah direset.');
  };

  const handlePullFromActiveBar = () => {
    const convertedBasePlusPlus = Math.round(activeBarRate / result.taxMultiplier);
    setInputState((prev) => ({
      ...prev,
      calcMode: 'forward',
      baseBarPlusPlus: convertedBasePlusPlus,
    }));
    setRawFields((prev) => ({
      ...prev,
      baseBarPlusPlus: String(convertedBasePlusPlus),
    }));
    setFieldErrors((prev) => ({ ...prev, baseBarPlusPlus: null }));
    onNotify?.(
      `Base BAR (++) disinkronkan dari BAR aktif ${formatIDR(activeBarRate)} Nett → ${formatIDR(convertedBasePlusPlus)} (++).`
    );
  };

  const handleReverseToFloorRate = () => {
    if (inputState.floorRateNett === null || inputState.floorRateNett <= 0) return;
    setInputState((prev) => ({
      ...prev,
      calcMode: 'reverse-net',
      targetNetReceive: prev.floorRateNett ?? prev.targetNetReceive,
    }));
    setRawFields((prev) => ({
      ...prev,
      targetNetReceive: String(inputState.floorRateNett),
    }));
    setFieldErrors((prev) => ({ ...prev, targetNetReceive: null }));
    onNotify?.(
      `Mode Reverse Markup diaktifkan untuk mencapai Floor Rate Nett ${formatIDR(inputState.floorRateNett)}.`
    );
  };

  const handleRoomOverrideChange = (roomId: string, roomName: string, raw: string) => {
    setRoomRawInputs((prev) => ({ ...prev, [roomId]: raw }));
    const check = validateNumberInput(raw, {
      label: `Base BAR (++) ${roomName}`,
      min: 50_000,
      max: 50_000_000,
      allowEmpty: false,
    });
    if (!check.valid || check.value === null) {
      setRoomErrors((prev) => ({ ...prev, [roomId]: check.error }));
      return;
    }
    setRoomErrors((prev) => ({ ...prev, [roomId]: null }));
    setRoomBaseOverrides((prev) => ({ ...prev, [roomId]: Math.round(check.value as number) }));
  };

  const maxChartValue = useMemo(() => {
    const values = result.scenarios.flatMap((s) => [
      s.guestDisplayNett,
      s.finalNetReceiveNett ?? 0,
    ]);
    if (inputState.floorRateNett) values.push(inputState.floorRateNett);
    return Math.max(100_000, ...values, result.publicBarNett);
  }, [result.scenarios, result.publicBarNett, inputState.floorRateNett]);

  const highlighted = result.highlightedScenario;

  return (
    <div className="space-y-6">
      {/* Toolbar Arah Kalkulasi & Aksi Cepat */}
      <section className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div
          className="inline-flex flex-wrap gap-1 bg-slate-100 p-1 rounded-md"
          role="group"
          aria-label="Arah Kalkulasi Net Receive dan Reverse Markup"
        >
          {(
            [
              { id: 'forward', label: '➡️ Forward (BAR ++ → Net)' },
              { id: 'reverse-net', label: '🔁 Reverse Net Receive' },
              { id: 'reverse-guest', label: '🎯 Reverse Harga Tamu' },
            ] as Array<{ id: NetReceiveCalcMode; label: string }>
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() =>
                setInputState((prev) => ({ ...prev, calcMode: mode.id }))
              }
              aria-pressed={inputState.calcMode === mode.id}
              className={`px-3 py-2 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                inputState.calcMode === mode.id
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-slate-200'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleLoadReferenceExample}
            className="px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            🧪 Muat Contoh Referensi
          </button>
          <button
            type="button"
            onClick={handleResetClean}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            🔄 Reset
          </button>
          <button
            type="button"
            onClick={() => onApplyPublicBarToParity(result.publicBarNett)}
            disabled={result.publicBarNett <= 0}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            ⚖️ Terapkan ke Parity ({formatIDR(result.publicBarNett)})
          </button>
        </div>
      </section>

      {/* Grid Input Parameter: Kiri (Harga/Target + Pajak) & Kanan (Promo Stacking + Komisi + Floor) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Card 1: Harga Dasar / Target Reverse + Pajak & Service */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <h2 className="text-sm font-bold text-slate-900">
              🏷️ Parameter Harga Dasar, Pajak & Pembulatan
            </h2>
            {inputState.calcMode === 'forward' && (
              <button
                type="button"
                onClick={handlePullFromActiveBar}
                className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded cursor-pointer whitespace-nowrap"
              >
                🔄 Tarik BAR Aktif ({activeRoomLabel})
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Input Utama Dinamis sesuai calcMode */}
            {inputState.calcMode === 'forward' && (
              <div>
                <label
                  htmlFor="nr-base-bar"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Base BAR (++) Sebelum Pajak (Rp)
                </label>
                <input
                  id="nr-base-bar"
                  type="text"
                  inputMode="numeric"
                  value={rawFields.baseBarPlusPlus ?? ''}
                  onChange={(e) =>
                    updateNumericField('baseBarPlusPlus', e.target.value, {
                      label: 'Base BAR (++)',
                      min: 50_000,
                      max: 50_000_000,
                    })
                  }
                  aria-invalid={Boolean(fieldErrors.baseBarPlusPlus)}
                  className={`w-full px-3 py-2 text-sm font-mono-num font-semibold bg-white border rounded-md focus:outline-none ${
                    fieldErrors.baseBarPlusPlus
                      ? 'border-red-600 text-red-800'
                      : 'border-slate-300 focus:border-slate-900'
                  }`}
                />
                {fieldErrors.baseBarPlusPlus ? (
                  <p role="alert" className="mt-1 text-[11px] font-medium text-red-700">
                    ⚠️ {fieldErrors.baseBarPlusPlus}
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Nilai dasar kamar sebelum Service Charge & PB1.
                  </p>
                )}
              </div>
            )}

            {inputState.calcMode === 'reverse-net' && (
              <div>
                <label
                  htmlFor="nr-target-net"
                  className="block text-xs font-semibold text-red-800 mb-1"
                >
                  Target Net Receive Hotel (Rp)
                </label>
                <input
                  id="nr-target-net"
                  type="text"
                  inputMode="numeric"
                  value={rawFields.targetNetReceive ?? ''}
                  onChange={(e) =>
                    updateNumericField('targetNetReceive', e.target.value, {
                      label: 'Target Final Net Receive',
                      min: 50_000,
                      max: 50_000_000,
                    })
                  }
                  aria-invalid={Boolean(fieldErrors.targetNetReceive)}
                  className={`w-full px-3 py-2 text-sm font-mono-num font-semibold bg-red-50/40 border rounded-md focus:outline-none ${
                    fieldErrors.targetNetReceive
                      ? 'border-red-600 text-red-800'
                      : 'border-red-300 focus:border-red-700'
                  }`}
                />
                {fieldErrors.targetNetReceive ? (
                  <p role="alert" className="mt-1 text-[11px] font-medium text-red-700">
                    ⚠️ {fieldErrors.targetNetReceive}
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Sistem menghitung balik Base BAR (++) agar kas bersih hotel mencapai target ini.
                  </p>
                )}
              </div>
            )}

            {inputState.calcMode === 'reverse-guest' && (
              <div>
                <label
                  htmlFor="nr-target-guest"
                  className="block text-xs font-semibold text-red-800 mb-1"
                >
                  Target Harga Tamu OTA (Nett Rp)
                </label>
                <input
                  id="nr-target-guest"
                  type="text"
                  inputMode="numeric"
                  value={rawFields.targetGuestDisplay ?? ''}
                  onChange={(e) =>
                    updateNumericField('targetGuestDisplay', e.target.value, {
                      label: 'Target Harga Tampil Tamu',
                      min: 50_000,
                      max: 50_000_000,
                    })
                  }
                  aria-invalid={Boolean(fieldErrors.targetGuestDisplay)}
                  className={`w-full px-3 py-2 text-sm font-mono-num font-semibold bg-red-50/40 border rounded-md focus:outline-none ${
                    fieldErrors.targetGuestDisplay
                      ? 'border-red-600 text-red-800'
                      : 'border-red-300 focus:border-red-700'
                  }`}
                />
                {fieldErrors.targetGuestDisplay ? (
                  <p role="alert" className="mt-1 text-[11px] font-medium text-red-700">
                    ⚠️ {fieldErrors.targetGuestDisplay}
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Hitung balik Base BAR (++) agar harga tayang akhir ke tamu tepat di angka ini.
                  </p>
                )}
              </div>
            )}

            {/* Pilihan Skenario Fokus KPI & Reverse */}
            <div>
              <label
                htmlFor="nr-active-scenario"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Skenario Fokus KPI & Acuan Reverse
              </label>
              <select
                id="nr-active-scenario"
                value={inputState.activeScenario}
                onChange={(e) =>
                  setInputState((prev) => ({
                    ...prev,
                    activeScenario: e.target.value as ReverseTargetScenario,
                  }))
                }
                className="w-full px-3 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
              >
                {SCENARIO_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-slate-500">
                Menentukan skenario yang dievaluasi pada kartu KPI & tabel Multi-Tipe Kamar.
              </p>
            </div>
          </div>

          {/* Pajak & Service (Aditif) + Pembulatan */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200">
            <div>
              <label
                htmlFor="nr-service-charge"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Service Charge (%)
              </label>
              <input
                id="nr-service-charge"
                type="text"
                inputMode="decimal"
                value={rawFields.serviceChargePct ?? ''}
                onChange={(e) =>
                  updateNumericField('serviceChargePct', e.target.value, {
                    label: 'Service Charge (%)',
                    min: 0,
                    max: 50,
                  })
                }
                aria-invalid={Boolean(fieldErrors.serviceChargePct)}
                className={`w-full px-2.5 py-2 text-xs font-mono-num bg-white border rounded-md focus:outline-none ${
                  fieldErrors.serviceChargePct
                    ? 'border-red-600 text-red-800'
                    : 'border-slate-300 focus:border-slate-900'
                }`}
              />
              {fieldErrors.serviceChargePct && (
                <p role="alert" className="mt-1 text-[11px] text-red-700">
                  {fieldErrors.serviceChargePct}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="nr-pb1-tax"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                PB1 / Pajak Daerah (%)
              </label>
              <input
                id="nr-pb1-tax"
                type="text"
                inputMode="decimal"
                value={rawFields.pb1TaxPct ?? ''}
                onChange={(e) =>
                  updateNumericField('pb1TaxPct', e.target.value, {
                    label: 'PB1 (%)',
                    min: 0,
                    max: 50,
                  })
                }
                aria-invalid={Boolean(fieldErrors.pb1TaxPct)}
                className={`w-full px-2.5 py-2 text-xs font-mono-num bg-white border rounded-md focus:outline-none ${
                  fieldErrors.pb1TaxPct
                    ? 'border-red-600 text-red-800'
                    : 'border-slate-300 focus:border-slate-900'
                }`}
              />
              {fieldErrors.pb1TaxPct && (
                <p role="alert" className="mt-1 text-[11px] text-red-700">
                  {fieldErrors.pb1TaxPct}
                </p>
              )}
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700 mb-1">
                Pembulatan Harga
              </span>
              <div
                className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-md"
                role="group"
                aria-label="Pembulatan Harga Net Receive"
              >
                {(
                  [
                    { value: 'none', label: 'Presisi' },
                    { value: '1000', label: '1rb' },
                    { value: '5000', label: '5rb' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChangeRoundingMode(opt.value)}
                    className={`py-1.5 text-[11px] font-semibold rounded transition-colors cursor-pointer ${
                      roundingMode === opt.value
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-md flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-600">
              Total Pajak & Service (Aditif):{' '}
              <strong className="font-mono-num text-slate-900">
                {formatPct(result.totalTaxServicePct)} (×
                {result.taxMultiplier.toFixed(2).replace('.', ',')})
              </strong>
            </span>
            <span className="text-slate-600 font-mono-num">
              Pajak Public BAR: +{formatIDR(result.publicBarTaxServiceRp)}
            </span>
          </div>

          {/* Box Hasil Hitung Balik Extranet khusus Mode Reverse */}
          {inputState.calcMode !== 'forward' && (
            <div
              data-testid="reverse-markup-output"
              className="p-3.5 bg-slate-900 text-white rounded-md grid grid-cols-2 gap-3"
            >
              <div>
                <p className="text-[11px] text-slate-300">
                  🔁 Base BAR (++) Input Extranet
                </p>
                <p
                  data-testid="reverse-base-bar"
                  className="mt-0.5 text-lg font-bold font-mono-num text-emerald-400"
                >
                  {result.isReverseReady
                    ? formatIDR(result.effectiveBaseBarPlusPlus)
                    : '—'}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-slate-300">
                  Public BAR (Nett) Terbentuk
                </p>
                <p
                  data-testid="reverse-public-bar"
                  className="mt-0.5 text-lg font-bold font-mono-num text-white"
                >
                  {result.isReverseReady ? formatIDR(result.publicBarNett) : '—'}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Card 2: Promo Stacking Multiplikatif + Komisi Dasar & Booster + Floor Rate */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <h2 className="text-sm font-bold text-slate-900">
              🎯 Promo Stacking (YCS), Komisi OTA & Floor Rate
            </h2>
            <span className="text-[11px] font-mono-num font-semibold text-orange-800 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded">
              Stacking: -{formatPct(result.effectiveStackingDiscountPct)}
            </span>
          </div>

          {/* 3 Lapis Promo Stacking */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="nr-promo-1"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Promo 1 · Early Bird (%)
              </label>
              <input
                id="nr-promo-1"
                type="text"
                inputMode="decimal"
                value={rawFields.promo1Pct ?? ''}
                onChange={(e) =>
                  updateNumericField('promo1Pct', e.target.value, {
                    label: 'Promo 1 (%)',
                    min: 0,
                    max: 90,
                  })
                }
                aria-invalid={Boolean(fieldErrors.promo1Pct)}
                className={`w-full px-2.5 py-2 text-xs font-mono-num bg-white border rounded-md focus:outline-none ${
                  fieldErrors.promo1Pct
                    ? 'border-red-600 text-red-800'
                    : 'border-slate-300 focus:border-slate-900'
                }`}
              />
              {fieldErrors.promo1Pct && (
                <p role="alert" className="mt-1 text-[11px] text-red-700">
                  {fieldErrors.promo1Pct}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="nr-promo-2"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Promo 2 · Mobile/VIP (%)
              </label>
              <input
                id="nr-promo-2"
                type="text"
                inputMode="decimal"
                value={rawFields.promo2Pct ?? ''}
                onChange={(e) =>
                  updateNumericField('promo2Pct', e.target.value, {
                    label: 'Promo 2 (%)',
                    min: 0,
                    max: 90,
                  })
                }
                aria-invalid={Boolean(fieldErrors.promo2Pct)}
                className={`w-full px-2.5 py-2 text-xs font-mono-num bg-white border rounded-md focus:outline-none ${
                  fieldErrors.promo2Pct
                    ? 'border-red-600 text-red-800'
                    : 'border-slate-300 focus:border-slate-900'
                }`}
              />
              {fieldErrors.promo2Pct && (
                <p role="alert" className="mt-1 text-[11px] text-red-700">
                  {fieldErrors.promo2Pct}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="nr-promo-3"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Promo 3 · Flash Sale (%)
              </label>
              <input
                id="nr-promo-3"
                type="text"
                inputMode="decimal"
                value={rawFields.promo3Pct ?? ''}
                onChange={(e) =>
                  updateNumericField('promo3Pct', e.target.value, {
                    label: 'Promo 3 (%)',
                    min: 0,
                    max: 90,
                  })
                }
                aria-invalid={Boolean(fieldErrors.promo3Pct)}
                className={`w-full px-2.5 py-2 text-xs font-mono-num bg-white border rounded-md focus:outline-none ${
                  fieldErrors.promo3Pct
                    ? 'border-red-600 text-red-800'
                    : 'border-slate-300 focus:border-slate-900'
                }`}
              />
              {fieldErrors.promo3Pct && (
                <p role="alert" className="mt-1 text-[11px] text-red-700">
                  {fieldErrors.promo3Pct}
                </p>
              )}
            </div>
          </div>

          <p className="text-[11px] text-slate-500 font-mono-num">
            Rumus multiplikatif: (1 − {inputState.promo1Pct}%) × (1 − {inputState.promo2Pct}%) × (1 − {inputState.promo3Pct}%) = Faktor{' '}
            <strong className="text-slate-800">
              {result.stackedFactor.toFixed(5).replace('.', ',')}
            </strong>{' '}
            (Diskon efektif {formatPct(result.effectiveStackingDiscountPct)})
          </p>

          {/* Komisi Dasar OTA & Tambahan Booster (Aditif) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
            <div>
              <label
                htmlFor="nr-base-comm"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Komisi Dasar OTA (%)
              </label>
              <input
                id="nr-base-comm"
                type="text"
                inputMode="decimal"
                placeholder="Input % (misal: 18)"
                value={rawFields.baseCommissionPct ?? ''}
                onChange={(e) =>
                  updateNumericField('baseCommissionPct', e.target.value, {
                    label: 'Komisi Dasar OTA (%)',
                    min: 0,
                    max: MAX_EFFECTIVE_COMMISSION_PCT,
                    allowEmpty: true,
                  })
                }
                aria-invalid={Boolean(fieldErrors.baseCommissionPct)}
                className={`w-full px-3 py-2 text-xs font-mono-num bg-white border rounded-md focus:outline-none ${
                  fieldErrors.baseCommissionPct
                    ? 'border-red-600 text-red-800'
                    : 'border-slate-300 focus:border-slate-900'
                }`}
              />
              {fieldErrors.baseCommissionPct ? (
                <p role="alert" className="mt-1 text-[11px] text-red-700">
                  ⚠️ {fieldErrors.baseCommissionPct}
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-slate-500">
                  Wajib input sesuai kontrak OTA (tidak diasumsikan).
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="nr-booster-addon"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Tambahan Komisi Booster (+%)
              </label>
              <input
                id="nr-booster-addon"
                type="text"
                inputMode="decimal"
                placeholder="Input +% (misal: 3)"
                value={rawFields.boosterAddonPct ?? ''}
                onChange={(e) =>
                  updateNumericField('boosterAddonPct', e.target.value, {
                    label: 'Tambahan Booster (%)',
                    min: 0,
                    max: MAX_EFFECTIVE_COMMISSION_PCT,
                    allowEmpty: true,
                  })
                }
                aria-invalid={Boolean(fieldErrors.boosterAddonPct || boosterCombinedError)}
                className={`w-full px-3 py-2 text-xs font-mono-num bg-white border rounded-md focus:outline-none ${
                  fieldErrors.boosterAddonPct || boosterCombinedError
                    ? 'border-red-600 text-red-800'
                    : 'border-slate-300 focus:border-slate-900'
                }`}
              />
              {fieldErrors.boosterAddonPct || boosterCombinedError ? (
                <p role="alert" className="mt-1 text-[11px] text-red-700">
                  ⚠️ {fieldErrors.boosterAddonPct ?? boosterCombinedError}
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-slate-500">
                  Aditif di atas komisi dasar → Total Booster:{' '}
                  <strong className="font-mono-num text-slate-800">
                    {formatPct(result.boosterEffectiveCommissionPct)}
                  </strong>
                </p>
              )}
            </div>
          </div>

          {/* Batas Floor Rate Hotel (Nett) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 items-end">
            <div>
              <label
                htmlFor="nr-floor-rate"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Batas Minimum Floor Rate Hotel (Nett Rp)
              </label>
              <input
                id="nr-floor-rate"
                type="text"
                inputMode="numeric"
                placeholder="Opsional (misal: 350000)"
                value={rawFields.floorRateNett ?? ''}
                onChange={(e) =>
                  updateNumericField('floorRateNett', e.target.value, {
                    label: 'Floor Rate Hotel (Nett)',
                    min: 50_000,
                    max: 50_000_000,
                    allowEmpty: true,
                  })
                }
                aria-invalid={Boolean(fieldErrors.floorRateNett)}
                className={`w-full px-3 py-2 text-xs font-mono-num bg-white border rounded-md focus:outline-none ${
                  fieldErrors.floorRateNett
                    ? 'border-red-600 text-red-800'
                    : 'border-slate-300 focus:border-slate-900'
                }`}
              />
              {fieldErrors.floorRateNett && (
                <p role="alert" className="mt-1 text-[11px] text-red-700">
                  ⚠️ {fieldErrors.floorRateNett}
                </p>
              )}
            </div>

            <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-md text-xs">
              <span className="block text-[11px] font-semibold text-emerald-800">
                Kebijakan Direct Website Aktif
              </span>
              <span className="font-mono-num text-emerald-900 font-bold">
                Diskon -{directDiscountPct}% · Komisi 0,0%
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Peringatan Validasi Reverse / Booster jika ada */}
      {result.statusMessage && (
        <div
          role="alert"
          className="px-4 py-3 bg-amber-50 border border-amber-300 rounded-lg text-xs font-medium text-amber-950"
        >
          ⚠️ {result.statusMessage}
        </div>
      )}

      {/* Banner Guardrail Floor Rate Dinamis */}
      <section
        data-testid="floor-rate-banner"
        className={`px-4 py-3.5 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          highlighted.floorStatus === 'safe'
            ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
            : highlighted.floorStatus === 'below-floor'
              ? 'bg-red-50 border-red-300 text-red-950'
              : 'bg-slate-100 border-slate-200 text-slate-700'
        }`}
      >
        <div className="text-xs leading-relaxed">
          {highlighted.floorStatus === 'safe' && (
            <>
              <strong className="font-bold">✅ STATUS AMAN (Di Atas Floor Rate)</strong> — Pada skenario{' '}
              <strong>{highlighted.label}</strong>, Final Net Receive{' '}
              <strong className="font-mono-num">{formatIDR(highlighted.finalNetReceiveNett)}</strong>{' '}
              memiliki surplus{' '}
              <strong className="font-mono-num">+{formatIDR(highlighted.floorDiffRp)}</strong> di atas batas minimum{' '}
              <strong className="font-mono-num">{formatIDR(inputState.floorRateNett)}</strong>.
            </>
          )}
          {highlighted.floorStatus === 'below-floor' && (
            <>
              <strong className="font-bold">🚨 PERINGATAN: Di Bawah Floor Rate</strong> — Pada skenario{' '}
              <strong>{highlighted.label}</strong>, Final Net Receive{' '}
              <strong className="font-mono-num">{formatIDR(highlighted.finalNetReceiveNett)}</strong>{' '}
              mengalami defisit{' '}
              <strong className="font-mono-num">
                -{formatIDR(Math.abs(highlighted.floorDiffRp ?? 0))}
              </strong>{' '}
              di bawah batas minimum{' '}
              <strong className="font-mono-num">{formatIDR(inputState.floorRateNett)}</strong>.
            </>
          )}
          {highlighted.floorStatus === 'incomplete' && (
            <>
              <strong>🛡️ Guardrail Floor Rate Menunggu Input Komisi</strong> — Masukkan Komisi Dasar OTA (%) (dan Tambahan Booster % bila mengevaluasi skenario Booster) untuk melihat Final Net Receive dan evaluasi Floor Rate.
            </>
          )}
          {highlighted.floorStatus === 'no-floor' && (
            <>
              <strong>🛡️ Batas Floor Rate Belum Diatur</strong> — Masukkan nominal Batas Minimum Floor Rate Hotel (Nett Rp) di panel kanan atas untuk mengaktifkan peringatan otomatis erosi margin.
            </>
          )}
        </div>

        {highlighted.floorStatus === 'below-floor' && inputState.floorRateNett !== null && (
          <button
            type="button"
            onClick={handleReverseToFloorRate}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            🔁 Hitung Balik ke Floor ({formatIDR(inputState.floorRateNett)})
          </button>
        )}
      </section>

      {/* 6 Kartu KPI Utama Skenario Aktif */}
      <section aria-label="Ringkasan 6 KPI Net Receive">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <p className="text-[11px] font-semibold text-slate-500">
              1. Public BAR (Nett)
            </p>
            <p
              data-testid="kpi-public-bar"
              className="mt-1.5 text-lg font-bold font-mono-num text-slate-900"
            >
              {formatIDR(result.publicBarNett)}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 font-mono-num truncate">
              Base ++ {formatIDR(result.effectiveBaseBarPlusPlus)}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <p className="text-[11px] font-semibold text-slate-500">
              2. Harga Tampil Tamu
            </p>
            <p
              data-testid="kpi-guest-display"
              className="mt-1.5 text-lg font-bold font-mono-num text-slate-900"
            >
              {formatIDR(highlighted.guestDisplayNett)}
            </p>
            <p className="mt-1 text-[11px] text-orange-700 font-mono-num">
              Diskon -{formatPct(highlighted.effectiveDiscountPct)}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <p className="text-[11px] font-semibold text-slate-500">
              3. Potongan Komisi OTA
            </p>
            <p
              data-testid="kpi-commission"
              className="mt-1.5 text-lg font-bold font-mono-num text-red-700"
            >
              {highlighted.commissionRp !== null
                ? `-${formatIDR(highlighted.commissionRp)}`
                : 'Input %'}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 font-mono-num">
              Komisi {formatPct(highlighted.commissionPct)}
            </p>
          </div>

          <div className="bg-slate-900 text-white border border-slate-900 rounded-lg p-4">
            <p className="text-[11px] font-semibold text-slate-300">
              4. Final Net Receive
            </p>
            <p
              data-testid="kpi-final-net"
              className="mt-1.5 text-lg font-bold font-mono-num text-emerald-400"
            >
              {highlighted.finalNetReceiveNett !== null
                ? formatIDR(highlighted.finalNetReceiveNett)
                : '—'}
            </p>
            <p className="mt-1 text-[11px] text-slate-300 truncate">
              {highlighted.shortLabel} (Nett)
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <p className="text-[11px] font-semibold text-slate-500">
              5. True Room Rev (++)
            </p>
            <p
              data-testid="kpi-true-revenue"
              className="mt-1.5 text-lg font-bold font-mono-num text-slate-900"
            >
              {highlighted.trueRoomRevenuePlusPlus !== null
                ? formatIDR(highlighted.trueRoomRevenuePlusPlus)
                : '—'}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 font-mono-num truncate">
              Pajak {formatIDR(highlighted.taxServicePayableRp)}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <p className="text-[11px] font-semibold text-slate-500">
              6. Yield Efektif
            </p>
            <p
              data-testid="kpi-effective-yield"
              className={`mt-1.5 text-lg font-bold font-mono-num ${
                highlighted.effectiveYieldPct !== null && highlighted.effectiveYieldPct < 65
                  ? 'text-red-700'
                  : 'text-emerald-700'
              }`}
            >
              {formatPct(highlighted.effectiveYieldPct)}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              vs Public BAR (Nett)
            </p>
          </div>
        </div>
      </section>

      {/* Tabel Simulasi Perbandingan 5 Skenario */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              📊 Simulasi Perbandingan 5 Skenario Distribusi & Promo
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Membandingkan Direct Website (diskon 5%–10%, komisi 0%) terhadap 4 struktur kampanye OTA termasuk Booster aditif.
            </p>
          </div>
          <span className="text-xs font-mono-num text-slate-600">
            Public BAR: <strong className="text-slate-900">{formatIDR(result.publicBarNett)}</strong>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-xs font-semibold text-slate-700">
                <th className="py-2.5 px-3 whitespace-nowrap">Skenario</th>
                <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Diskon</th>
                <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Harga Tamu</th>
                <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Komisi</th>
                <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Potongan</th>
                <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Net Receive</th>
                <th className="py-2.5 px-2.5 text-right whitespace-nowrap">True Rev (++)</th>
                <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Yield</th>
                <th className="py-2.5 px-3 text-center whitespace-nowrap">Floor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {result.scenarios.map((row) => {
                const isSelected = row.id === inputState.activeScenario;
                return (
                  <tr
                    key={row.id}
                    className={
                      row.isDirect
                        ? 'bg-emerald-50/70 text-slate-900 font-medium'
                        : isSelected
                          ? 'bg-red-50/40 text-slate-900 border-l-4 border-l-red-700'
                          : 'hover:bg-slate-50 text-slate-700'
                    }
                  >
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-block w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: row.solidColor }}
                          aria-hidden="true"
                        />
                        <span className="font-semibold text-slate-900">{row.label}</span>
                        {isSelected && (
                          <span className="text-[10px] font-bold uppercase text-red-700">
                            (Aktif)
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono-num whitespace-nowrap">
                      {row.effectiveDiscountPct > 0
                        ? `-${formatPct(row.effectiveDiscountPct)}`
                        : '0,0%'}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                      {formatIDR(row.guestDisplayNett)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono-num whitespace-nowrap">
                      {row.commissionPct !== null ? formatPct(row.commissionPct) : 'Input %'}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono-num whitespace-nowrap">
                      {row.commissionRp === null ? (
                        <span className="text-slate-400">—</span>
                      ) : row.commissionRp === 0 ? (
                        <span className="text-emerald-700">Rp0</span>
                      ) : (
                        <span className="text-red-700">-{formatIDR(row.commissionRp)}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono-num font-bold text-slate-900 whitespace-nowrap">
                      {formatIDR(row.finalNetReceiveNett)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono-num text-slate-700 whitespace-nowrap">
                      {formatIDR(row.trueRoomRevenuePlusPlus)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono-num font-semibold whitespace-nowrap">
                      {formatPct(row.effectiveYieldPct)}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      {row.floorStatus === 'safe' && (
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-100 text-emerald-800 rounded">
                          ✅ Aman
                        </span>
                      )}
                      {row.floorStatus === 'below-floor' && (
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-red-100 text-red-800 rounded">
                          🚨 Defisit
                        </span>
                      )}
                      {(row.floorStatus === 'no-floor' ||
                        row.floorStatus === 'incomplete') && (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Grafik Perbandingan 5 Skenario (Warna Solid Flat, Tanpa Gradient) */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              📈 Visualisasi Erosi Rate: Harga Tamu vs Final Net Receive
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Batang abu-abu menunjukkan Harga Tampil Tamu (Nett); batang berwarna solid menunjukkan Final Net Receive yang diterima hotel.
            </p>
          </div>
          {inputState.floorRateNett && (
            <span className="text-xs font-mono-num font-semibold text-red-700 bg-red-50 border border-red-200 px-2.5 py-1 rounded">
              Garis Floor Rate: {formatIDR(inputState.floorRateNett)}
            </span>
          )}
        </div>

        <div className="space-y-3.5 relative">
          {result.scenarios.map((row) => {
            const guestPct = Math.min(100, (row.guestDisplayNett / maxChartValue) * 100);
            const netPct =
              row.finalNetReceiveNett !== null
                ? Math.min(100, (row.finalNetReceiveNett / maxChartValue) * 100)
                : 0;
            const floorPct = inputState.floorRateNett
              ? Math.min(100, (inputState.floorRateNett / maxChartValue) * 100)
              : null;

            return (
              <div key={row.id} className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-800">{row.label}</span>
                  <div className="flex items-center gap-3 font-mono-num text-[11px]">
                    <span className="text-slate-500">
                      Tamu: <strong className="text-slate-800">{formatIDR(row.guestDisplayNett)}</strong>
                    </span>
                    <span className="text-slate-500">
                      Net:{' '}
                      <strong className="text-slate-900">
                        {formatIDR(row.finalNetReceiveNett)}
                      </strong>
                    </span>
                  </div>
                </div>
                <div className="relative h-6 bg-slate-100 border border-slate-200 rounded overflow-hidden">
                  {/* Bar Harga Tampil Tamu (Nett) */}
                  <div
                    className="absolute inset-y-0 left-0 bg-slate-300"
                    style={{ width: `${guestPct}%` }}
                    title={`Harga Tamu: ${formatIDR(row.guestDisplayNett)}`}
                  />
                  {/* Bar Final Net Receive (Warna Solid Flat per Skenario) */}
                  {row.finalNetReceiveNett !== null && (
                    <div
                      className="absolute inset-y-0 left-0"
                      style={{
                        width: `${netPct}%`,
                        backgroundColor: row.solidColor,
                      }}
                      title={`Final Net Receive: ${formatIDR(row.finalNetReceiveNett)}`}
                    />
                  )}
                  {/* Garis Penanda Floor Rate */}
                  {floorPct !== null && (
                    <div
                      className="absolute inset-y-0 w-0.5 bg-red-700 z-10"
                      style={{ left: `${floorPct}%` }}
                      aria-hidden="true"
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Kalkulator Multi-Tipe Kamar + Rata-Rata Portfolio */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              🏨 Kalkulator Net Receive Multi-Tipe Kamar & Rata-Rata Portfolio
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Menggunakan skenario aktif (<strong>{highlighted.label}</strong>). Base BAR (++) tiap kamar tersinkron dari BAR Okupansi {occupancyPct}% dan dapat diedit langsung untuk simulasi.
            </p>
          </div>
          {Object.keys(roomBaseOverrides).length > 0 && (
            <button
              type="button"
              onClick={() => {
                setRoomBaseOverrides({});
                setRoomErrors({});
                onNotify?.('Base BAR (++) seluruh tipe kamar disinkronkan ulang ke BAR Okupansi aktif.');
              }}
              className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md cursor-pointer whitespace-nowrap"
            >
              🔄 Sinkron Ulang ke BAR Okupansi ({occupancyPct}%)
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-xs font-semibold text-slate-700">
                <th className="py-2.5 px-3 whitespace-nowrap">Tipe Kamar</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Base BAR (++)</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Public BAR (Nett)</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Harga Tamu</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Komisi OTA</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Final Net Receive</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">True Rev (++)</th>
                <th className="py-2.5 px-3 text-center whitespace-nowrap">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {result.roomRows.map((rm) => {
                const rmErr = roomErrors[rm.id];
                return (
                  <tr key={rm.id} className="hover:bg-slate-50 text-slate-700">
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="font-mono-num font-bold text-slate-500 mr-1.5">
                        [{rm.code}]
                      </span>
                      <span className="font-semibold text-slate-900">{rm.name}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex flex-col items-end">
                        <label htmlFor={`nr-room-${rm.id}`} className="sr-only">
                          Base BAR plus-plus untuk {rm.name}
                        </label>
                        <input
                          id={`nr-room-${rm.id}`}
                          type="text"
                          inputMode="numeric"
                          value={roomRawInputs[rm.id] ?? String(rm.baseBarPlusPlus)}
                          onChange={(e) =>
                            handleRoomOverrideChange(rm.id, rm.name, e.target.value)
                          }
                          aria-invalid={Boolean(rmErr)}
                          className={`w-28 px-2 py-1 text-xs text-right font-mono-num bg-white border rounded focus:outline-none ${
                            rmErr
                              ? 'border-red-600 text-red-800'
                              : 'border-slate-300 focus:border-slate-900'
                          }`}
                        />
                        {rmErr && (
                          <span role="alert" className="text-[10px] text-red-700 mt-0.5">
                            {rmErr}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num whitespace-nowrap">
                      {formatIDR(rm.publicBarNett)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                      {formatIDR(rm.guestDisplayNett)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-red-700 whitespace-nowrap">
                      {rm.commissionRp !== null ? `-${formatIDR(rm.commissionRp)}` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-bold text-slate-900 whitespace-nowrap">
                      {formatIDR(rm.finalNetReceiveNett)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num whitespace-nowrap">
                      {formatIDR(rm.trueRoomRevenuePlusPlus)}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      {rm.floorStatus === 'safe' && (
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-100 text-emerald-800 rounded">
                          ✅ Aman
                        </span>
                      )}
                      {rm.floorStatus === 'below-floor' && (
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-red-100 text-red-800 rounded">
                          🚨 Defisit
                        </span>
                      )}
                      {(rm.floorStatus === 'no-floor' ||
                        rm.floorStatus === 'incomplete') && (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}

              {result.portfolioAverage && (
                <tr className="bg-slate-900 text-white font-semibold">
                  <td className="py-3 px-3 whitespace-nowrap">
                    📊 {result.portfolioAverage.name}
                  </td>
                  <td className="py-3 px-3 text-right font-mono-num whitespace-nowrap">
                    {formatIDR(result.portfolioAverage.baseBarPlusPlus)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono-num whitespace-nowrap">
                    {formatIDR(result.portfolioAverage.publicBarNett)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono-num whitespace-nowrap">
                    {formatIDR(result.portfolioAverage.guestDisplayNett)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono-num text-red-300 whitespace-nowrap">
                    {result.portfolioAverage.commissionRp !== null
                      ? `-${formatIDR(result.portfolioAverage.commissionRp)}`
                      : '—'}
                  </td>
                  <td className="py-3 px-3 text-right font-mono-num text-emerald-400 whitespace-nowrap">
                    {formatIDR(result.portfolioAverage.finalNetReceiveNett)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono-num whitespace-nowrap">
                    {formatIDR(result.portfolioAverage.trueRoomRevenuePlusPlus)}
                  </td>
                  <td className="py-3 px-3 text-center font-mono-num whitespace-nowrap">
                    {formatPct(result.portfolioAverage.effectiveYieldPct)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Jejak Audit Rumus Terbuka */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <h2 className="text-sm font-bold text-slate-900">
          🔍 Jejak Audit Formula (Transparansi Kalkulasi)
        </h2>
        <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
          {result.auditSteps.map((step) => (
            <div
              key={step.step}
              className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs bg-white"
            >
              <div>
                <span className="font-semibold text-slate-900">{step.step}: </span>
                <span className="font-mono-num text-slate-600">{step.formula}</span>
              </div>
              <span className="font-mono-num font-bold text-slate-900 shrink-0">
                {step.result}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
