<<<<<<< HEAD
# Smart Vehicle Parking Slot Booking System 🅿️
This project was developed as a full-stack MERN Smart Parking Management System.
This repository is shared publicly for demonstration and interview purposes only.

Unauthorized copying, redistribution, or reuse of this code without permission is strictly prohibited.
A complete MERN stack application for smart parking lot management with real-time slot visualization, OTP-based authentication, advanced analytics, and automated fine calculations.

## Features ✨

### User Features
- **OTP-based Authentication**: Secure signup and login with email verification
- **Real-time Slot Visualization**: Interactive grid showing available, occupied, and reserved slots
- **Nearby Parking Search**: Find parking lots within 5km using geolocation
- **Smart Booking**: Select vehicle type, time, and specific parking slot
- **QR Code Payment**: Simulate payment with generated booking QR codes
- **Booking History**: Track all past and upcoming bookings with vehicle plate badges
- **Vehicle Categories**: Support for 2W, 3W, 4W, and Heavy vehicles with distinct slots
- **Vehicle Fleet Management**: Register up to 5 vehicles per account with make/model/plate
- **Compulsory Vehicle Gate**: Users must register at least one vehicle before booking (staff/admin exempt)
- **EV Support**: Green plate badges, connector type selection, EV charging bay toggle
- **Smart Vehicle Selector**: Auto-preselects primary vehicle, shows overlap conflicts in real-time

### Staff Features
- **QR Verification**: Verify vehicle entry by scanning booking QR codes
- **Pending Entries Management**: View and verify pending bookings
- **Parked Vehicles Tracking**: Monitor currently parked vehicles
- **Unpark Management**: Mark vehicles as unparked and calculate fines

### Admin Features
- **Advanced Analytics Dashboard**: 7+ different chart visualizations
- **Real-time Metrics**: 
  - Vehicles parked today
  - Active bookings
  - Revenue collection
  - Fines collected
  - Occupancy rates
  - Available slots
- **Revenue Analytics**: Daily breakdown of booking vs fine revenue
- **Booking Trends**: Daily total/completed/cancelled bookings
- **Vehicle Distribution**: Pie chart by vehicle type
- **Parking Performance**: Compare occupancy and revenue across lots
- **Hourly Trends**: 24-hour parking activity heatmap

### System Features
- **Overstay Detection**: Automatic detection and fine calculation
- **Email Notifications**: 
  - OTP verification
  - Booking confirmation
  - Parking confirmation
  - Overstay notifications
  - Password reset
- **Role-based Access Control**: User, Staff, Admin roles with secure JWT auth
- **Geolocation**: Haversine formula for accurate distance calculation
- **Database Indexing**: Optimized MongoDB queries with compound and geospatial indexes
- **Error Handling**: Comprehensive error handling with meaningful messages
- **EV Charging Infrastructure**: Per-lot charger configuration with connector types, power ratings, and pricing
- **Vehicle Overlap Prevention**: Optimistic concurrency control prevents double-booking of the same vehicle
- **Plate Normalization**: Consistent Indian plate format validation (Standard + Bharat BH series)

## Tech Stack 🛠️

### Backend
- **Node.js** - Server runtime
- **Express.js** - Web framework
- **MongoDB** - NoSQL database
- **Mongoose** - MongoDB ODM
- **Bcrypt** - Password hashing
- **JWT** - Authentication tokens
- **Nodemailer** - Email service
- **QRCode** - QR code generation

### Frontend
- **React.js** - UI framework
- **React Router** - Navigation
- **Context API** - State management
- **Axios** - HTTP client
- **Recharts** - Data visualization
- **CSS3** - Styling with animations

## Project Structure 📁

