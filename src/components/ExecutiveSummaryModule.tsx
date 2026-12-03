import React from 'react';
import type {
  CostAndMarketInput,
  OtaChannelInput,
  RoomTypeConfig,
  RoundingMode,
} from '../types/pricing';
import {
  calculateCumulativeBarTiers,
  calculateOtaParity,
  formatIDR,
  formatPct,
  getActiveBarTier,
  roundCurrency,
} from '../utils/pricingEngine';

interface ExecutiveSummaryModuleProps {
  roomTypes: RoomTypeConfig[];
  occupancyPct: number;
  directDiscountPct: number;
  roundingMode: RoundingMode;
  otaChannels: OtaChannelInput[];
  marketInput: CostAndMarketInput;
  onExportCsv: () => void;
}

export const ExecutiveSummaryModule: React.FC<ExecutiveSummaryModuleProps> = ({
  roomTypes,
  occupancyPct,
  directDiscountPct,
  roundingMode,
  otaChannels,
  marketInput,
  onExportCsv,
}) => {
  const filledOtaCommissions = otaChannels
    .map((c) => c.commissionPct)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  const avgOtaComm =
    filledOtaCommissions.length > 0
      ? filledOtaCommissions.reduce((a, b) => a + b, 0) / filledOtaCommissions.length
      : null;

  const summaryRows = roomTypes.map((room) => {
    const tiers = calculateCumulativeBarTiers(room.baseRate);
    const activeTier = getActiveBarTier(tiers, occupancyPct);
    const dynamicPublish = roundCurrency(
      Math.max(
        10_000,
        activeTier.rate * (1 + marketInput.marketDemandAdjustmentPct / 100)
      ),
      roundingMode
    );
    const parity = calculateOtaParity({
      publishRate: dynamicPublish,
      directDiscountPct,
      roundingMode,
      otaChannels,
    });

    const directMarginRp =
      marketInput.cpor !== null
        ? Math.round(parity.directRateSelected - marketInput.cpor)
        : null;
    const directMarginPct =
      directMarginRp !== null && parity.directRateSelected > 0
        ? (directMarginRp / parity.directRateSelected) * 100
        : null;

    const avgOtaNet =
      avgOtaComm !== null
        ? Math.round(parity.publishRateFinal * (1 - avgOtaComm / 100))
        : null;

    return {
      room,
      activeTier,
      parity,
      directMarginRp,
      directMarginPct,
      avgOtaNet,
      revPar: Math.round(parity.publishRateFinal * (occupancyPct / 100)),
    };
  });

  return (
    <div className="space-y-6">
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Bidakara Hospitality</span>
            <span aria-hidden="true">·</span>
            <span>Lembar Distribusi Rate Harian</span>
            <span aria-hidden="true">·</span>
            <span>Siap Impor Excel / Power BI</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Ringkasan Eksekutif & Matriks Harga Seluruh Tipe Kamar
          </h1>
          <p className="text-sm text-slate-600 max-w-3xl">
            Rekapitulasi terpadu BAR Kumulatif, OTA Rate Parity, Direct Website Rate, dan estimasi margin profit lintas tipe kamar pada okupansi aktual {occupancyPct}%.
          </p>
        </div>

        <button
          type="button"
          onClick={onExportCsv}
          className="px-4 py-2.5 text-sm font-medium text-white bg-red-700 hover:bg-red-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          📥 Unduh Lembar Harga (CSV)
        </button>
      </section>

      {/* Parameter Aktif */}
      <section className="grid grid-cols-2 lg:grid-cols-5 bg-white border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4">
          <p className="text-xs text-slate-500">Okupansi Aktual</p>
          <p className="mt-1 text-lg font-bold font-mono-num text-slate-900">
            {occupancyPct}%
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Demand Adjustment</p>
          <p className="mt-1 text-lg font-bold font-mono-num text-slate-900">
            {formatPct(marketInput.marketDemandAdjustmentPct, true)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Diskon Direct Web</p>
          <p className="mt-1 text-lg font-bold font-mono-num text-emerald-700">
            -{directDiscountPct}%
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Pembulatan Harga</p>
          <p className="mt-1 text-lg font-bold font-mono-num text-slate-900">
            {roundingMode === 'none'
              ? 'Presisi'
              : roundingMode === '1000'
                ? 'Kelipatan Rp1.000'
                : 'Kelipatan Rp5.000'}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">CPOR Acuan</p>
          <p className="mt-1 text-lg font-bold font-mono-num text-slate-900">
            {marketInput.cpor !== null ? formatIDR(marketInput.cpor) : 'Belum diisi'}
          </p>
        </div>
      </section>

      {/* Tabel Konsolidasi Multi-Kamar */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">
            Lembar Distribusi Rate per Tipe Kamar
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Seluruh OTA menggunakan Publish Rate yang identik; Direct Website otomatis lebih murah {directDiscountPct}%.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-xs font-semibold text-slate-700">
                <th className="py-3 px-3 whitespace-nowrap">Tipe Kamar</th>
                <th className="py-3 px-2.5 text-right whitespace-nowrap">Base Rate</th>
                <th className="py-3 px-2.5 text-right whitespace-nowrap">BAR ({summaryRows[0]?.activeTier.label})</th>
                <th className="py-3 px-2.5 text-right whitespace-nowrap">Publish OTA</th>
                <th className="py-3 px-2.5 text-right whitespace-nowrap">Direct Web</th>
                <th className="py-3 px-2.5 text-right whitespace-nowrap">Avg Net OTA</th>
                <th className="py-3 px-2.5 text-right whitespace-nowrap">Direct Margin</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">RevPAR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs sm:text-sm">
              {summaryRows.map((item) => (
                <tr key={item.room.id} className="hover:bg-slate-50">
                  <td className="py-3 px-3 max-w-[220px]">
                    <span className="block font-semibold text-slate-900 truncate">
                      {item.room.code} — {item.room.name}
                    </span>
                    <span className="block text-[11px] text-slate-500 truncate" title={item.room.note}>
                      {item.room.note}
                    </span>
                  </td>
                  <td className="py-3 px-2.5 text-right font-mono-num whitespace-nowrap">
                    {formatIDR(item.room.baseRate)}
                  </td>
                  <td className="py-3 px-2.5 text-right font-mono-num whitespace-nowrap">
                    {formatIDR(item.activeTier.rate)}
                  </td>
                  <td className="py-3 px-2.5 text-right font-mono-num font-bold text-slate-900 whitespace-nowrap">
                    {formatIDR(item.parity.publishRateFinal)}
                  </td>
                  <td className="py-3 px-2.5 text-right font-mono-num font-bold text-emerald-700 whitespace-nowrap">
                    {formatIDR(item.parity.directRateSelected)}
                  </td>
                  <td className="py-3 px-2.5 text-right font-mono-num whitespace-nowrap">
                    {item.avgOtaNet !== null ? (
                      formatIDR(item.avgOtaNet)
                    ) : (
                      <span className="text-xs text-slate-400">Input % OTA</span>
                    )}
                  </td>
                  <td className="py-3 px-2.5 text-right font-mono-num whitespace-nowrap">
                    {item.directMarginRp !== null ? (
                      <span
                        className={
                          item.directMarginRp > 0
                            ? 'text-emerald-700 font-semibold'
                            : 'text-red-700 font-semibold'
                        }
                      >
                        {formatIDR(item.directMarginRp)}{' '}
                        <span className="text-xs">({formatPct(item.directMarginPct)})</span>
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">Input CPOR</span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                    {formatIDR(item.revPar)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Dokumentasi Audit Formula */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
        <h2 className="text-base font-bold text-slate-900">
          Referensi Audit Formula Pricing & Revenue
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-700">
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-1.5">
            <p className="font-semibold text-slate-900">1. BAR by Occupancy (Kumulatif)</p>
            <p className="font-mono-num text-slate-800">
              rate_tier_n = rate_tier_(n-1) × (1 + persentase_tier_n)
            </p>
            <p className="text-slate-600">
              Tier: 0–20% (Base) · 21–30% (+20%) · 31–45% (+20%) · 46–65% (+25%) · 66–75% (+30%) · 76–90% (+35%) · 91%+ (+50%).
            </p>
          </div>
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-1.5">
            <p className="font-semibold text-slate-900">2. OTA Parity & Net Revenue</p>
            <p className="font-mono-num text-slate-800">
              Direct Rate = Publish Rate × (1 − Diskon 5% s.d. 10%)
            </p>
            <p className="font-mono-num text-slate-800">
              Net Revenue OTA = Publish Rate × (1 − Komisi OTA %)
            </p>
          </div>
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-1.5">
            <p className="font-semibold text-slate-900">3. Profit Margin & Floor Rate</p>
            <p className="font-mono-num text-slate-800">
              Gross Contribution Margin = Net Revenue − CPOR
            </p>
            <p className="font-mono-num text-slate-800">
              Floor Rate = [CPOR / (1 − Target%)] / (1 − Max Komisi OTA%)
            </p>
          </div>
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-1.5">
            <p className="font-semibold text-slate-900">4. Indeks Pasar & GOPPAR</p>
            <p className="font-mono-num text-slate-800">
              RevPAR = ADR × Occupancy% · GOPPAR = Operating Profit / Available Rooms
            </p>
            <p className="font-mono-num text-slate-800">
              ARI = (Hotel ADR / CompSet ADR) × 100 · RGI = (Hotel RevPAR / Market RevPAR) × 100
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
