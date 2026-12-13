/**
 * mapController.js
 *
 * Handles all /api/maps/* endpoints.
 *
 * Security rules enforced here:
 *   - Provider URLs and API keys are NEVER returned to the client.
 *   - Input coordinates are validated before any routing call.
 *   - Errors always use the project's standard {success,message} shape.
 *
 * Endpoints:
 *   POST /api/maps/route
 *   POST /api/maps/eta
 *   POST /api/maps/optimize
 *   GET  /api/maps/traffic-prediction
 *   GET  /api/maps/snap
 */

const routingService = require('../services/routing/routingService');
const trafficPredictor = require('../services/trafficPredictor');
const { validateCoords, toLeaflet } = require('../utils/coordUtils');
const { calculateDistance } = require('../utils/locationUtil');
const { formatParkingLot } = require('../utils/dbHelpers');

// Works whether src/config/supabase.js exports the client directly
// (module.exports = supabase) or as a named export (module.exports = { supabase }).
const supabaseModule = require('../config/supabase');
const supabase = supabaseModule.supabase || supabaseModule;

const VALID_PROFILES = ['car', 'bike', 'foot'];

// Default composite score weights for lot optimization
const DEFAULT_WEIGHTS = {
  time:         0.35,
  price:        0.20,
  availability: 0.30,
  walk:         0.15,
};

// ─── Supabase row helpers ─────────────────────────────────────────────────────

/**
 * Extract [lng, lat] from whatever shape the DB layer returns for a location:
 *   - GeoJSON object  { type:'Point', coordinates:[lng,lat] }
 *   - [lng, lat] array
 *   - { lat, lng } / { latitude, longitude } object
 *   - WKT string      "POINT(lng lat)" or "SRID=4326;POINT(lng lat)"
 *   - hex EWKB string (what PostgREST returns for a raw geography column)
 * Returns null if it cannot be parsed.
 */
function extractCoordinates(loc) {
  if (!loc) return null;

  if (Array.isArray(loc) && loc.length >= 2) {
    return [Number(loc[0]), Number(loc[1])];
  }

  if (typeof loc === 'object') {
    if (Array.isArray(loc.coordinates) && loc.coordinates.length >= 2) {
      return [Number(loc.coordinates[0]), Number(loc.coordinates[1])];
    }
    const lat = loc.lat ?? loc.latitude;
    const lng = loc.lng ?? loc.longitude ?? loc.lon;
    if (lat != null && lng != null) return [Number(lng), Number(lat)];
    return null;
  }

  if (typeof loc === 'string') {
    const wkt = loc.match(/POINT\s*\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)/i);
    if (wkt) return [parseFloat(wkt[1]), parseFloat(wkt[2])];

    if (/^[0-9a-f]+$/i.test(loc) && loc.length >= 42) {
      try {
        const buf = Buffer.from(loc, 'hex');
        const littleEndian = buf[0] === 1;
        const type = littleEndian ? buf.readUInt32LE(1) : buf.readUInt32BE(1);
        let offset = 5;
        if (type & 0x20000000) offset += 4; // skip SRID if present
        const x = littleEndian ? buf.readDoubleLE(offset) : buf.readDoubleBE(offset);
        const y = littleEndian ? buf.readDoubleLE(offset + 8) : buf.readDoubleBE(offset + 8);
        return [x, y];
      } catch (e) {
        return null;
      }
    }
  }

  return null;
}

/**
 * Convert a Supabase parking_lots row into the shape the rest of this file
 * expects (same as the old Mongoose document): _id, hourlyRate, name, address,
 * and location = { type:'Point', coordinates:[lng,lat] }.
 */
