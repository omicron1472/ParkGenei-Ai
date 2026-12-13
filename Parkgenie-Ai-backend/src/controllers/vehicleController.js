const supabase = require('../config/supabase');
const { fromDb } = require('../utils/dbHelpers');
const vehicleData = require('../data/vehicleData.json');
const {
  VEHICLE_TYPES, FUEL_TYPES, CONNECTOR_TYPES, CONNECTOR_COMPATIBILITY,
  FOUR_WHEELER_CATEGORIES, TWO_WHEELER_CATEGORIES, PLATE_COUNTRY,
  PLATE_FORMATS_SERIALIZED, MAX_VEHICLES_PER_USER, ACTIVE_BOOKING_STATUSES,
  formatPlateDisplay,
} = require('../config/vehicleConstants');

// Helper: transform a DB vehicle row to the shape the frontend expects
function formatVehicle(row) {
  if (!row) return null;
  const v = fromDb(row);
  // Aliases the frontend relies on
  v.plateNumber = row.plate;
  v.user = row.user_id;
  v.vehicleType = row.vehicle_type;
  v.fuelType = row.fuel_type;
  v.connectorType = row.connector;
  v.batteryCapacityKWh = row.battery_capacity_kwh;
  v.rangeKm = row.range_km;
  v.isPrimary = row.is_primary;
  v.isActive = row.is_active;
  v.deletedAt = row.deleted_at;
  v.isEV = row.fuel_type === 'Electric';
  v.plateDisplay = formatPlateDisplay(row.plate);
  return v;
}

