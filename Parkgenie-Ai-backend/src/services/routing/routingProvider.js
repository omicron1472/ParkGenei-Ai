/**
 * routingProvider.js — Abstract interface for routing providers.
 *
 * Both graphhopperProvider and osrmProvider must implement this shape.
 * Using plain JS duck-typing (no TypeScript) to match the existing codebase style.
 *
 * Required methods:
 *
 *   getRoute(params)   → Promise<RouteResult>
 *   getETA(params)     → Promise<ETAResult>
 *   getMatrix(params)  → Promise<MatrixResult>  (optional – OSRM only)
 *   snapToRoad(params) → Promise<SnapResult>    (optional – OSRM only)
 *
 * RouteResult shape:
 * {
 *   geometry:       { type: 'LineString', coordinates: [[lng,lat], ...] },
 *   distanceMeters: number,
 *   durationSeconds: number,
 *   steps:          Step[],
 *   alternatives:   RouteResult[],
 *   provider:       string,
 * }
 *
 * Step shape:
 * {
 *   instruction:    string,
 *   distanceMeters: number,
 *   durationSeconds: number,
 *   maneuverType:   string,   // e.g. 'turn', 'depart', 'arrive'
 *   location:       [lng, lat],
 * }
 *
 * ETAResult shape:
 * {
 *   durationSeconds: number,
 *   distanceMeters:  number,
 *   provider:        string,
 * }
 *
 * MatrixResult shape:
 * {
 *   durations: number[][],   // seconds matrix [sources][destinations]
 *   distances: number[][],   // meters  matrix [sources][destinations]
 *   provider:  string,
 * }
 *
 * SnapResult shape:
 * {
 *   location: { lat: number, lng: number },
 *   name:     string,
 *   distance: number,   // metres from original point
 *   provider: string,
 * }
 *
 * To add a new provider (e.g. Valhalla), create valhallaProvider.js that
 * implements getRoute / getETA and register it in routingService.js.
 */

class RoutingProviderBase {
  /**
   * @param {{lat:number,lng:number}} from
   * @param {{lat:number,lng:number}} to
   * @param {string} profile  'car' | 'bike' | 'foot'
   * @param {boolean} alternatives
   * @returns {Promise<RouteResult>}
   */
  // eslint-disable-next-line no-unused-vars
  async getRoute({ from, to, profile, alternatives }) {
    throw new Error('getRoute() must be implemented by subclass');
  }

  /**
   * @param {{lat:number,lng:number}} from
   * @param {{lat:number,lng:number}} to
   * @param {string} profile
   * @returns {Promise<ETAResult>}
   */
  // eslint-disable-next-line no-unused-vars
  async getETA({ from, to, profile }) {
    throw new Error('getETA() must be implemented by subclass');
  }

  /**
   * @param {{lat:number,lng:number}[]} sources
   * @param {{lat:number,lng:number}[]} destinations
   * @param {string} profile
   * @returns {Promise<MatrixResult>}
   */
  // eslint-disable-next-line no-unused-vars
  async getMatrix({ sources, destinations, profile }) {
    throw new Error('getMatrix() not implemented by this provider');
  }

  /**
   * @param {{lat:number,lng:number}} point
   * @returns {Promise<SnapResult>}
   */
  // eslint-disable-next-line no-unused-vars
  async snapToRoad({ point }) {
    throw new Error('snapToRoad() not implemented by this provider');
  }
}

module.exports = RoutingProviderBase;
