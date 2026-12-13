/**
 * osrmProvider.js
 *
 * Calls the OSRM (Open Source Routing Machine) HTTP API.
 * Default URL: http://localhost:5001  (local Docker – see docker-compose.routing.yml)
 *
 * Used for:
 *   - Fast routing + fallback when GraphHopper is unavailable
 *   - Distance/duration matrix (/table) for lot optimization
 *   - Nearest-road snapping (/nearest)
 *
 * Profile mapping:
 *   car  → driving  (osrm-backend MLD profile)
 *   bike → cycling
 *   foot → walking
 *
 * OSRM coordinate order: longitude,latitude (GeoJSON order) in URLs.
 * OSRM returns GeoJSON geometry in [lng,lat] order when overview=full&geometries=geojson.
 */

const axios = require('axios');
const RoutingProviderBase = require('./routingProvider');
const { toOSRMCoord } = require('../../utils/coordUtils');

const OSRM_URL = (process.env.OSRM_URL || 'http://localhost:5001').replace(/\/$/, '');
const TIMEOUT = parseInt(process.env.ROUTING_TIMEOUT_MS) || 8000;

const PROFILE_MAP = {
  car: 'driving',
  bike: 'cycling',
  foot: 'walking',
};

/**
 * Parse OSRM step into our canonical Step shape.
 * OSRM RouteStep: https://project-osrm.org/docs/v5.24.0/api/#routestep-object
 */
function parseOSRMStep(step) {
  return {
    instruction: buildInstruction(step),
    distanceMeters: Math.round(step.distance || 0),
    durationSeconds: Math.round(step.duration || 0),
    maneuverType: step.maneuver?.type || 'continue',
    // OSRM maneuver.location is already [lng, lat]
    location: step.maneuver?.location || null,
  };
}

function buildInstruction(step) {
  const type = step.maneuver?.type || 'continue';
  const modifier = step.maneuver?.modifier ? ` ${step.maneuver.modifier}` : '';
  const name = step.name ? ` onto ${step.name}` : '';
  if (type === 'depart') return `Depart${name}`;
  if (type === 'arrive') return `Arrive at destination`;
  return `${capitalize(type)}${modifier}${name}`;
}

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Convert an OSRM route object into our canonical RouteResult shape.
 */
function routeToResult(route, geometry) {
  const leg = route.legs?.[0] || {};
  const steps = (leg.steps || []).map(parseOSRMStep);

  return {
    geometry: geometry || null,
    distanceMeters: Math.round(route.distance || 0),
    durationSeconds: Math.round(route.duration || 0),
    steps,
    provider: 'osrm',
  };
}

class OSRMProvider extends RoutingProviderBase {
  async getRoute({ from, to, profile = 'car', alternatives = false }) {
    const vehicle = PROFILE_MAP[profile] || 'driving';
    const coords = `${toOSRMCoord(from)};${toOSRMCoord(to)}`;

    const response = await axios.get(
      `${OSRM_URL}/route/v1/${vehicle}/${coords}`,
      {
        params: {
          overview: 'full',
          geometries: 'geojson',
          steps: true,
          alternatives: alternatives ? 3 : false,
        },
        timeout: TIMEOUT,
      }
    );

    if (response.data.code !== 'Ok') {
      throw new Error(`OSRM error: ${response.data.code} – ${response.data.message || ''}`);
    }

    const routes = response.data.routes || [];
    if (routes.length === 0) throw new Error('OSRM returned no routes');

    const primary = routeToResult(routes[0], routes[0].geometry);
    primary.alternatives = routes.slice(1).map((r) => routeToResult(r, r.geometry));
    return primary;
  }

  async getETA({ from, to, profile = 'car' }) {
    const vehicle = PROFILE_MAP[profile] || 'driving';
    const coords = `${toOSRMCoord(from)};${toOSRMCoord(to)}`;

    const response = await axios.get(
      `${OSRM_URL}/route/v1/${vehicle}/${coords}`,
      {
        params: { overview: 'false', steps: false },
        timeout: TIMEOUT,
      }
    );

    if (response.data.code !== 'Ok') {
      throw new Error(`OSRM ETA error: ${response.data.code}`);
    }

    const route = response.data.routes?.[0];
    if (!route) throw new Error('OSRM returned no route for ETA');

    return {
      durationSeconds: Math.round(route.duration || 0),
      distanceMeters: Math.round(route.distance || 0),
      provider: 'osrm',
    };
  }

  /**
   * OSRM /table — returns duration matrix (seconds) and distance matrix (metres).
   * @param {{lat,lng}[]} sources
   * @param {{lat,lng}[]} destinations
   * @param {string} profile
   * @returns {Promise<MatrixResult>}
   */
  async getMatrix({ sources, destinations, profile = 'car' }) {
    const vehicle = PROFILE_MAP[profile] || 'driving';

    // All coordinates in one ordered list; sources first, then destinations.
    const allCoords = [...sources, ...destinations]
      .map(toOSRMCoord)
      .join(';');

    const srcIndices = sources.map((_, i) => i).join(';');
    const dstIndices = destinations.map((_, i) => sources.length + i).join(';');

    const response = await axios.get(
      `${OSRM_URL}/table/v1/${vehicle}/${allCoords}`,
      {
        params: {
          sources: srcIndices,
          destinations: dstIndices,
          annotations: 'duration,distance',
        },
        timeout: TIMEOUT,
      }
    );

    if (response.data.code !== 'Ok') {
      throw new Error(`OSRM table error: ${response.data.code}`);
    }

    return {
      durations: response.data.durations || [],
      distances: response.data.distances || [],
      provider: 'osrm',
    };
  }

  /**
   * OSRM /nearest — snap a GPS coordinate to the nearest road.
   * @param {{lat,lng}} point
   * @returns {Promise<SnapResult>}
   */
  async snapToRoad({ point, profile = 'car' }) {
    const vehicle = PROFILE_MAP[profile] || 'driving';
    const coord = toOSRMCoord(point);

    const response = await axios.get(
      `${OSRM_URL}/nearest/v1/${vehicle}/${coord}`,
      { params: { number: 1 }, timeout: TIMEOUT }
    );

    if (response.data.code !== 'Ok') {
      throw new Error(`OSRM nearest error: ${response.data.code}`);
    }

    const wp = response.data.waypoints?.[0];
    if (!wp) throw new Error('OSRM nearest returned no waypoint');

    const [lng, lat] = wp.location;
    return {
      location: { lat, lng },
      name: wp.name || '',
      distance: Math.round(wp.distance || 0),
      provider: 'osrm',
    };
  }
}

module.exports = new OSRMProvider();