function normalizeLot(row) {
  let lot = row;
  try {
    lot = (typeof formatParkingLot === 'function' && formatParkingLot(row)) || row;
  } catch (e) {
    lot = row;
  }

  const coords =
    extractCoordinates(lot.location) ||
    extractCoordinates(row.location) ||
    extractCoordinates({ lat: row.lat ?? row.latitude ?? lot.latitude,lng: row.lng ?? row.longitude ?? lot.longitude,});

  return {
    ...lot,
    _id: lot._id ?? lot.id ?? row.id,
    hourlyRate: lot.hourlyRate ?? row.hourly_rate ?? row.hourlyRate,
    location: coords ? { type: 'Point', coordinates: coords } : lot.location,
  };
}

// ─── Validators ───────────────────────────────────────────────────────────────

/**
 * Parse and validate a {lat, lng} object from request body/query.
 * Returns { point, error } — error is a string if invalid, null if OK.
 */
function parsePoint(raw, fieldName) {
  if (!raw || typeof raw !== 'object') {
    return { point: null, error: `${fieldName} must be an object with lat and lng` };
  }
  const lat = parseFloat(raw.lat);
  const lng = parseFloat(raw.lng);
  const err = validateCoords(lat, lng);
  if (err) return { point: null, error: `${fieldName}: ${err}` };
  return { point: { lat, lng }, error: null };
}

// ─── POST /api/maps/route ─────────────────────────────────────────────────────

/**
 * @route   POST /api/maps/route
 * @access  Private (JWT)
 * @body    { from:{lat,lng}, to:{lat,lng}, profile:'car'|'bike'|'foot',
 *            alternatives:boolean, departAt?:ISO }
 * @returns { success, data: { geometry, distanceMeters, durationSeconds, ETA,
 *            steps, alternatives, provider, congestion?, cached } }
 */
exports.getRoute = async (req, res) => {
  try {
    const { from: rawFrom, to: rawTo, profile = 'car', alternatives = false, departAt } = req.body;

    const { point: from, error: fromErr } = parsePoint(rawFrom, 'from');
    if (fromErr) return res.status(400).json({ success: false, message: fromErr });

    const { point: to, error: toErr } = parsePoint(rawTo, 'to');
    if (toErr) return res.status(400).json({ success: false, message: toErr });

    if (!VALID_PROFILES.includes(profile)) {
      return res.status(400).json({
        success: false,
        message: `Invalid profile "${profile}". Must be one of: ${VALID_PROFILES.join(', ')}`,
      });
    }

    const routeResult = await routingService.getRoute({
      from, to, profile,
      alternatives: Boolean(alternatives),
    });

    // Calculate ETA clock time
    const departTime = departAt ? new Date(departAt) : new Date();
    const etaTime = new Date(departTime.getTime() + routeResult.durationSeconds * 1000);

    return res.status(200).json({
      success: true,
      data: {
        geometry: routeResult.geometry,
        distanceMeters: routeResult.distanceMeters,
        durationSeconds: routeResult.durationSeconds,
        ETA: etaTime.toISOString(),
        steps: routeResult.steps,
        alternatives: (routeResult.alternatives || []).map((alt) => ({
          geometry: alt.geometry,
          distanceMeters: alt.distanceMeters,
          durationSeconds: alt.durationSeconds,
          steps: alt.steps,
          provider: alt.provider,
        })),
        provider: routeResult.provider,
        fallback: routeResult.fallback || false,
        fallbackReason: routeResult.fallbackReason || null,
        cached: routeResult.cached || false,
      },
    });
  } catch (err) {
    console.error('[mapController.getRoute]', err);
    return res.status(500).json({ success: false, message: 'Route calculation failed.' });
  }
};

// ─── POST /api/maps/eta ───────────────────────────────────────────────────────

/**
 * @route   POST /api/maps/eta
 * @access  Private (JWT)
 * @body    { from:{lat,lng}, to:{lat,lng}, profile, parkingId?, bookingStartTime? }
 * @returns { success, data: { durationSeconds, distanceMeters, ETA,
 *            etaRange:{min,max}, congestion, arrivalWarning, provider } }
 */
