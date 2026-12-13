/**
 * routingService.js — Orchestrator for routing providers.
 *
 * Strategy:
 *   Primary  = GraphHopper  (rich instructions, alternatives, VRP)
 *   Fallback = OSRM         (fast, reliable, matrix, snapping)
 *
 * GraphHopper is called first with a timeout (ROUTING_TIMEOUT_MS).
 * If it throws (timeout, network error, service down) OSRM is used
 * transparently. The result always contains a `provider` field so the
 * frontend can display which engine was used.
 *
 * Cache:
 *   In-memory LRU keyed by rounded coords + profile + (optional) time bucket.
 *   TTL: ROUTE_CACHE_TTL_SEC (default 300 s = 5 min).
 *   The cache is per-process and not shared across cluster workers; for
 *   multi-worker deployments, replace with a Redis adapter behind the same
 *   get/set interface without changing callers.
 */

const { LRUCache } = require('lru-cache');
const ghProvider = require('./graphhopperProvider');
const osrmProvider = require('./osrmProvider');
const { buildRouteCacheKey } = require('../../utils/coordUtils');
const { calculateDistance } = require('../../utils/locationUtil');

const CACHE_TTL_MS = (parseInt(process.env.ROUTE_CACHE_TTL_SEC) || 300) * 1000;

// LRU cache: max 500 entries, TTL per entry
const routeCache = new LRUCache({
  max: 500,
  ttl: CACHE_TTL_MS,
});

/**
 * Get a cached value or compute it.
 * @param {string} key
 * @param {Function} fn  async () => value
 * @returns {Promise<any>}
 */
async function cachedCall(key, fn) {
  if (routeCache.has(key)) {
    return routeCache.get(key);
  }
  const result = await fn();
  routeCache.set(key, result);
  return result;
}

/**
 * Haversine straight-line fallback result.
 * Used when both routing providers fail so the UI always gets something.
 */
function haversineFallback(from, to) {
  const distKm = calculateDistance(from.lat, from.lng, to.lat, to.lng);
  const distM = Math.round(distKm * 1000);
  // Assume 40 km/h average speed for estimation
  const durationSec = Math.round((distKm / 40) * 3600);

  return {
    geometry: {
      type: 'LineString',
      // GeoJSON order: [lng, lat]
      coordinates: [
        [from.lng, from.lat],
        [to.lng, to.lat],
      ],
    },
    distanceMeters: distM,
    durationSeconds: durationSec,
    steps: [],
    alternatives: [],
    provider: 'haversine-fallback',
    fallback: true,
    fallbackReason: 'Both GraphHopper and OSRM are unavailable.',
  };
}

// ─── Public API ────────────────────────────────────────────────────────────────

/**
 * Get a route.  Primary: GraphHopper.  Fallback: OSRM.  Last resort: Haversine.
 *
 * @param {{
 *   from: {lat,lng},
 *   to:   {lat,lng},
 *   profile: 'car'|'bike'|'foot',
 *   alternatives: boolean,
 *   skipCache: boolean,
 * }} params
 * @returns {Promise<RouteResult>}
 */
async function getRoute({ from, to, profile = 'car', alternatives = false, skipCache = false }) {
  const cacheKey = buildRouteCacheKey(from, to, profile);

  if (!skipCache) {
    const cached = routeCache.get(cacheKey);
    if (cached) return { ...cached, cached: true };
  }

  let result;

  try {
    result = await ghProvider.getRoute({ from, to, profile, alternatives });
  } catch (ghErr) {
    console.warn(`[routingService] GraphHopper failed (${ghErr.message}), trying OSRM…`);
    try {
      result = await osrmProvider.getRoute({ from, to, profile, alternatives });
    } catch (osrmErr) {
      console.warn(`[routingService] OSRM also failed (${osrmErr.message}), using Haversine fallback`);
      result = haversineFallback(from, to);
    }
  }

  routeCache.set(cacheKey, result);
  return result;
}

/**
 * Get lightweight ETA (no full geometry needed).
 * Primary: GraphHopper.  Fallback: OSRM.  Last resort: Haversine estimate.
 *
 * @param {{from,to,profile}} params
 * @returns {Promise<ETAResult>}
 */
async function getETA({ from, to, profile = 'car' }) {
  const cacheKey = buildRouteCacheKey(from, to, profile) + ':eta';
  return cachedCall(cacheKey, async () => {
    try {
      return await ghProvider.getETA({ from, to, profile });
    } catch (ghErr) {
      console.warn(`[routingService] GH ETA failed (${ghErr.message}), trying OSRM…`);
      try {
        return await osrmProvider.getETA({ from, to, profile });
      } catch (osrmErr) {
        console.warn(`[routingService] OSRM ETA failed (${osrmErr.message}), Haversine fallback`);
        const fb = haversineFallback(from, to);
        return {
          durationSeconds: fb.durationSeconds,
          distanceMeters: fb.distanceMeters,
          provider: 'haversine-fallback',
          fallback: true,
        };
      }
    }
  });
}

/**
 * Duration/distance matrix.  OSRM only (GH OSS doesn't have /table).
 *
 * @param {{sources, destinations, profile}} params
 * @returns {Promise<MatrixResult>}
 */
async function getMatrix({ sources, destinations, profile = 'car' }) {
  return osrmProvider.getMatrix({ sources, destinations, profile });
}

/**
 * Snap a GPS point to the nearest road.  OSRM only.
 *
 * @param {{point, profile}} params
 * @returns {Promise<SnapResult>}
 */
async function snapToRoad({ point, profile = 'car' }) {
  return osrmProvider.snapToRoad({ point, profile });
}

/**
 * Clear the in-memory route cache (useful for testing).
 */
function clearCache() {
  routeCache.clear();
}

/**
 * Cache stats (for health/debug endpoint).
 */
function cacheStats() {
  return { size: routeCache.size, max: routeCache.max };
}

module.exports = { getRoute, getETA, getMatrix, snapToRoad, clearCache, cacheStats };
