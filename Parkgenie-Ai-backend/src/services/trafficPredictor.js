/**
 * trafficPredictor.js
 *
 * Estimates traffic congestion and parking availability from the app's OWN
 * historical data (bookings + slots tables in Supabase).
 *
 * ─── Honest disclaimer ───────────────────────────────────────────────────────
 * OpenStreetMap / OSRM / GraphHopper do NOT carry live traffic data.
 * This module uses:
 *   (a) Hour-of-week seasonality  — configurable peak windows
 *   (b) Historical booking demand — from traffic_stats table
 *   (c) Live slot occupancy       — from slots table (current real-time)
 *
 * Responses always include a `method` field explaining what data was used.
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * To plug in a real traffic feed (e.g. TomTom, HERE, GraphHopper custom_model):
 *   1. Create a new provider file (e.g. tomtomTrafficProvider.js) that
 *      implements  getCongestionLevel(lat, lng, at) → {level, multiplier}
 *   2. Import it here and call it inside getCongestionMultiplier() before the
 *      seasonality fallback.
 *   3. Set TRAFFIC_PROVIDER=tomtom in .env.
 */

// Works whether src/config/supabase.js exports the client directly
// (module.exports = supabase) or as a named export (module.exports = { supabase }).
const supabaseModule = require('../config/supabase');
const supabase = supabaseModule.supabase || supabaseModule;

const TRAFFIC_ENABLED = process.env.TRAFFIC_MODEL_ENABLED !== 'false';

// ─── Configurable peak windows ────────────────────────────────────────────────
// Format: { days: [0-6], hours: [startH, endH] }  (endH exclusive)
// 0=Sun, 1=Mon … 6=Sat
const PEAK_WINDOWS = [
  { days: [1, 2, 3, 4, 5], hours: [8, 10] },   // Weekday morning rush
  { days: [1, 2, 3, 4, 5], hours: [17, 20] },  // Weekday evening rush
  { days: [0, 6],           hours: [11, 14] },  // Weekend midday
];

const CONGESTION_THRESHOLDS = {
  high:     0.80,   // ≥80% occupancy predicted
  moderate: 0.55,   // ≥55% occupancy predicted
};

