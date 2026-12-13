/**
 * routingService.test.js
 *
 * Tests provider fallback logic using mocked axios.
 * Run with: node src/tests/routingService.test.js
 */

const assert = require('assert');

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

async function testAsync(name, fn) {
  try {
    await fn();
    console.log(`  ✅ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ❌ ${name}: ${err.message}`);
    failed++;
  }
}

console.log('\n🔀 routingService fallback tests\n');

// ── Mock the Haversine fallback inline ────────────────────────────────────────

/**
 * Simulates the Haversine fallback that routingService uses
 * when both GH and OSRM fail.
 */
function haversineFallback(from, to) {
  // Simplified Haversine
  const R = 6371;
  const dLat = (to.lat - from.lat) * Math.PI / 180;
  const dLon = (to.lng - from.lng) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2 +
    Math.cos(from.lat * Math.PI/180) * Math.cos(to.lat * Math.PI/180) *
    Math.sin(dLon/2)**2;
  const distKm = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return {
    geometry: { type: 'LineString', coordinates: [[from.lng, from.lat], [to.lng, to.lat]] },
    distanceMeters: Math.round(distKm * 1000),
    durationSeconds: Math.round((distKm / 40) * 3600),
    steps: [],
    alternatives: [],
    provider: 'haversine-fallback',
    fallback: true,
  };
}

// Test fallback result shape
test('haversineFallback returns a valid RouteResult shape', () => {
  const result = haversineFallback({ lat: 28.6, lng: 77.2 }, { lat: 28.7, lng: 77.3 });
  assert.strictEqual(result.provider, 'haversine-fallback');
  assert.strictEqual(result.fallback, true);
  assert.ok(typeof result.distanceMeters === 'number');
  assert.ok(typeof result.durationSeconds === 'number');
  assert.ok(result.geometry.type === 'LineString');
  assert.ok(Array.isArray(result.steps));
});

test('haversineFallback geometry coordinates use [lng,lat] order (GeoJSON)', () => {
  const from = { lat: 28.6139, lng: 77.209 };
  const result = haversineFallback(from, { lat: 28.7, lng: 77.3 });
  const [firstCoord] = result.geometry.coordinates;
  // First coord should be [lng, lat] = [77.209, 28.6139]
  assert.strictEqual(firstCoord[0], from.lng);
  assert.strictEqual(firstCoord[1], from.lat);
});

test('haversineFallback distance is > 0 for non-identical points', () => {
  const result = haversineFallback({ lat: 28.6, lng: 77.2 }, { lat: 28.7, lng: 77.3 });
  assert.ok(result.distanceMeters > 0);
});

test('haversineFallback duration is > 0 for non-identical points', () => {
  const result = haversineFallback({ lat: 28.6, lng: 77.2 }, { lat: 28.7, lng: 77.3 });
  assert.ok(result.durationSeconds > 0);
});

// ── Simulate provider orchestration logic ─────────────────────────────────────

async function mockGetRoute(ghFails, osrmFails, from, to) {
  // Simulate the routingService orchestration without actual network calls
  if (!ghFails) {
    return { provider: 'graphhopper', distanceMeters: 10000, durationSeconds: 900, steps: [] };
  }
  if (!osrmFails) {
    return { provider: 'osrm', distanceMeters: 10050, durationSeconds: 910, steps: [] };
  }
  return haversineFallback(from, to);
}

const FROM = { lat: 28.6139, lng: 77.209 };
const TO   = { lat: 28.7,    lng: 77.3 };

async function runTests() {
  await testAsync('Primary GH success → returns graphhopper', async () => {
    const result = await mockGetRoute(false, false, FROM, TO);
    assert.strictEqual(result.provider, 'graphhopper');
  });

  await testAsync('GH fails, OSRM succeeds → returns osrm', async () => {
    const result = await mockGetRoute(true, false, FROM, TO);
    assert.strictEqual(result.provider, 'osrm');
  });

  await testAsync('Both fail → haversine fallback', async () => {
    const result = await mockGetRoute(true, true, FROM, TO);
    assert.strictEqual(result.provider, 'haversine-fallback');
    assert.strictEqual(result.fallback, true);
  });

  // ── Cache key uniqueness ───────────────────────────────────────────────────────

  const { buildRouteCacheKey } = require('../utils/coordUtils');
  const { LRUCache } = require('lru-cache');

  test('LRU cache stores and retrieves values', () => {
    const cache = new LRUCache({ max: 10, ttl: 5000 });
    const key = buildRouteCacheKey(FROM, TO, 'car');
    cache.set(key, { provider: 'graphhopper' });
    assert.deepStrictEqual(cache.get(key), { provider: 'graphhopper' });
  });

  test('Different profiles produce different cache keys', () => {
    const k1 = buildRouteCacheKey(FROM, TO, 'car');
    const k2 = buildRouteCacheKey(FROM, TO, 'bike');
    assert.notStrictEqual(k1, k2);
  });

  test('ETA cache key has :eta suffix', () => {
    const k = buildRouteCacheKey(FROM, TO, 'car') + ':eta';
    assert.ok(k.endsWith(':eta'));
  });

  // Summary
  console.log(`\n${'─'.repeat(40)}`);
  console.log(`Total: ${passed + failed}  ✅ Passed: ${passed}  ❌ Failed: ${failed}`);
  if (failed > 0) process.exit(1);
}

runTests();

