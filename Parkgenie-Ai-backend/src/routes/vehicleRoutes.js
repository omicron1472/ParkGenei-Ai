const express = require('express');
const router = express.Router();
const vehicleController = require('../controllers/vehicleController');
const { authMiddleware } = require('../middleware/authMiddleware');

// Meta (types, fuel types, connectors, makes/models, plate formats) — public static catalog
router.get('/meta', vehicleController.getMeta);

// All subsequent vehicle routes require authentication
router.use(authMiddleware());

// Vehicle availability for a time window
router.get('/availability', vehicleController.getAvailability);

// CRUD
router.get('/', vehicleController.getVehicles);
router.post('/', vehicleController.createVehicle);
router.put('/:id', vehicleController.updateVehicle);
router.delete('/:id', vehicleController.deleteVehicle);

// Set primary
router.patch('/:id/primary', vehicleController.setPrimary);

module.exports = router;