exports.getETA = async (req, res) => {
  try {
    const { from: rawFrom, to: rawTo, profile = 'car', parkingId, bookingStartTime } = req.body;

    const { point: from, error: fromErr } = parsePoint(rawFrom, 'from');
    if (fromErr) return res.status(400).json({ success: false, message: fromErr });

    const { point: to, error: toErr } = parsePoint(rawTo, 'to');
    if (toErr) return res.status(400).json({ success: false, message: toErr });

    if (!VALID_PROFILES.includes(profile)) {
      return res.status(400).json({
        success: false,
        message: `Invalid profile. Must be one of: ${VALID_PROFILES.join(', ')}`,
      });
    }

    // Base ETA from routing service
    const etaResult = await routingService.getETA({ from, to, profile });

    // Traffic adjustment (if parkingId provided)
    let congestion = null;
    let adjustedDurationSeconds = etaResult.durationSeconds;

    if (parkingId) {
      congestion = await trafficPredictor.getCongestionMultiplier(parkingId, new Date());
      adjustedDurationSeconds = Math.round(etaResult.durationSeconds * congestion.multiplier);
    }

    const now = new Date();
    const etaTime = new Date(now.getTime() + adjustedDurationSeconds * 1000);

    // ETA range: ±15% for uncertainty
    const etaMin = new Date(now.getTime() + adjustedDurationSeconds * 0.85 * 1000);
    const etaMax = new Date(now.getTime() + adjustedDurationSeconds * 1.15 * 1000);

    // Arrival warning: will the user arrive after their booking start time?
    let arrivalWarning = false;
    if (bookingStartTime) {
      const bookingStart = new Date(bookingStartTime);
      arrivalWarning = etaTime > bookingStart;
    }

    return res.status(200).json({
      success: true,
      data: {
        durationSeconds: adjustedDurationSeconds,
        baseDurationSeconds: etaResult.durationSeconds,
        distanceMeters: etaResult.distanceMeters,
        ETA: etaTime.toISOString(),
        etaRange: { min: etaMin.toISOString(), max: etaMax.toISOString() },
        congestion: congestion
          ? {
              level: congestion.congestionLevel,
              multiplier: congestion.multiplier,
              predictedFreeSlots: congestion.predictedFreeSlots,
              confidence: congestion.confidence,
              method: congestion.method,
              dataSource: congestion.dataSource,
            }
          : null,
        arrivalWarning,
        provider: etaResult.provider,
        fallback: etaResult.fallback || false,
      },
    });
  } catch (err) {
    console.error('[mapController.getETA]', err);
    return res.status(500).json({ success: false, message: 'ETA calculation failed.' });
  }
};

// ─── POST /api/maps/optimize ──────────────────────────────────────────────────

/**
 * Composite score (lower = better) calculation for a single lot.
 * All components are normalized to [0,1] relative to the candidate set.
 *
 * score = w_time*t_norm + w_price*p_norm + w_avail*(1-avail_norm) + w_walk*walk_norm
 *
 * @param {Object} lot
 * @param {number} travelSeconds   from OSRM matrix
 * @param {number} maxTravelSec    for normalization
 * @param {number} maxPrice        for normalization
 * @param {number} maxWalkM        for normalization
 * @param {number} maxAvailFrac    for normalization
 * @param {Object} weights
 * @returns {{ score, breakdown }}
 */
