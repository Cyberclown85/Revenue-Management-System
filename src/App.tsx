import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BarPricingModule } from './components/BarPricingModule';
import { CloudScenariosModule } from './components/CloudScenariosModule';
import { ExecutiveSummaryModule } from './components/ExecutiveSummaryModule';
import { OtaParityModule } from './components/OtaParityModule';
import { ProfitMarketModule } from './components/ProfitMarketModule';
import { auth, googleProvider } from './firebase';
import {
  createPricingScenario,
  deletePricingScenario,
  ensureUserAccountAndProfile,
  saveWorkspaceToCloud,
  subscribeToScenarios,
  subscribeToWorkspace,
  updateScenarioStatus,
} from './services/pricingFirestoreService';
import type {
  CostAndMarketInput,
  ModuleTab,
  OtaChannelInput,
  RoomTypeConfig,
  RoundingMode,
} from './types/pricing';
import type { SavedPricingScenario } from './utils/firestoreSanitizer';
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
    shortDesc: 'Parity, Net Receive & Reverse',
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
  {
    id: 'cloud',
    icon: '☁️',
    label: 'Skenario Cloud',
    shortDesc: 'Simpan & Audit Firestore',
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

  // State Firebase Auth & Firestore Cloud Sync
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [userAccountReady, setUserAccountReady] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [firestoreError, setFirestoreError] = useState<Error | null>(null);
  const [workspaceExists, setWorkspaceExists] = useState<boolean>(false);
  const [lastWorkspaceSavedMs, setLastWorkspaceSavedMs] = useState<number | null>(null);
  const [scenarios, setScenarios] = useState<SavedPricingScenario[]>([]);
  const [scenariosLoading, setScenariosLoading] = useState<boolean>(false);
  const [cloudBusy, setCloudBusy] = useState<boolean>(false);
  const hydratedWorkspaceForUidRef = useRef<string | null>(null);

  // Notifikasi singkat saat sinkronisasi / ekspor berhasil
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Propagasi Firestore permission/fatal errors ke ErrorBoundary
  if (firestoreError) {
    throw firestoreError;
  }

  // Pastikan setiap perpindahan modul selalu dimulai dari bagian atas layar
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [activeTab]);

  // Pantau status autentikasi Firebase
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setAuthError(null);

      if (!nextUser) {
        setUserAccountReady(false);
        setWorkspaceExists(false);
        setLastWorkspaceSavedMs(null);
        setScenarios([]);
        hydratedWorkspaceForUidRef.current = null;
        return;
      }

      try {
        await ensureUserAccountAndProfile(nextUser);
        setUserAccountReady(true);
      } catch (err) {
        setFirestoreError(err instanceof Error ? err : new Error(String(err)));
      }
    });

    return () => unsubscribe();
  }, []);

  // Pasang listener Firestore HANYA setelah auth siap & user terautentikasi
  useEffect(() => {
    if (!authReady || !user || !userAccountReady) {
      return;
    }

    setScenariosLoading(true);

    const unsubWorkspace = subscribeToWorkspace(
      user.uid,
      (cloudData) => {
        if (!cloudData) {
          setWorkspaceExists(false);
          setLastWorkspaceSavedMs(null);
          return;
        }
        setWorkspaceExists(true);
        setLastWorkspaceSavedMs(cloudData.updatedAtMs);

        // Hidrasi state awal 1x saat login agar tidak menimpa input user yang sedang diketik
        if (hydratedWorkspaceForUidRef.current !== user.uid) {
          hydratedWorkspaceForUidRef.current = user.uid;
          if (cloudData.roomTypes.length > 0) {
            setRoomTypes(cloudData.roomTypes);
          }
          if (cloudData.selectedRoomId) {
            setSelectedRoomId(cloudData.selectedRoomId);
          }
          setOccupancyPct(cloudData.occupancyPct);
          setPublishRate(cloudData.publishRate);
          setDirectDiscountPct(cloudData.directDiscountPct);
          setRoundingMode(cloudData.roundingMode);
          setOtaChannels(cloudData.otaChannels);
          if (cloudData.marketInput) {
            setMarketInput(cloudData.marketInput);
          }
        }
      },
      (err) => setFirestoreError(err)
    );

    const unsubScenarios = subscribeToScenarios(
      user.uid,
      (items) => {
        setScenarios(items);
        setScenariosLoading(false);
      },
      (err) => {
        setScenariosLoading(false);
        setFirestoreError(err);
      }
    );

    return () => {
      unsubWorkspace();
      unsubScenarios();
    };
  }, [authReady, user, userAccountReady]);

  const triggerNotice = (message: string) => {
    setActionNotice(message);
    window.setTimeout(() => {
      setActionNotice((current) => (current === message ? null : current));
    }, 4500);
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

  // Handlers Autentikasi Google
  const handleSignInWithGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      triggerNotice('Berhasil masuk dengan akun Google. Penyimpanan cloud Firestore aktif.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk dengan Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(`Gagal autentikasi Google: ${msg}`);
      }
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    try {
      await signOut(auth);
      triggerNotice('Anda telah keluar dari sesi cloud.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Gagal keluar.');
    }
  };

  // Handlers Cloud Firestore
  const handleSaveWorkspaceToCloud = async () => {
    if (!user || !userAccountReady) return;
    setCloudBusy(true);
    try {
      await saveWorkspaceToCloud(user.uid, workspaceExists, {
        selectedRoomId: selectedRoom.id,
        occupancyPct,
        publishRate,
        directDiscountPct,
        roundingMode,
        roomTypes,
        otaChannels,
        marketInput,
      });
      triggerNotice('Workspace aktif berhasil disimpan ke Firebase Firestore.');
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setCloudBusy(false);
    }
  };

  const handleCreateScenario = async (title: string, notes: string) => {
    if (!user || !userAccountReady) return;
    setCloudBusy(true);
    try {
      await createPricingScenario(user.uid, {
        title,
        notes,
        roomName: selectedRoom.name,
        roomCode: selectedRoom.code,
        baseRate: selectedRoom.baseRate,
        occupancyPct,
        activeTierLabel: activeBarTier.label,
        barRate: activeBarTier.rate,
        publishRate: parityResult.publishRateFinal,
        directWebRate: parityResult.directRateSelected,
        directDiscountPct,
        roundingMode,
        appliedDemandAdjustmentPct: marketInput.marketDemandAdjustmentPct,
        selectedRoomId: selectedRoom.id,
        roomTypes,
        otaChannels,
        marketInput,
      });
      triggerNotice(`Skenario "${title}" berhasil disimpan ke Firestore.`);
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setCloudBusy(false);
    }
  };

  const handleLoadScenario = (scenario: SavedPricingScenario) => {
    if (scenario.snapshotPayload?.roomTypes?.length > 0) {
      setRoomTypes(scenario.snapshotPayload.roomTypes);
    }
    if (scenario.snapshotPayload?.selectedRoomId) {
      setSelectedRoomId(scenario.snapshotPayload.selectedRoomId);
    }
    setOccupancyPct(scenario.occupancyPct);
    setPublishRate(scenario.publishRate);
    setDirectDiscountPct(scenario.directDiscountPct);
    setRoundingMode(scenario.roundingMode);
    if (scenario.snapshotPayload?.otaChannels) {
      setOtaChannels(scenario.snapshotPayload.otaChannels);
    }
    if (scenario.snapshotPayload?.marketInput) {
      setMarketInput(scenario.snapshotPayload.marketInput);
    }
    setActiveTab('bar');
    triggerNotice(`Skenario "${scenario.title}" berhasil dimuat ke kalkulator.`);
  };

  const handleTransitionScenarioStatus = async (
    scenarioId: string,
    status: 'approved' | 'archived'
  ) => {
    if (!user || !userAccountReady) return;
    setCloudBusy(true);
    try {
      await updateScenarioStatus(user.uid, scenarioId, status);
      triggerNotice(
        status === 'approved'
          ? 'Status skenario diperbarui menjadi Approved.'
          : 'Skenario diarsipkan dan dikunci permanen.'
      );
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setCloudBusy(false);
    }
  };

  const handleDeleteScenario = async (scenarioId: string) => {
    if (!user || !userAccountReady) return;
    setCloudBusy(true);
    try {
      await deletePricingScenario(user.uid, scenarioId);
      triggerNotice('Skenario berhasil dihapus dari Firestore.');
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setCloudBusy(false);
    }
  };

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

        {/* Panel Akun Google & Sinkronisasi Cloud */}
        <div className="px-4 py-3.5 border-t border-slate-800 text-xs space-y-2.5 bg-slate-900">
          {!user ? (
            <>
              <p className="text-slate-400 leading-snug">
                Masuk dengan Google untuk menyimpan workspace & skenario ke Firestore.
              </p>
              <button
                type="button"
                disabled={!authReady}
                onClick={() => void handleSignInWithGoogle()}
                className="w-full px-3 py-2 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                🔑 Masuk dengan Google
              </button>
            </>
          ) : (
            <>
              <div className="min-w-0">
                <p className="font-semibold text-white truncate" title={user.displayName || user.email || ''}>
                  👤 {user.displayName || 'Akun Google'}
                </p>
                <p className="text-[11px] text-slate-400 truncate" title={user.email || ''}>
                  {user.email}
                </p>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={cloudBusy || !userAccountReady}
                  onClick={() => void handleSaveWorkspaceToCloud()}
                  className="flex-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded transition-colors whitespace-nowrap cursor-pointer"
                >
                  ☁️ Simpan
                </button>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="px-2.5 py-1.5 text-[11px] font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded transition-colors whitespace-nowrap cursor-pointer"
                >
                  🚪 Keluar
                </button>
              </div>
            </>
          )}
        </div>

        {/* Ringkasan Parameter Kerja di Sidebar Bawah */}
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
              occupancyPct={occupancyPct}
              roomTypes={roomTypes}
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
              onNotify={triggerNotice}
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

          {activeTab === 'cloud' && (
            <CloudScenariosModule
              user={user}
              authLoading={!authReady}
              authError={authError}
              onSignInWithGoogle={() => void handleSignInWithGoogle()}
              onSignOut={() => void handleSignOut()}
              scenarios={scenarios}
              scenariosLoading={scenariosLoading}
              cloudBusy={cloudBusy}
              lastWorkspaceSavedMs={lastWorkspaceSavedMs}
              activeSummary={{
                roomName: selectedRoom.name,
                roomCode: selectedRoom.code,
                occupancyPct,
                activeTierLabel: activeBarTier.label,
                barRate: activeBarTier.rate,
                publishRate: parityResult.publishRateFinal,
                directWebRate: parityResult.directRateSelected,
                appliedDemandAdjustmentPct: marketInput.marketDemandAdjustmentPct,
              }}
              onSaveWorkspace={handleSaveWorkspaceToCloud}
              onCreateScenario={handleCreateScenario}
              onLoadScenario={handleLoadScenario}
              onTransitionStatus={handleTransitionScenarioStatus}
              onDeleteScenario={handleDeleteScenario}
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
