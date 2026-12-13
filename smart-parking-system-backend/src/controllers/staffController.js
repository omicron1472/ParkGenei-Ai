const supabase = require('../config/supabase');
const { fromDb, formatBooking } = require('../utils/dbHelpers');

// @desc    Verify QR code and allow parking entry
// @route   POST /api/staff/verify-parking
exports.verifyParking = async (req, res) => {
  try {
    const { bookingId, slotId } = req.body;
    const staffId = req.user.userId;

    // Find booking (handle both UUID and human-readable BK- id)
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    let booking;
    if (uuidRegex.test(bookingId)) {
      const { data } = await supabase.from('bookings').select('*').eq('id', bookingId).single();
      booking = data;
    } else {
      const { data: rows } = await supabase.from('bookings').select('*').eq('booking_id', bookingId).limit(1);
      booking = rows?.[0] || null;
    }

    if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });
    if (booking.payment_status !== 'completed') return res.status(400).json({ success: false, message: 'Payment not completed' });
    if (booking.slot_id !== slotId) return res.status(400).json({ success: false, message: 'Slot mismatch' });

    const now = new Date();
    if (now > new Date(booking.end_time)) return res.status(400).json({ success: false, message: 'Booking time has expired' });

    // Update booking: shift timing to start from arrival
    const originalDuration = new Date(booking.end_time) - new Date(booking.start_time);
    const newEndTime = new Date(now.getTime() + originalDuration);

    await supabase.from('bookings').update({
      start_time: now.toISOString(),
      end_time: newEndTime.toISOString(),
      is_parked: true,
      entry_time: now.toISOString(),
      status: 'parked',
      staff_verification_id: staffId,
    }).eq('id', booking.id);

    // Update slot
    const { data: slot } = await supabase.from('slots').select('*').eq('id', slotId).single();
    if (!slot) return res.status(404).json({ success: false, message: 'Slot not found' });

    await supabase.from('slots').update({
      status: 'occupied',
      current_booking_id: booking.id,
      last_occupied_time: now.toISOString(),
    }).eq('id', slotId);

    return res.status(200).json({
      success: true,
      message: 'Vehicle verified and entry granted',
      data: {
        bookingId: booking.id, _id: booking.id,
        vehicleNumber: booking.vehicle_number,
        slotNumber: slot.slot_number,
        userName: 'User',
        parkedAt: now.toISOString(),
      },
    });
  } catch (error) {
    console.error('Verify parking error:', error);
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Mark vehicle as unparked
// @route   POST /api/staff/mark-unparked/:bookingId
exports.markUnparked = async (req, res) => {
  try {
    const { bookingId } = req.params;

    const { data: booking, error } = await supabase.from('bookings').select('*').eq('id', bookingId).single();
    if (error || !booking) return res.status(404).json({ success: false, message: 'Booking not found' });
    if (booking.status === 'completed') {
      return res.status(400).json({ success: false, message: 'Vehicle already exited' });
    }

    const now = new Date();
    const endTime = new Date(booking.end_time);
    let fineAmount = 0;

    // Calculate fine if overstayed
    if (now > endTime && !booking.fine_paid) {
      const { data: parking } = await supabase
        .from('parking_lots').select('overstay_fine_per_hour').eq('id', booking.lot_id).single();
      const hoursOverstayed = Math.ceil((now - endTime) / (1000 * 60 * 60));
      fineAmount = hoursOverstayed * (parking?.overstay_fine_per_hour || 100);
    }

     // Fine unpaid: do not let the car leave (same rule as the driver exit route)
    if (fineAmount > 0) {
      await supabase.from('bookings')
        .update({ fine_amount: fineAmount, status: 'overdue' })
        .eq('id', bookingId);

      return res.status(200).json({
        success: true,
        isOverstay: true,
        fineAmount,
        message: `Overstay detected. Fine of ₹${fineAmount} must be paid before exit.`,
      });
    }

    const bookingUpdate = {
      exit_time: now.toISOString(),
      status: 'completed',
      is_parked: false,
    };
    if (fineAmount > 0) {
      bookingUpdate.fine_amount = fineAmount;
      bookingUpdate.notes = (booking.notes || '') + ` Overstay fine: ₹${fineAmount}.`;
    }

    await supabase.from('bookings').update(bookingUpdate).eq('id', bookingId);

    // Free slot
    await supabase.from('slots').update({
      status: 'available',
      current_booking_id: null,
      last_occupied_by: booking.user_id,
    }).eq('id', booking.slot_id);

    const { data: updated } = await supabase.from('bookings').select('*').eq('id', bookingId).single();

    return res.status(200).json({
      success: true,
      message: fineAmount > 0 ? `Vehicle marked as unparked. Overstay fine calculated: ₹${fineAmount}` : 'Vehicle marked as unparked',
      data: { ...formatBooking(updated), overstayFine: fineAmount },
    });
  } catch (error) {
    console.error('Mark unparked error:', error);
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Get parking entry requests (staff dashboard)
// @route   GET /api/staff/pending-entries
exports.getPendingEntries = async (req, res) => {
  try {
    const { parkingId, page = 1, limit = 10 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const lim = parseInt(limit);

    let query = supabase
      .from('bookings')
      .select('*, users!user_id(id, name, phone, email), slots!slot_id(id, slot_number, vehicle_type), parking_lots!lot_id(id, name, address)', { count: 'exact' })
      .eq('status', 'confirmed')
      .eq('payment_status', 'completed')
      .eq('is_parked', false);

    if (parkingId) query = query.eq('lot_id', parkingId);
    query = query.order('start_time', { ascending: true }).range(skip, skip + lim - 1);

    const { data: bookings, count: total, error } = await query;
    if (error) throw error;

    const result = (bookings || []).map((b) => {
      const f = formatBooking(b);
      if (b.users) { f.userId = fromDb(b.users); f.userId._id = f.userId.id; }
      if (b.slots) { const s = fromDb(b.slots); s.slotNumber = b.slots.slot_number; s.slotType = b.slots.vehicle_type; s._id = s.id; f.slotId = s; }
      if (b.parking_lots) { f.parkingId = fromDb(b.parking_lots); f.parkingId._id = f.parkingId.id; }
      return f;
    });

    return res.status(200).json({
      success: true, count: result.length, total: total || 0,
      pages: Math.ceil((total || 0) / lim), data: result,
    });
  } catch (error) {
    console.error('Get pending entries error:', error);
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Get currently parked vehicles
// @route   GET /api/staff/parked-vehicles
exports.getParkedVehicles = async (req, res) => {
  try {
    const { parkingId, page = 1, limit = 10 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const lim = parseInt(limit);

    let query = supabase
      .from('bookings')
      .select('*, users!user_id(id, name, phone), slots!slot_id(id, slot_number, vehicle_type)', { count: 'exact' })
      .eq('status', 'parked')
      .eq('is_parked', true);

    if (parkingId) query = query.eq('lot_id', parkingId);
    query = query.order('entry_time', { ascending: false }).range(skip, skip + lim - 1);

    const { data: bookings, count: total, error } = await query;
    if (error) throw error;

    const result = (bookings || []).map((b) => {
      const f = formatBooking(b);
      if (b.users) { f.userId = fromDb(b.users); f.userId._id = f.userId.id; }
      if (b.slots) { const s = fromDb(b.slots); s.slotNumber = b.slots.slot_number; s.slotType = b.slots.vehicle_type; s._id = s.id; f.slotId = s; }
      return f;
    });

    return res.status(200).json({
      success: true, count: result.length, total: total || 0,
      pages: Math.ceil((total || 0) / lim), data: result,
    });
  } catch (error) {
    console.error('Get parked vehicles error:', error);
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Get booking details for verification
// @route   GET /api/staff/booking/:bookingId
exports.getBookingDetails = async (req, res) => {
  try {
    const { bookingId } = req.params;

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    let booking;
    if (uuidRegex.test(bookingId)) {
      const { data } = await supabase
        .from('bookings')
        .select('*, users!user_id(id, name, email, phone), slots!slot_id(id, slot_number, vehicle_type), parking_lots!lot_id(id, name, address)')
        .eq('id', bookingId).single();
      booking = data;
    } else {
      const { data: rows } = await supabase
        .from('bookings')
        .select('*, users!user_id(id, name, email, phone), slots!slot_id(id, slot_number, vehicle_type), parking_lots!lot_id(id, name, address)')
        .eq('booking_id', bookingId).limit(1);
      booking = rows?.[0] || null;
    }

    if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });

    const f = formatBooking(booking);
    if (booking.users) { f.userId = fromDb(booking.users); f.userId._id = f.userId.id; }
    if (booking.slots) { const s = fromDb(booking.slots); s.slotNumber = booking.slots.slot_number; s.slotType = booking.slots.vehicle_type; s._id = s.id; f.slotId = s; }
    if (booking.parking_lots) { f.parkingId = fromDb(booking.parking_lots); f.parkingId._id = f.parkingId.id; }

    return res.status(200).json({ success: true, data: f });
  } catch (error) {
    console.error('Get booking details error:', error);
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};