function computeScore(lot, travelSeconds, maxTravelSec, maxPrice, maxWalkM, maxAvailFrac, weights) {
  const W = { ...DEFAULT_WEIGHTS, ...weights };

  const t_norm = maxTravelSec > 0 ? travelSeconds / maxTravelSec : 0;
  const p_norm = maxPrice > 0 ? (lot.hourlyRate || 0) / maxPrice : 0;
  const avail_norm = maxAvailFrac > 0 ? (lot._availFrac || 0) / maxAvailFrac : 0;
  const walk_norm = maxWalkM > 0 ? (lot._walkMeters || 0) / maxWalkM : 0;

  // availability contributes INVERSELY (more available → better)
  const score = parseFloat(
    (W.time * t_norm + W.price * p_norm + W.availability * (1 - avail_norm) + W.walk * walk_norm).toFixed(4)
  );

  return {
    score,
    breakdown: {
      travelSeconds: Math.round(travelSeconds),
      pricePerHour: lot.hourlyRate,
      availableFraction: parseFloat((lot._availFrac || 0).toFixed(3)),
      walkMeters: Math.round(lot._walkMeters || 0),
      normalizedComponents: {
        time:         parseFloat(t_norm.toFixed(3)),
        price:        parseFloat(p_norm.toFixed(3)),
        availability: parseFloat(avail_norm.toFixed(3)),
        walk:         parseFloat(walk_norm.toFixed(3)),
      },
    },
  };
}

/**
 * @route   POST /api/maps/optimize
 * @access  Private (JWT)
 * @body    {
 *   from: {lat,lng},
 *   vehicleType: 'fourWheeler'|'twoWheeler'|…,
 *   profile: 'car'|'bike'|'foot',
 *   radiusKm?: number,
 *   lotIds?: string[],          // explicit lot IDs instead of radius search
 *   destination?: {lat,lng},    // walking destination after parking
 *   weights?: { time, price, availability, walk },
 * }
 * @returns { success, data: { ranked: LotScore[], bestPick, provider } }
 */
