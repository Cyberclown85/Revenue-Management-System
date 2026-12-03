import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { formatIDR, formatPct } from '../utils/pricingEngine';
import {
  SCHEMA_LIMITS,
  validateScenarioInput,
  type SavedPricingScenario,
} from '../utils/firestoreSanitizer';

interface CloudScenariosModuleProps {
  user: User | null;
  authLoading: boolean;
  authError: string | null;
  onSignInWithGoogle: () => void;
  onSignOut: () => void;
  scenarios: SavedPricingScenario[];
  scenariosLoading: boolean;
  cloudBusy: boolean;
  lastWorkspaceSavedMs: number | null;
  activeSummary: {
    roomName: string;
    roomCode: string;
    occupancyPct: number;
    activeTierLabel: string;
    barRate: number;
    publishRate: number;
    directWebRate: number;
    appliedDemandAdjustmentPct: number;
  };
  onSaveWorkspace: () => Promise<void>;
  onCreateScenario: (title: string, notes: string) => Promise<void>;
  onLoadScenario: (scenario: SavedPricingScenario) => void;
  onTransitionStatus: (scenarioId: string, status: 'approved' | 'archived') => Promise<void>;
  onDeleteScenario: (scenarioId: string) => Promise<void>;
}

function formatDateTime(ms: number | null): string {
  if (!ms) return 'Baru saja';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

export const CloudScenariosModule: React.FC<CloudScenariosModuleProps> = ({
  user,
  authLoading,
  authError,
  onSignInWithGoogle,
  onSignOut,
  scenarios,
  scenariosLoading,
  cloudBusy,
  lastWorkspaceSavedMs,
  activeSummary,
  onSaveWorkspace,
  onCreateScenario,
  onLoadScenario,
  onTransitionStatus,
  onDeleteScenario,
}) => {
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'draft' | 'approved' | 'archived'>('all');

  const handleSubmitScenario = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateScenarioInput(title, notes);
    if (!check.valid) {
      setFormError(check.error);
      return;
    }
    setFormError(null);
    await onCreateScenario(check.sanitizedTitle, check.sanitizedNotes);
    setTitle('');
    setNotes('');
  };

  const filteredScenarios =
    statusFilter === 'all'
      ? scenarios
      : scenarios.filter((item) => item.status === statusFilter);

  return (
    <div className="space-y-6">
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Firebase Cloud Firestore</span>
            <span aria-hidden="true">·</span>
            <span>Sinkronisasi Workspace</span>
            <span aria-hidden="true">·</span>
            <span>Arsip Skenario Rate Harian</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Skenario Cloud & Sinkronisasi Workspace
          </h1>
          <p className="text-sm text-slate-600 max-w-3xl">
            Simpan konfigurasi kamar, komisi OTA, CPOR, dan snapshot rate harian ke Firestore secara aman per akun Google agar dapat dibuka kembali lintas perangkat dan diaudit kapan saja.
          </p>
        </div>

        {user ? (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={cloudBusy}
              onClick={() => void onSaveWorkspace()}
              className="px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              ☁️ {cloudBusy ? 'Menyimpan...' : 'Simpan Workspace Aktif'}
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              🚪 Keluar
            </button>
          </div>
        ) : null}
      </section>

      {authError && (
        <div
          role="alert"
          className="p-4 bg-red-50 border border-red-300 rounded-lg text-sm text-red-900"
        >
          ⚠️ {authError}
        </div>
      )}

      {/* Kondisi Belum Login */}
      {!user ? (
        <section className="bg-white border border-slate-200 rounded-lg p-8 max-w-2xl space-y-4">
          <h2 className="text-lg font-bold text-slate-900">
            🔑 Masuk dengan Akun Google untuk Penyimpanan Cloud
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Seluruh kalkulator BAR, OTA Parity, dan Margin Profit tetap dapat digunakan tanpa login. Masuk dengan Google untuk menyimpan workspace aktif secara permanen di Firestore serta mengarsipkan skenario rate harian (Draft, Approved, Archived).
          </p>
          <div className="pt-2">
            <button
              type="button"
              disabled={authLoading}
              onClick={onSignInWithGoogle}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              🔑 {authLoading ? 'Memeriksa sesi...' : 'Masuk dengan Google'}
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Ringkasan Akun & Form Simpan Skenario Baru */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Akun & Ringkasan Snapshot Saat Ini
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Terhubung sebagai{' '}
                  <strong className="text-slate-800">
                    {user.displayName || user.email}
                  </strong>
                </p>
              </div>

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-md text-xs">
                <div className="flex justify-between p-3">
                  <span className="text-slate-500">Tipe Kamar Aktif</span>
                  <span className="font-semibold text-slate-900">
                    {activeSummary.roomCode} — {activeSummary.roomName}
                  </span>
                </div>
                <div className="flex justify-between p-3">
                  <span className="text-slate-500">Okupansi & Tier</span>
                  <span className="font-mono-num font-semibold text-slate-900">
                    {activeSummary.occupancyPct}% ({activeSummary.activeTierLabel})
                  </span>
                </div>
                <div className="flex justify-between p-3">
                  <span className="text-slate-500">BAR Kumulatif</span>
                  <span className="font-mono-num font-semibold text-slate-900">
                    {formatIDR(activeSummary.barRate)}
                  </span>
                </div>
                <div className="flex justify-between p-3">
                  <span className="text-slate-500">Publish OTA / Direct Web</span>
                  <span className="font-mono-num font-semibold text-emerald-700">
                    {formatIDR(activeSummary.publishRate)} / {formatIDR(activeSummary.directWebRate)}
                  </span>
                </div>
                <div className="flex justify-between p-3">
                  <span className="text-slate-500">Demand Adjustment</span>
                  <span className="font-mono-num font-semibold text-slate-900">
                    {formatPct(activeSummary.appliedDemandAdjustmentPct, true)}
                  </span>
                </div>
                <div className="flex justify-between p-3 bg-slate-50">
                  <span className="text-slate-500">Workspace Terakhir Disimpan</span>
                  <span className="font-mono-num text-slate-700">
                    {lastWorkspaceSavedMs ? formatDateTime(lastWorkspaceSavedMs) : 'Belum disimpan'}
                  </span>
                </div>
              </div>
            </div>

            <form
              onSubmit={handleSubmitScenario}
              className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4"
            >
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  💾 Simpan Snapshot Skenario Rate Baru
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Menyimpan seluruh daftar kamar, komisi OTA, biaya CPOR, CompSet, dan rate aktif ke arsip Firestore.
                </p>
              </div>

              <div>
                <label
                  htmlFor="scenario-title"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Judul Skenario (maks. {SCHEMA_LIMITS.SCENARIO_TITLE_MAX} karakter)
                </label>
                <input
                  id="scenario-title"
                  type="text"
                  maxLength={SCHEMA_LIMITS.SCENARIO_TITLE_MAX}
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setFormError(null);
                  }}
                  placeholder="misal: High Season MICE Rakernas — Okupansi 70%"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="scenario-notes"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Catatan Audit / Justifikasi Harga (Opsional, maks. {SCHEMA_LIMITS.SCENARIO_NOTES_MAX} karakter)
                </label>
                <textarea
                  id="scenario-notes"
                  rows={3}
                  maxLength={SCHEMA_LIMITS.SCENARIO_NOTES_MAX}
                  value={notes}
                  onChange={(e) => {
                    setNotes(e.target.value);
                    setFormError(null);
                  }}
                  placeholder="misal: Event instansi kementerian 3 hari, kompetitor rata-rata Rp500rb, direct discount 7%."
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                />
              </div>

              {formError && (
                <p role="alert" className="text-xs font-medium text-red-700">
                  ⚠️ {formError}
                </p>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={cloudBusy}
                  className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  💾 {cloudBusy ? 'Menyimpan...' : 'Simpan Skenario (Draft)'}
                </button>
              </div>
            </form>
          </section>

          {/* Daftar Skenario Tersimpan di Firestore */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Arsip Skenario Pricing ({filteredScenarios.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Klik &ldquo;Muat&rdquo; untuk menerapkan ulang skenario ke kalkulator. Skenario berstatus Archived terkunci permanen untuk keperluan audit.
                </p>
              </div>

              <div
                className="inline-flex items-center bg-slate-100 p-1 rounded-md shrink-0"
                role="group"
                aria-label="Filter Status Skenario"
              >
                {(
                  [
                    { id: 'all', label: 'Semua' },
                    { id: 'draft', label: 'Draft' },
                    { id: 'approved', label: 'Approved' },
                    { id: 'archived', label: 'Archived' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStatusFilter(opt.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      statusFilter === opt.id
                        ? 'bg-white text-slate-900 border border-slate-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {scenariosLoading ? (
              <div className="p-6 space-y-3">
                <div className="h-10 bg-slate-100 rounded animate-pulse" />
                <div className="h-10 bg-slate-100 rounded animate-pulse" />
              </div>
            ) : filteredScenarios.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-800">
                  Belum ada skenario pricing tersimpan
                </p>
                <p className="text-xs text-slate-500">
                  Isi judul skenario di formulir atas dan klik &ldquo;Simpan Skenario (Draft)&rdquo; untuk mencatat lembar harga pertama Anda ke Firestore.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200 text-xs font-semibold text-slate-700">
                      <th className="py-3 px-3 whitespace-nowrap">Skenario & Waktu</th>
                      <th className="py-3 px-2.5 whitespace-nowrap">Kamar & Occ</th>
                      <th className="py-3 px-2.5 text-right whitespace-nowrap">Publish OTA</th>
                      <th className="py-3 px-2.5 text-right whitespace-nowrap">Direct Web</th>
                      <th className="py-3 px-2.5 whitespace-nowrap">Status</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs sm:text-sm">
                    {filteredScenarios.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="py-3 px-3 max-w-[260px]">
                          <span className="block font-semibold text-slate-900 truncate" title={item.title}>
                            {item.title}
                          </span>
                          <span className="block text-[11px] text-slate-500 truncate" title={item.notes}>
                            {item.notes || formatDateTime(item.updatedAtMs)}
                          </span>
                        </td>
                        <td className="py-3 px-2.5 whitespace-nowrap font-mono-num text-xs text-slate-700">
                          {item.roomCode} · {item.occupancyPct}% ({item.activeTierLabel})
                        </td>
                        <td className="py-3 px-2.5 text-right font-mono-num font-bold text-slate-900 whitespace-nowrap">
                          {formatIDR(item.publishRate)}
                        </td>
                        <td className="py-3 px-2.5 text-right font-mono-num font-bold text-emerald-700 whitespace-nowrap">
                          {formatIDR(item.directWebRate)}
                        </td>
                        <td className="py-3 px-2.5 whitespace-nowrap text-xs font-semibold">
                          {item.status === 'draft' && (
                            <span className="text-amber-700">📝 Draft</span>
                          )}
                          {item.status === 'approved' && (
                            <span className="text-emerald-700">✅ Approved</span>
                          )}
                          {item.status === 'archived' && (
                            <span className="text-slate-500">🔒 Archived</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onLoadScenario(item)}
                              className="px-2.5 py-1 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                            >
                              📂 Muat
                            </button>
                            {item.status === 'draft' && (
                              <button
                                type="button"
                                disabled={cloudBusy}
                                onClick={() => void onTransitionStatus(item.id, 'approved')}
                                className="px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded cursor-pointer"
                              >
                                ✅ Setujui
                              </button>
                            )}
                            {item.status !== 'archived' && (
                              <button
                                type="button"
                                disabled={cloudBusy}
                                onClick={() => void onTransitionStatus(item.id, 'archived')}
                                className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded cursor-pointer"
                              >
                                🔒 Arsip
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={cloudBusy}
                              onClick={() => void onDeleteScenario(item.id)}
                              aria-label={`Hapus skenario ${item.title}`}
                              className="px-2 py-1 text-xs text-slate-500 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                            >
                              🗑️
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
