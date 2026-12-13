import vehicleData from '../data/vehicleData.json';

export const VEHICLE_TYPES = ['twoWheeler', 'fourWheeler', 'threeWheeler', 'heavyVehicle'];

export const FUEL_TYPES = ['Petrol', 'Diesel', 'CNG', 'Electric', 'Hybrid'];

export const CONNECTOR_TYPES = [
  'CCS2',
  'Type2 (AC)',
  'CHAdeMO',
  'Bharat DC-001',
  'Bharat AC-001',
  'GB/T',
  'Other',
];

export const CONNECTOR_COMPATIBILITY = {
  'CCS2': ['CCS2'],
  'Type2 (AC)': ['Type2 (AC)'],
  'CHAdeMO': ['CHAdeMO'],
  'Bharat DC-001': ['Bharat DC-001'],
  'Bharat AC-001': ['Bharat AC-001'],
  'GB/T': ['GB/T'],
  'Other': CONNECTOR_TYPES.filter(c => c !== 'Other'),
};

export const FOUR_WHEELER_CATEGORIES = [
  'Hatchback', 'Sedan', 'SUV', 'MUV/MPV', 'Coupe',
  'Convertible', 'Pickup', 'Van',
];

export const TWO_WHEELER_CATEGORIES = [
  'Scooter', 'Motorcycle', 'Moped', 'Sports Bike', 'Cruiser',
];

export const PLATE_COUNTRY = 'IN';

export const PLATE_FORMATS = [
  '^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$',
  '^[0-9]{2}BH[0-9]{4}[A-Z]{1,2}$',
];

export const MAX_VEHICLES_PER_USER = 5;

/**
 * Complete default vehicle metadata.
 * Available synchronously (0ms) so modals and selectors never get stuck on a loading spinner.
 */
export const FALLBACK_VEHICLE_META = {
  vehicleTypes: VEHICLE_TYPES,
  fuelTypes: FUEL_TYPES,
  connectorTypes: CONNECTOR_TYPES,
  connectorCompatibility: CONNECTOR_COMPATIBILITY,
  categories: {
    fourWheeler: FOUR_WHEELER_CATEGORIES,
    twoWheeler: TWO_WHEELER_CATEGORIES,
  },
  plateCountry: PLATE_COUNTRY,
  plateFormats: PLATE_FORMATS,
  maxVehicles: MAX_VEHICLES_PER_USER,
  vehicleData,
};