exports.optimizeLots = async (req, res) => {
  try {
    const {
      from: rawFrom,
      vehicleType = 'fourWheeler',
      profile = 'car',
      radiusKm = 5,
      lotIds,
      destination: rawDest,
      weights = {},
    } = req.body;

    const { point: from, error: fromErr } = parsePoint(rawFrom, 'from');
    if (fromErr) return res.status(400).json({ success: false, message: fromErr });

    if (!VALID_PROFILES.includes(profile)) {
      return res.status(400).json({
        success: false,
        message: `Invalid profile. Must be one of: ${VALID_PROFILES.join(', ')}`,
      });
    }

    // 1. Fetch candidate lots
    let lots;
    if (lotIds && Array.isArray(lotIds) && lotIds.length > 0) {
      const { data, error } = await supabase
        .from('parking_lots')
        .select('*')
        .in('id', lotIds)
        .eq('is_active', true);
      if (error) throw error;
      lots = (data || []).map(normalizeLot);
    } else {
      // PostGIS radius search via the nearby_lots() SQL function
      const { data, error } = await supabase.rpc('nearby_lots', {
        lat: from.lat,
        lng: from.lng,
        radius_m: radiusKm * 1000,
      });
      if (error) throw error;
      lots = (data || [])
        .filter((l) => l.is_active !== false) // only active lots
        .slice(0, 20)                         // cap to avoid huge matrix requests
        .map(normalizeLot);
    }

    if (lots.length === 0) {
      return res.status(200).json({
        success: true,
        data: { ranked: [], bestPick: null, message: 'No lots found in radius' },
      });
    }

    // 2. Enrich each lot: available slots + walk distance
    await Promise.all(
      lots.map(async (lot) => {
        const slotQuery = () =>
          supabase
            .from('slots')
            .select('id', { count: 'exact', head: true })
            .eq('lot_id', lot._id)
            .eq('vehicle_type', vehicleType);

        const [totalRes, availableRes] = await Promise.all([
          slotQuery(),
          slotQuery().eq('status', 'available'),
        ]);
        if (totalRes.error) throw totalRes.error;
        if (availableRes.error) throw availableRes.error;

        const total = totalRes.count || 0;
        const available = availableRes.count || 0;

        lot._availFrac = total > 0 ? available / total : 0;
        lot._availableSlots = available;
        lot._totalSlots = total;

        // Walk distance from lot to destination (straight-line Haversine)
        if (rawDest) {
          const { point: dest } = parsePoint(rawDest, 'destination');
          if (dest) {
            const [lng, lat] = lot.location?.coordinates || [lot.longitude, lot.latitude];
            lot._walkMeters = calculateDistance(lat, lng, dest.lat, dest.lng) * 1000;
          }
        }
        lot._walkMeters = lot._walkMeters || 0;
      })
    );

    // 3. OSRM /table for real road travel times from `from` to each lot
    const destinations = lots.map((lot) => {
      const [lng, lat] = lot.location?.coordinates || [0, 0];
      return { lat, lng };
    });

    let travelTimes = lots.map(() => null); // fallback: null = Haversine
    let matrixProvider = 'haversine-fallback';

    try {
      const matrix = await routingService.getMatrix({
        sources: [from],
        destinations,
        profile,
      });
      travelTimes = matrix.durations[0]; // row 0 = from our origin
      matrixProvider = matrix.provider;
    } catch (matrixErr) {
      console.warn('[mapController.optimize] OSRM matrix failed, using Haversine:', matrixErr.message);
      // Haversine fallback for travel time (assume 40 km/h)
      travelTimes = destinations.map(({ lat, lng }) => {
        const distKm = calculateDistance(from.lat, from.lng, lat, lng);
        return Math.round((distKm / 40) * 3600);
      });
    }

    // 4. Compute normalization maxima
    const maxTravelSec = Math.max(...travelTimes.filter((t) => t != null), 1);
    const maxPrice = Math.max(...lots.map((l) => l.hourlyRate || 0), 1);
    const maxWalkM = Math.max(...lots.map((l) => l._walkMeters || 0), 1);
    const maxAvailFrac = Math.max(...lots.map((l) => l._availFrac || 0), 0.001);

    // 5. Score each lot
    const scored = lots.map((lot, i) => {
      const travelSec = travelTimes[i] != null ? travelTimes[i] : maxTravelSec;
      const { score, breakdown } = computeScore(
        lot, travelSec, maxTravelSec, maxPrice, maxWalkM, maxAvailFrac, weights
      );

      const [lng, lat] = lot.location?.coordinates || [0, 0];

      return {
        lotId: lot._id,
        name: lot.name,
        address: lot.address,
        coordinates: { lat, lng },
        hourlyRate: lot.hourlyRate,
        availableSlots: lot._availableSlots,
        totalSlots: lot._totalSlots,
        score,
        breakdown,
        badges: deriveBadges(lot, travelSec, lots, travelTimes),
      };
    });

    // 6. Sort ascending (lower score = better)
    scored.sort((a, b) => a.score - b.score);

    return res.status(200).json({
      success: true,
      data: {
        ranked: scored,
        bestPick: scored[0] || null,
        matrixProvider,
        weights: { ...DEFAULT_WEIGHTS, ...weights },
      },
    });
  } catch (err) {
    console.error('[mapController.optimizeLots]', err);
    return res.status(500).json({ success: false, message: 'Lot optimization failed.' });
  }
};

/**
 * Derive human-readable badge labels for a lot relative to the full set.
 */
function deriveBadges(lot, travelSec, allLots, travelTimes) {
  const badges = [];
  const minTime = Math.min(...travelTimes.filter((t) => t != null));
  const minPrice = Math.min(...allLots.map((l) => l.hourlyRate || Infinity));
  const maxAvail = Math.max(...allLots.map((l) => l._availFrac || 0));

  if (Math.abs(travelSec - minTime) < 30) badges.push('Fastest');
  if (lot.hourlyRate === minPrice) badges.push('Cheapest');
  if (Math.abs((lot._availFrac || 0) - maxAvail) < 0.05) badges.push('Most Available');

  return badges;
}

// ─── GET /api/maps/traffic-prediction ────────────────────────────────────────

/**
 * @route   GET /api/maps/traffic-prediction?parkingId=&at=ISO&vehicleType=
 * @access  optionalAuth
 * @returns { success, data: { congestionLevel, multiplier, predictedFreeSlots,
 *            confidence, method, dataSource } }
 */
