import React, { useState } from 'react';
import type { ComputedBarTier, RoomTypeConfig } from '../types/pricing';
import {
  DEFAULT_BASE_RATE,
  formatIDR,
  formatPct,
  validateNumberInput,
} from '../utils/pricingEngine';

interface BarPricingModuleProps {
  roomTypes: RoomTypeConfig[];
  selectedRoomId: string;
  onSelectRoom: (roomId: string) => void;
  onUpdateRoomBaseRate: (roomId: string, newBaseRate: number) => void;
  onAddRoomType: (room: Omit<RoomTypeConfig, 'id'>) => void;
  onDeleteRoomType: (roomId: string) => void;
  occupancyPct: number;
  onChangeOccupancy: (occ: number) => void;
  tiers: ComputedBarTier[];
  activeTier: ComputedBarTier;
  onSyncToOtaParity: () => void;
  onJumpToProfitAnalysis: () => void;
}

export const BarPricingModule: React.FC<BarPricingModuleProps> = ({
  roomTypes,
  selectedRoomId,
  onSelectRoom,
  onUpdateRoomBaseRate,
  onAddRoomType,
  onDeleteRoomType,
  occupancyPct,
  onChangeOccupancy,
  tiers,
  activeTier,
  onSyncToOtaParity,
  onJumpToProfitAnalysis,
}) => {
  const selectedRoom =
    roomTypes.find((r) => r.id === selectedRoomId) ?? roomTypes[0];

  const [chartOrientation, setChartOrientation] = useState<'vertical' | 'horizontal'>('vertical');
  const [baseRateInput, setBaseRateInput] = useState<string>(String(selectedRoom.baseRate));
  const [baseRateError, setBaseRateError] = useState<string | null>(null);

  const [occInput, setOccInput] = useState<string>(String(occupancyPct));
  const [occError, setOccError] = useState<string | null>(null);

  // State form tambah tipe kamar baru
  const [showAddForm, setShowAddForm] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomCode, setNewRoomCode] = useState('');
  const [newRoomBaseRate, setNewRoomBaseRate] = useState('');
  const [newRoomNote, setNewRoomNote] = useState('');
  const [addFormError, setAddFormError] = useState<string | null>(null);

  // Sinkronkan input saat user berpindah tipe kamar
  const handleSelectRoom = (room: RoomTypeConfig) => {
    onSelectRoom(room.id);
    setBaseRateInput(String(room.baseRate));
    setBaseRateError(null);
  };

  // Validasi dan terapkan perubahan base rate tipe kamar aktif
  const handleBaseRateChange = (raw: string) => {
    setBaseRateInput(raw);
    const check = validateNumberInput(raw, {
      label: 'Base Rate (0–20%)',
      min: 50_000,
      max: 50_000_000,
      allowEmpty: false,
    });
    if (!check.valid || check.value === null) {
      setBaseRateError(check.error);
      return;
    }
    setBaseRateError(null);
    onUpdateRoomBaseRate(selectedRoom.id, check.value);
  };

  const handleOccupancyTextChange = (raw: string) => {
    setOccInput(raw);
    const check = validateNumberInput(raw, {
      label: 'Okupansi Aktual (%)',
      min: 0,
      max: 100,
      allowEmpty: false,
    });
    if (!check.valid || check.value === null) {
      setOccError(check.error);
      return;
    }
    setOccError(null);
    onChangeOccupancy(check.value);
  };

  const handleOccupancySliderChange = (val: number) => {
    setOccInput(String(val));
    setOccError(null);
    onChangeOccupancy(val);
  };

  const handleAddRoomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newRoomName.trim();
    const cleanCode = newRoomCode.trim().toUpperCase();
    if (!cleanName) {
      setAddFormError('Nama tipe kamar wajib diisi.');
      return;
    }
    if (!cleanCode || cleanCode.length > 8) {
      setAddFormError('Kode kamar wajib diisi (maksimal 8 karakter).');
      return;
    }
    const rateCheck = validateNumberInput(newRoomBaseRate, {
      label: 'Base Rate',
      min: 50_000,
      max: 50_000_000,
      allowEmpty: false,
    });
    if (!rateCheck.valid || rateCheck.value === null) {
      setAddFormError(rateCheck.error);
      return;
    }

    onAddRoomType({
      name: cleanName,
      code: cleanCode,
      baseRate: rateCheck.value,
      note: newRoomNote.trim() || 'Base rate custom per tipe kamar',
      roomCount: null,
    });

    setBaseRateInput(String(rateCheck.value));
    setBaseRateError(null);
    setNewRoomName('');
    setNewRoomCode('');
    setNewRoomBaseRate('');
    setNewRoomNote('');
    setAddFormError(null);
    setShowAddForm(false);
  };

  const maxTierRate = tiers[tiers.length - 1]?.rate || 1;

  return (
    <div className="space-y-5">
      {/* Header Bagian & KPI Ringkas BAR Aktif */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Revenue Management System</span>
            <span aria-hidden="true">·</span>
            <span>BAR by Occupancy</span>
            <span aria-hidden="true">·</span>
            <span>Formula Kumulatif 7 Tier</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Dynamic Pricing — Best Available Rate (BAR)
          </h1>
          <p className="text-sm text-slate-600 max-w-3xl">
            Setiap kenaikan tier dihitung kumulatif dari rate tier sebelumnya. Ubah okupansi aktual atau base rate per tipe kamar untuk menghitung ulang seluruh 7 tier secara otomatis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onSyncToOtaParity}
            className="px-4 py-2 text-sm font-medium text-white bg-red-700 hover:bg-red-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            ⚖️ Kirim BAR ke OTA Parity
          </button>
          <button
            type="button"
            onClick={onJumpToProfitAnalysis}
            className="px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            💹 Analisis Margin & Pasar
          </button>
        </div>
      </section>

      {/* Strip 4 Metrik Kunci BAR Aktif (flat 1px divider grid) */}
      <section
        aria-label="Ringkasan BAR Aktif"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
      >
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">
            BAR Aktif ({selectedRoom.code} · Tier {activeTier.label})
          </p>
          <p
            data-testid="active-bar-rate"
            className="mt-1 text-2xl font-bold text-slate-900 font-mono-num"
          >
            {formatIDR(activeTier.rate)}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Base Rate: <span className="font-mono-num">{formatIDR(selectedRoom.baseRate)}</span>
          </p>
        </div>

        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">Okupansi Aktual & Tier</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 font-mono-num">
            {occupancyPct}% <span className="text-base font-semibold text-slate-600">({activeTier.label})</span>
          </p>
          <p className="mt-0.5 text-xs text-slate-500 truncate">
            Tier ini:{' '}
            <span className="font-mono-num font-medium text-slate-800">
              {activeTier.incrementPct === 0 ? 'Base (0%)' : `+${activeTier.incrementPct}% dari tier sblm`}
            </span>
          </p>
        </div>

        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">Kenaikan dari Base Rate</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 font-mono-num">
            +{formatIDR(activeTier.diffFromBaseRp)}
          </p>
          <p className="mt-0.5 text-xs text-slate-600 font-mono-num">
            {formatPct(activeTier.diffFromBasePct, true)} dibanding tier 0–20%
          </p>
        </div>

        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">Kenaikan dari Tier Sebelumnya</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 font-mono-num">
            {activeTier.index === 0 ? 'Rp0' : `+${formatIDR(activeTier.diffFromPrevRp)}`}
          </p>
          <p className="mt-0.5 text-xs text-slate-600 font-mono-num">
            {activeTier.index === 0
              ? 'Tier dasar (0–20%)'
              : `${formatPct(activeTier.diffFromPrevPct, true)} dari ${formatIDR(activeTier.previousRate)}`}
          </p>
        </div>
      </section>

      {/* Kontrol Tipe Kamar & Okupansi Aktual */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Panel Kiri: Tipe Kamar & Custom Base Rate */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                1. Tipe Kamar & Base Rate (Okupansi 0–20%)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Rp200.000 adalah contoh default; sesuaikan base rate untuk masing-masing tipe kamar dan musim.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showAddForm ? '✖️ Tutup Form' : '➕ Tambah Tipe Kamar'}
            </button>
          </div>

          {/* Selector Tipe Kamar */}
          <div className="flex flex-wrap gap-2" role="group" aria-label="Pilih Tipe Kamar">
            {roomTypes.map((room) => {
              const isSelected = room.id === selectedRoom.id;
              return (
                <div key={room.id} className="inline-flex items-center">
                  <button
                    type="button"
                    onClick={() => handleSelectRoom(room)}
                    className={`px-3.5 py-2 text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                      roomTypes.length > 1 ? 'rounded-l-md' : 'rounded-md'
                    } ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {room.code} — {room.name} ({formatIDR(room.baseRate)})
                  </button>
                  {roomTypes.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteRoomType(room.id)}
                      aria-label={`Hapus tipe kamar ${room.name}`}
                      title={`Hapus ${room.name}`}
                      className={`px-2 py-2 text-xs border-y border-r rounded-r-md transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-slate-800 text-slate-200 border-slate-900 hover:bg-red-700 hover:text-white'
                          : 'bg-slate-50 text-slate-500 border-slate-300 hover:bg-red-50 hover:text-red-700'
                      }`}
                    >
                      🗑️
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Form Tambah Tipe Kamar */}
          {showAddForm && (
            <form
              onSubmit={handleAddRoomSubmit}
              className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-3"
            >
              <p className="text-xs font-semibold text-slate-800">
                Tambah Tipe Kamar Custom
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="new-room-name"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Nama Tipe Kamar
                  </label>
                  <input
                    id="new-room-name"
                    type="text"
                    value={newRoomName}
                    onChange={(e) => setNewRoomName(e.target.value)}
                    placeholder="misal: Grand Suite"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-room-code"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Kode Kamar
                  </label>
                  <input
                    id="new-room-code"
                    type="text"
                    value={newRoomCode}
                    onChange={(e) => setNewRoomCode(e.target.value)}
                    placeholder="misal: GRS"
                    maxLength={8}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md uppercase focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-room-base"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Base Rate 0–20% (Rp)
                  </label>
                  <input
                    id="new-room-base"
                    type="text"
                    inputMode="numeric"
                    value={newRoomBaseRate}
                    onChange={(e) => setNewRoomBaseRate(e.target.value)}
                    placeholder="misal: 550000"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md font-mono-num focus:outline-none focus:border-slate-900"
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="new-room-note"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Catatan Periode / Segmen (Opsional)
                </label>
                <input
                  id="new-room-note"
                  type="text"
                  value={newRoomNote}
                  onChange={(e) => setNewRoomNote(e.target.value)}
                  placeholder="misal: High Season Corporate & MICE"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
              </div>
              {addFormError && (
                <p role="alert" className="text-xs font-medium text-red-700">
                  ⚠️ {addFormError}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddForm(false);
                    setAddFormError(null);
                  }}
                  className="px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-100 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
                >
                  Simpan Tipe Kamar
                </button>
              </div>
            </form>
          )}

          {/* Input Base Rate Tipe Kamar Aktif */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
            <div>
              <label
                htmlFor="active-base-rate"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Base Rate Kamar Aktif — {selectedRoom.name} (Rp)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="active-base-rate"
                  type="text"
                  inputMode="numeric"
                  value={baseRateInput}
                  onChange={(e) => handleBaseRateChange(e.target.value)}
                  aria-invalid={baseRateError !== null}
                  className={`w-full px-3 py-2 text-sm font-mono-num bg-white border rounded-md focus:outline-none ${
                    baseRateError
                      ? 'border-red-600 text-red-800'
                      : 'border-slate-300 focus:border-slate-900'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => handleBaseRateChange(String(DEFAULT_BASE_RATE))}
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  title="Kembalikan ke contoh default Rp200.000"
                >
                  Default 200rb
                </button>
              </div>
              {baseRateError ? (
                <p role="alert" className="mt-1.5 text-xs font-medium text-red-700">
                  ⚠️ {baseRateError}
                </p>
              ) : (
                <p className="mt-1.5 text-xs text-slate-500">
                  Catatan: {selectedRoom.note}
                </p>
              )}
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 flex flex-col justify-between">
              <p className="text-xs font-semibold text-slate-700">
                Rumus Kumulatif Tier Aktif ({activeTier.label})
              </p>
              <p className="mt-1.5 text-sm font-mono-num font-semibold text-slate-900 break-words">
                {activeTier.auditFormula}
              </p>
              <p className="mt-1.5 text-xs text-slate-500">
                Formula: <span className="font-mono-num">rate_n = rate_(n-1) × (1 + %_n)</span>
              </p>
            </div>
          </div>
        </div>

        {/* Panel Kanan: Kontrol Okupansi Aktual */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                2. Okupansi Aktual Saat Ini (%)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Geser slider atau ketik angka okupansi (0–100%) untuk menentukan tier BAR yang berlaku.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex-1">
                <label htmlFor="occupancy-slider" className="sr-only">
                  Slider Okupansi Aktual
                </label>
                <input
                  id="occupancy-slider"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={occupancyPct}
                  onChange={(e) => handleOccupancySliderChange(Number(e.target.value))}
                  className="w-full flat-slider"
                />
                <div className="flex justify-between text-[11px] text-slate-400 font-mono-num mt-1.5">
                  <span>0%</span>
                  <span>25%</span>
                  <span>50%</span>
                  <span>75%</span>
                  <span>100%</span>
                </div>
              </div>

              <div className="w-24 shrink-0">
                <label
                  htmlFor="occupancy-number"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  Okupansi %
                </label>
                <input
                  id="occupancy-number"
                  type="text"
                  inputMode="numeric"
                  value={occInput}
                  onChange={(e) => handleOccupancyTextChange(e.target.value)}
                  aria-invalid={occError !== null}
                  className={`w-full px-3 py-2 text-sm font-mono-num font-semibold text-right bg-white border rounded-md focus:outline-none ${
                    occError
                      ? 'border-red-600 text-red-800'
                      : 'border-slate-300 focus:border-slate-900'
                  }`}
                />
              </div>
            </div>

            {occError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                ⚠️ {occError}
              </p>
            )}

            {/* Quick Occupancy Presets per Tier */}
            <div>
              <p className="text-xs font-medium text-slate-600 mb-2">
                Uji cepat batas tier okupansi:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {[15, 25, 40, 55, 70, 82, 95].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleOccupancySliderChange(preset)}
                    className={`px-2.5 py-1.5 text-xs font-mono-num rounded border transition-colors cursor-pointer ${
                      occupancyPct === preset
                        ? 'bg-red-700 text-white border-red-700'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {preset}%
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span>Indikator Tier Aktif</span>
            <span className="inline-flex items-center gap-2 font-semibold text-slate-900">
              <span
                className="inline-block w-3 h-3 rounded-xs shrink-0"
                style={{ backgroundColor: activeTier.solidColor }}
                aria-hidden="true"
              />
              Tier {activeTier.label} ({activeTier.incrementPct === 0 ? 'Base' : `+${activeTier.incrementPct}%`})
            </span>
          </div>
        </div>
      </section>

      {/* Bar Chart Solid-Color BAR by Occupancy */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Grafik BAR by Occupancy — {selectedRoom.name} ({selectedRoom.code})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Sumbu X = Tier Okupansi, Sumbu Y = Rate Final (IDR). Warna solid berbeda per tier; klik batang untuk simulasi okupansi tier tersebut.
            </p>
          </div>

          <div
            className="inline-flex items-center bg-slate-100 p-1 rounded-md shrink-0"
            role="group"
            aria-label="Orientasi Grafik BAR"
          >
            <button
              type="button"
              onClick={() => setChartOrientation('vertical')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                chartOrientation === 'vertical'
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              📊 Vertikal
            </button>
            <button
              type="button"
              onClick={() => setChartOrientation('horizontal')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                chartOrientation === 'horizontal'
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              📶 Horizontal
            </button>
          </div>
        </div>

        {chartOrientation === 'vertical' ? (
          <div className="overflow-x-auto pb-1">
            <div className="min-w-[640px] pt-4">
              <div className="grid grid-cols-7 gap-4 items-end h-56 border-b border-slate-300 px-2">
                {tiers.map((tier) => {
                  const heightPct = Math.max(
                    12,
                    Math.round((tier.rate / maxTierRate) * 100)
                  );
                  const isActive = tier.index === activeTier.index;
                  const targetOcc =
                    tier.index === 6
                      ? 95
                      : Math.round((tier.minOccupancy + tier.maxOccupancy) / 2);

                  return (
                    <div
                      key={tier.label}
                      className="flex flex-col items-center justify-end h-full"
                    >
                      <div className="mb-2 text-center">
                        <span
                          className={`block text-xs font-mono-num ${
                            isActive
                              ? 'font-bold text-red-700'
                              : 'font-semibold text-slate-800'
                          }`}
                        >
                          {formatIDR(tier.rate)}
                        </span>
                        <span className="block text-[11px] font-mono-num text-slate-500">
                          {tier.incrementPct === 0 ? 'Base' : `+${tier.incrementPct}%`}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleOccupancySliderChange(targetOcc)}
                        aria-label={`Pilih tier okupansi ${tier.label} dengan rate ${formatIDR(tier.rate)}`}
                        style={{
                          height: `${heightPct}%`,
                          backgroundColor: tier.solidColor,
                        }}
                        className={`w-full max-w-[84px] rounded-t-md transition-opacity cursor-pointer flex items-start justify-center pt-2 ${
                          isActive
                            ? 'ring-2 ring-offset-2 ring-slate-900 opacity-100'
                            : 'opacity-85 hover:opacity-100'
                        }`}
                      >
                        {isActive && (
                          <span className="text-[10px] font-bold text-white bg-slate-900 px-1.5 py-0.5 rounded">
                            AKTIF
                          </span>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* X-Axis Labels */}
              <div className="grid grid-cols-7 gap-4 px-2 pt-3 text-center">
                {tiers.map((tier) => {
                  const isActive = tier.index === activeTier.index;
                  return (
                    <div key={tier.label}>
                      <span
                        className={`text-xs font-mono-num ${
                          isActive
                            ? 'font-bold text-slate-900 underline underline-offset-4'
                            : 'font-medium text-slate-600'
                        }`}
                      >
                        {tier.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {tiers.map((tier) => {
              const widthPct = Math.max(
                14,
                Math.round((tier.rate / maxTierRate) * 100)
              );
              const isActive = tier.index === activeTier.index;
              const targetOcc =
                tier.index === 6
                  ? 95
                  : Math.round((tier.minOccupancy + tier.maxOccupancy) / 2);

              return (
                <div
                  key={tier.label}
                  className={`grid grid-cols-12 items-center gap-3 p-2 rounded-md ${
                    isActive ? 'bg-slate-100' : ''
                  }`}
                >
                  <div className="col-span-3 sm:col-span-2 text-xs font-mono-num font-semibold text-slate-800">
                    {tier.label}{' '}
                    <span className="text-slate-500 font-normal">
                      ({tier.incrementPct === 0 ? 'Base' : `+${tier.incrementPct}%`})
                    </span>
                  </div>
                  <div className="col-span-6 sm:col-span-7 bg-slate-100 rounded h-8 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => handleOccupancySliderChange(targetOcc)}
                      aria-label={`Pilih tier ${tier.label} rate ${formatIDR(tier.rate)}`}
                      style={{
                        width: `${widthPct}%`,
                        backgroundColor: tier.solidColor,
                      }}
                      className="h-full rounded flex items-center justify-end pr-2.5 text-[11px] font-semibold text-white cursor-pointer hover:opacity-95"
                    >
                      {isActive ? 'AKTIF' : ''}
                    </button>
                  </div>
                  <div className="col-span-3 text-right text-xs sm:text-sm font-mono-num font-bold text-slate-900">
                    {formatIDR(tier.rate)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Tabel Pendamping Audit Kumulatif */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Tabel Audit Kumulatif BAR — {selectedRoom.name}
            </h2>
            <p className="text-xs text-slate-500">
              Transparansi penuh untuk verifikasi manual: setiap tier dihitung dari rate tier tepat sebelumnya.
            </p>
          </div>
          <span className="text-xs font-mono-num text-slate-600">
            Okupansi Aktual: <strong>{occupancyPct}%</strong> · Tier Aktif: <strong>{activeTier.label}</strong>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-xs font-semibold text-slate-700">
                <th className="py-3 px-4 whitespace-nowrap">Tier Okupansi</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Kenaikan Tier</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">BAR Final</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Kenaikan vs Base (Rp / %)</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Kenaikan vs Tier Sblm (Rp / %)</th>
                <th className="py-3 px-4 whitespace-nowrap">Rumus Kumulatif (Audit)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {tiers.map((tier) => {
                const isActive = tier.index === activeTier.index;
                return (
                  <tr
                    key={tier.label}
                    className={
                      isActive
                        ? 'bg-red-50 text-slate-900 font-medium'
                        : 'hover:bg-slate-50 text-slate-700'
                    }
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="inline-flex items-center gap-2 font-mono-num font-semibold">
                        <span
                          className="inline-block w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: tier.solidColor }}
                          aria-hidden="true"
                        />
                        {tier.label}
                        {isActive && (
                          <span className="text-xs font-sans font-bold text-red-700">
                            (Aktif)
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num whitespace-nowrap">
                      {tier.incrementPct === 0 ? 'Base' : `+${tier.incrementPct}%`}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900 whitespace-nowrap">
                      {formatIDR(tier.rate)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num whitespace-nowrap">
                      {tier.index === 0 ? (
                        <span className="text-slate-400">Rp0 (0,0%)</span>
                      ) : (
                        <span>
                          +{formatIDR(tier.diffFromBaseRp)}{' '}
                          <span className="text-xs text-slate-500">
                            ({formatPct(tier.diffFromBasePct, true)})
                          </span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num whitespace-nowrap">
                      {tier.index === 0 ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <span>
                          +{formatIDR(tier.diffFromPrevRp)}{' '}
                          <span className="text-xs text-slate-500">
                            ({formatPct(tier.diffFromPrevPct, true)})
                          </span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-xs text-slate-600 whitespace-nowrap">
                      {tier.auditFormula}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
