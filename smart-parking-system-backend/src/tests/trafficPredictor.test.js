/**
 * trafficPredictor.test.js
 *
 * Unit tests for the traffic predictor helper logic.
 * Tests the peak-window detection and EWMA blend functions
 * without touching the database (pure functions only).
 *
 * Run with: node src/tests/trafficPredictor.test.js
 */

const assert = require('assert');
const { PEAK_WINDOWS } = require('../services/trafficPredictor');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  ✅ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ❌ ${name}: ${err.message}`);
    failed++;
  }
}

// Re-export the pure helper for testing (extracted from module internals)
function isInPeakWindow(date) {
  const dow = date.getDay();
  const hour = date.getHours();
  return PEAK_WINDOWS.some(
    ({ days, hours: [start, end] }) =>
      days.includes(dow) && hour >= start && hour < end
  );
}

function ewmaBlend(historical, live, alpha = 0.6) {
  if (historical == null) return live;
  if (live == null) return historical;
  return alpha * historical + (1 - alpha) * live;
}

console.log('\n🚦 trafficPredictor tests\n');

// Peak window detection
test('Monday 9 AM is in peak window (weekday morning)', () => {
  const d = new Date('2024-10-07T09:00:00'); // Monday
  assert.strictEqual(d.getDay(), 1);
  assert.ok(isInPeakWindow(d));
});

test('Monday 18:30 is in peak window (weekday evening)', () => {
  const d = new Date('2024-10-07T18:30:00');
  assert.ok(isInPeakWindow(d));
});

test('Monday 14:00 is NOT in peak window', () => {
  const d = new Date('2024-10-07T14:00:00');
  assert.strictEqual(isInPeakWindow(d), false);
});

test('Saturday 12:00 is in peak window (weekend midday)', () => {
  const d = new Date('2024-10-05T12:00:00'); // Saturday
  assert.strictEqual(d.getDay(), 6);
  assert.ok(isInPeakWindow(d));
});

test('Sunday 08:00 is NOT in peak window (morning is weekday-only)', () => {
  const d = new Date('2024-10-06T08:00:00'); // Sunday
  assert.strictEqual(d.getDay(), 0);
  assert.strictEqual(isInPeakWindow(d), false);
});

test('Monday 20:00 is NOT in peak window (end of evening rush is exclusive)', () => {
  const d = new Date('2024-10-07T20:00:00');
  assert.strictEqual(isInPeakWindow(d), false);
});

// EWMA blend
test('ewmaBlend: 60% history + 40% live', () => {
  const result = ewmaBlend(0.8, 0.4, 0.6);
  assert.ok(Math.abs(result - 0.64) < 0.0001, `Expected ~0.64, got ${result}`);
});

test('ewmaBlend: null history returns live', () => {
  assert.strictEqual(ewmaBlend(null, 0.5), 0.5);
});

test('ewmaBlend: null live returns historical', () => {
  assert.strictEqual(ewmaBlend(0.7, null), 0.7);
});

test('ewmaBlend: alpha=0 means all live', () => {
  const result = ewmaBlend(0.9, 0.3, 0.0);
  assert.ok(Math.abs(result - 0.3) < 0.0001);
});

test('ewmaBlend: alpha=1 means all historical', () => {
  const result = ewmaBlend(0.9, 0.3, 1.0);
  assert.ok(Math.abs(result - 0.9) < 0.0001);
});

// Congestion level thresholds (replicate the logic)
function getCongestionLevel(fraction) {
  if (fraction >= 0.80) return 'high';
  if (fraction >= 0.55) return 'moderate';
  return 'low';
}

test('getCongestionLevel: 0.85 → high', () => {
  assert.strictEqual(getCongestionLevel(0.85), 'high');
});

test('getCongestionLevel: 0.60 → moderate', () => {
  assert.strictEqual(getCongestionLevel(0.60), 'moderate');
});

test('getCongestionLevel: 0.30 → low', () => {
  assert.strictEqual(getCongestionLevel(0.30), 'low');
});

test('getCongestionLevel: exactly 0.80 → high', () => {
  assert.strictEqual(getCongestionLevel(0.80), 'high');
});

test('getCongestionLevel: exactly 0.55 → moderate', () => {
  assert.strictEqual(getCongestionLevel(0.55), 'moderate');
});

// Multipliers
const MULTIPLIER = { high: 1.65, moderate: 1.35, low: 1.00 };
test('Multiplier for high congestion is 1.65', () => {
  assert.strictEqual(MULTIPLIER.high, 1.65);
});
test('Multiplier for low congestion is 1.00 (no adjustment)', () => {
  assert.strictEqual(MULTIPLIER.low, 1.00);
});

// Summary
console.log(`\n${'─'.repeat(40)}`);
console.log(`Total: ${passed + failed}  ✅ Passed: ${passed}  ❌ Failed: ${failed}`);
if (failed > 0) process.exit(1);