const MULTIPLIER = {
  high:     1.65,
  moderate: 1.35,
  low:      1.00,
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function isInPeakWindow(date) {
  const dow = date.getDay();   // 0=Sun
  const hour = date.getHours();
  return PEAK_WINDOWS.some(
    ({ days, hours: [start, end] }) =>
      days.includes(dow) && hour >= start && hour < end
  );
}

/**
 * Exponential weighted moving average blend.
 * Blends historical average (weight α) with current live occupancy (weight 1-α).
 * Higher α → trust history more; lower α → trust live data more.
 */
function ewmaBlend(historical, live, alpha = 0.6) {
  if (historical == null) return live;
  if (live == null) return historical;
  return alpha * historical + (1 - alpha) * live;
}

// ─── Core functions ───────────────────────────────────────────────────────────

/**
 * Get live occupancy fraction for a parking lot.
 * @param {string} parkingLotId
 * @param {string} [vehicleType]
 * @returns {Promise<{fraction: number, totalSlots: number, occupiedSlots: number}>}
 */
async function getLiveOccupancy(parkingLotId, vehicleType) {
  // Base query: all slots of this lot (optionally filtered by vehicle type)
  const baseQuery = () => {
    let q = supabase
      .from('slots')
      .select('id', { count: 'exact', head: true })
      .eq('lot_id', parkingLotId);
    if (vehicleType) q = q.eq('vehicle_type', vehicleType);
    return q;
  };

  const [totalRes, occupiedRes] = await Promise.all([
    baseQuery(),
    baseQuery().in('status', ['occupied', 'reserved']),
  ]);

  if (totalRes.error) throw totalRes.error;
  if (occupiedRes.error) throw occupiedRes.error;

  const total = totalRes.count || 0;
  const occupied = occupiedRes.count || 0;

  return {
    totalSlots: total,
    occupiedSlots: occupied,
    fraction: total > 0 ? occupied / total : 0,
  };
}

/**
 * Predict availability at a future time using historical traffic_stats.
 * Returns { predictedFreeSlots, predictedOccupancyFraction, confidence }.
 *
 * @param {string} parkingLotId
 * @param {Date}   at
 * @param {string} [vehicleType]
 * @param {{totalSlots, occupiedSlots, fraction}} liveOccupancy
 * @returns {Promise<Object>}
 */
async function predictAvailability(parkingLotId, at, vehicleType, liveOccupancy) {
  const dow = at.getDay();
  const hour = at.getHours();

  // trafficCron stores one row per (lot, day, hour) with vehicle_type = 'all'
  const { data: row, error } = await supabase
    .from('traffic_stats')
    .select('*')
    .eq('lot_id', parkingLotId)
    .eq('vehicle_type', 'all')
    .eq('day_of_week', dow)
    .eq('hour', hour)
    .maybeSingle();
  if (error) throw error;

  // Map snake_case columns back to the camelCase names used below
  const stat = row
    ? { avgOccupancy: row.avg_occupancy, sampleCount: row.sample_count }
    : null;

  let predictedFraction;
  let confidence;
  let methodDetail;

  if (stat && stat.sampleCount >= 3) {
    // Blend historical (EWMA alpha=0.6) with live
    predictedFraction = ewmaBlend(stat.avgOccupancy, liveOccupancy.fraction, 0.6);
    confidence = Math.min(0.9, 0.5 + stat.sampleCount * 0.02); // increases with more samples
    methodDetail = `historical (${stat.sampleCount} samples) blended with live occupancy`;
  } else {
    // No history — fall back to live + peak-window adjustment
    const peakBoost = isInPeakWindow(at) ? 0.15 : 0;
    predictedFraction = Math.min(1, liveOccupancy.fraction + peakBoost);
    confidence = 0.35;
    methodDetail = 'live occupancy + peak-window seasonality (no historical data)';
  }

  const predictedFreeSlots = Math.max(
    0,
    Math.round(liveOccupancy.totalSlots * (1 - predictedFraction))
  );

  return { predictedFraction, predictedFreeSlots, confidence, methodDetail };
}

/**
 * Main export: get congestion multiplier + availability prediction for a lot.
 *
 * @param {string} parkingLotId
 * @param {Date|string} at        ISO string or Date object (when the user will arrive)
 * @param {string} [vehicleType]
 * @returns {Promise<{
 *   congestionLevel: 'low'|'moderate'|'high',
 *   multiplier: number,
 *   predictedFreeSlots: number,
 *   predictedOccupancyFraction: number,
 *   liveOccupiedSlots: number,
 *   liveTotalSlots: number,
 *   confidence: number,
 *   method: string,
 *   dataSource: 'app-history'|'live-only'|'disabled',
 * }>}
 */
async function getCongestionMultiplier(parkingLotId, at, vehicleType) {
  const arrivalTime = at ? new Date(at) : new Date();

  if (!TRAFFIC_ENABLED) {
    return {
      congestionLevel: 'low',
      multiplier: 1.0,
      predictedFreeSlots: null,
      predictedOccupancyFraction: null,
      liveOccupiedSlots: null,
      liveTotalSlots: null,
      confidence: 0,
      method: 'Traffic model disabled (TRAFFIC_MODEL_ENABLED=false)',
      dataSource: 'disabled',
    };
  }

  try {
    const liveOccupancy = await getLiveOccupancy(parkingLotId, vehicleType);
    const prediction = await predictAvailability(
      parkingLotId, arrivalTime, vehicleType, liveOccupancy
    );

    const { predictedFraction, predictedFreeSlots, confidence, methodDetail } = prediction;

    // Determine congestion level from predicted occupancy fraction
    let congestionLevel;
    if (predictedFraction >= CONGESTION_THRESHOLDS.high) {
      congestionLevel = 'high';
    } else if (predictedFraction >= CONGESTION_THRESHOLDS.moderate) {
      congestionLevel = 'moderate';
    } else {
      congestionLevel = 'low';
    }

    const multiplier = MULTIPLIER[congestionLevel];

    return {
      congestionLevel,
      multiplier,
      predictedFreeSlots,
      predictedOccupancyFraction: parseFloat(predictedFraction.toFixed(3)),
      liveOccupiedSlots: liveOccupancy.occupiedSlots,
      liveTotalSlots: liveOccupancy.totalSlots,
      confidence: parseFloat(confidence.toFixed(2)),
      method: methodDetail,
      dataSource: 'app-history',
    };
  } catch (err) {
    console.error('[trafficPredictor] Error:', err.message);
    // Non-fatal: return neutral values
    return {
      congestionLevel: 'low',
      multiplier: 1.0,
      predictedFreeSlots: null,
      predictedOccupancyFraction: null,
      liveOccupiedSlots: null,
      liveTotalSlots: null,
      confidence: 0,
      method: `Prediction error: ${err.message}`,
      dataSource: 'error',
    };
  }
}

module.exports = { getCongestionMultiplier, getLiveOccupancy, PEAK_WINDOWS };