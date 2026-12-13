const supabase = require('../config/supabase');
const { fromDb, formatBooking, formatSlot, formatParkingLot } = require('../utils/dbHelpers');
const { generateBookingQR } = require('../utils/qrGenerator');
const { calculateDistance } = require('../utils/locationUtil');
const {
  ACTIVE_BOOKING_STATUSES,
  BUFFER_MINUTES,
  CONNECTOR_COMPATIBILITY,
} = require('../config/vehicleConstants');

// Helper: format a vehicle row for API response
function formatVehicleRow(row) {
  if (!row) return null;
  const v = fromDb(row);
  v.plateNumber = row.plate;
  v.vehicleType = row.vehicle_type;
  v.fuelType = row.fuel_type;
  v.connectorType = row.connector;
  v.isEV = row.fuel_type === 'Electric';
  v.isPrimary = row.is_primary;
  return v;
}

// @desc    Get nearest parking lots
// @route   GET /api/bookings/nearest-parking
exports.getNearestParking = async (req, res) => {
  try {
    const { lat, lon, radius, withRoute, evCharging, connectorType } = req.query;
    const enrichWithRoute = withRoute === 'true' || withRoute === '1';
    const filterEV = evCharging === 'true' || evCharging === '1';
    const searchRadius = parseFloat(radius || 5);

    if (!lat || !lon) {
      return res.status(400).json({ success: false, message: 'Latitude and longitude are required.' });
    }

    let lotFilter = { is_active: true };

    // Fetch active lots
    let query = supabase.from('parking_lots').select('*').eq('is_active', true);
    if (filterEV) query = query.eq('ev_charging_available', true);
    const { data: allActiveLots } = await query;

    // Calculate distance for all active lots
    let lotsWithDistance = (allActiveLots || []).map((lot) => {
      const formatted = formatParkingLot(lot);
      const coords = formatted.location?.coordinates || [0, 0];
      formatted.distance = parseFloat(
        calculateDistance(parseFloat(lat), parseFloat(lon), coords[1], coords[0]).toFixed(2)
      );
      return formatted;
    }).sort((a, b) => a.distance - b.distance);

    // Filter by connector type
    if (connectorType) {
      lotsWithDistance = lotsWithDistance.filter((lot) => {
        const types = lot.evCharging?.chargerTypes || [];
        return types.some((t) => t.connectorType === connectorType);
      });
    }

    // Filter by radius
    let nearbyParking = lotsWithDistance.filter((lot) => lot.distance <= searchRadius);

    if (nearbyParking.length === 0) {
      nearbyParking = lotsWithDistance;
    }

    // Enrich with EV charger availability stats
    await Promise.all(
      nearbyParking.map(async (lot) => {
        try {
          const { data: chargerSlots } = await supabase
            .from('slots')
            .select('*')
            .eq('lot_id', lot.id)
            .eq('is_ev_charger', true);

          const total = chargerSlots?.length || lot.evCharging?.totalChargers || 0;
          const freeNow = (chargerSlots || []).filter((s) => s.status === 'available').length;
          const compatibleFreeNow = connectorType
            ? (chargerSlots || []).filter((s) => s.status === 'available' && s.connector_type === connectorType).length
            : freeNow;
          const types = [...new Set((chargerSlots || []).map((s) => s.connector_type).filter(Boolean))];

          lot.evChargers = { total, freeNow, compatibleFreeNow,
            connectorTypes: types.length > 0 ? types : (lot.evCharging?.chargerTypes?.map((c) => c.connectorType) || []),
          };
        } catch {
          lot.evChargers = { total: lot.evCharging?.totalChargers || 0, freeNow: 0, compatibleFreeNow: 0,
            connectorTypes: lot.evCharging?.chargerTypes?.map((c) => c.connectorType) || [],
          };
        }
      })
    );

    if (enrichWithRoute && nearbyParking.length > 0) {
      const { getETA } = require('../services/routing/routingService');
      await Promise.all(
        nearbyParking.map(async (lot) => {
          try {
            const coords = lot.location?.coordinates || [0, 0];
            const eta = await getETA({
              from: { lat: parseFloat(lat), lng: parseFloat(lon) },
              to: { lat: coords[1], lng: coords[0] },
              profile: 'car',
            });
            lot.routeDistance = eta.distanceMeters;
            lot.routeDuration = eta.durationSeconds;
            lot.routeProvider = eta.provider;
          } catch {
            lot.routeDistance = null;
            lot.routeDuration = null;
            lot.routeProvider = 'haversine-fallback';
          }
        })
      );
    }

    return res.status(200).json({
      success: true,
      count: nearbyParking.length,
      isFallback: nearbyParking.length === lotsWithDistance.length && searchRadius < 1000,
      data: { parkingLots: nearbyParking },
    });
  } catch (error) {
    console.error('SEARCH ERROR:', error);
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Get parking details and available slots
// @route   GET /api/bookings/parking/:parkingId/slots
exports.getParkingSlots = async (req, res) => {
  try {
    const { parkingId } = req.params;
    const { vehicleType, evOnly } = req.query;

    const { data: parking, error: pErr } = await supabase
      .from('parking_lots').select('*').eq('id', parkingId).single();
    if (pErr || !parking) return res.status(404).json({ success: false, message: 'Parking not found' });

    let slotQuery = supabase.from('slots').select('*').eq('lot_id', parkingId);
    if (vehicleType) slotQuery = slotQuery.eq('vehicle_type', vehicleType);
    if (evOnly === 'true' || evOnly === '1') slotQuery = slotQuery.eq('is_ev_charger', true);

    const { data: slots } = await slotQuery;
    const slotsArr = slots || [];
    const occupiedSlots = slotsArr.filter((s) => s.status === 'occupied').length;
    const availableSlots = slotsArr.filter((s) => s.status === 'available').length;
    const lot = formatParkingLot(parking);

    return res.status(200).json({
      success: true,
      data: {
        parking: {
          id: parking.id, _id: parking.id,
          name: parking.name, address: parking.address, city: parking.city,
          hourlyRate: parking.hourly_rate, maxHours: parking.max_hours,
          totalSlots: parking.total_slots, occupiedSlots, availableSlots,
          slotsByType: lot.slotsByType,
          evCharging: lot.evCharging,
        },
        slots: slotsArr.map((slot) => ({
          id: slot.id, _id: slot.id,
          slotNumber: slot.slot_number, slotType: slot.vehicle_type,
          status: slot.status,
          isEVCharger: !!slot.is_ev_charger,
          connectorType: slot.connector_type || null,
          chargerPowerKw: slot.charger_power_kw || null,
          chargerStatus: slot.charger_status || 'available',
        })),
      },
    });
  } catch (error) {
    console.error('Get parking slots error:', error);
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Create booking
// @route   POST /api/bookings/create
exports.createBooking = async (req, res) => {
  try {
    const {
      parkingId, slotId, vehicleId, startTime, endTime,
      requiresCharging = false, chargingSlotId = null,
    } = req.body;
    const userId = req.user.userId;

    // 1. Mandatory Vehicle
    if (!vehicleId) {
      return res.status(403).json({ success: false, code: 'VEHICLE_REQUIRED', message: 'A registered vehicle is required to create a booking' });
    }

    // 2. Validate Vehicle
    const { data: vehicle, error: vErr } = await supabase
      .from('vehicles').select('*').eq('id', vehicleId).eq('user_id', userId).eq('is_active', true).single();
    if (vErr || !vehicle) return res.status(404).json({ success: false, message: 'Selected vehicle not found or inactive' });

    // 3. Validate Basic Fields
    const missingFields = [];
    if (!parkingId) missingFields.push('parkingId');
    if (!slotId) missingFields.push('slotId');
    if (!startTime) missingFields.push('startTime');
    if (!endTime) missingFields.push('endTime');
    if (missingFields.length > 0) {
      return res.status(400).json({ success: false, message: `Missing fields: ${missingFields.join(', ')}` });
    }

    const start = new Date(startTime);
    const end = new Date(endTime);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) {
      return res.status(400).json({ success: false, message: 'Invalid booking time window. End time must be after start time.' });
    }

    // 4. Overlap Check
    const bufferMs = (BUFFER_MINUTES || 0) * 60 * 1000;
    const bufferedStart = new Date(start.getTime() - bufferMs);
    const bufferedEnd = new Date(end.getTime() + bufferMs);

    const { data: conflicts } = await supabase
      .from('bookings')
      .select('id, start_time, end_time, lot_id, parking_lots!lot_id(name)')
      .or(`vehicle_id.eq.${vehicle.id},vehicle_number.eq.${vehicle.plate}`)
      .in('status', ACTIVE_BOOKING_STATUSES)
      .lt('start_time', bufferedEnd.toISOString())
      .gt('end_time', bufferedStart.toISOString())
      .limit(1);

    if (conflicts && conflicts.length > 0) {
      const c = conflicts[0];
      return res.status(409).json({
        success: false, code: 'VEHICLE_ALREADY_BOOKED',
        message: `Vehicle ${vehicle.plate} already has an active booking during this time slot`,
        conflict: { bookingId: c.id, _id: c.id, startTime: c.start_time, endTime: c.end_time, parkingName: c.parking_lots?.name || 'Unknown' },
      });
    }

    // Check parked overstay
    const now = new Date();
    const { data: overstays } = await supabase
      .from('bookings')
      .select('id, start_time, end_time, lot_id, parking_lots!lot_id(name)')
      .or(`vehicle_id.eq.${vehicle.id},vehicle_number.eq.${vehicle.plate}`)
      .in('status', ['parked', 'overdue'])
      .lt('end_time', now.toISOString())
      .limit(1);

    if (overstays && overstays.length > 0 && bufferedStart < now) {
      const o = overstays[0];
      return res.status(409).json({
        success: false, code: 'VEHICLE_ALREADY_BOOKED',
        message: `Vehicle ${vehicle.plate} is currently parked and overstaying`,
        conflict: { bookingId: o.id, _id: o.id, startTime: o.start_time, endTime: o.end_time, parkingName: o.parking_lots?.name || 'Unknown' },
      });
    }

    // 5. Check Parking Lot
    const { data: parking, error: pErr } = await supabase
      .from('parking_lots').select('*').eq('id', parkingId).single();
    if (pErr || !parking) return res.status(404).json({ success: false, message: 'Parking not found' });

    // 6. Check Slot
    const { data: slot, error: sErr } = await supabase
      .from('slots').select('*').eq('id', slotId).single();
    if (sErr || !slot) return res.status(404).json({ success: false, message: 'Slot not found' });
    if (slot.status !== 'available') return res.status(400).json({ success: false, message: 'Slot is not available' });

    // 7. EV Charging Validations
    const isEV = vehicle.fuel_type === 'Electric';
    const wantsCharging = !!requiresCharging;
    if (wantsCharging) {
      if (!isEV) return res.status(400).json({ success: false, message: 'Only electric vehicles (EV) can reserve EV charging bays' });
      if (slot.is_ev_charger && slot.connector_type) {
        const compatibleConnectors = CONNECTOR_COMPATIBILITY[vehicle.connector] || [vehicle.connector];
        if (!compatibleConnectors.includes(slot.connector_type)) {
          return res.status(400).json({ success: false, message: `Selected charger (${slot.connector_type}) is not compatible with vehicle connector (${vehicle.connector})` });
        }
      }
    } else if (slot.is_ev_charger && !isEV) {
      return res.status(400).json({ success: false, message: 'Non-electric vehicles cannot book designated EV charging slots' });
    }

    // 8. Derive Vehicle Info
    const derivedVehicleType = vehicle.vehicle_type;
    const derivedVehicleNumber = vehicle.plate;

    // 9. Calculate Booking Amount
    const diffMs = end - start;
    const hours = diffMs / (1000 * 60 * 60);
    let baseAmount;
    if (hours >= 1) {
      baseAmount = Math.ceil(hours) * parking.hourly_rate;
    } else {
      const minutes = diffMs / (1000 * 60);
      baseAmount = parseFloat(((parking.hourly_rate / 60) * minutes).toFixed(2));
      baseAmount = Math.max(baseAmount, 1);
    }
    let chargingFee = 0;
    if (wantsCharging && parking.ev_charging_available && parking.ev_rate) {
      chargingFee = Math.max(1, Math.ceil(hours)) * parking.ev_rate;
    }
    const bookingAmount = parseFloat((baseAmount + chargingFee).toFixed(2));

    // 10. Create Booking
    const { data: booking, error: bErr } = await supabase
      .from('bookings')
      .insert({
        user_id: userId,
        lot_id: parkingId,
        slot_id: slotId,
        vehicle_id: vehicle.id,
        vehicle_snapshot: {
          plateNumber: vehicle.plate, make: vehicle.make, model: vehicle.model,
          vehicleType: vehicle.vehicle_type, category: vehicle.category,
          fuelType: vehicle.fuel_type, isEV, connectorType: vehicle.connector,
        },
        requires_charging: wantsCharging,
        charging_slot_id: chargingSlotId || (slot.is_ev_charger ? slot.id : null),
        vehicle_type: derivedVehicleType,
        vehicle_number: derivedVehicleNumber,
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        amount: bookingAmount,
        status: 'pending',
        payment_status: 'pending',
      })
      .select()
      .single();

    if (bErr) {
      console.error('Create booking error:', bErr);
      // Exclusion constraint violation = overlapping booking
      if (bErr.code === '23P01') {
        return res.status(409).json({ success: false, code: 'SLOT_OVERLAP', message: 'This slot is already booked for the requested time.' });
      }
      throw bErr;
    }

    // 11. Concurrency Guard
    const { count: overlapCount } = await supabase
      .from('bookings')
      .select('*', { count: 'exact', head: true })
      .or(`vehicle_id.eq.${vehicle.id},vehicle_number.eq.${vehicle.plate}`)
      .in('status', ACTIVE_BOOKING_STATUSES)
      .lt('start_time', bufferedEnd.toISOString())
      .gt('end_time', bufferedStart.toISOString());

    if (overlapCount > 1) {
      await supabase.from('bookings').delete().eq('id', booking.id);
      return res.status(409).json({ success: false, code: 'VEHICLE_ALREADY_BOOKED', message: 'Concurrent booking request detected for this vehicle. Slot could not be reserved.' });
    }

    // 12. Generate QR code
    const qrCode = await generateBookingQR({
      bookingId: booking.booking_id, userId, parkingId, slotId,
      vehicleNumber: derivedVehicleNumber,
    });

    const { data: finalBooking } = await supabase
      .from('bookings')
      .update({ qr_code: qrCode })
      .eq('id', booking.id)
      .select()
      .single();

    return res.status(201).json({
      success: true,
      message: 'Booking created successfully',
      data: formatBooking(finalBooking || booking),
    });
  } catch (error) {
    console.error('Create booking error:', error);
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Process QR Payment
// @route   POST /api/bookings/:bookingId/pay-qr
exports.paymentQR = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const userId = req.user.userId;

    const { data: booking, error: bErr } = await supabase
      .from('bookings').select('*').eq('id', bookingId).single();
    if (bErr || !booking) return res.status(404).json({ success: false, message: 'Booking not found' });
    if (booking.user_id !== userId) return res.status(403).json({ success: false, message: 'Unauthorized' });
    if (booking.payment_status === 'completed' && booking.status !== 'overdue') {
      return res.status(400).json({ success: false, message: 'Payment already completed' });
    }

    const transactionId = 'TXN-' + Date.now();
    const isOverdue = booking.status === 'overdue';
    const amountToPay = isOverdue ? booking.fine_amount : booking.amount;

        // Create payment record
    const { data: payment, error: payErr } = await supabase
      .from('payments')
      .insert({
        booking_id: bookingId, user_id: userId, amount: amountToPay,
        payment_type: isOverdue ? 'fine' : 'booking',
        status: 'completed', transaction_id: transactionId,
      })
      .select().single();
    if (payErr || !payment) {
      console.error('Payment insert failed:', payErr);
      return res.status(500).json({ success: false, message: 'Payment could not be recorded. Please try again.' });
    }

    // Update booking
    const bookingUpdate = { transaction_id: transactionId, total_paid: (booking.total_paid || 0) + amountToPay };
    if (isOverdue) {
      bookingUpdate.fine_paid = true;
      bookingUpdate.status = 'completed';
      bookingUpdate.exit_time = new Date().toISOString();
      bookingUpdate.is_parked = false;
    } else {
      bookingUpdate.payment_status = 'completed';
      bookingUpdate.status = 'confirmed';
    }
    const { error: updErr } = await supabase.from('bookings').update(bookingUpdate).eq('id', bookingId);
    if (updErr) throw updErr;

    // Update slot
    const slotUpdate = isOverdue
      ? { status: 'available', current_booking_id: null }
      : { status: 'reserved', current_booking_id: bookingId };
    const { error: slotErr } = await supabase.from('slots').update(slotUpdate).eq('id', booking.slot_id);
    if (slotErr) throw slotErr;

    const { data: updatedBooking } = await supabase.from('bookings').select('*').eq('id', bookingId).single();

    return res.status(200).json({
      success: true, message: 'Payment successful',
      data: { booking: formatBooking(updatedBooking), payment: fromDb(payment) },
    });
  } catch (error) {
    console.error('Payment QR error:', error);
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Get user bookings
// @route   GET /api/bookings/my-bookings
exports.getUserBookings = async (req, res) => {
  try {
    const userId = req.user.userId;
    const { status, page = 1, limit = 10 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const lim = parseInt(limit);

    let query = supabase
      .from('bookings')
      .select('*, parking_lots!lot_id(id, name, address), slots!slot_id(id, slot_number, vehicle_type, is_ev_charger, connector_type), vehicles!vehicle_id(id, make, model, vehicle_type, category, plate, fuel_type, connector, nickname, color)', { count: 'exact' })
      .eq('user_id', userId);

    if (status) query = query.eq('status', status);
    query = query.order('created_at', { ascending: false }).range(skip, skip + lim - 1);

    const { data: bookings, count: total, error } = await query;
    if (error) throw error;

    // Transform to match frontend expected shape
    const result = (bookings || []).map((b) => {
      const formatted = formatBooking(b);
      // Attach populated relations
      if (b.parking_lots) {
        formatted.parkingId = fromDb(b.parking_lots);
        formatted.parkingId._id = formatted.parkingId.id;
      }
      if (b.slots) {
        const s = fromDb(b.slots);
        s.slotType = b.slots.vehicle_type;
        s.slotNumber = b.slots.slot_number;
        s.isEVCharger = b.slots.is_ev_charger;
        s.connectorType = b.slots.connector_type;
        s._id = s.id;
        formatted.slotId = s;
      }
      if (b.vehicles) {
        const v = fromDb(b.vehicles);
        v.plateNumber = b.vehicles.plate;
        v.vehicleType = b.vehicles.vehicle_type;
        v.fuelType = b.vehicles.fuel_type;
        v.connectorType = b.vehicles.connector;
        v.isEV = b.vehicles.fuel_type === 'Electric';
        v._id = v.id;
        formatted.vehicle = v;
      }
      return formatted;
    });

    return res.status(200).json({
      success: true, count: result.length, total: total || 0,
      pages: Math.ceil((total || 0) / lim),
      data: { bookings: result },
    });
  } catch (error) {
    console.error('Get user bookings error:', error);
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Get single booking by ID
// @route   GET /api/bookings/:bookingId
exports.getBookingById = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const userId = req.user.userId;

    // UUID format check
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(bookingId)) {
      return res.status(400).json({ success: false, message: 'Invalid booking ID format' });
    }

    const { data: booking, error } = await supabase
      .from('bookings')
      .select('*, parking_lots!lot_id(id, name, address, city, hourly_rate, overstay_fine_per_hour, ev_charging_available, ev_total_chargers, ev_charger_types, ev_pricing_model, ev_rate), slots!slot_id(id, slot_number, vehicle_type, status, is_ev_charger, connector_type, charger_power_kw), vehicles!vehicle_id(id, make, model, vehicle_type, category, plate, fuel_type, connector, nickname, color)')
      .eq('id', bookingId)
      .single();

    if (error || !booking) return res.status(404).json({ success: false, message: 'Booking not found' });

    // Security check
    if (booking.user_id !== userId && req.user.role === 'user') {
      return res.status(403).json({ success: false, message: 'Unauthorized access to this booking' });
    }

    const formatted = formatBooking(booking);
    if (booking.parking_lots) {
      const p = formatParkingLot(booking.parking_lots);
      formatted.parkingId = p;
    }
    if (booking.slots) {
      const s = fromDb(booking.slots);
      s.slotType = booking.slots.vehicle_type;
      s.slotNumber = booking.slots.slot_number;
      s.isEVCharger = booking.slots.is_ev_charger;
      s._id = s.id;
      formatted.slotId = s;
    }
    if (booking.vehicles) {
      const v = fromDb(booking.vehicles);
      v.plateNumber = booking.vehicles.plate;
      v.vehicleType = booking.vehicles.vehicle_type;
      v.fuelType = booking.vehicles.fuel_type;
      v.connectorType = booking.vehicles.connector;
      v.isEV = booking.vehicles.fuel_type === 'Electric';
      v._id = v.id;
      formatted.vehicle = v;
    }

    return res.status(200).json({ success: true, data: formatted });
  } catch (error) {
    console.error('Get booking by ID error:', error);
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Cancel booking
// @route   POST /api/bookings/:bookingId/cancel
exports.cancelBooking = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const userId = req.user.userId;

    const { data: booking, error: bErr } = await supabase
      .from('bookings').select('*').eq('id', bookingId).single();
    if (bErr || !booking) return res.status(404).json({ success: false, message: 'Booking not found' });
    if (booking.user_id !== userId) return res.status(403).json({ success: false, message: 'Unauthorized' });
    if (booking.status === 'parked' || booking.status === 'completed') {
      return res.status(400).json({ success: false, message: 'Cannot cancel an active or completed booking' });
    }

    await supabase.from('bookings').update({ status: 'cancelled' }).eq('id', bookingId);
    await supabase.from('slots').update({ status: 'available', current_booking_id: null }).eq('id', booking.slot_id);

    const { data: updated } = await supabase.from('bookings').select('*').eq('id', bookingId).single();

    return res.status(200).json({ success: true, message: 'Booking cancelled successfully', data: formatBooking(updated) });
  } catch (error) {
    console.error('Cancel booking error:', error);
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Check overstay and calculate fine
// @route   GET /api/bookings/:bookingId/check-overstay
exports.checkOverstay = async (req, res) => {
  try {
    const { bookingId } = req.params;

    const { data: booking, error } = await supabase
      .from('bookings').select('*').eq('id', bookingId).single();
    if (error || !booking) return res.status(404).json({ success: false, message: 'Booking not found' });

    const now = new Date();
    const endTime = new Date(booking.end_time);

    if (now > endTime && !booking.fine_amount) {
      const minutesOverstay = Math.ceil((now - endTime) / (1000 * 60));
      const fineAmount = minutesOverstay * 2;

      await supabase.from('bookings').update({ fine_amount: fineAmount, status: 'overdue' }).eq('id', bookingId);

      return res.status(200).json({ success: true, isOverstay: true, fineAmount, message: 'Overstay detected and fine calculated' });
    }

    return res.status(200).json({ success: true, isOverstay: false, fineAmount: booking.fine_amount || 0, message: 'No overstay' });
  } catch (error) {
    console.error('Check overstay error:', error);
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Process vehicle exit
// @route   POST /api/bookings/:bookingId/exit
exports.processExit = async (req, res) => {
  try {
    const { bookingId } = req.params;

    const { data: booking, error } = await supabase
      .from('bookings').select('*').eq('id', bookingId).single();
    if (error || !booking) return res.status(404).json({ success: false, message: 'Booking not found' });
    const isOwner = booking.user_id === req.user.userId;
    const isStaff = req.user.role === 'staff' || req.user.role === 'admin';
    if (!isOwner && !isStaff) {
      return res.status(403).json({ success: false, message: 'Unauthorized' });
    }
    if (booking.status === 'completed') return res.status(400).json({ success: false, message: 'Vehicle already exited' });

    const now = new Date();
    const endTime = new Date(booking.end_time);

    // If overstayed and fine not paid
    if (now > endTime && !booking.fine_paid) {
      const { data: parking } = await supabase
        .from('parking_lots').select('overstay_fine_per_hour').eq('id', booking.lot_id).single();
      const hoursOverstay = Math.ceil((now - endTime) / (1000 * 60 * 60));
      const fineAmount = hoursOverstay * (parking?.overstay_fine_per_hour || 100);

      await supabase.from('bookings').update({ fine_amount: fineAmount, status: 'overdue' }).eq('id', bookingId);

      return res.status(200).json({
        success: true, isOverstay: true, fineAmount,
        message: `Overstay detected. Please pay fine of ₹${fineAmount} to exit.`,
      });
    }

    // Normal Exit
    await supabase.from('bookings')
      .update({ status: 'completed', exit_time: now.toISOString(), is_parked: false })
      .eq('id', bookingId);
    await supabase.from('slots')
      .update({ status: 'available', current_booking_id: null })
      .eq('id', booking.slot_id);

    return res.status(200).json({ success: true, isOverstay: false, message: 'Vehicle exited successfully. Thank you!' });
  } catch (error) {
    console.error('Process exit error:', error);
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};
