/**
 * coordUtils.js (Frontend)
 *
 * Centralized coordinate helpers for the frontend.
 *
 * CONVENTION:
 *   GeoJSON / MongoDB / OSRM API  → [longitude, latitude]   (x, y)
 *   Leaflet / HTML display         → [latitude, longitude]   (y, x)
 */

/**
 * Convert [lng, lat] GeoJSON array to [lat, lng] Leaflet tuple.
 * @param {[number, number]} lngLat
 * @returns {[number, number]}
 */
export function toLeaflet(lngLat) {
  if (!Array.isArray(lngLat) || lngLat.length < 2) return [0, 0];
  return [Number(lngLat[1]), Number(lngLat[0])];
}

/**
 * Convert Leaflet coord ([lat, lng] or {lat, lng}) to GeoJSON [lng, lat].
 * @param {[number, number] | {lat: number, lng: number}} input
 * @returns {[number, number]}
 */
export function toGeoJSON(input) {
  if (Array.isArray(input)) {
    return [Number(input[1]), Number(input[0])];
  }
  if (input && typeof input === 'object') {
    return [Number(input.lng ?? input.lon), Number(input.lat)];
  }
  return [0, 0];
}

/**
 * Format meters into human-readable string ("450 m" or "3.2 km").
 * @param {number} meters
 * @returns {string}
 */
export function formatDistance(meters) {
  if (meters == null || isNaN(meters)) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

/**
 * Format seconds into human-readable string ("4 min" or "1 hr 12 min").
 * @param {number} seconds
 * @returns {string}
 */
export function formatDuration(seconds) {
  if (seconds == null || isNaN(seconds)) return '—';
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs} hr ${remMins} min` : `${hrs} hr`;
}

/**
 * Calculate bearing angle (0-360 degrees) between two points for turn/heading display.
 * @param {{lat: number, lng: number}} from
 * @param {{lat: number, lng: number}} to
 * @returns {number} bearing in degrees (0 = North, 90 = East, 180 = South, 270 = West)
 */
export function calculateBearing(from, to) {
  const lat1 = (from.lat * Math.PI) / 180;
  const lat2 = (to.lat * Math.PI) / 180;
  const dLon = ((to.lng - from.lng) * Math.PI) / 180;

  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  const brng = (Math.atan2(y, x) * 180) / Math.PI;
  return (brng + 360) % 360;
}

/**
 * Great-circle distance between two points in meters (Haversine).
 */
export function haversineMeters(from, to) {
  const R = 6371e3; // metres
  const φ1 = (from.lat * Math.PI) / 180;
  const φ2 = (to.lat * Math.PI) / 180;
  const Δφ = ((to.lat - from.lat) * Math.PI) / 180;
  const Δλ = ((to.lng - from.lng) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}
