import React, { useEffect, useState } from 'react';
import type {
  OtaChannelInput,
  OtaParityResult,
  OtaSubMode,
  RoomTypeConfig,
  RoundingMode,
} from '../types/pricing';
import {
  formatIDR,
  formatPct,
  MAX_DIRECT_DISCOUNT_PCT,
  MIN_DIRECT_DISCOUNT_PCT,
  validateNumberInput,
} from '../utils/pricingEngine';
import { NetReceiveCalculatorView } from './NetReceiveCalculatorView';

interface OtaParityModuleProps {
  publishRate: number;
  onChangePublishRate: (rate: number) => void;
  activeBarRate: number;
  activeRoomLabel: string;
  occupancyPct: number;
  roomTypes: RoomTypeConfig[];
  directDiscountPct: number;
  onChangeDirectDiscount: (pct: number) => void;
  roundingMode: RoundingMode;
  onChangeRoundingMode: (mode: RoundingMode) => void;
  otaChannels: OtaChannelInput[];
  onUpdateOtaCommission: (channelId: string, commissionPct: number | null) => void;
  onAddOtaChannel: (name: string) => void;
  onRemoveOtaChannel: (channelId: string) => void;
  parityResult: OtaParityResult;
  onSyncFromActiveBar: () => void;
  onNotify?: (message: string) => void;
}

