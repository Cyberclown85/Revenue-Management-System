import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCumulativeBarTiers,
  calculateOtaParity,
  calculateProfitAndMarketMetrics,
  calculateSuggestedDemandAdjustment,
  DEFAULT_BASE_RATE,
  DEFAULT_OTA_CHANNELS,
  generateExecutiveCsv,
  getActiveBarTier,
  INITIAL_COST_MARKET_INPUT,
  roundCurrency,
  validateNumberInput,
} from './pricingEngine';

test('BAR by Occupancy menghitung 7 tier secara KUMULATIF sesuai tabel acuan Rp200.000', () => {
  const tiers = calculateCumulativeBarTiers(DEFAULT_BASE_RATE);
  assert.equal(tiers.length, 7);

  // Verifikasi persis setiap angka di spesifikasi TOOL 2
  const expectedRates = [200000, 240000, 288000, 360000, 468000, 631800, 947700];
  tiers.forEach((tier, idx) => {
    assert.equal(
      tier.rate,
      expectedRates[idx],
      `Tier ${tier.label} seharusnya ${expectedRates[idx]}, didapat ${tier.rate}`
    );
  });

  // Verifikasi tier 91%+ naik +373.85% dari base (Rp747.700) dan +50% dari tier sebelumnya (Rp315.900)
  assert.equal(tiers[6].diffFromBaseRp, 747700);
  assert.equal(tiers[6].diffFromPrevRp, 315900);
  assert.equal(tiers[6].diffFromPrevPct, 50);
  assert.ok(tiers[6].auditFormula.includes('631.800'));
});

test('BAR by Occupancy menghitung ulang kumulatif saat base rate custom per tipe kamar berubah', () => {
  const tiers = calculateCumulativeBarTiers(500000);
  assert.equal(tiers[0].rate, 500000);
  assert.equal(tiers[1].rate, 600000); // 500k * 1.20
  assert.equal(tiers[2].rate, 720000); // 600k * 1.20
  assert.equal(tiers[3].rate, 900000); // 720k * 1.25
  assert.equal(tiers[4].rate, 1170000); // 900k * 1.30
  assert.equal(tiers[5].rate, 1579500); // 1170k * 1.35
  assert.equal(tiers[6].rate, 2369250); // 1579.5k * 1.50
});

test('getActiveBarTier memetakan seluruh batas okupansi 0-100% dengan tepat', () => {
  const tiers = calculateCumulativeBarTiers(200000);
  assert.equal(getActiveBarTier(tiers, 0).label, '0–20%');
  assert.equal(getActiveBarTier(tiers, 20).label, '0–20%');
  assert.equal(getActiveBarTier(tiers, 21).label, '21–30%');
  assert.equal(getActiveBarTier(tiers, 30).label, '21–30%');
  assert.equal(getActiveBarTier(tiers, 31).label, '31–45%');
  assert.equal(getActiveBarTier(tiers, 46).label, '46–65%');
  assert.equal(getActiveBarTier(tiers, 66).label, '66–75%');
  assert.equal(getActiveBarTier(tiers, 76).label, '76–90%');
  assert.equal(getActiveBarTier(tiers, 91).label, '91%+');
  assert.equal(getActiveBarTier(tiers, 100).label, '91%+');
});

test('OTA Parity menjaga harga OTA identik, Direct Web lebih murah (5%-10%), dan tidak mengasumsikan komisi kosong', () => {
  const result = calculateOtaParity({
    publishRate: 500000,
    directDiscountPct: 7,
    roundingMode: '1000',
    otaChannels: DEFAULT_OTA_CHANNELS,
  });

  // Semua OTA memiliki Publish Rate sama persis (500.000)
  const otaRows = result.rows.filter((r) => !r.isDirect);
  assert.equal(otaRows.length, DEFAULT_OTA_CHANNELS.length);
  for (const row of otaRows) {
    assert.equal(row.displayedRate, 500000);
    // Komisi belum diisi -> netRevenue WAJIB null (tidak diasumsikan!)
    assert.equal(row.commissionPct, null);
    assert.equal(row.netRevenue, null);
  }

  // Direct Web Rate 7% dari 500.000 = 465.000, rentang 5% = 475.000, 10% = 450.000
  assert.equal(result.directRateSelected, 465000);
  assert.equal(result.directRateMin5, 475000);
  assert.equal(result.directRateDefault7, 465000);
  assert.equal(result.directRateMax10, 450000);
  assert.ok(result.directRateSelected < result.publishRateFinal);
  assert.equal(result.gapOtaVsDirectRp, 35000);
});

test('OTA Parity menghitung Net Revenue dan mengidentifikasi channel paling menguntungkan saat komisi diisi', () => {
  const result = calculateOtaParity({
    publishRate: 600000,
    directDiscountPct: 7,
    roundingMode: '5000',
    otaChannels: [
      { id: 'traveloka', name: 'Traveloka', commissionPct: 18 },
      { id: 'agoda', name: 'Agoda', commissionPct: 20 },
      { id: 'booking', name: 'Booking.com', commissionPct: 15 },
    ],
  });

  // Publish 600k, Direct 7% = 558k -> dibulatkan ke kelipatan 5.000 = 560.000
  assert.equal(result.directRateSelected, 560000);
  const traveloka = result.rows.find((r) => r.id === 'traveloka');
  const booking = result.rows.find((r) => r.id === 'booking');
  assert.equal(traveloka?.netRevenue, 492000); // 600k * 0.82
  assert.equal(booking?.netRevenue, 510000); // 600k * 0.85
  assert.equal(result.bestNetChannelName, 'Direct Website (Bidakara Official)');
});

