import { useEffect, useMemo, useState } from 'react';
import { BarPricingModule } from './components/BarPricingModule';
import { ExecutiveSummaryModule } from './components/ExecutiveSummaryModule';
import { OtaParityModule } from './components/OtaParityModule';
import { ProfitMarketModule } from './components/ProfitMarketModule';
import type {
  CostAndMarketInput,
  ModuleTab,
  OtaChannelInput,
  RoomTypeConfig,
  RoundingMode,
} from './types/pricing';
import {
  calculateCumulativeBarTiers,
  calculateOtaParity,
  calculateProfitAndMarketMetrics,
  DEFAULT_DIRECT_DISCOUNT_PCT,
  DEFAULT_OTA_CHANNELS,
  DEFAULT_ROOM_TYPES,
  formatIDR,
  generateExecutiveCsv,
  getActiveBarTier,
  INITIAL_COST_MARKET_INPUT,
} from './utils/pricingEngine';

const NAV_ITEMS: Array<{ id: ModuleTab; icon: string; label: string; shortDesc: string }> = [
  {
    id: 'bar',
    icon: '📊',
    label: 'BAR Dynamic Pricing',
    shortDesc: '7 Tier Okupansi Kumulatif',
  },
  {
    id: 'ota',
    icon: '⚖️',
    label: 'Kalkulator OTA Parity',
    shortDesc: 'Rate Parity & Direct Web',
  },
  {
    id: 'profit',
    icon: '💹',
    label: 'Margin & Data Pasar',
    shortDesc: 'Profit, CompSet & Demand',
  },
  {
    id: 'summary',
    icon: '📋',
    label: 'Ringkasan & Ekspor',
    shortDesc: 'Matriks Kamar & CSV',
  },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ModuleTab>('bar');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // State Modul 1: BAR by Occupancy
  const [roomTypes, setRoomTypes] = useState<RoomTypeConfig[]>(DEFAULT_ROOM_TYPES);
  const [selectedRoomId, setSelectedRoomId] = useState<string>(DEFAULT_ROOM_TYPES[0].id);
  const [occupancyPct, setOccupancyPct] = useState<number>(55);

  // State Modul 2: OTA Parity
  const [publishRate, setPublishRate] = useState<number>(360_000);
  const [directDiscountPct, setDirectDiscountPct] = useState<number>(DEFAULT_DIRECT_DISCOUNT_PCT);
  const [roundingMode, setRoundingMode] = useState<RoundingMode>('1000');
  const [otaChannels, setOtaChannels] = useState<OtaChannelInput[]>(DEFAULT_OTA_CHANNELS);

  // State Modul 3: Cost Structure, Market CompSet & Demand Trends
  const [marketInput, setMarketInput] = useState<CostAndMarketInput>(INITIAL_COST_MARKET_INPUT);

  // Notifikasi singkat saat sinkronisasi / ekspor berhasil
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Pastikan setiap perpindahan modul selalu dimulai dari bagian atas layar
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [activeTab]);

  const triggerNotice = (message: string) => {
    setActionNotice(message);
    window.setTimeout(() => {
      setActionNotice((current) => (current === message ? null : current));
    }, 4000);
  };

  const selectedRoom = useMemo(
    () => roomTypes.find((r) => r.id === selectedRoomId) ?? roomTypes[0],
    [roomTypes, selectedRoomId]
  );

  // Kalkulasi 7 tier kumulatif BAR untuk tipe kamar aktif
  const barTiers = useMemo(
    () => calculateCumulativeBarTiers(selectedRoom.baseRate),
    [selectedRoom.baseRate]
  );

  const activeBarTier = useMemo(
    () => getActiveBarTier(barTiers, occupancyPct),
    [barTiers, occupancyPct]
  );

  // Kalkulasi OTA Parity
  const parityResult = useMemo(
    () =>
      calculateOtaParity({
        publishRate,
        directDiscountPct,
        roundingMode,
        otaChannels,
        occupancyPct,
        totalAvailableRooms: marketInput.totalAvailableRooms,
      }),
    [
      publishRate,
      directDiscountPct,
      roundingMode,
      otaChannels,
      occupancyPct,
      marketInput.totalAvailableRooms,
    ]
  );

  // Kalkulasi Profit Margin, Data Pasar & Tren Permintaan
  const profitMarketResult = useMemo(
    () =>
      calculateProfitAndMarketMetrics({
        activeBarTier,
        allBarTiers: barTiers,
        occupancyPct,
        directDiscountPct,
        roundingMode,
        otaChannels,
        marketInput,
      }),
    [
      activeBarTier,
      barTiers,
      occupancyPct,
      directDiscountPct,
      roundingMode,
      otaChannels,
      marketInput,
    ]
  );

  // Handlers Modul 1
  const handleUpdateRoomBaseRate = (roomId: string, newBaseRate: number) => {
    setRoomTypes((prev) =>
      prev.map((r) => (r.id === roomId ? { ...r, baseRate: newBaseRate } : r))
    );
  };

  const handleAddRoomType = (room: Omit<RoomTypeConfig, 'id'>) => {
    const newId = `room-${Date.now()}`;
    setRoomTypes((prev) => [...prev, { ...room, id: newId }]);
    setSelectedRoomId(newId);
    triggerNotice(`Tipe kamar ${room.name} (${room.code}) berhasil ditambahkan.`);
  };

  const handleDeleteRoomType = (roomId: string) => {
    if (roomTypes.length <= 1) return;
    const remaining = roomTypes.filter((r) => r.id !== roomId);
    setRoomTypes(remaining);
    if (selectedRoomId === roomId) {
      setSelectedRoomId(remaining[0].id);
    }
  };

  const handleSyncBarToOta = () => {
    setPublishRate(activeBarTier.rate);
    setActiveTab('ota');
    triggerNotice(
      `BAR aktif ${selectedRoom.name} (${formatIDR(activeBarTier.rate)}) disinkronkan sebagai Publish Rate OTA.`
    );
  };

  // Handlers Modul 2
  const handleUpdateOtaCommission = (channelId: string, commissionPct: number | null) => {
    setOtaChannels((prev) =>
      prev.map((ch) => (ch.id === channelId ? { ...ch, commissionPct } : ch))
    );
  };

  const handleAddOtaChannel = (name: string) => {
    const id = `ota-${Date.now()}`;
    setOtaChannels((prev) => [...prev, { id, name, commissionPct: null }]);
    triggerNotice(`Channel OTA ${name} ditambahkan. Silakan input % komisi aktual.`);
  };

  const handleRemoveOtaChannel = (channelId: string) => {
    setOtaChannels((prev) => prev.filter((ch) => ch.id !== channelId));
  };

  // Handlers Modul 3
  const handleLoadSimulationExample = () => {
    // Contoh simulasi eksplisit hanya saat user klik tombol "Muat Simulasi Contoh"
    setOtaChannels((prev) =>
      prev.map((ch) => {
        if (ch.id === 'traveloka') return { ...ch, commissionPct: 18 };
        if (ch.id === 'agoda') return { ...ch, commissionPct: 20 };
        if (ch.id === 'booking') return { ...ch, commissionPct: 15 };
        if (ch.id === 'tiket') return { ...ch, commissionPct: 17 };
        if (ch.id === 'expedia') return { ...ch, commissionPct: 20 };
        return ch;
      })
    );
    setMarketInput({
      cpor: 145_000,
      dailyFixedCost: 14_500_000,
      totalAvailableRooms: 120,
      targetMarginPct: 45,
      competitors: [
        { id: 'comp-1', name: 'Kompetitor A (Setara 4★ MICE)', rate: 520_000 },
        { id: 'comp-2', name: 'Kompetitor B (Korporasi/Gov)', rate: 485_000 },
        { id: 'comp-3', name: 'Kompetitor C (Area Sekitar)', rate: 460_000 },
      ],
      marketOccupancyPct: 68,
      season: 'high',
      dayType: 'weekday',
      segment: 'mice',
      localEvent: 'moderate',
      bookingPace: 'surging',
      marketDemandAdjustmentPct: 15,
      directSharePct: 35,
    });
    setOccupancyPct(70);
    triggerNotice(
      'Data simulasi contoh (CPOR, Fixed Cost, CompSet, & Komisi OTA) dimuat untuk pengujian.'
    );
  };

  const handleResetMarketInputs = () => {
    setMarketInput(INITIAL_COST_MARKET_INPUT);
    setOtaChannels(DEFAULT_OTA_CHANNELS);
    triggerNotice('Input biaya, CompSet, dan komisi OTA dikosongkan kembali.');
  };

  const handleApplyRecommendedRateToOta = () => {
    setPublishRate(profitMarketResult.recommendedDynamicRateFinal);
    setActiveTab('ota');
    triggerNotice(
      `Dynamic Rate (${formatIDR(profitMarketResult.recommendedDynamicRateFinal)}) diterapkan ke Kalkulator OTA Parity.`
    );
  };

  // Ekspor CSV
  const handleExportCsv = () => {
    const csvContent = generateExecutiveCsv({
      roomTypes,
      occupancyPct,
      directDiscountPct,
      roundingMode,
      appliedDemandAdjustmentPct: marketInput.marketDemandAdjustmentPct,
      cpor: marketInput.cpor,
      otaChannels,
    });
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bidakara-pricing-occ-${occupancyPct}pct.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    triggerNotice('File CSV lembar harga berhasil diunduh.');
  };

  const activeNavMeta = NAV_ITEMS.find((item) => item.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Sidebar Navigasi Desktop (Sticky agar brand & menu tetap terlihat saat scroll) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-slate-900 text-slate-100 border-r border-slate-800 overflow-y-auto">
        <div className="px-5 py-5 border-b border-slate-800">
          <div className="text-base font-bold font-display tracking-tight text-white whitespace-nowrap">
            🏨 Bidakara RMS
          </div>
          <p className="mt-1 text-xs text-slate-400">
            E-Commerce Online Distribution
          </p>
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label="Menu Modul Utama">
          {NAV_ITEMS.map((item) => {
            const isActive = item.id === activeTab;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full text-left px-3.5 py-2.5 rounded-md transition-colors cursor-pointer flex items-start gap-3 ${
                  isActive
                    ? 'bg-red-700 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span className="text-base leading-none mt-0.5" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold whitespace-nowrap truncate">
                    {item.label}
                  </span>
                  <span
                    className={`block text-[11px] truncate ${
                      isActive ? 'text-red-100' : 'text-slate-400'
                    }`}
                  >
                    {item.shortDesc}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>

        {/* Ringkasan Parameter Kerja di Sidebar Bawah (data riil state aplikasi) */}
        <div className="p-4 border-t border-slate-800 text-xs space-y-2 bg-slate-950">
          <p className="font-semibold text-slate-300">Konteks Aktif</p>
          <div className="flex justify-between text-slate-400">
            <span>Tipe Kamar</span>
            <span className="font-mono-num text-white">{selectedRoom.code}</span>
          </div>
          <div className="flex justify-between text-slate-400">
            <span>Okupansi</span>
            <span className="font-mono-num text-white">
              {occupancyPct}% ({activeBarTier.label})
            </span>
          </div>
          <div className="flex justify-between text-slate-400">
            <span>BAR Aktif</span>
            <span className="font-mono-num text-white font-semibold">
              {formatIDR(activeBarTier.rate)}
            </span>
          </div>
          <div className="flex justify-between text-slate-400">
            <span>Direct Web</span>
            <span className="font-mono-num text-emerald-400 font-semibold">
              {formatIDR(parityResult.directRateSelected)}
            </span>
          </div>
        </div>
      </aside>

      {/* Wrapper Konten Utama */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb di kiri, 1 tombol aksi utama di kanan */}
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Buka navigasi modul"
              aria-expanded={mobileMenuOpen}
              className="lg:hidden px-2.5 py-1.5 text-sm bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer shrink-0"
            >
              ☰
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="font-bold font-display text-slate-900 whitespace-nowrap shrink-0">
                Bidakara Hospitality
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="text-slate-600 truncate hidden sm:inline">
                {activeNavMeta.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              📥 Ekspor CSV
            </button>
          </div>
        </header>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <nav
            aria-label="Navigasi Mobile"
            className="lg:hidden bg-slate-900 text-white px-4 py-3 border-b border-slate-800 grid grid-cols-2 gap-2"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = item.id === activeTab;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`px-3 py-2.5 text-left text-xs font-semibold rounded-md whitespace-nowrap truncate cursor-pointer ${
                    isActive ? 'bg-red-700 text-white' : 'bg-slate-800 text-slate-200'
                  }`}
                >
                  {item.icon} {item.label}
                </button>
              );
            })}
          </nav>
        )}

        {/* Banner Notifikasi Aksi Singkat */}
        {actionNotice && (
          <div
            role="status"
            aria-live="polite"
            className="bg-emerald-50 border-b border-emerald-200 px-4 sm:px-6 lg:px-8 py-2.5 text-xs font-medium text-emerald-900 flex items-center justify-between gap-4"
          >
            <span>✅ {actionNotice}</span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              aria-label="Tutup notifikasi"
              className="text-emerald-800 hover:text-emerald-950 font-bold cursor-pointer"
            >
              ✖️
            </button>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-5 max-w-[1360px] w-full mx-auto">
          {activeTab === 'bar' && (
            <BarPricingModule
              roomTypes={roomTypes}
              selectedRoomId={selectedRoom.id}
              onSelectRoom={setSelectedRoomId}
              onUpdateRoomBaseRate={handleUpdateRoomBaseRate}
              onAddRoomType={handleAddRoomType}
              onDeleteRoomType={handleDeleteRoomType}
              occupancyPct={occupancyPct}
              onChangeOccupancy={setOccupancyPct}
              tiers={barTiers}
              activeTier={activeBarTier}
              onSyncToOtaParity={handleSyncBarToOta}
              onJumpToProfitAnalysis={() => setActiveTab('profit')}
            />
          )}

          {activeTab === 'ota' && (
            <OtaParityModule
              publishRate={publishRate}
              onChangePublishRate={setPublishRate}
              activeBarRate={activeBarTier.rate}
              activeRoomLabel={`${selectedRoom.code} · ${activeBarTier.label}`}
              directDiscountPct={directDiscountPct}
              onChangeDirectDiscount={setDirectDiscountPct}
              roundingMode={roundingMode}
              onChangeRoundingMode={setRoundingMode}
              otaChannels={otaChannels}
              onUpdateOtaCommission={handleUpdateOtaCommission}
              onAddOtaChannel={handleAddOtaChannel}
              onRemoveOtaChannel={handleRemoveOtaChannel}
              parityResult={parityResult}
              onSyncFromActiveBar={() => {
                setPublishRate(activeBarTier.rate);
                triggerNotice(
                  `Publish Rate disinkronkan ke BAR aktif ${formatIDR(activeBarTier.rate)}.`
                );
              }}
            />
          )}

          {activeTab === 'profit' && (
            <ProfitMarketModule
              activeRoomLabel={`${selectedRoom.code} — ${selectedRoom.name}`}
              activeBarRate={activeBarTier.rate}
              occupancyPct={occupancyPct}
              marketInput={marketInput}
              onChangeMarketInput={setMarketInput}
              result={profitMarketResult}
              onLoadSimulationExample={handleLoadSimulationExample}
              onResetMarketInputs={handleResetMarketInputs}
              onApplyRecommendedRateToOta={handleApplyRecommendedRateToOta}
            />
          )}

          {activeTab === 'summary' && (
            <ExecutiveSummaryModule
              roomTypes={roomTypes}
              occupancyPct={occupancyPct}
              directDiscountPct={directDiscountPct}
              roundingMode={roundingMode}
              otaChannels={otaChannels}
              marketInput={marketInput}
              onExportCsv={handleExportCsv}
            />
          )}
        </main>

        <footer className="px-4 sm:px-6 lg:px-8 py-4 border-t border-slate-200 bg-white text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <span>
            PT HBB Bidakarahospitality · Divisi E-Commerce Online Distribution
          </span>
          <span>
            Formula Pricing & Margin Terbuka untuk Audit Internal
          </span>
        </footer>
      </div>
    </div>
  );
}
