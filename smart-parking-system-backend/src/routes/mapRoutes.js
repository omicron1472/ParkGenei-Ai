/**
 * mapRoutes.js
 *
 * Mounted at /api/maps in server.js.
 *
 * Rate limiting (express-rate-limit):
 *   - Routing endpoints: 60 req/min per IP (prevents abuse / excessive API calls)
 *   - Prediction endpoints: 120 req/min per IP (cheaper, but still limited)
 *
 * Auth:
 *   - POST /route, /eta, /optimize → JWT required (authMiddleware())
 *   - GET  /traffic-prediction, /snap → optionalAuth (works without login too)
 *   - GET  /health → public
 */

const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const mapController = require('../controllers/mapController');
const { authMiddleware, optionalAuth } = require('../middleware/authMiddleware');

// ─── Rate limiters ────────────────────────────────────────────────────────────

const routingLimiter = rateLimit({
  windowMs: 60 * 1000,     // 1 minute
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many routing requests. Please wait a moment.' },
});

const predictionLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many prediction requests. Please wait a moment.' },
});

// ─── Routes ───────────────────────────────────────────────────────────────────

// POST /api/maps/route
router.post('/route', routingLimiter, authMiddleware(), mapController.getRoute);

// POST /api/maps/eta
router.post('/eta', routingLimiter, authMiddleware(), mapController.getETA);

// POST /api/maps/optimize
router.post('/optimize', routingLimiter, authMiddleware(), mapController.optimizeLots);

// GET /api/maps/traffic-prediction?parkingId=&at=&vehicleType=
router.get('/traffic-prediction', predictionLimiter, optionalAuth, mapController.getTrafficPrediction);

// GET /api/maps/snap?lat=&lng=&profile=
router.get('/snap', predictionLimiter, optionalAuth, mapController.snapToRoad);

// GET /api/maps/health  (public, no rate limit — used by Docker healthchecks)
router.get('/health', mapController.health);

module.exports = router;
