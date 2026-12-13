/**
 * coordUtils.js — Centralized coordinate helpers
 *
 * CONVENTION (never deviate from this):
 *   GeoJSON / MongoDB / OSRM  → [longitude, latitude]   (x, y)
 *   Leaflet / HTML display     → [latitude, longitude]   (y, x)
 *
 * All routing providers and controllers must use these helpers
 * instead of hand-rolling conversions.
 */

/**
 * Convert a GeoJSON coordinate pair to a Leaflet LatLng array.
 * @param {[number, number]} geoJsonCoord  [longitude, latitude]
 * @returns {[number, number]}             [latitude, longitude]
 */
const toLeaflet = ([lng, lat]) => [lat, lng];

/**
 * Convert a Leaflet {lat, lng} object (or plain array [lat, lng])
 * to a GeoJSON / OSRM / MongoDB coordinate pair.
 * @param {Object|[number,number]} latLng   {lat, lng} or [lat, lng]
 * @returns {[number, number]}              [longitude, latitude]
 */
const toGeoJSON = (latLng) => {
  if (Array.isArray(latLng)) return [latLng[1], latLng[0]];
  return [latLng.lng, latLng.lat];
};

/**
 * Build an OSRM-style coordinate string "lng,lat" from a {lat, lng} object.
 * OSRM expects longitude first in its URL path parameters.
 * @param {{lat:number, lng:number}} point
 * @returns {string}  "lng,lat"
 */
const toOSRMCoord = ({ lat, lng }) => `${lng},${lat}`;

/**
 * Build a GraphHopper-style "lat,lng" point string.
 * GraphHopper's HTTP API expects latitude first in `point` query params.
 * @param {{lat:number, lng:number}} point
 * @returns {string}  "lat,lng"
 */
const toGHCoord = ({ lat, lng }) => `${lat},${lng}`;

/**
 * Round a coordinate value to `precision` decimal places for cache key use.
 * ~4 decimal places ≈ 11 m precision — fine for route caching.
 * @param {number} val
 * @param {number} [precision=4]
 * @returns {number}
 */
const roundCoord = (val, precision = 4) =>
  Math.round(val * 10 ** precision) / 10 ** precision;

/**
 * Build a deterministic cache key for a route request.
 * Rounds coordinates so nearby requests share a cache entry.
 * @param {{lat:number,lng:number}} from
 * @param {{lat:number,lng:number}} to
 * @param {string} profile
 * @param {number} [timeBucketHour]  hour-of-day bucket (0-23), omit for static cache
 * @returns {string}
 */
const buildRouteCacheKey = (from, to, profile, timeBucketHour) => {
  const f = `${roundCoord(from.lat)},${roundCoord(from.lng)}`;
  const t = `${roundCoord(to.lat)},${roundCoord(to.lng)}`;
  const tb = timeBucketHour != null ? `:h${timeBucketHour}` : '';
  return `route:${f}:${t}:${profile}${tb}`;
};

/**
 * Validate that lat is in [-90, 90] and lng is in [-180, 180].
 * Returns null if valid, or an error message string if invalid.
 * @param {number} lat
 * @param {number} lng
 * @returns {string|null}
 */
const validateCoords = (lat, lng) => {
  if (typeof lat !== 'number' || isNaN(lat) || lat < -90 || lat > 90) {
    return `Invalid latitude: ${lat}. Must be a number in [-90, 90].`;
  }
  if (typeof lng !== 'number' || isNaN(lng) || lng < -180 || lng > 180) {
    return `Invalid longitude: ${lng}. Must be a number in [-180, 180].`;
  }
  return null;
};

module.exports = {
  toLeaflet,
  toGeoJSON,
  toOSRMCoord,
  toGHCoord,
  roundCoord,
  buildRouteCacheKey,
  validateCoords,
};
