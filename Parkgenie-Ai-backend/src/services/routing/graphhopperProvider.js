/**
 * graphhopperProvider.js
 *
 * Calls the GraphHopper Routing API (self-hosted or cloud).
 * Self-hosted: http://localhost:8989  (set GRAPHHOPPER_URL)
 * Cloud:       https://graphhopper.com/api/1 + GRAPHHOPPER_API_KEY
 *
 * Profile mapping:
 *   car  → car
 *   bike → bike
 *   foot → foot
 *
 * GraphHopper uses latitude-first "point" query params: "lat,lng"
 * and returns GeoJSON geometry already in [lng,lat] order when
 * points_encoded=false is set.
 */

const axios = require('axios');
const RoutingProviderBase = require('./routingProvider');
const { toGHCoord } = require('../../utils/coordUtils');

const GH_URL = (process.env.GRAPHHOPPER_URL || 'http://localhost:8989').replace(/\/$/, '');
const GH_KEY = process.env.GRAPHHOPPER_API_KEY || '';
const TIMEOUT = parseInt(process.env.ROUTING_TIMEOUT_MS) || 8000;

// Map our profile names to GraphHopper vehicle names
const PROFILE_MAP = {
  car: 'car',
  bike: 'bike',
  foot: 'foot',
};

/**
 * Parse GraphHopper path object into our canonical Step shape.
 * GH returns instructions[].sign for maneuver type.
 * @param {Object} path
 * @returns {Object[]}
 */
function parseSteps(path) {
  if (!path.instructions) return [];
  return path.instructions.map((instr) => ({
    instruction: instr.text || '',
    distanceMeters: Math.round(instr.distance || 0),
    durationSeconds: Math.round((instr.time || 0) / 1000),
    maneuverType: signToManeuverType(instr.sign),
    // GH stores the interval into the points array; grab the start point
    location: path.points && path.points.coordinates
      ? (path.points.coordinates[instr.interval[0]] || null)
      : null,
  }));
}

function signToManeuverType(sign) {
  // GH sign codes: https://docs.graphhopper.com/#tag/Routing-API/operation/getRoute
  const map = {
    '-98': 'u-turn',
    '-8': 'left-u-turn',
    '-7': 'keep-left',
    '-6': 'leave-roundabout',
    '-3': 'turn-sharp-left',
    '-2': 'turn-left',
    '-1': 'turn-slight-left',
    '0': 'continue',
    '1': 'turn-slight-right',
    '2': 'turn-right',
    '3': 'turn-sharp-right',
    '4': 'finish',
    '5': 'via-reached',
    '6': 'use-roundabout',
    '7': 'keep-right',
  };
  return map[String(sign)] || 'continue';
}

/**
 * Convert a GH path into our canonical RouteResult shape.
 */
function pathToRouteResult(path) {
  // GH returns geometry as encoded polyline by default; we request points_encoded=false
  // so geometry arrives as GeoJSON LineString with [lng,lat] coords.
  return {
    geometry: path.points || null,
    distanceMeters: Math.round(path.distance || 0),
    durationSeconds: Math.round((path.time || 0) / 1000),
    steps: parseSteps(path),
    provider: 'graphhopper',
  };
}

class GraphHopperProvider extends RoutingProviderBase {
  /**
   * @param {{from,to,profile,alternatives}} params
   * @returns {Promise<import('./routingProvider').RouteResult>}
   */
  async getRoute({ from, to, profile = 'car', alternatives = false }) {
    const vehicle = PROFILE_MAP[profile] || 'car';

    const params = {
      point: [toGHCoord(from), toGHCoord(to)],
      vehicle,
      locale: 'en',
      instructions: true,
      points_encoded: false,
      algorithm: alternatives ? 'alternative_route' : 'astar',
    };

    if (GH_KEY) params.key = GH_KEY;

    const response = await axios.get(`${GH_URL}/route`, {
      params,
      // axios serializes array params as point=v1&point=v2
      paramsSerializer: (p) => {
        const parts = [];
        for (const [k, v] of Object.entries(p)) {
          if (Array.isArray(v)) {
            v.forEach((item) => parts.push(`${k}=${encodeURIComponent(item)}`));
          } else {
            parts.push(`${k}=${encodeURIComponent(v)}`);
          }
        }
        return parts.join('&');
      },
      timeout: TIMEOUT,
    });

    const { paths } = response.data;
    if (!paths || paths.length === 0) {
      throw new Error('GraphHopper returned no paths');
    }

    const primary = pathToRouteResult(paths[0]);
    primary.alternatives = paths.slice(1).map(pathToRouteResult);
    return primary;
  }

  async getETA({ from, to, profile = 'car' }) {
    // For lightweight ETA, use the same route endpoint but skip instructions
    const vehicle = PROFILE_MAP[profile] || 'car';
    const params = {
      point: [toGHCoord(from), toGHCoord(to)],
      vehicle,
      instructions: false,
      points_encoded: true, // smaller payload for ETA-only
    };
    if (GH_KEY) params.key = GH_KEY;

    const response = await axios.get(`${GH_URL}/route`, {
      params,
      paramsSerializer: (p) => {
        const parts = [];
        for (const [k, v] of Object.entries(p)) {
          if (Array.isArray(v)) {
            v.forEach((item) => parts.push(`${k}=${encodeURIComponent(item)}`));
          } else {
            parts.push(`${k}=${encodeURIComponent(v)}`);
          }
        }
        return parts.join('&');
      },
      timeout: TIMEOUT,
    });

    const path = response.data.paths?.[0];
    if (!path) throw new Error('GraphHopper returned no path for ETA');

    return {
      durationSeconds: Math.round((path.time || 0) / 1000),
      distanceMeters: Math.round(path.distance || 0),
      provider: 'graphhopper',
    };
  }

  /**
   * GraphHopper does not provide a /table matrix endpoint in the open-source version.
   * Callers should fall back to OSRM for matrix operations.
   */
  async getMatrix() {
    throw new Error('GraphHopper provider does not support matrix. Use OSRM.');
  }
}

module.exports = new GraphHopperProvider();