export const OtaParityModule: React.FC<OtaParityModuleProps> = ({
  publishRate,
  onChangePublishRate,
  activeBarRate,
  activeRoomLabel,
  occupancyPct,
  roomTypes,
  directDiscountPct,
  onChangeDirectDiscount,
  roundingMode,
  onChangeRoundingMode,
  otaChannels,
  onUpdateOtaCommission,
  onAddOtaChannel,
  onRemoveOtaChannel,
  parityResult,
  onSyncFromActiveBar,
  onNotify,
}) => {
  const [subMode, setSubMode] = useState<OtaSubMode>('parity');
  const [publishInput, setPublishInput] = useState<string>(String(publishRate));
  const [publishError, setPublishError] = useState<string | null>(null);

  // Simpan string mentah per channel OTA agar user bisa mengetik bebas dan melihat validasi
  const [commissionInputs, setCommissionInputs] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const ch of otaChannels) {
      map[ch.id] = ch.commissionPct === null ? '' : String(ch.commissionPct);
    }
    return map;
  });
  const [commissionErrors, setCommissionErrors] = useState<Record<string, string | null>>({});

  const [newChannelName, setNewChannelName] = useState('');
  const [addChannelError, setAddChannelError] = useState<string | null>(null);

  useEffect(() => {
    setPublishInput(String(publishRate));
    setPublishError(null);
  }, [publishRate]);

  useEffect(() => {
    setCommissionInputs((prev) => {
      const next = { ...prev };
      for (const ch of otaChannels) {
        if (!(ch.id in next)) {
          next[ch.id] = ch.commissionPct === null ? '' : String(ch.commissionPct);
        } else if (
          ch.commissionPct !== null &&
          Number(next[ch.id]) !== ch.commissionPct &&
          !commissionErrors[ch.id]
        ) {
          next[ch.id] = String(ch.commissionPct);
        } else if (ch.commissionPct === null && next[ch.id] !== '' && !commissionErrors[ch.id]) {
          next[ch.id] = '';
        }
      }
      return next;
    });
  }, [otaChannels, commissionErrors]);

  const handlePublishChange = (raw: string) => {
    setPublishInput(raw);
    const check = validateNumberInput(raw, {
      label: 'Publish Rate OTA',
      min: 50_000,
      max: 50_000_000,
      allowEmpty: false,
    });
    if (!check.valid || check.value === null) {
      setPublishError(check.error);
      return;
    }
    setPublishError(null);
    onChangePublishRate(check.value);
  };

  const handleCommissionChange = (channelId: string, channelName: string, raw: string) => {
    setCommissionInputs((prev) => ({ ...prev, [channelId]: raw }));
    const check = validateNumberInput(raw, {
      label: `Komisi ${channelName} (%)`,
      min: 0,
      max: 60,
      allowEmpty: true,
    });
    if (!check.valid) {
      setCommissionErrors((prev) => ({ ...prev, [channelId]: check.error }));
      return;
    }
    setCommissionErrors((prev) => ({ ...prev, [channelId]: null }));
    onUpdateOtaCommission(channelId, check.value);
  };

  const handleAddChannel = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newChannelName.trim();
    if (!trimmed) {
      setAddChannelError('Nama channel OTA wajib diisi.');
      return;
    }
    if (
      otaChannels.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())
    ) {
      setAddChannelError('Channel OTA tersebut sudah ada di daftar.');
      return;
    }
    onAddOtaChannel(trimmed);
    setNewChannelName('');
    setAddChannelError(null);
  };

  return (
    <div className="space-y-6">
      {/* Header Bagian */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>E-Commerce Online Distribution</span>
            <span aria-hidden="true">·</span>
            <span>Rate Parity Control</span>
            <span aria-hidden="true">·</span>
            <span>Direct Booking Advantage 5%–10%</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Kalkulator Pricing OTA Parity & Direct Website
          </h1>
          <p className="text-sm text-slate-600 max-w-3xl">
            Menjaga Publish Rate identik di seluruh OTA (rate parity) sembari memastikan harga Direct Website lebih kompetitif (diskon 5% s.d. 10%, default 7%) dan menghitung Net Revenue berdasarkan komisi aktual.
          </p>
        </div>

        {subMode === 'parity' && (
          <button
            type="button"
            onClick={onSyncFromActiveBar}
            className="px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            🔄 Sinkron dari BAR Aktif ({formatIDR(activeBarRate)})
          </button>
        )}
      </section>

      {/* Segmented Switcher 2 Sub-Mode */}
      <nav
        aria-label="Sub-Mode Kalkulator OTA Parity"
        className="bg-white border border-slate-200 rounded-lg p-1.5 inline-flex flex-wrap gap-1.5 w-full sm:w-auto"
      >
        <button
          type="button"
          onClick={() => setSubMode('parity')}
          aria-pressed={subMode === 'parity'}
          className={`flex-1 sm:flex-none px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
            subMode === 'parity'
              ? 'bg-red-700 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          ⚖️ Multi-OTA Rate Parity
        </button>
        <button
          type="button"
          onClick={() => setSubMode('net-receive')}
          aria-pressed={subMode === 'net-receive'}
          className={`flex-1 sm:flex-none px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
            subMode === 'net-receive'
              ? 'bg-red-700 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          🧮 Net Receive, Promo Stacking & Reverse Markup
        </button>
      </nav>

      {subMode === 'net-receive' ? (
        <NetReceiveCalculatorView
          activeBarRate={activeBarRate}
          activeRoomLabel={activeRoomLabel}
          occupancyPct={occupancyPct}
          roomTypes={roomTypes}
          directDiscountPct={directDiscountPct}
          roundingMode={roundingMode}
          onChangeRoundingMode={onChangeRoundingMode}
          onApplyPublicBarToParity={(publicBarNett) => {
            onChangePublishRate(publicBarNett);
            setSubMode('parity');
            onNotify?.(
              `Public BAR (${formatIDR(publicBarNett)}) diterapkan ke Multi-OTA Rate Parity.`
            );
          }}
          onNotify={onNotify}
        />
      ) : (
        <>
          {/* Panel Input Utama: Publish Rate, Pembulatan, dan Diskon Direct Web */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label
                htmlFor="ota-publish-rate"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Publish Rate Publik / OTA (Rp)
              </label>
              <input
                id="ota-publish-rate"
                type="text"
                inputMode="numeric"
                value={publishInput}
                onChange={(e) => handlePublishChange(e.target.value)}
                aria-invalid={publishError !== null}
                className={`w-full px-3 py-2.5 text-base font-mono-num font-semibold bg-white border rounded-md focus:outline-none ${
                  publishError
                    ? 'border-red-600 text-red-800'
                    : 'border-slate-300 focus:border-slate-900'
                }`}
              />
              {publishError ? (
                <p role="alert" className="mt-1.5 text-xs font-medium text-red-700">
                  ⚠️ {publishError}
                </p>
              ) : (
                <p className="mt-1.5 text-xs text-slate-500">
                  Acuan BAR aktif ({activeRoomLabel}):{' '}
                  <span className="font-mono-num">{formatIDR(activeBarRate)}</span>
                </p>
              )}
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                Preferensi Pembulatan Harga
              </span>
              <div
                className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-md"
                role="group"
                aria-label="Preferensi Pembulatan Harga"
              >
                {(
                  [
                    { value: 'none', label: 'Presisi' },
                    { value: '1000', label: 'Rp1.000' },
                    { value: '5000', label: 'Rp5.000' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChangeRoundingMode(opt.value)}
                    className={`py-2 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      roundingMode === opt.value
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                Publish Rate Final:{' '}
                <strong className="font-mono-num text-slate-900">
                  {formatIDR(parityResult.publishRateFinal)}
                </strong>
              </p>
            </div>
          </div>

          {/* Pengaturan Diskon Direct Website 5% - 10% */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="direct-discount-slider"
                className="text-xs font-semibold text-slate-700"
              >
                Diskon Direct Website (Koridor Kebijakan 5% – 10%, Default 7%)
              </label>
              <span className="text-sm font-mono-num font-bold text-emerald-700">
                Diskon Aktif: -{parityResult.directDiscountPct}%
              </span>
            </div>

            <div className="flex items-center gap-4">
              <input
                id="direct-discount-slider"
                type="range"
                min={MIN_DIRECT_DISCOUNT_PCT}
                max={MAX_DIRECT_DISCOUNT_PCT}
                step={0.5}
                value={directDiscountPct}
                onChange={(e) => onChangeDirectDiscount(Number(e.target.value))}
                className="flex-1 flat-slider"
              />
              <div className="flex items-center gap-1.5 shrink-0">
                {[5, 7, 10].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onChangeDirectDiscount(preset)}
                    className={`px-2.5 py-1.5 text-xs font-mono-num rounded border transition-colors cursor-pointer ${
                      directDiscountPct === preset
                        ? 'bg-red-700 text-white border-red-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {preset}%
                  </button>
                ))}
              </div>
            </div>

            {/* Rentang Harga Direct Website (5% / Default 7% / 10%) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <p className="text-[11px] font-medium text-slate-500">
                  Opsi Minimal (-5%)
                </p>
                <p className="mt-1 text-base font-bold font-mono-num text-slate-900">
                  {formatIDR(parityResult.directRateMin5)}
                </p>
                <p className="text-[11px] text-slate-500 font-mono-num">
                  Hemat {formatIDR(parityResult.publishRateFinal - parityResult.directRateMin5)}
                </p>
              </div>
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md">
                <p className="text-[11px] font-semibold text-emerald-800">
                  Default Rekomendasi (-7%)
                </p>
                <p className="mt-1 text-base font-bold font-mono-num text-emerald-900">
                  {formatIDR(parityResult.directRateDefault7)}
                </p>
                <p className="text-[11px] text-emerald-700 font-mono-num">
                  Hemat {formatIDR(parityResult.publishRateFinal - parityResult.directRateDefault7)}
                </p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <p className="text-[11px] font-medium text-slate-500">
                  Opsi Agresif (-10%)
                </p>
                <p className="mt-1 text-base font-bold font-mono-num text-slate-900">
                  {formatIDR(parityResult.directRateMax10)}
                </p>
                <p className="text-[11px] text-slate-500 font-mono-num">
                  Hemat {formatIDR(parityResult.publishRateFinal - parityResult.directRateMax10)}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Panel Kanan: Highlight Selisih OTA vs Direct & Yield Insight */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              Highlight Selisih OTA vs Direct Website
            </h2>

            <div className="grid grid-cols-2 gap-4">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-md">
                <p className="text-xs text-slate-500">Seluruh OTA (Parity)</p>
                <p
                  data-testid="ota-parity-rate"
                  className="mt-1 text-xl font-bold font-mono-num text-slate-900"
                >
                  {formatIDR(parityResult.publishRateFinal)}
                </p>
              </div>
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-md">
                <p className="text-xs text-emerald-800">
                  Direct Website (-{parityResult.directDiscountPct}%)
                </p>
                <p
                  data-testid="direct-web-rate"
                  className="mt-1 text-xl font-bold font-mono-num text-emerald-900"
                >
                  {formatIDR(parityResult.directRateSelected)}
                </p>
              </div>
            </div>

            <div className="p-4 bg-slate-900 text-white rounded-md flex items-center justify-between gap-4">
              <div>
                <p className="text-xs text-slate-300">
                  Keunggulan Harga Direct vs OTA
                </p>
                <p className="mt-0.5 text-lg font-bold font-mono-num">
                  Lebih murah {formatIDR(parityResult.gapOtaVsDirectRp)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-300">Selisih Persen</p>
                <p className="mt-0.5 text-lg font-bold font-mono-num text-emerald-400">
                  -{formatPct(parityResult.gapOtaVsDirectPct)}
                </p>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-1.5">
            <p className="text-xs font-semibold text-slate-800">
              🎯 Insight Yield & Distribusi Channel
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              {parityResult.yieldInsight}
            </p>
          </div>
        </div>
      </section>

      {/* Tabel Breakdown Per Channel OTA & Direct */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Breakdown Harga & Net Revenue per Channel
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Kolom komisi OTA sengaja dibiarkan kosong hingga Anda menginput persentase kontrak aktual (tidak diasumsikan).
            </p>
          </div>

          <form onSubmit={handleAddChannel} className="flex items-center gap-2 shrink-0">
            <label htmlFor="add-ota-name" className="sr-only">
              Tambah Channel OTA Baru
            </label>
            <input
              id="add-ota-name"
              type="text"
              value={newChannelName}
              onChange={(e) => {
                setNewChannelName(e.target.value);
                setAddChannelError(null);
              }}
              placeholder="Tambah OTA (misal: Pegipegi)"
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900 w-48"
            />
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap cursor-pointer"
            >
              ➕ Tambah OTA
            </button>
          </form>
        </div>

        {addChannelError && (
          <div className="px-6 py-2 bg-red-50 border-b border-red-200">
            <p role="alert" className="text-xs font-medium text-red-700">
              ⚠️ {addChannelError}
            </p>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-xs font-semibold text-slate-700">
                <th className="py-3 px-3 whitespace-nowrap">Channel</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Rate Publik</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Komisi OTA (%)</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Potongan</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Net Revenue</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">vs Direct</th>
                <th className="py-3 px-3 text-center whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {parityResult.rows.map((row) => {
                const inputErr = commissionErrors[row.id];
                return (
                  <tr
                    key={row.id}
                    className={
                      row.isDirect
                        ? 'bg-emerald-50/70 font-medium text-slate-900'
                        : 'hover:bg-slate-50 text-slate-700'
                    }
                  >
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className="font-semibold text-slate-900">
                        {row.isDirect ? 'Direct Website (Official)' : row.name}
                      </span>
                      {row.isHighestNet && (
                        <span className="ml-2 text-xs font-semibold text-emerald-700">
                          ✅ Net Tertinggi
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-3 text-right font-mono-num font-bold text-slate-900 whitespace-nowrap">
                      {formatIDR(row.displayedRate)}
                    </td>

                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      {row.isDirect ? (
                        <span className="font-mono-num text-xs text-emerald-700">0,0% (Direct)</span>
                      ) : (
                        <div className="inline-flex flex-col items-end">
                          <div className="inline-flex items-center gap-1">
                            <label htmlFor={`comm-${row.id}`} className="sr-only">
                              Komisi {row.name} persen
                            </label>
                            <input
                              id={`comm-${row.id}`}
                              type="text"
                              inputMode="decimal"
                              value={commissionInputs[row.id] ?? ''}
                              onChange={(e) =>
                                handleCommissionChange(row.id, row.name, e.target.value)
                              }
                              placeholder="Input %"
                              aria-invalid={Boolean(inputErr)}
                              className={`w-20 px-2 py-1 text-xs text-right font-mono-num bg-white border rounded focus:outline-none ${
                                inputErr
                                  ? 'border-red-600 text-red-800'
                                  : 'border-slate-300 focus:border-slate-900'
                              }`}
                            />
                            <span className="text-xs text-slate-500">%</span>
                          </div>
                          {inputErr && (
                            <span role="alert" className="text-[11px] text-red-700 mt-1">
                              {inputErr}
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3 text-right font-mono-num text-xs whitespace-nowrap">
                      {row.commissionRp === null ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <span className={row.isDirect ? 'text-emerald-700' : 'text-red-700'}>
                          {row.commissionRp === 0 ? 'Rp0' : `-${formatIDR(row.commissionRp)}`}
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-3 text-right font-mono-num font-bold whitespace-nowrap">
                      {row.netRevenue === null ? (
                        <span className="text-xs font-normal text-slate-400">
                          Input % komisi
                        </span>
                      ) : (
                        <span className="text-slate-900">{formatIDR(row.netRevenue)}</span>
                      )}
                    </td>

                    <td className="py-3 px-3 text-right font-mono-num text-xs whitespace-nowrap">
                      {row.isDirect ? (
                        <span className="text-emerald-700 font-semibold">Baseline</span>
                      ) : row.netDiffVsDirectRp === null ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <span
                          className={
                            row.netDiffVsDirectRp >= 0
                              ? 'text-emerald-700 font-semibold'
                              : 'text-red-700 font-semibold'
                          }
                        >
                          {row.netDiffVsDirectRp >= 0 ? '+' : ''}
                          {formatIDR(row.netDiffVsDirectRp)}
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      {row.isDirect ? (
                        <span className="text-xs text-slate-400">—</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onRemoveOtaChannel(row.id)}
                          aria-label={`Hapus channel ${row.name}`}
                          className="px-2 py-1 text-xs text-slate-500 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                        >
                          🗑️
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
          <span>
            Rumus Net Revenue OTA:{' '}
            <strong className="font-mono-num text-slate-800">
              Net Revenue = Publish Rate × (1 - Komisi OTA %)
            </strong>
          </span>
          <span>
            Kebijakan: Harga Direct Website dijamin selalu ≤ Publish Rate OTA.
          </span>
        </div>
      </section>
        </>
      )}
    </div>
  );
};