// GET /api/vehicles/meta
exports.getMeta = async (req, res) => {
  try {
    res.json({
      success: true,
      data: {
        vehicleTypes: VEHICLE_TYPES, fuelTypes: FUEL_TYPES, connectorTypes: CONNECTOR_TYPES,
        connectorCompatibility: CONNECTOR_COMPATIBILITY,
        categories: { fourWheeler: FOUR_WHEELER_CATEGORIES, twoWheeler: TWO_WHEELER_CATEGORIES },
        plateCountry: PLATE_COUNTRY, plateFormats: PLATE_FORMATS_SERIALIZED,
        maxVehicles: MAX_VEHICLES_PER_USER, vehicleData,
      },
    });
  } catch (error) {
    console.error('Vehicle meta error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// GET /api/vehicles
exports.getVehicles = async (req, res) => {
  try {
    const userId = req.user.userId;
    const { data: vehicles, error } = await supabase
      .from('vehicles')
      .select('*')
      .eq('user_id', userId)
      .eq('is_active', true)
      .order('is_primary', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) throw error;
    const result = (vehicles || []).map(formatVehicle);
    res.json({ success: true, count: result.length, data: result });
  } catch (error) {
    console.error('Get vehicles error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// POST /api/vehicles
exports.createVehicle = async (req, res) => {
  try {
    const userId = req.user.userId;

    // Check limit
    const { count, error: countErr } = await supabase
      .from('vehicles')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('is_active', true);

    if (countErr) throw countErr;

    if (count >= MAX_VEHICLES_PER_USER) {
      return res.status(400).json({
        success: false,
        message: `Maximum ${MAX_VEHICLES_PER_USER} vehicles allowed. Remove one to add a new one.`,
        code: 'MAX_VEHICLES_REACHED',
      });
    }

    const {
      vehicleType, fuelType, connectorType, batteryCapacityKWh, rangeKm,
      make, model, category, plateNumber, color, nickname,
    } = req.body;

    const isPrimary = count === 0;

    const insertData = {
      user_id: userId,
      vehicle_type: vehicleType,
      fuel_type: fuelType,
      connector: fuelType === 'Electric' ? connectorType : null,
      battery_capacity_kwh: fuelType === 'Electric' ? batteryCapacityKWh : null,
      range_km: fuelType === 'Electric' ? rangeKm : null,
      make,
      model,
      category,
      plate: plateNumber,
      color,
      nickname,
      is_primary: isPrimary,
    };

    const { data: vehicle, error } = await supabase
      .from('vehicles')
      .insert(insertData)
      .select()
      .single();

    if (error) {
      // Unique constraint violation
      if (error.code === '23505') {
        if (error.message.includes('plate') || error.message.includes('unique_active_plate')) {
          return res.status(409).json({ success: false, message: 'This number plate is already registered', code: 'DUPLICATE_PLATE' });
        }
        if (error.message.includes('primary')) {
          return res.status(409).json({ success: false, message: 'Primary vehicle conflict. Please try again.', code: 'PRIMARY_CONFLICT' });
        }
      }
      // Check constraint violation
      if (error.code === '23514') {
        return res.status(400).json({ success: false, message: error.message, code: 'VALIDATION_ERROR' });
      }
      throw error;
    }

    res.status(201).json({ success: true, message: 'Vehicle added successfully', data: formatVehicle(vehicle) });
  } catch (error) {
    console.error('Create vehicle error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// PUT /api/vehicles/:id
exports.updateVehicle = async (req, res) => {
  try {
    const userId = req.user.userId;

    const { data: vehicle, error: findErr } = await supabase
      .from('vehicles')
      .select('*')
      .eq('id', req.params.id)
      .eq('user_id', userId)
      .eq('is_active', true)
      .single();

    if (findErr || !vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found' });
    }

    // Check for active bookings
    const { data: activeBookings } = await supabase
      .from('bookings')
      .select('id')
      .eq('vehicle_number', vehicle.plate)
      .eq('user_id', userId)
      .in('status', ACTIVE_BOOKING_STATUSES)
      .limit(1);

    const hasActiveBooking = activeBookings && activeBookings.length > 0;
    const restrictedFields = ['vehicleType', 'fuelType', 'plateNumber', 'connectorType'];
    const fieldToDbMap = { vehicleType: 'vehicle_type', fuelType: 'fuel_type', plateNumber: 'plate', connectorType: 'connector' };

    if (hasActiveBooking) {
      const attemptedRestricted = restrictedFields.filter(
        (f) => req.body[f] !== undefined && req.body[f] !== vehicle[fieldToDbMap[f]]
      );
      if (attemptedRestricted.length > 0) {
        return res.status(400).json({
          success: false,
          message: `Cannot change ${attemptedRestricted.join(', ')} while the vehicle has an active booking`,
          code: 'ACTIVE_BOOKING_RESTRICTION',
        });
      }
    }

    // Build update object
    const updates = {};
    const fieldMap = {
      vehicleType: 'vehicle_type', fuelType: 'fuel_type', connectorType: 'connector',
      batteryCapacityKWh: 'battery_capacity_kwh', rangeKm: 'range_km',
      make: 'make', model: 'model', category: 'category',
      plateNumber: 'plate', color: 'color', nickname: 'nickname',
    };

    for (const [apiField, dbCol] of Object.entries(fieldMap)) {
      if (req.body[apiField] !== undefined) {
        updates[dbCol] = req.body[apiField];
      }
    }

    // Clear EV fields if not electric
    const newFuelType = updates.fuel_type || vehicle.fuel_type;
    if (newFuelType !== 'Electric') {
      updates.connector = null;
      updates.battery_capacity_kwh = null;
      updates.range_km = null;
    }

    const { data: updated, error: updateErr } = await supabase
      .from('vehicles')
      .update(updates)
      .eq('id', req.params.id)
      .select()
      .single();

    if (updateErr) {
      if (updateErr.code === '23505' && updateErr.message.includes('plate')) {
        return res.status(409).json({ success: false, message: 'This number plate is already registered', code: 'DUPLICATE_PLATE' });
      }
      if (updateErr.code === '23514') {
        return res.status(400).json({ success: false, message: updateErr.message, code: 'VALIDATION_ERROR' });
      }
      throw updateErr;
    }

    res.json({ success: true, message: 'Vehicle updated', data: formatVehicle(updated) });
  } catch (error) {
    console.error('Update vehicle error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// DELETE /api/vehicles/:id
exports.deleteVehicle = async (req, res) => {
  try {
    const userId = req.user.userId;

    const { data: vehicle, error: findErr } = await supabase
      .from('vehicles')
      .select('*')
      .eq('id', req.params.id)
      .eq('user_id', userId)
      .eq('is_active', true)
      .single();

    if (findErr || !vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found' });
    }

    // Check for active bookings
    const { data: activeBookings } = await supabase
      .from('bookings')
      .select('id')
      .eq('vehicle_number', vehicle.plate)
      .eq('user_id', userId)
      .in('status', ACTIVE_BOOKING_STATUSES)
      .limit(1);

    if (activeBookings && activeBookings.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete a vehicle with an active booking. Cancel or complete the booking first.',
        code: 'ACTIVE_BOOKING_EXISTS',
      });
    }

    // Soft delete
    await supabase
      .from('vehicles')
      .update({ is_active: false, deleted_at: new Date().toISOString(), is_primary: false })
      .eq('id', req.params.id);

    // Promote next vehicle if needed
    const { data: remaining } = await supabase
      .from('vehicles')
      .select('id, is_primary')
      .eq('user_id', userId)
      .eq('is_active', true)
      .order('created_at', { ascending: true });

    if (remaining && remaining.length > 0) {
      const hasPrimary = remaining.some((v) => v.is_primary);
      if (!hasPrimary) {
        await supabase
          .from('vehicles')
          .update({ is_primary: true })
          .eq('id', remaining[0].id);
      }
    }

    res.json({ success: true, message: 'Vehicle removed successfully' });
  } catch (error) {
    console.error('Delete vehicle error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// PATCH /api/vehicles/:id/primary
exports.setPrimary = async (req, res) => {
  try {
    const userId = req.user.userId;

    const { data: vehicle, error: findErr } = await supabase
      .from('vehicles')
      .select('*')
      .eq('id', req.params.id)
      .eq('user_id', userId)
      .eq('is_active', true)
      .single();

    if (findErr || !vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found' });
    }

    if (vehicle.is_primary) {
      return res.json({ success: true, message: 'Already the primary vehicle' });
    }

    // Unset current primary
    await supabase
      .from('vehicles')
      .update({ is_primary: false })
      .eq('user_id', userId)
      .eq('is_active', true)
      .eq('is_primary', true);

    // Set new primary
    const { data: updated } = await supabase
      .from('vehicles')
      .update({ is_primary: true })
      .eq('id', req.params.id)
      .select()
      .single();

    res.json({ success: true, message: 'Primary vehicle updated', data: formatVehicle(updated) });
  } catch (error) {
    console.error('Set primary error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// GET /api/vehicles/availability
exports.getAvailability = async (req, res) => {
  try {
    const userId = req.user.userId;
    const { start, end } = req.query;

    if (!start || !end) {
      return res.status(400).json({ success: false, message: 'start and end query parameters are required (ISO date strings)' });
    }

    const startDate = new Date(start);
    const endDate = new Date(end);
    if (isNaN(startDate) || isNaN(endDate)) {
      return res.status(400).json({ success: false, message: 'Invalid date format. Use ISO strings.' });
    }

    const { data: vehicles } = await supabase
      .from('vehicles')
      .select('*')
      .eq('user_id', userId)
      .eq('is_active', true)
      .order('is_primary', { ascending: false })
      .order('created_at', { ascending: false });

    const results = await Promise.all(
      (vehicles || []).map(async (v) => {
        const obj = formatVehicle(v);

        // Find overlapping active bookings for this vehicle
        const { data: conflicts } = await supabase
          .from('bookings')
          .select('id, start_time, end_time, lot_id, parking_lots!lot_id(name)')
          .eq('vehicle_number', v.plate)
          .eq('user_id', userId)
          .in('status', ACTIVE_BOOKING_STATUSES)
          .lt('start_time', endDate.toISOString())
          .gt('end_time', startDate.toISOString())
          .limit(1);

        const conflict = conflicts?.[0];
        if (conflict) {
          obj.available = false;
          obj.conflict = {
            bookingId: conflict.id,
            _id: conflict.id,
            start: conflict.start_time,
            end: conflict.end_time,
            parkingName: conflict.parking_lots?.name || 'Unknown',
          };
        } else {
          obj.available = true;
          obj.conflict = null;
        }

        return obj;
      })
    );

    res.json({ success: true, data: results });
  } catch (error) {
    console.error('Vehicle availability error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};
