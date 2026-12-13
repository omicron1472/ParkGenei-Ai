/**
 * dbHelpers.js
 *
 * Utility functions for mapping between Supabase (snake_case) columns
 * and the camelCase field names the frontend/API already expects.
 *
 * Usage:
 *   const row = toDb({ parkingId, slotNumber });   // → { parking_id, slot_number }
 *   const obj = fromDb(row);                        // → { parkingId, slotNumber }
 */

// ─── Generic case converters ──────────────────────────────────────

function camelToSnake(str) {
  return str.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
}

function snakeToCamel(str) {
  return str.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
}

/**
 * Convert a JS object's keys from camelCase to snake_case for DB inserts/updates.
 * Skips null/undefined values. Handles nested plain objects (one level).
 */
function toDb(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    out[camelToSnake(k)] = v;
  }
  return out;
}

/**
 * Convert a DB row (snake_case keys) to camelCase for API responses.
 * Also adds an `_id` alias pointing to `id` for backward compat with frontend
 * that may reference `._id`.
 */
function fromDb(row) {
  if (!row || typeof row !== 'object') return row;
  if (Array.isArray(row)) return row.map(fromDb);

  const out = {};
  for (const [k, v] of Object.entries(row)) {
    const camel = snakeToCamel(k);
    // Recursively convert nested objects returned by Supabase joins
    if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
      out[camel] = fromDb(v);
    } else if (Array.isArray(v)) {
      out[camel] = v.map((item) =>
        item && typeof item === 'object' ? fromDb(item) : item
      );
    } else {
      out[camel] = v;
    }
  }
  // Backward compat: frontend often uses `._id`
  if (out.id) {
    out._id = out.id;
  }
  return out;
}

/**
 * Transform a parking lot row from flat DB columns into the nested shape
 * the frontend expects (slotsByType, evCharging, location.coordinates).
 */
function formatParkingLot(row) {
  if (!row) return null;
  const lot = fromDb(row);

  // Reconstruct nested objects the frontend expects
  lot.slotsByType = {
    twoWheeler: row.slots_two_wheeler || 0,
    threeWheeler: row.slots_three_wheeler || 0,
    fourWheeler: row.slots_four_wheeler || 0,
    heavyVehicle: row.slots_heavy_vehicle || 0,
  };

  lot.evCharging = {
    available: row.ev_charging_available || false,
    totalChargers: row.ev_total_chargers || 0,
    chargerTypes: row.ev_charger_types || [],
    pricingModel: row.ev_pricing_model || 'perHour',
    rate: row.ev_rate || 0,
  };

  // PostGIS geography is stored internally; for the API we expose coordinates
  // If the `location` column comes back as a string (WKT/GeoJSON), parse it.
  // Supabase returns geography as GeoJSON string by default.
  if (row.location) {
    try {
      const geo = typeof row.location === 'string' ? JSON.parse(row.location) : row.location;
      if (geo && geo.coordinates) {
        lot.location = {
          type: 'Point',
          coordinates: geo.coordinates, // [lng, lat]
        };
      }
    } catch {
      // If parsing fails, keep raw
      lot.location = row.location;
    }
  }

  return lot;
}

/**
 * Transform a slot row to the shape the frontend expects.
 */
function formatSlot(row) {
  if (!row) return null;
  const s = fromDb(row);
  // The frontend uses `slotType` but the DB column is `vehicle_type`
  s.slotType = row.vehicle_type;
  s.parkingId = row.lot_id;
  s.isEVCharger = row.is_ev_charger;
  return s;
}

/**
 * Transform a booking row to the shape the frontend expects.
 */
function formatBooking(row) {
  if (!row) return null;
  const b = fromDb(row);
  // Map DB column names to what the frontend expects
  b.parkingId = row.lot_id;
  b.bookingStatus = row.status;
  b.bookingAmount = row.amount;
  b.vehicle = row.vehicle_id;
  b.chargingSlot = row.charging_slot_id;
  b.parkedAt = row.entry_time;
  b.unparkedAt = row.exit_time;
  return b;
}

/**
 * Transform a payment row to the shape the frontend expects.
 */
function formatPayment(row) {
  if (!row) return null;
  const p = fromDb(row);
  p.razorpayOrderId = row.provider_order_id;
  p.razorpayPaymentId = row.provider_payment_id;
  return p;
}

/**
 * Build a booking insert object from API params → DB columns.
 */
function bookingToDb(params) {
  return {
    user_id: params.userId,
    vehicle_id: params.vehicleId || params.vehicle,
    lot_id: params.parkingId,
    slot_id: params.slotId,
    vehicle_type: params.vehicleType,
    vehicle_number: params.vehicleNumber,
    vehicle_snapshot: params.vehicleSnapshot || null,
    requires_charging: params.requiresCharging || false,
    charging_slot_id: params.chargingSlot || params.chargingSlotId || null,
    start_time: params.startTime,
    end_time: params.endTime,
    status: params.bookingStatus || 'pending',
    amount: params.bookingAmount || 0,
    fine_amount: params.fineAmount || 0,
    total_paid: params.totalPaid || 0,
    fine_paid: params.finePaid || false,
    payment_status: params.paymentStatus || 'pending',
    payment_method: params.paymentMethod || null,
    transaction_id: params.transactionId || null,
    razorpay_order_id: params.razorpayOrderId || null,
    razorpay_payment_id: params.razorpayPaymentId || null,
    qr_code: params.qrCode || null,
    verification_token: params.verificationToken || null,
    is_parked: params.isParked || false,
    entry_time: params.parkedAt || null,
    exit_time: params.unparkedAt || null,
    staff_verification_id: params.staffVerificationId || null,
    notes: params.notes || '',
  };
}

module.exports = {
  camelToSnake,
  snakeToCamel,
  toDb,
  fromDb,
  formatParkingLot,
  formatSlot,
  formatBooking,
  formatPayment,
  bookingToDb,
};