exports.getTrafficPrediction = async (req, res) => {
  try {
    const { parkingId, at, vehicleType } = req.query;

    if (!parkingId) {
      return res.status(400).json({ success: false, message: 'parkingId is required.' });
    }

    const { data: lot, error: lotErr } = await supabase
      .from('parking_lots')
      .select('id, name')
      .eq('id', parkingId)
      .maybeSingle();

    // 22P02 = malformed id (not a valid UUID)
    if (lotErr && lotErr.code === '22P02') {
      return res.status(400).json({ success: false, message: 'Invalid parkingId.' });
    }
    if (lotErr) throw lotErr;
    if (!lot) {
      return res.status(404).json({ success: false, message: 'Parking lot not found.' });
    }

    const atDate = at ? new Date(at) : new Date();
    if (isNaN(atDate.getTime())) {
      return res.status(400).json({ success: false, message: 'Invalid "at" date value.' });
    }

    const prediction = await trafficPredictor.getCongestionMultiplier(parkingId, atDate, vehicleType);

    return res.status(200).json({
      success: true,
      data: {
        parkingId,
        parkingName: lot.name,
        atTime: atDate.toISOString(),
        ...prediction,
      },
    });
  } catch (err) {
    console.error('[mapController.getTrafficPrediction]', err);
    return res.status(500).json({ success: false, message: 'Traffic prediction failed.' });
  }
};

// ─── GET /api/maps/snap ───────────────────────────────────────────────────────

/**
 * @route   GET /api/maps/snap?lat=&lng=&profile=
 * @access  optionalAuth
 * @returns { success, data: { location:{lat,lng}, name, distanceMeters, provider } }
 */
exports.snapToRoad = async (req, res) => {
  try {
    const lat = parseFloat(req.query.lat);
    const lng = parseFloat(req.query.lng);
    const profile = req.query.profile || 'car';

    const coordErr = validateCoords(lat, lng);
    if (coordErr) return res.status(400).json({ success: false, message: coordErr });

    if (!VALID_PROFILES.includes(profile)) {
      return res.status(400).json({
        success: false,
        message: `Invalid profile. Must be one of: ${VALID_PROFILES.join(', ')}`,
      });
    }

    const result = await routingService.snapToRoad({ point: { lat, lng }, profile });

    return res.status(200).json({
      success: true,
      data: {
        location: result.location,
        leafletLocation: toLeaflet([result.location.lng, result.location.lat]),
        name: result.name,
        distanceMeters: result.distance,
        provider: result.provider,
      },
    });
  } catch (err) {
    console.error('[mapController.snapToRoad]', err);
    // OSRM snap is best-effort — if it fails, return original coords
    const lat = parseFloat(req.query.lat);
    const lng = parseFloat(req.query.lng);
    if (!isNaN(lat) && !isNaN(lng)) {
      return res.status(200).json({
        success: true,
        data: {
          location: { lat, lng },
          leafletLocation: [lat, lng],
          name: '',
          distanceMeters: 0,
          provider: 'passthrough-fallback',
          fallback: true,
        },
      });
    }
    return res.status(500).json({ success: false, message: 'Road snap failed.' });
  }
};

// ─── GET /api/maps/health ─────────────────────────────────────────────────────

/**
 * @route   GET /api/maps/health
 * @access  Public (no auth)
 * Internal diagnostic — does NOT expose provider URLs or keys.
 */
exports.health = async (req, res) => {
  const { cacheStats } = require('../services/routing/routingService');
  return res.status(200).json({
    success: true,
    data: {
      status: 'ok',
      cache: cacheStats(),
      trafficModelEnabled: process.env.TRAFFIC_MODEL_ENABLED !== 'false',
    },
  });
};

// Exported for unit tests
exports.computeScore = computeScore;
exports.DEFAULT_WEIGHTS = DEFAULT_WEIGHTS;