### Backend
```
smart-parking-system-backend/
├── src/
│   ├── server.js              # Express server setup
│   ├── config/
│   │   ├── db.js              # MongoDB connection
│   │   └── vehicleConstants.js # Vehicle types, fuels, connectors, plate formats
│   ├── data/
│   │   └── vehicleData.json   # India make/model catalogue (2W + 4W)
│   ├── models/
│   │   ├── User.js            # User schema with OTP fields
│   │   ├── ParkingLot.js      # Parking location + EV charging config
│   │   ├── Slot.js            # Slots with EV charger metadata
│   │   ├── Booking.js         # Booking with vehicle ref & EV charging
│   │   ├── Vehicle.js         # User vehicle fleet (max 5)
│   │   └── Payment.js         # Transaction tracking
│   ├── controllers/
│   │   ├── authController.js      # Authentication logic
│   │   ├── bookingController.js   # Booking + overlap + EV validation
│   │   ├── parkingController.js   # Parking CRUD & stats + EV filters
│   │   ├── vehicleController.js   # Vehicle CRUD + availability
│   │   ├── staffController.js     # Staff verification
│   │   └── adminController.js     # Analytics endpoints
│   ├── routes/
│   │   ├── authRoutes.js      # Auth endpoints
│   │   ├── bookingRoutes.js   # Booking endpoints
│   │   ├── parkingRoutes.js   # Parking endpoints
│   │   ├── vehicleRoutes.js   # Vehicle CRUD endpoints
│   │   ├── staffRoutes.js     # Staff endpoints
│   │   └── adminRoutes.js     # Admin analytics
│   ├── middleware/
│   │   └── authMiddleware.js  # JWT & RBAC
│   └── utils/
│       ├── emailSender.js     # Email templates
│       ├── otpUtil.js         # OTP generation
│       ├── qrGenerator.js     # QR code creation
│       ├── locationUtil.js    # Distance calculation
│       └── migrate_vehicles.js # One-time vehicle migration
└── package.json
```

### Frontend
```
smart-parking-system-frontend/
├── src/
│   ├── App.js               # Main app with routing
│   ├── pages/
│   │   ├── Auth/
│   │   │   ├── Login.jsx
│   │   │   └── Register.jsx
│   │   ├── Admin/
│   │   │   └── AdminDashboard.jsx
│   │   ├── User/
│   │   │   ├── UserHome.jsx
│   │   │   └── UserParking.jsx
│   │   └── Staff/
│   │       └── StaffDashboard.jsx
│   ├── components/
│   │   ├── SlotGrid.jsx             # Slot visualization with EV badges
│   │   └── vehicle/
│   │       ├── VehicleForm.jsx       # Add/edit vehicle (cascading dropdowns)
│   │       ├── VehicleCard.jsx       # Fleet card with plate badge & EV chip
│   │       ├── VehicleSelector.jsx   # Booking-time vehicle picker
│   │       ├── PlateInput.jsx        # Indian plate format input
│   │       └── CompulsoryVehicleGate.jsx  # Enforce ≥1 vehicle
│   ├── context/
│   │   └── AuthContext.js    # Auth state + hasVehicle flag
│   ├── services/
│   │   └── api.js            # API service layer + vehicleAPI
│   └── styles/
│       ├── Auth.css
│       ├── AdminDashboard.css
│       ├── UserHome.css
│       ├── UserParking.css
│       ├── SlotGrid.css
│       ├── StaffDashboard.css
│       └── Vehicle.css       # Fleet cards, plate badges, EV chips
└── package.json
```

## Installation & Setup 🚀

### Backend Setup

1. **Clone and Install**
```bash
cd smart-parking-system-backend
npm install
```

2. **Environment Configuration**
Create `.env` file:
```env
PORT=5000
NODE_ENV=development
MONGO_URI=mongodb://localhost:27017/parking_system
JWT_SECRET=your_super_secret_jwt_key_12345
EMAIL_USER=your_email@gmail.com
EMAIL_PASS=your_app_specific_password
CORS_ORIGIN=http://localhost:3000
```

3. **MongoDB Setup**
```bash
# Using MongoDB Atlas (recommended)
# Update MONGO_URI with your connection string

# Or local MongoDB
mongod
```

4. **Start Backend Server**
```bash
npm start
# Server runs on http://localhost:5000
```

### Frontend Setup

1. **Install Dependencies**
```bash
cd smart-parking-system-frontend
npm install
```

2. **Start Development Server**
```bash
npm start
# App opens on http://localhost:3000
```

## API Endpoints 📚

### Authentication
- `POST /api/auth/register` - Register new user
- `POST /api/auth/verify-otp` - Verify OTP
- `POST /api/auth/resend-otp` - Resend OTP
- `POST /api/auth/login` - Login user
- `POST /api/auth/forgot-password` - Request password reset
- `POST /api/auth/reset-password` - Reset password
- `GET /api/auth/me` - Get current user