test('roundCurrency bekerja presisi untuk kelipatan Rp1.000, Rp5.000, dan tanpa pembulatan', () => {
  assert.equal(roundCurrency(468300, '1000'), 468000);
  assert.equal(roundCurrency(468600, '1000'), 469000);
  assert.equal(roundCurrency(468600, '5000'), 470000);
  assert.equal(roundCurrency(467400, '5000'), 465000);
  assert.equal(roundCurrency(468321.4, 'none'), 468321);
});

test('Profit Margin & Market Engine menghitung ADR, RevPAR, GOPPAR, ARI, RGI, Break-even, dan Floor Rate otomatis', () => {
  const tiers = calculateCumulativeBarTiers(300000);
  const activeTier = getActiveBarTier(tiers, 70); // 66-75% -> 300k * 1.2 * 1.2 * 1.25 * 1.3 = 702.000
  assert.equal(activeTier.rate, 702000);

  const marketResult = calculateProfitAndMarketMetrics({
    activeBarTier: activeTier,
    allBarTiers: tiers,
    occupancyPct: 70,
    directDiscountPct: 7,
    roundingMode: '1000',
    otaChannels: [
      { id: 'traveloka', name: 'Traveloka', commissionPct: 18 },
      { id: 'agoda', name: 'Agoda', commissionPct: 20 },
    ],
    marketInput: {
      ...INITIAL_COST_MARKET_INPUT,
      cpor: 150000,
      dailyFixedCost: 15000000,
      totalAvailableRooms: 100,
      targetMarginPct: 40,
      competitors: [
        { id: 'c1', name: 'Comp A', rate: 750000 },
        { id: 'c2', name: 'Comp B', rate: 650000 },
      ],
      marketOccupancyPct: 65,
      season: 'high',
      dayType: 'weekday',
      segment: 'mice',
      localEvent: 'major',
      bookingPace: 'surging',
      marketDemandAdjustmentPct: 0,
      directSharePct: 30,
    },
  });

  assert.equal(marketResult.recommendedDynamicRateFinal, 702000);
  assert.equal(marketResult.compSetAvgRate, 700000);
  assert.ok(marketResult.ariIndex !== null && Math.abs(marketResult.ariIndex - 100.2857) < 0.05);
  assert.ok(marketResult.rgiIndex !== null && marketResult.rgiIndex > 100);
  assert.equal(marketResult.hotelRevPar, Math.round(702000 * 0.7));
  assert.ok(marketResult.hotelGoppar !== null && marketResult.hotelGoppar > 0);
  assert.ok(marketResult.minimumFloorRate !== null);
  // Floor rate: requiredNet = 150000 / (1 - 0.40) = 250000; worstComm 20% -> 250000 / 0.8 = 312500 -> round 1000 = 313000
  assert.equal(marketResult.minimumFloorRate, 313000);
  assert.equal(marketResult.isBelowFloorRate, false);
  assert.equal(marketResult.tierSensitivity.length, 7);
});

test('Validasi angka menolak input negatif, NaN, atau di luar batas tanpa gagal diam-diam', () => {
  assert.equal(validateNumberInput('', { label: 'Base Rate', allowEmpty: false }).valid, false);
  assert.equal(validateNumberInput('', { label: 'Komisi OTA', allowEmpty: true }).value, null);
  assert.equal(validateNumberInput('-100', { label: 'Base Rate', min: 1 }).valid, false);
  assert.equal(validateNumberInput('105', { label: 'Okupansi', min: 0, max: 100 }).valid, false);
  assert.equal(validateNumberInput('abc', { label: 'CPOR' }).valid, false);
  assert.equal(validateNumberInput('250000', { label: 'Base Rate', min: 10000 }).value, 250000);
});

test('Saran penyesuaian demand dan ekspor CSV menghasilkan output valid', () => {
  const suggestion = calculateSuggestedDemandAdjustment({
    season: 'peak',
    dayType: 'weekday',
    segment: 'mice',
    localEvent: 'major',
    bookingPace: 'surging',
  });
  assert.equal(suggestion.totalPct, 42); // 18 + 4 + 12 + 8

  const csv = generateExecutiveCsv({
    roomTypes: [{ id: 's1', name: 'Superior Room', code: 'SUP', baseRate: 200000, note: '', roomCount: 50 }],
    occupancyPct: 70,
    directDiscountPct: 7,
    roundingMode: '1000',
    appliedDemandAdjustmentPct: 0,
    cpor: 120000,
    otaChannels: DEFAULT_OTA_CHANNELS,
  });
  assert.ok(csv.includes('Superior Room'));
  assert.ok(csv.includes('468000'));
});
