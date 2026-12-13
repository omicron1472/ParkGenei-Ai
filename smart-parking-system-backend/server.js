const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');

// Load environment variables
dotenv.config();

// Initialize express app
const app = express();

// Verify Supabase connection on startup
const supabase = require('./src/config/supabase');

// ===== MIDDLEWARE =====

// ✅ SIMPLE CORS (BEST FOR DEVELOPMENT)
app.use(cors({
  origin: [
    'http://localhost:3000',
    'http://localhost:3002',
    'http://127.0.0.1:3002',
    'https://smart-parking-system-3lne.vercel.app'
  ],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  exposedHeaders: ['x-rtb-fingerprint-id', 'request-id']
}));

app.use((req, res, next) => {
  res.setHeader(
    "Access-Control-Expose-Headers",
    "x-rtb-fingerprint-id, request-id"
  );
  next();
});

// Parse JSON
app.use(express.json());
app.use(express.urlencoded({ extended: true }));


// ===== ROUTES =====
const authRoutes = require('./src/routes/authRoutes');
const parkingRoutes = require('./src/routes/parkingRoutes');
const bookingRoutes = require('./src/routes/bookingRoutes');
const staffRoutes = require('./src/routes/staffRoutes');
const adminRoutes = require('./src/routes/adminRoutes');
const paymentRoutes = require('./src/routes/paymentRoutes');
const feedbackRoutes = require('./src/routes/feedbackRoutes');
const mapRoutes = require('./src/routes/mapRoutes');           // ← maps module
const vehicleRoutes = require('./src/routes/vehicleRoutes');   // ← vehicle management
const startBookingCron = require('./src/services/bookingCron');
const startTrafficCron = require('./src/services/trafficCron'); // ← traffic cron

// Start Cron Jobs
startBookingCron();
startTrafficCron(); // ← nightly traffic stat aggregation


// Health check
app.get('/', async (req, res) => {
  let dbStatus = 'disconnected';
  try {
    const { data, error } = await supabase.from('users').select('id').limit(1);
    dbStatus = error ? 'error' : 'connected';
  } catch {
    dbStatus = 'error';
  }

  res.status(200).json({
    success: true,
    message: 'Smart Vehicle Parking Backend API',
    version: '2.0.0',
    database: {
      provider: 'supabase',
      status: dbStatus,
    }
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/parking', parkingRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/feedbacks', feedbackRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/maps', mapRoutes);           // ← maps + routing
app.use('/api/vehicles', vehicleRoutes);   // ← vehicle management


// ===== ERROR HANDLING =====
app.use((err, req, res, next) => {
  console.error('Error:', err);

  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal Server Error',
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found',
  });
});


// ===== START SERVER =====
const PORT = process.env.PORT || 5000;

app.listen(PORT, '0.0.0.0', () => {
  console.log(`
✅ Smart Vehicle Parking Backend Running
🚀 Port: ${PORT}
🌍 Mode: ${process.env.NODE_ENV || 'development'}
📊 Database: Supabase (PostgreSQL)
  `);
});
