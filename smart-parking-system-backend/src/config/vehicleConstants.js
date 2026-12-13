/**
 * Vehicle Constants — single source of truth for the entire platform.
 *
 * To support another country's plate format, change PLATE_COUNTRY and
 * update PLATE_FORMATS accordingly. Everything else (UI, validation,
 * /meta endpoint) will adapt automatically.
 */

// ─── Vehicle Types ────────────────────────────────────────────────
const VEHICLE_TYPES = ['twoWheeler', 'fourWheeler', 'threeWheeler', 'heavyVehicle'];

// ─── Fuel Types ───────────────────────────────────────────────────
const FUEL_TYPES = ['Petrol', 'Diesel', 'CNG', 'Electric', 'Hybrid'];

// ─── EV Connector Types ──────────────────────────────────────────
const CONNECTOR_TYPES = [
  'CCS2',
  'Type2 (AC)',
  'CHAdeMO',
  'Bharat DC-001',
  'Bharat AC-001',
  'GB/T',
  'Other',
];

// ─── Connector Compatibility ─────────────────────────────────────
// Maps a vehicle's connectorType → array of compatible charger connectorTypes
const CONNECTOR_COMPATIBILITY = {
  'CCS2':           ['CCS2'],
  'Type2 (AC)':     ['Type2 (AC)'],
  'CHAdeMO':        ['CHAdeMO'],
  'Bharat DC-001':  ['Bharat DC-001'],
  'Bharat AC-001':  ['Bharat AC-001'],
  'GB/T':           ['GB/T'],
  'Other':          CONNECTOR_TYPES.filter(c => c !== 'Other'), // show all with warning
};

// ─── Vehicle Categories ──────────────────────────────────────────
const FOUR_WHEELER_CATEGORIES = [
  'Hatchback', 'Sedan', 'SUV', 'MUV/MPV', 'Coupe',
  'Convertible', 'Pickup', 'Van',
];

const TWO_WHEELER_CATEGORIES = [
  'Scooter', 'Motorcycle', 'Moped', 'Sports Bike', 'Cruiser',
];

// ─── Plate Format (India) ────────────────────────────────────────
const PLATE_COUNTRY = 'IN';

// Standard: PB10AB1234, DL1CAB1234   BH series: 22BH1234AB
const PLATE_FORMATS = [
  /^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$/,   // Standard Indian
  /^[0-9]{2}BH[0-9]{4}[A-Z]{1,2}$/,             // Bharat (BH) series
];

// Serialize regexes for the /meta endpoint (JSON can't carry RegExp)
const PLATE_FORMATS_SERIALIZED = PLATE_FORMATS.map(r => r.source);

/**
 * Normalize a plate: trim, uppercase, strip spaces and hyphens.
 * @param {string} raw
 * @returns {string}
 */
const normalizePlate = (raw) => {
  if (!raw) return '';
  return raw.trim().toUpperCase().replace(/[\s\-]/g, '');
};

/**
 * Format a normalized plate for display (e.g. PB10AB1234 → PB 10 AB 1234).
 * @param {string} plate  normalized plate
 * @returns {string}
 */
const formatPlateDisplay = (plate) => {
  if (!plate) return '';
  // BH series: 22BH1234AB → 22 BH 1234 AB
  const bhMatch = plate.match(/^(\d{2})(BH)(\d{4})([A-Z]{1,2})$/);
  if (bhMatch) return `${bhMatch[1]} ${bhMatch[2]} ${bhMatch[3]} ${bhMatch[4]}`;
  // Standard: PB10AB1234 → PB 10 AB 1234
  const stdMatch = plate.match(/^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{4})$/);
  if (stdMatch) return `${stdMatch[1]} ${stdMatch[2]} ${stdMatch[3]} ${stdMatch[4]}`.replace(/\s+/g, ' ').trim();
  return plate;
};

/**
 * Validate a normalized plate against PLATE_FORMATS.
 * @param {string} plate  must be already normalized
 * @returns {boolean}
 */
const isValidPlate = (plate) => {
  return PLATE_FORMATS.some(re => re.test(plate));
};

// ─── Booking Status Constants ────────────────────────────────────
// Statuses where a vehicle is considered "in use" (cannot be booked again)
const ACTIVE_BOOKING_STATUSES = ['pending', 'confirmed', 'parked', 'overdue'];

// ─── Limits ──────────────────────────────────────────────────────
const MAX_VEHICLES_PER_USER = 5;
const BUFFER_MINUTES = 0; // gap required between back-to-back bookings (0 = allowed)

// ─── EV Charging Pricing Models ──────────────────────────────────
const EV_PRICING_MODELS = ['perHour', 'perKwh'];

// ─── Charger Status ──────────────────────────────────────────────
const CHARGER_STATUSES = ['available', 'inUse', 'outOfOrder'];

module.exports = {
  VEHICLE_TYPES,
  FUEL_TYPES,
  CONNECTOR_TYPES,
  CONNECTOR_COMPATIBILITY,
  FOUR_WHEELER_CATEGORIES,
  TWO_WHEELER_CATEGORIES,
  PLATE_COUNTRY,
  PLATE_FORMATS,
  PLATE_FORMATS_SERIALIZED,
  normalizePlate,
  formatPlateDisplay,
  isValidPlate,
  ACTIVE_BOOKING_STATUSES,
  MAX_VEHICLES_PER_USER,
  BUFFER_MINUTES,
  EV_PRICING_MODELS,
  CHARGER_STATUSES,
};
