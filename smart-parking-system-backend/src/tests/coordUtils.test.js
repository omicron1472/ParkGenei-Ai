/**
 * coordUtils.test.js
 *
 * Unit tests for src/utils/coordUtils.js
 * Run with: node src/tests/coordUtils.test.js
 * (no external test runner required — plain assert)
 */

const assert = require('assert');
const {
  toLeaflet,
  toGeoJSON,
  toOSRMCoord,
  toGHCoord,
  roundCoord,
  buildRouteCacheKey,
  validateCoords,
} = require('../utils/coordUtils');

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

console.log('\n📐 coordUtils tests\n');

// toLeaflet
test('toLeaflet converts [lng, lat] → [lat, lng]', () => {
  const result = toLeaflet([77.2090, 28.6139]);
  assert.deepStrictEqual(result, [28.6139, 77.2090]);
});

test('toLeaflet handles negative coords', () => {
  const result = toLeaflet([-73.9857, 40.7484]);
  assert.deepStrictEqual(result, [40.7484, -73.9857]);
});

// toGeoJSON
test('toGeoJSON converts {lat,lng} object → [lng, lat]', () => {
  const result = toGeoJSON({ lat: 28.6139, lng: 77.2090 });
  assert.deepStrictEqual(result, [77.2090, 28.6139]);
});

test('toGeoJSON converts [lat, lng] array → [lng, lat]', () => {
  const result = toGeoJSON([28.6139, 77.2090]);
  assert.deepStrictEqual(result, [77.2090, 28.6139]);
});

test('toLeaflet and toGeoJSON are inverse operations', () => {
  const geoJSON = [77.2090, 28.6139];
  const leaflet = toLeaflet(geoJSON);
  const back = toGeoJSON(leaflet);
  assert.deepStrictEqual(back, geoJSON);
});

// toOSRMCoord
test('toOSRMCoord produces "lng,lat" string', () => {
  const result = toOSRMCoord({ lat: 28.6139, lng: 77.2090 });
  assert.strictEqual(result, '77.209,28.6139');
});

// toGHCoord
test('toGHCoord produces "lat,lng" string', () => {
  const result = toGHCoord({ lat: 28.6139, lng: 77.2090 });
  assert.strictEqual(result, '28.6139,77.209');
});

// roundCoord
test('roundCoord rounds to 4 decimal places by default', () => {
  assert.strictEqual(roundCoord(28.61394567), 28.6139);
});

test('roundCoord rounds to custom precision', () => {
  assert.strictEqual(roundCoord(28.61394567, 2), 28.61);
});

// buildRouteCacheKey
test('buildRouteCacheKey produces deterministic key', () => {
  const k1 = buildRouteCacheKey({ lat: 28.6139, lng: 77.209 }, { lat: 28.7, lng: 77.1 }, 'car');
  const k2 = buildRouteCacheKey({ lat: 28.6139, lng: 77.209 }, { lat: 28.7, lng: 77.1 }, 'car');
  assert.strictEqual(k1, k2);
});

test('buildRouteCacheKey differs for different profiles', () => {
  const k1 = buildRouteCacheKey({ lat: 28.6139, lng: 77.209 }, { lat: 28.7, lng: 77.1 }, 'car');
  const k2 = buildRouteCacheKey({ lat: 28.6139, lng: 77.209 }, { lat: 28.7, lng: 77.1 }, 'bike');
  assert.notStrictEqual(k1, k2);
});

test('buildRouteCacheKey with time bucket includes hour', () => {
  const k = buildRouteCacheKey({ lat: 28.6, lng: 77.2 }, { lat: 28.7, lng: 77.1 }, 'car', 8);
  assert.ok(k.includes(':h8'), `Expected :h8 in key, got: ${k}`);
});

// validateCoords
test('validateCoords returns null for valid coords', () => {
  assert.strictEqual(validateCoords(28.6139, 77.209), null);
});

test('validateCoords catches lat > 90', () => {
  assert.ok(validateCoords(91, 77) !== null);
});

test('validateCoords catches lat < -90', () => {
  assert.ok(validateCoords(-91, 77) !== null);
});

test('validateCoords catches lng > 180', () => {
  assert.ok(validateCoords(28, 181) !== null);
});

test('validateCoords catches lng < -180', () => {
  assert.ok(validateCoords(28, -181) !== null);
});

test('validateCoords catches NaN', () => {
  assert.ok(validateCoords(NaN, 77) !== null);
});

// Summary
console.log(`\n${'─'.repeat(40)}`);
console.log(`Total: ${passed + failed}  ✅ Passed: ${passed}  ❌ Failed: ${failed}`);
if (failed > 0) process.exit(1);
