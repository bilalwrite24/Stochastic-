import test from 'node:test';
import assert from 'node:assert/strict';
import {
  boxMullerPair,
  computeTheoreticalMoments,
  estimateHistoricalParameters,
  exportRawPathsCSV,
  logNormalPDF,
  mulberry32,
  normalCDF,
  runMonteCarloGBM,
} from './gbmEngine';

test('normalCDF matches exact standard normal reference quantiles', () => {
  assert.ok(Math.abs(normalCDF(0) - 0.5) < 1e-6);
  assert.ok(Math.abs(normalCDF(1.959964) - 0.975) < 1e-4);
  assert.ok(Math.abs(normalCDF(-1.644854) - 0.05) < 1e-4);
});

test('boxMullerPair produces standard normal variates with mean ~0 and variance ~1', () => {
  const rng = mulberry32(42);
  const samples: number[] = [];
  for (let i = 0; i < 10000; i++) {
    const [z1, z2] = boxMullerPair(rng);
    samples.push(z1, z2);
  }
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  const variance =
    samples.reduce((acc, x) => acc + (x - mean) ** 2, 0) / (samples.length - 1);

  assert.ok(Math.abs(mean) < 0.03, `Expected mean near 0, got ${mean}`);
  assert.ok(Math.abs(variance - 1) < 0.04, `Expected variance near 1, got ${variance}`);
});

test('estimateHistoricalParameters recovers exact annualized drift on deterministic exponential growth', () => {
  const annualRate = 0.12;
  const dt = 1 / 252;
  const prices: number[] = [];
  let p = 100;
  for (let i = 0; i <= 252; i++) {
    prices.push(p);
    p *= Math.exp(annualRate * dt);
  }
  const stats = estimateHistoricalParameters(prices);
  assert.ok(Math.abs(stats.annualizedVolatility) < 1e-9);
  assert.ok(Math.abs(stats.annualizedDrift - annualRate) < 1e-6);
  assert.equal(stats.maxDrawdown, 0);
});

test('Black-Scholes Put-Call parity holds to high precision', () => {
  const s0 = 185;
  const K = 200;
  const r = 0.045;
  const sigma = 0.27;
  const horizonDays = 252;
  const T = horizonDays / 252;

  const theory = computeTheoreticalMoments({
    s0,
    mu: 0.15,
    sigma,
    horizonDays,
    riskFreeRate: r,
    targetPrice: K,
  });

  const lhs = theory.blackScholesCall - theory.blackScholesPut;
  const rhs = s0 - K * Math.exp(-r * T);
  assert.ok(Math.abs(lhs - rhs) < 1e-6, `Put-Call parity mismatch: ${lhs} vs ${rhs}`);
});

test('Monte Carlo GBM converges to analytical E[S_T] and preserves VaR/CVaR ordering', () => {
  const result = runMonteCarloGBM({
    s0: 150,
    mu: 0.14,
    sigma: 0.25,
    horizonDays: 252,
    numPaths: 4000,
    riskFreeRate: 0.042,
    targetPrice: 170,
    antithetic: true,
    seed: 1337,
  });

  const relErrPct = Math.abs(result.empirical.meanRelativeErrorPct);
  assert.ok(
    relErrPct < 1.2,
    `Expected empirical mean within 1.2% of analytical E[S_T], got ${relErrPct}%`
  );

  // Tail risk monotonic ordering: CVaR >= VaR and 99% >= 95%
  assert.ok(result.empirical.var99 >= result.empirical.var95);
  assert.ok(result.empirical.cvar95 >= result.empirical.var95);
  assert.ok(result.empirical.cvar99 >= result.empirical.var99);

  // Monte Carlo Call price matches Black-Scholes within tight SE tolerance
  const bsDiff = Math.abs(result.empirical.mcCallPrice - result.theoretical.blackScholesCall);
  assert.ok(bsDiff < 1.0, `Expected MC Call near BS Call, diff=${bsDiff}`);
});

test('logNormalPDF integrates close to 1 over positive domain', () => {
  const s0 = 100;
  const mu = 0.1;
  const sigma = 0.25;
  const T = 1;
  let integral = 0;
  const dx = 0.5;
  for (let x = 0.5; x <= 400; x += dx) {
    integral += logNormalPDF(x, s0, mu, sigma, T) * dx;
  }
  assert.ok(Math.abs(integral - 1) < 0.01, `Expected PDF integral ~1, got ${integral}`);
});

test('exportRawPathsCSV emits full Day x Path matrix matching terminalPrices', () => {
  const result = runMonteCarloGBM({
    s0: 120,
    mu: 0.1,
    sigma: 0.22,
    horizonDays: 10,
    numPaths: 24,
    riskFreeRate: 0.04,
    targetPrice: 130,
    antithetic: true,
    seed: 99,
  });

  const csv = exportRawPathsCSV(result);
  const rows = csv.trim().split('\n');
  assert.equal(rows.length, 12); // 1 header + 11 daily steps (Day 0..Day 10)

  const header = rows[0].split(',');
  assert.equal(header.length, 26); // Day, TimeYears, Path_1..Path_24
  assert.equal(header[0], 'Day');
  assert.equal(header[1], 'TimeYears');
  assert.equal(header[2], 'Path_1');
  assert.equal(header[25], 'Path_24');

  const day0 = rows[1].split(',');
  assert.equal(day0[0], '0');
  for (let p = 0; p < 24; p++) {
    assert.equal(Number(day0[p + 2]), 120);
  }

  const dayLast = rows[11].split(',');
  assert.equal(dayLast[0], '10');
  for (let p = 0; p < 24; p++) {
    assert.ok(
      Math.abs(Number(dayLast[p + 2]) - result.terminalPrices[p]) < 1e-3,
      `Mismatch at path ${p}: ${dayLast[p + 2]} vs ${result.terminalPrices[p]}`
    );
  }
});