### Bookings
- `GET /api/bookings/nearest-parking` - Find nearby parking
- `GET /api/bookings/parking/:parkingId/slots` - Get available slots
- `POST /api/bookings/create` - Create booking
- `POST /api/bookings/:bookingId/pay-qr` - Process QR payment
- `GET /api/bookings/my-bookings` - Get user bookings
- `POST /api/bookings/:bookingId/cancel` - Cancel booking
- `GET /api/bookings/:bookingId/check-overstay` - Check overstay

### Parking
- `GET /api/parking/all` - Get all parking lots
- `GET /api/parking/nearby` - Find nearby parking (geospatial)
- `GET /api/parking/:parkingId/details` - Get parking details
- `GET /api/parking/:parkingId/stats` - Get parking statistics
- `POST /api/parking/create` - Create parking (admin only)
- `PUT /api/parking/:parkingId/update` - Update parking (admin only)

### Staff
- `POST /api/staff/verify-parking` - Verify vehicle entry
- `POST /api/staff/mark-unparked/:bookingId` - Mark vehicle as unparked
- `GET /api/staff/pending-entries` - Get pending entries
- `GET /api/staff/parked-vehicles` - Get parked vehicles
- `GET /api/staff/booking/:bookingId` - Get booking details

### Admin Analytics
- `GET /api/admin/dashboard-summary` - KPI metrics
- `GET /api/admin/vehicle-stats` - Vehicle distribution
- `GET /api/admin/revenue-stats` - Daily revenue breakdown
- `GET /api/admin/booking-trends` - Booking trends
- `GET /api/admin/fine-stats` - Fine statistics
- `GET /api/admin/parking-performance` - Parking lot comparison
- `GET /api/admin/hourly-trends` - 24-hour parking trends

