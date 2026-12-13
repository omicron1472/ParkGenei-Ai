/**
 * scoreCalculator.test.js
 *
 * Unit tests for the composite lot scoring algorithm in mapController.js.
 * score = w_time*t_norm + w_price*p_norm + w_avail*(1-avail_norm) + w_walk*walk_norm
 * (lower score is better).
 *
 * Run with: node src/tests/scoreCalculator.test.js
 */

const assert = require('assert');
const { computeScore, DEFAULT_WEIGHTS } = require('../controllers/mapController');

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

console.log('\n📊 scoreCalculator tests\n');

const lotA = { hourlyRate: 50, _availFrac: 0.8, _walkMeters: 100 };
const lotB = { hourlyRate: 100, _availFrac: 0.2, _walkMeters: 500 };

test('computeScore returns object with score and breakdown', () => {
  const result = computeScore(lotA, 600, 1200, 100, 500, 1.0, {});
  assert.strictEqual(typeof result.score, 'number');
  assert.ok(result.score >= 0 && result.score <= 1);
  assert.ok(result.breakdown);
  assert.strictEqual(result.breakdown.travelSeconds, 600);
  assert.strictEqual(result.breakdown.pricePerHour, 50);
});

test('Faster, cheaper, more available, closer lot has lower (better) score', () => {
  const scoreA = computeScore(lotA, 300, 1200, 100, 500, 1.0, {}).score;
  const scoreB = computeScore(lotB, 1200, 1200, 100, 500, 1.0, {}).score;
  assert.ok(scoreA < scoreB, `Expected lot A score (${scoreA}) < lot B score (${scoreB})`);
});

test('Availability inversely affects score (higher availability = lower score)', () => {
  const highAvail = { hourlyRate: 50, _availFrac: 0.9, _walkMeters: 100 };
  const lowAvail  = { hourlyRate: 50, _availFrac: 0.1, _walkMeters: 100 };
  const sHigh = computeScore(highAvail, 600, 1200, 100, 500, 1.0, {}).score;
  const sLow  = computeScore(lowAvail,  600, 1200, 100, 500, 1.0, {}).score;
  assert.ok(sHigh < sLow, `Higher availability should yield lower (better) score`);
});

test('Price directly affects score (higher price = higher score)', () => {
  const cheap     = { hourlyRate: 20,  _availFrac: 0.5, _walkMeters: 100 };
  const expensive = { hourlyRate: 120, _availFrac: 0.5, _walkMeters: 100 };
  const sCheap = computeScore(cheap,     600, 1200, 120, 500, 1.0, {}).score;
  const sExp   = computeScore(expensive, 600, 1200, 120, 500, 1.0, {}).score;
  assert.ok(sCheap < sExp, `Cheaper lot should yield lower (better) score`);
});

test('Custom weights shift priorities (e.g., price-heavy user)', () => {
  const cheapFar = { hourlyRate: 20, _availFrac: 0.5, _walkMeters: 100 };
  const expNear  = { hourlyRate: 100, _availFrac: 0.5, _walkMeters: 100 };

  // When price is weighted 80% and time 10%
  const priceHeavy = { time: 0.1, price: 0.8, availability: 0.05, walk: 0.05 };
  const sCheap = computeScore(cheapFar, 1000, 1000, 100, 500, 1.0, priceHeavy).score;
  const sExp   = computeScore(expNear,  200,  1000, 100, 500, 1.0, priceHeavy).score;
  assert.ok(sCheap < sExp, `Under price-heavy weights, cheaper lot should win despite longer travel`);
});

test('Handles edge cases with zero max denominators without NaN or throwing', () => {
  const lotZero = { hourlyRate: 0, _availFrac: 0, _walkMeters: 0 };
  const res = computeScore(lotZero, 0, 0, 0, 0, 0, {});
  assert.strictEqual(typeof res.score, 'number');
  assert.ok(!isNaN(res.score));
});

console.log(`\n${'─'.repeat(40)}`);
console.log(`Total: ${passed + failed}  ✅ Passed: ${passed}  ❌ Failed: ${failed}`);
if (failed > 0) process.exit(1);
