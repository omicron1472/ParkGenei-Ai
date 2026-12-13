import axios from 'axios';
import { FALLBACK_VEHICLE_META } from '../config/vehicleConstants';

// Dynamic API Base URL:
// 1. Explicit environment variable (REACT_APP_API_URL) if set
// 2. Localhost:5000/api when running locally on localhost or 127.0.0.1
// 3. Fallback to production hosted backend
const getApiBaseUrl = () => {
  if (process.env.REACT_APP_API_URL) {
    const url = process.env.REACT_APP_API_URL.replace(/\/+$/, '');
    return url.endsWith('/api') ? url : `${url}/api`;
  }
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') {
      return 'http://localhost:5000/api';
    }
  }
  return 'https://smart-parking-system-backend-w5kn.onrender.com/api';
};

const API_BASE_URL = getApiBaseUrl();

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Add token to requests
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Handle response errors
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // Check for Connection Refused / Network Error
    if (error.code === 'ERR_NETWORK' || !error.response) {
      console.error("🌐 Backend Connection Failed. Is the server running on port 5000?");
      error.message = "Unable to connect to the server. Please check if the backend is running.";
    }

    if (error.response?.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

// ===== AUTH SERVICES =====
export const authService = {
  register: (data) => api.post('/auth/register', data),
  verifyOTP: (data) => api.post('/auth/verify-otp', data),
  resendOTP: (data) => api.post('/auth/resend-otp', data),
  login: (data) => api.post('/auth/login', data),
  verifyLoginOTP: (data) => api.post('/auth/login-verify', data),
  getMe: () => api.get('/auth/me'),
  forgotPassword: (email) => api.post('/auth/forgot-password', { email }),
  resetPassword: (data) => api.post('/auth/reset-password', data),
  googleLogin: (data) => api.post('/auth/google', data),
};

// ===== PARKING SERVICES =====
export const parkingService = {
  getAllParking: (page, limit, city) =>
    api.get('/parking/all', { params: { page, limit, city } }),
  getNearbyParking: (lat, lon, radius) =>
    api.get('/parking/nearby', { params: { lat, lon, radius } }),
  getParkingDetails: (parkingId) => api.get(`/parking/${parkingId}/details`),
  getParkingStats: (parkingId) => api.get(`/parking/${parkingId}/stats`),
};

// ===== BOOKING SERVICES =====
export const bookingService = {
  getNearestParking: (lat, lon, radius, extra = {}) =>
    api.get('/bookings/nearest-parking', { params: { lat, lon, radius, ...extra } }),
  getParkingSlots: (parkingId, vehicleType, extra = {}) =>
    api.get(`/bookings/parking/${parkingId}/slots`, { params: { vehicleType, ...extra } }),
  createBooking: (data) => api.post('/bookings/create', data),
  paymentQR: (bookingId) => api.post(`/bookings/${bookingId}/pay-qr`),
  getUserBookings: (status, page, limit) =>
    api.get('/bookings/my-bookings', { params: { status, page, limit } }),
  cancelBooking: (bookingId) => api.post(`/bookings/${bookingId}/cancel`),
  checkOverstay: (bookingId) => api.get(`/bookings/${bookingId}/check-overstay`),
  exitParking: (bookingId) => api.post(`/bookings/${bookingId}/exit`),
  getBookingById: (bookingId) => api.get(`/bookings/${bookingId}`),
  createPaymentOrder: (bookingId, type = 'BOOKING', simulate = false) => 
    api.post('/payments/create-order', { bookingId, type, simulate }),
  verifyPayment: (paymentData) => api.post('/payments/verify', paymentData),
};

// ===== STAFF SERVICES =====
export const staffService = {
  verifyParking: (data) => api.post('/staff/verify-parking', data),
  markUnparked: (bookingId) => api.post(`/staff/mark-unparked/${bookingId}`),
  getPendingEntries: (parkingId, page, limit) =>
    api.get('/staff/pending-entries', { params: { parkingId, page, limit } }),
  getParkedVehicles: (parkingId, page, limit) =>
    api.get('/staff/parked-vehicles', { params: { parkingId, page, limit } }),
  getBookingDetails: (bookingId) => api.get(`/staff/booking/${bookingId}`),
};

// ===== ADMIN SERVICES =====
export const adminService = {
  getDashboardSummary: () => api.get('/admin/dashboard-summary'),
  getVehicleStats: (startDate, endDate) =>
    api.get('/admin/vehicle-stats', { params: { startDate, endDate } }),
  getRevenueStats: (days) => api.get('/admin/revenue-stats', { params: { days } }),
  getBookingTrends: (days) => api.get('/admin/booking-trends', { params: { days } }),
  getFineStats: (startDate, endDate) =>
    api.get('/admin/fine-stats', { params: { startDate, endDate } }),
  getParkingPerformance: () => api.get('/admin/parking-performance'),
  getHourlyTrends: () => api.get('/admin/hourly-trends'),
  getAllFeedback: () => api.get('/feedbacks/all'),
  updateFeedbackStatus: (id, status) => api.put(`/feedbacks/${id}`, { status }),
};

// ===== FEEDBACK SERVICES =====
export const feedbackService = {
  submitFeedback: (data) => api.post('/feedbacks', data),
  updateFeedbackStatus: (id, status) => api.put(`/feedbacks/${id}`, { status }),
};

// ===== VEHICLE SERVICES =====
let _metaCache = { data: FALLBACK_VEHICLE_META };
export const vehicleAPI = {
  getCachedMeta: () => _metaCache?.data || FALLBACK_VEHICLE_META,
  getMeta: async () => {
    try {
      const res = await api.get('/vehicles/meta');
      if (res?.data?.data) {
        _metaCache = res.data;
        return res;
      }
    } catch (e) {
      console.warn('Vehicle meta network fetch failed, using instant fallback:', e?.message || e);
    }
    return { data: _metaCache };
  },
  clearMetaCache: () => { _metaCache = { data: FALLBACK_VEHICLE_META }; },
  list: () => api.get('/vehicles'),
  create: (data) => api.post('/vehicles', data),
  update: (id, data) => api.put(`/vehicles/${id}`, data),
  remove: (id) => api.delete(`/vehicles/${id}`),
  setPrimary: (id) => api.patch(`/vehicles/${id}/primary`),
  availability: (start, end) =>
    api.get('/vehicles/availability', { params: { start, end } }),
  checkAvailability: ({ start, end } = {}) =>
    api.get('/vehicles/availability', { params: { start, end } }),
};

// ===== MAPS & ROUTING SERVICES =====
export const mapsAPI = {
  /**
   * Get a full route with turn-by-turn instructions.
   * @param {{ from:{lat,lng}, to:{lat,lng}, profile, alternatives, departAt }} params
   */
  getRoute: (params) => api.post('/maps/route', params),

  /**
   * Get a lightweight ETA (with optional traffic adjustment).
   * @param {{ from:{lat,lng}, to:{lat,lng}, profile, parkingId?, bookingStartTime? }} params
   */
  getETA: (params) => api.post('/maps/eta', params),

  /**
   * Rank nearby parking lots by composite score.
   * @param {{ from:{lat,lng}, vehicleType, profile, radiusKm?, destination?, weights? }} params
   */
  optimize: (params) => api.post('/maps/optimize', params),

  /**
   * Get traffic/occupancy prediction for a lot at a future time.
   * @param {string} parkingId
   * @param {string} at  ISO datetime string
   * @param {string} [vehicleType]
   */
  trafficPrediction: (parkingId, at, vehicleType) =>
    api.get('/maps/traffic-prediction', { params: { parkingId, at, vehicleType } }),

  /**
   * Snap a GPS coordinate to the nearest road.
   * @param {number} lat
   * @param {number} lng
   * @param {string} [profile]
   */
  snap: (lat, lng, profile = 'car') =>
    api.get('/maps/snap', { params: { lat, lng, profile } }),

  /** Backend health / cache stats */
  health: () => api.get('/maps/health'),

  // Convenience aliases (match component call-sites)
  optimizeLots: (params) => api.post('/maps/optimize', params),
  getTrafficPrediction: (parkingId, at, vehicleType) =>
    api.get('/maps/traffic-prediction', { params: { parkingId, at, vehicleType } }),
};

export default api;