### Vehicles & Fleet Endpoints

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/vehicles/meta` | JWT | Static catalog: vehicle types, fuels, connectors, compatibility, makes/models, plate formats |
| `GET` | `/api/vehicles` | JWT | Get user's active vehicles (primary vehicle listed first) |
| `POST` | `/api/vehicles` | JWT | Register new vehicle (max 5 per user; auto-primary for first vehicle) |
| `PUT` | `/api/vehicles/:id` | JWT | Update vehicle details (restricted fields locked during active bookings) |
| `DELETE` | `/api/vehicles/:id` | JWT | Soft delete vehicle (blocked if active booking exists; auto-promotes next primary) |
| `PATCH` | `/api/vehicles/:id/primary` | JWT | Set vehicle as primary |
| `GET` | `/api/vehicles/availability` | JWT | Check availability for time window `?start=ISO&end=ISO` |

#### Example Requests & Responses

##### 1. Register Vehicle (`POST /api/vehicles`)
**Request Header**: `Authorization: Bearer <jwt_token>`  
**Request Body (Electric Vehicle)**:
```json
{
  "vehicleType": "fourWheeler",
  "fuelType": "Electric",
  "connectorType": "CCS2",
  "batteryCapacityKWh": 40.5,
  "rangeKm": 453,
  "make": "Tata",
  "model": "Nexon EV",
  "category": "SUV",
  "plateNumber": "PB 10 AB 1234",
  "color": "Teal Blue",
  "nickname": "Daily Commuter"
}
```
**Response (`201 Created`)**:
```json
{
  "success": true,
  "message": "Vehicle added successfully",
  "data": {
    "_id": "671391d4e12fa89b21a0011a",
    "user": "671380fae12fa89b21a00055",
    "vehicleType": "fourWheeler",
    "fuelType": "Electric",
    "connectorType": "CCS2",
    "batteryCapacityKWh": 40.5,
    "rangeKm": 453,
    "make": "Tata",
    "model": "Nexon EV",
    "category": "SUV",
    "plateNumber": "PB10AB1234",
    "plateDisplay": "PB 10 AB 1234",
    "color": "Teal Blue",
    "nickname": "Daily Commuter",
    "isPrimary": true,
    "isEV": true,
    "isActive": true
  }
}
```

##### 2. Vehicle Availability Check (`GET /api/vehicles/availability?start=...&end=...`)
**Request**:
```http
GET /api/vehicles/availability?start=2026-10-20T10:00:00.000Z&end=2026-10-20T12:00:00.000Z
Authorization: Bearer <jwt_token>
```
**Response (`200 OK`)**:
```json
{
  "success": true,
  "data": [
    {
      "_id": "671391d4e12fa89b21a0011a",
      "plateNumber": "PB10AB1234",
      "plateDisplay": "PB 10 AB 1234",
      "make": "Tata",
      "model": "Nexon EV",
      "isEV": true,
      "isPrimary": true,
      "available": false,
      "conflict": {
        "bookingId": "6713998ae12fa89b21a0022b",
        "start": "2026-10-20T09:30:00.000Z",
        "end": "2026-10-20T11:00:00.000Z",
        "parkingName": "Downtown Metro Hub"
      }
    }
  ]
}
```

##### 3. Create Booking with Vehicle & EV Charging (`POST /api/bookings/create`)
**Request Body**:
```json
{
  "parkingId": "67137f8be12fa89b21a00010",
  "slotId": "67137fc0e12fa89b21a00025",
  "vehicleId": "671391d4e12fa89b21a0011a",
  "startTime": "2026-10-20T14:00:00.000Z",
  "endTime": "2026-10-20T16:00:00.000Z",
  "requiresCharging": true
}
```
**Response (`201 Created`)**:
```json
{
  "success": true,
  "message": "Booking created successfully",
  "data": {
    "bookingId": "BK-1729272300000",
    "vehicle": "671391d4e12fa89b21a0011a",
    "vehicleType": "fourWheeler",
    "vehicleNumber": "PB10AB1234",
    "requiresCharging": true,
    "vehicleSnapshot": {
      "plateNumber": "PB10AB1234",
      "make": "Tata",
      "model": "Nexon EV",
      "vehicleType": "fourWheeler",
      "category": "SUV",
      "fuelType": "Electric",
      "isEV": true,
      "connectorType": "CCS2"
    },
    "bookingAmount": 160,
    "bookingStatus": "pending",
    "paymentStatus": "pending"
  }
}
```

## Demo Credentials 👤

### User Account
- **Email**: user@example.com
- **Password**: password123

### Admin Account
- **Email**: admin@example.com
- **Password**: admin123

### Staff Account
- **Email**: staff@example.com
- **Password**: staff123

## Key Features Explained 🔍

### OTP Verification Flow
1. User enters email during registration
2. System generates 6-digit OTP (valid for 10 minutes)
3. OTP sent via email
4. User verifies OTP to complete registration
5. Automatic login after verification

### Booking Process
1. User enables location services
2. App finds nearby parking within 5km (with optional EV charging filter)
3. User selects parking lot — lot cards show EV charger availability
4. **VehicleSelector** auto-preselects the user's primary vehicle
5. System checks vehicle availability (rejects overlapping bookings)
6. User selects slot and duration, optionally toggles EV charging bay
7. System validates connector compatibility for EV bookings
8. QR code generated for payment
9. Booking confirmation with vehicle snapshot and QR code

### Vehicle Fleet Management
1. User navigates to Profile → My Vehicles
2. Registers vehicles (max 5) with cascading Make → Model → Category dropdowns
3. Indian plate format validated and normalized (PB10AB1234, 22BH1234AB)
4. EV vehicles require connector type selection (CCS2, Type2, CHAdeMO, etc.)
5. One vehicle can be marked as "Primary" for auto-selection in bookings
6. **Compulsory Gate**: blocks booking pages until ≥ 1 vehicle is registered

### Staff Verification
1. Staff scans customer's booking QR code
2. System validates QR against active bookings
3. Verifies time window (not too early/late)
4. Staff confirms physical plate matches booking plate (checkbox gate)
5. Marks vehicle as parked with EV charging bay indicator
6. Sends confirmation email to customer

### Overstay Detection & Fines
1. System monitors booking end times
2. Detects vehicles beyond end time
3. Calculates fine: `(actual_duration - booked_duration) × hourly_rate`
4. Sends overstay notification email
5. Admin tracks fine collection

### Analytics Dashboard
1. **Today's Metrics**: Real-time KPI cards
2. **Vehicle Distribution**: Pie chart by type
3. **Revenue Breakdown**: Booking vs Fine revenue
4. **Daily Trends**: Line chart for 7-day trends
5. **Booking Trends**: Bar chart (total/completed/cancelled)
6. **Hourly Trends**: 24-hour parking activity
7. **Performance Table**: Parking lot comparison

## Security Features 🔒

- **Password Hashing**: Bcrypt with 10 salt rounds
- **JWT Tokens**: Secure 7-day expiry tokens
- **Role-based Access**: User/Staff/Admin permissions
- **OTP Verification**: 10-minute validity
- **CORS Protection**: Configured origin validation
- **Input Validation**: Server-side validation on all endpoints
- **Error Handling**: Generic errors prevent info leakage

## Database Models 💾

### User Model
```javascript
{
  name: String,
  email: String (unique, indexed),
  phone: String,
  password: String (hashed),
  role: String (user/staff/admin),
  isVerified: Boolean,
  otp: String,
  otpExpires: Date,
  totalBookings: Number,
  totalMoneySpent: Number,
  createdAt: Date,
  updatedAt: Date
}
```

### Vehicle Model _(New)_
```javascript
{
  user: ObjectId (User ref),
  vehicleType: String (twoWheeler/fourWheeler/threeWheeler/heavyVehicle),
  fuelType: String (Petrol/Diesel/CNG/Electric/Hybrid),
  connectorType: String (CCS2/Type2 (AC)/CHAdeMO/Bharat DC-001/...),
  batteryCapacityKWh: Number,
  rangeKm: Number,
  make: String,
  model: String,
  category: String (Hatchback/Sedan/SUV/Scooter/...),
  plateNumber: String (normalized, unique per user),
  plateDisplay: String (formatted: "PB 10 AB 1234"),
  color: String,
  nickname: String,
  isEV: Boolean (virtual, true when fuelType === 'Electric'),
  isPrimary: Boolean (default false),
  isActive: Boolean (default true)
}
```

### ParkingLot Model
```javascript
{
  name: String,
  address: String,
  city: String,
  location: GeoJSON Point (2dsphere indexed),
  totalSlots: Number,
  slotsByType: Object,
  hourlyRate: Number,
  maxHours: Number,
  overStayFinePerHour: Number,
  createdBy: ObjectId (Admin reference),
  isActive: Boolean,
  evCharging: {             // New: EV infrastructure
    available: Boolean,
    totalChargers: Number,
    connectorTypes: [String],
    chargingFeePerHour: Number,
    chargingFeePerKwh: Number,
    pricingModel: String (perHour/perKwh)
  }
}
```

### Booking Model
```javascript
{
  bookingId: String (unique),
  userId: ObjectId,
  parkingId: ObjectId,
  slotId: ObjectId,
  vehicle: ObjectId (Vehicle ref),    // New: links to registered vehicle
  vehicleSnapshot: {                  // New: frozen at booking time
    plateNumber, make, model, vehicleType, fuelType, isEV, connectorType
  },
  vehicleType: String,
  vehicleNumber: String,
  startTime: Date,
  endTime: Date,
  bookingAmount: Number,
  fineAmount: Number,
  totalPaid: Number,
  paymentStatus: String,
  bookingStatus: String,
  qrCode: String,
  isParked: Boolean,
  parkedAt: Date,
  unparkedAt: Date,
  staffVerificationId: ObjectId
}
```

## Vehicle Fleet & EV Configuration Guide 🚗⚡

### 1. Extending `vehicleData.json`
The catalog in `smart-parking-system-backend/src/data/vehicleData.json` provides cascading options for Make ➔ Model ➔ Fuel Type ➔ Category in the UI, and automatically suggests the standard EV connector.

#### Catalog Structure:
```json
{
  "fourWheeler": {
    "makes": [
      {
        "name": "Tata",
        "models": [
          {
            "name": "Nexon EV",
            "category": "SUV",
            "fuelTypes": ["Electric"],
            "defaultConnector": "CCS2"
          },
          {
            "name": "Harrier",
            "category": "SUV",
            "fuelTypes": ["Diesel"]
          }
        ]
      }
    ]
  },
  "twoWheeler": {
    "makes": [ ... ]
  }
}
```

#### Adding a New Vehicle Model / Make:
To add a new vehicle (for instance, a new Tesla model or custom 2-wheeler), simply add it to the corresponding vehicle type array:
```json
{
  "name": "Tesla",
  "models": [
    {
      "name": "Model 3",
      "category": "Sedan",
      "fuelTypes": ["Electric"],
      "defaultConnector": "CCS2"
    }
  ]
}
```
*Note: Users can also choose "Others" from the Make or Model dropdown to enter a custom brand/model, which is saved seamlessly.*

---

### 2. Changing the Plate Country Constant
Plate validation and formatting are centralized in `smart-parking-system-backend/src/config/vehicleConstants.js`:

```javascript
// Current default: India (IN)
const PLATE_COUNTRY = 'IN';

const PLATE_FORMATS = [
  /^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$/,   // Standard Indian (e.g., DL01AB1234, PB10CD5678)
  /^[0-9]{2}BH[0-9]{4}[A-Z]{1,2}$/,             // Bharat (BH) series (e.g., 22BH1234AB)
];
```

#### Switching to Another Country:
To support another country (e.g., United Kingdom or United States):
1. Change `PLATE_COUNTRY` (e.g. `'UK'`).
2. Update the `PLATE_FORMATS` array with the target country's regex rules:
```javascript
const PLATE_COUNTRY = 'UK';
const PLATE_FORMATS = [
  /^[A-Z]{2}[0-9]{2}[A-Z]{3}$/, // Current UK format (e.g., AB12 CDE)
];
```
3. Update `formatPlateDisplay(plate)` in `vehicleConstants.js` if custom spacing is preferred.

**Zero Frontend Changes Required**: The frontend `PlateInput.jsx` and `VehicleForm.jsx` fetch regex patterns dynamically from `GET /api/vehicles/meta`, so the UI instantly validates according to the new country rules without code duplication.

---

### 3. EV Charging Infrastructure & Slot Setup
Parking facilities can declare EV charging capabilities with specific connector types, power ratings, and charging pricing models.

#### ParkingLot Configuration (`ParkingLot.evCharging`):
```javascript
evCharging: {
  available: true,
  totalChargers: 4,
  chargerTypes: [
    { connectorType: 'CCS2', count: 2, powerKw: 50 },
    { connectorType: 'Type2 (AC)', count: 2, powerKw: 22 }
  ],
  pricingModel: 'perHour', // 'perHour' or 'perKwh'
  rate: 40                 // flat ₹40/hr charging fee added to parking fee
}
```

#### Slot EV Charger Fields (`Slot`):
```javascript
{
  slotNumber: "EV-01",
  slotType: "fourWheeler",
  isEVCharger: true,
  connectorType: "CCS2",
  chargerPowerKw: 50,
  chargerStatus: "available" // 'available', 'inUse', 'outOfOrder'
}
```

#### Connector Compatibility Matrix:
| Vehicle Connector | Compatible Charger Bays |
|---|---|
| `CCS2` | `CCS2` |
| `Type2 (AC)` | `Type2 (AC)` |
| `CHAdeMO` | `CHAdeMO` |
| `Bharat DC-001` | `Bharat DC-001` |
| `Bharat AC-001` | `Bharat AC-001` |
| `GB/T` | `GB/T` |
| `Other` | Compatible with all chargers (warning shown) |

*Enforcement: Non-electric vehicles attempting to select `requiresCharging: true` or reserve an EV charger slot are strictly rejected with HTTP 400.*

---

### 4. Running Migrations & Seed Data
- **Seed Lots with EV Chargers**:
  ```bash
  cd smart-parking-system-backend
  node src/utils/seed.js
  # Or for 100+ multi-city lots:
  node src/utils/mega_parking_seed.js
  ```
- **Vehicle Migration Script**:
  Safely inspects existing users and bookings without modifying or deleting legacy data:
  ```bash
  node src/utils/migrate_vehicles.js
  ```

---

## Performance Optimizations ⚡

- **Database Indexes**: Compound and geospatial indexes for fast queries
- **JWT Caching**: Token validation in middleware
- **Lazy Loading**: Frontend components load on demand
- **API Response Caching**: Reduce database queries
- **Aggregation Pipelines**: Efficient analytics calculations
- **Pagination**: List endpoints support pagination

## Deployment Checklist ✅

- [ ] Set strong `JWT_SECRET`
- [ ] Use production MongoDB Atlas URL
- [ ] Configure Gmail App Password for email
- [ ] Enable HTTPS/SSL
- [ ] Set `NODE_ENV=production`
- [ ] Configure proper CORS origins
- [ ] Set up monitoring and logging
- [ ] Configure backup strategy
- [ ] Test all email notifications
- [ ] Load test the system

## Next Steps / Future Enhancements 🚀

- [x] Payment gateway integration (Razorpay)
- [x] Vehicle fleet management (up to 5 per user)
- [x] EV charging infrastructure support
- [x] Dark mode / glassmorphic UI
- [x] Open-source Maps & Routing (Leaflet, GraphHopper, OSRM)
- [ ] Real-time notifications (WebSocket/Socket.io)
- [ ] Mobile app (React Native)
- [ ] Vehicle registration plate recognition (OCR)
- [ ] Customer support chat
- [ ] Multiple language support
- [ ] Advanced reporting
- [ ] Integration with traffic cameras
- [ ] Mobile wallet support

## Troubleshooting 🔧

### MongoDB Connection Error

# Ensure MongoDB is running
mongod

# Or use MongoDB Atlas with your connection string
MONGO_URI=mongodb+srv://<username>:<password>@cluster.mongodb.net/parking_system


### Email Not Sending
- Enable Less Secure App Access in Gmail
- Use App-specific password for Gmail
- Check Firebase/Nodemailer configuration

### CORS Errors
- Verify `CORS_ORIGIN` matches frontend URL
- Check browser console for exact error
- Ensure credentials are included in requests

### Token Expired
- Clear localStorage
- Login again
- Tokens refresh automatically on page reload

## Maps & Open-Source Routing Stack 🗺️

This project includes a production-grade geospatial routing engine built entirely on open-source map technologies:

### Key Highlights
- **No Google Maps API Key Required**: Built with OpenStreetMap (OSM), Leaflet, GraphHopper, and OSRM.
- **Resilient Fallback Orchestrator**: GraphHopper (primary, rich instructions) ➔ OSRM (fast matrix/table & fallback) ➔ Haversine (last resort).
- **Live In-App Navigation View**: Real-time GPS tracking (`navigator.geolocation.watchPosition`), heads-up turn display, voice announcements via Web Speech API (`speechSynthesis`), and automatic rerouting when off-track.
- **Smart Parking Recommendations (`/api/maps/optimize`)**: Ranks candidate parking facilities using a composite scoring algorithm that balances road travel time, hourly pricing, real-time slot availability, and walking distance to final destination.
- **Traffic Congestion Prediction**: Pre-computed hour-of-week occupancy models using the app's historical booking data with EWMA smoothing.
- **Admin Geographic Overview**: Live interactive lot map integrated into the admin dashboard showing real-time occupancy levels and revenue across all parking locations.

### Routing Stack Setup (Docker)
Run the local routing container stack with docker-compose:
```bash
docker compose -f docker-compose.routing.yml up -d
```
See [`ROUTING_SETUP.md`](ROUTING_SETUP.md) for full instructions on downloading OSM extracts (e.g. Geofabrik) and generating OSRM graph files.

### New Maps API Endpoints
| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/maps/route` | JWT | Polyline geometry, distance, duration, turn-by-turn instructions |
| `POST` | `/api/maps/eta` | JWT | Road travel ETA with congestion adjustment & late-arrival warning |
| `POST` | `/api/maps/optimize` | JWT | Ranked lot recommendations with normalized score breakdown |
| `GET` | `/api/maps/traffic-prediction` | Optional | Predicted congestion level and available slot estimates |
| `GET` | `/api/maps/snap` | Optional | Nearest road snapping via OSRM |


## Contributing 🤝

Contributions welcome! Please follow these steps:
1. Fork the repository
2. Create a feature branch
3. Commit changes
4. Push to branch
5. Create Pull Request

## License 📄

This project is licensed under the MIT License - see LICENSE file for details.

## Support 💬

For issues, questions, or suggestions:
- Open an issue on GitHub
- Contact: support@smartparking.com
- Check existing documentation

---

**Built with ❤️ using MERN Stack**

**Last Updated**: 2026
**Status**: Production Ready

## Author

Vansh Kaushik  
Full Stack Developer  
Chitkara University  

© 2026 Vansh Kaushik. All rights reserved.
This project is shared publicly for demonstration and interview purposes only.
Unauthorized copying, redistribution, or reuse of this code is strictly prohibited.
=======

>>>>>>> fb288556e3c4d7f06890d38a41516ec91c56fd8c
