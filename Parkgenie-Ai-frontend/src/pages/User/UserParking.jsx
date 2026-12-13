import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { bookingService, mapsAPI } from '../../services/api';
import SlotGrid from '../../components/SlotGrid';
import ParkingMap from '../../components/map/ParkingMap';
import RoutePanel from '../../components/map/RoutePanel';
import TrafficBadge from '../../components/map/TrafficBadge';
import OptimizedLotList from '../../components/map/OptimizedLotList';
import { ParkingSquare, MapPin, AlertTriangle, RefreshCw, Search, Navigation, X, Calendar, Clock, Banknote, ChevronDown, Timer, Map, List, Sparkles, Zap } from 'lucide-react';
import VehicleSelector from '../../components/vehicle/VehicleSelector';
import '../../styles/UserParking.css';
import '../../styles/Map.css';
import '../../styles/Vehicle.css';

// Formats a Date as local time for <input type="datetime-local">
const toLocalInputValue = (date) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

// Default start: about 5 minutes from now, rounded up to the next 5-minute mark
const getDefaultStart = () => {
  const d = new Date(Date.now() + 5 * 60 * 1000);
  d.setSeconds(0, 0);
  const rem = d.getMinutes() % 5;
  if (rem) d.setMinutes(d.getMinutes() + (5 - rem));
  return d;
};

const toLocalISOString = (d) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const UserParking = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  // DATA
  const [parkingLots, setParkingLots] = useState([]);
  const [selectedParking, setSelectedParking] = useState(null);
  const [slots, setSlots] = useState([]);

  // Booking
  const [selectedUserVehicle, setSelectedUserVehicle] = useState(null);
  const [requiresCharging, setRequiresCharging] = useState(false);
  const [filterEVLots, setFilterEVLots] = useState(false);
  const [vehicleType, setVehicleType] = useState('fourWheeler');
  const [startTime, setStartTime] = useState(() => toLocalInputValue(getDefaultStart()));
  const [duration, setDuration] = useState('1');
  const [durationUnit, setDurationUnit] = useState('hours');
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [radius, setRadius] = useState(5000); // Default to Anywhere (All India)
  const [userCoords, setUserCoords] = useState(null);

  // UI
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [step, setStep] = useState('location'); // location -> parking -> slots
  const [bookingAmount, setBookingAmount] = useState(0);
  const [radiusDropdownOpen, setRadiusDropdownOpen] = useState(false);
  const radiusRef = React.useRef(null);

  // Routing & Map State
  const [viewMode, setViewMode] = useState('list'); // 'list' | 'map' | 'optimized'
  const [activeRoute, setActiveRoute] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState('car');
  const [rankedLots, setRankedLots] = useState([]);
  const [rankedLoading, setRankedLoading] = useState(false);
  const [activePreset, setActivePreset] = useState('balanced');
  const [arrivalWarning, setArrivalWarning] = useState(false);
  const [lotCongestion, setLotCongestion] = useState(null);
  const [previewLot, setPreviewLot] = useState(null);

  const calculateRouteToLot = useCallback(async (lot, profile = selectedProfile) => {
    if (!userCoords || !lot?.location?.coordinates) return;
    try {
      setRouteLoading(true);
      const [lotLng, lotLat] = lot.location.coordinates;
      const res = await mapsAPI.getRoute({
        from: { lat: userCoords.latitude, lng: userCoords.longitude },
        to: { lat: lotLat, lng: lotLng },
        profile,
        departAt: startTime || undefined,
      });
      const routeData = res.data?.data || res.data;
      setActiveRoute(routeData);

      if (lot._id) {
        try {
          const congRes = await mapsAPI.trafficPrediction(lot._id);
          const congData = congRes.data?.data || congRes.data;
          setLotCongestion(congData);
        } catch {
          setLotCongestion(null);
        }
      }
    } catch (err) {
      console.warn('Failed to calculate route to lot', err);
    } finally {
      setRouteLoading(false);
    }
  }, [userCoords, selectedProfile, startTime]);

  const fetchOptimizedLots = useCallback(async (weights = {}) => {
    if (!userCoords) return;
    try {
      setRankedLoading(true);
      const res = await mapsAPI.optimize({
        from: { lat: userCoords.latitude, lng: userCoords.longitude },
        vehicleType,
        profile: selectedProfile,
        radiusKm: radius === 5000 ? 50 : radius,
        weights,
      });
      const data = res.data?.data || res.data;
      setRankedLots(data.ranked || []);
    } catch (err) {
      console.warn('Failed to fetch optimized lots', err);
    } finally {
      setRankedLoading(false);
    }
  }, [userCoords, vehicleType, selectedProfile, radius]);

  // Check ETA against booking startTime
  useEffect(() => {
    if (selectedParking && userCoords && startTime && selectedParking.location?.coordinates) {
      const checkETA = async () => {
        try {
          const [lotLng, lotLat] = selectedParking.location.coordinates;
          const res = await mapsAPI.getETA({
            from: { lat: userCoords.latitude, lng: userCoords.longitude },
            to: { lat: lotLat, lng: lotLng },
            profile: selectedProfile,
            parkingId: selectedParking._id,
            bookingStartTime: new Date(startTime).toISOString(),
          });
          const data = res.data?.data || res.data;
          setArrivalWarning(Boolean(data?.arrivalWarning));
        } catch (e) {
          setArrivalWarning(false);
        }
      };
      checkETA();
    }
  }, [selectedParking, userCoords, startTime, selectedProfile]);

  // Close radius dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (radiusRef.current && !radiusRef.current.contains(event.target)) {
        setRadiusDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // ================= FETCH PARKING =================
  const fetchNearbyParking = useCallback(async (coords, r, evOnly = filterEVLots) => {
    try {
      setLoading(true);
      setError('');
      setParkingLots([]);

      console.log('🔍 Searching parking at radius:', r, 'EV:', evOnly);

      const response = await bookingService.getNearestParking(
        coords.latitude,
        coords.longitude,
        r,
        { evCharging: evOnly ? 'true' : 'false' }
      );

      const lots = response?.data?.data?.parkingLots || [];
      setParkingLots(lots);

      if (lots.length === 0) {
        setError('🚫 No parking found nearby. Try increasing search radius.');
      }
    } catch (err) {
      console.error('Parking fetch error:', err);
      setError('Failed to fetch nearby parking.');
    } finally {
      setLoading(false);
    }
  }, [filterEVLots]);

  // ================= GET LOCATION =================
  const getLocation = useCallback((forceRefresh = false) => {
    if (!navigator.geolocation) {
      setError('Geolocation not supported.');
      return;
    }

    if (userCoords && !forceRefresh) {
      fetchNearbyParking(userCoords, radius);
      return;
    }

    setLoading(true);
    setStep('location');
    setError('');

    console.log('📡 Getting location...');

    // IP-based geolocation fallback when GPS is denied/unavailable
    const fallbackToIP = async (reason) => {
      console.warn(`⚠️ GPS failed (${reason}), falling back to IP geolocation...`);
      try {
        const res = await fetch('https://ipapi.co/json/');
        const data = await res.json();
        if (data.latitude && data.longitude) {
          const coords = { latitude: data.latitude, longitude: data.longitude };
          console.log('📍 IP location:', coords, `(${data.city}, ${data.region})`);
          setUserCoords(coords);
          setStep('parking');
          setLoading(false);
          setError(`Using approximate location (${data.city || 'your area'}). Enable GPS for better accuracy.`);
          return;
        }
      } catch (ipErr) {
        console.error('IP geolocation also failed:', ipErr);
      }
      // Both GPS and IP failed — show error but still allow manual use
      setError('Could not detect location. Use "Demo Location" or enable GPS.');
      setLoading(false);
      setStep('parking');
    };

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        };
        console.log('✅ Location:', coords);
        setUserCoords(coords);
        setStep('parking');
        setLoading(false);
      },
      (err) => {
        console.error('Geolocation error:', err);
        if (err.code === 1) {
          // Permission denied → try IP fallback automatically
          fallbackToIP('permission denied');
        } else if (err.code === 3) {
          fallbackToIP('timeout');
        } else {
          fallbackToIP('unavailable');
        }
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 60000,
      }
    );
  }, [userCoords, radius, fetchNearbyParking]);

  // ================= SIDE EFFECTS =================

  // 1. Initial location fetch
  useEffect(() => {
    if (!user) {
      navigate('/login');
      return;
    }
    if (!userCoords && !loading) {
      getLocation();
    }
  }, [user, userCoords, loading, getLocation, navigate]);

  // 2. Search trigger when radius or coords change
  useEffect(() => {
    if (userCoords) {
      fetchNearbyParking(userCoords, radius);
    }
  }, [radius, userCoords, fetchNearbyParking]);

  // 3. Amount calculation
  useEffect(() => {
    if (selectedParking && duration) {
      const rate = selectedParking.hourlyRate || 60;
      let baseAmount = 0;
      if (durationUnit === 'hours') {
        baseAmount = rate * parseFloat(duration);
      } else {
        const minAmount = Math.ceil((rate / 60) * parseInt(duration));
        baseAmount = Math.max(minAmount, 10);
      }

      // Add charging fee if requested and lot has charging rate
      let chargingFee = 0;
      if (requiresCharging && selectedParking.evCharging?.available && selectedParking.evCharging?.rate) {
        const chargingHours = durationUnit === 'hours' ? Math.max(1, Math.ceil(parseFloat(duration))) : 1;
        chargingFee = chargingHours * selectedParking.evCharging.rate;
      }

      setBookingAmount(parseFloat((baseAmount + chargingFee).toFixed(2)));
    }
  }, [selectedParking, duration, durationUnit, requiresCharging]);


  // ================= HANDLERS =================

  const handleParkingSelect = async (parking) => {
    setSelectedParking(parking);
    setSlots([]);
    setSelectedSlot(null);
    setStep('slots');
    const shouldCharge = selectedUserVehicle?.isEV && parking.evCharging?.available;
    setRequiresCharging(shouldCharge);
    await fetchSlots(parking._id, selectedUserVehicle?.vehicleType || vehicleType, shouldCharge);
  };

  const fetchSlots = async (parkingId, vType, evOnly = false) => {
    try {
      setLoading(true);
      const response = await bookingService.getParkingSlots(parkingId, vType, { evOnly });

      // Robust mapping for slots with EV fields
      const slotsData = (response?.data?.data?.slots || []).map(slot => ({
        ...slot,
        slotType: slot.slotType || slot.vehicleType,
        status: slot.status || (slot.isOccupied === true ? 'occupied' : 'available'),
        isEVCharger: !!slot.isEVCharger,
        connectorType: slot.connectorType || null,
        chargerPowerKw: slot.chargerPowerKw || null,
        chargerStatus: slot.chargerStatus || 'available',
      }));

      setSlots(slotsData);
    } catch (err) {
      console.error('Error fetching slots:', err);
      setError('Failed to load slots.');
    } finally {
      setLoading(false);
    }
  };

  const [showDatePicker, setShowDatePicker] = useState(false);
  const calendarRef = React.useRef(null);

  // Close calendar on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (calendarRef.current && !calendarRef.current.contains(event.target)) {
        setShowDatePicker(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleDateSelect = (date) => {
    // Keep the time if already set
    const current = startTime ? new Date(startTime) : new Date();
    date.setHours(current.getHours());
    date.setMinutes(current.getMinutes());
    setStartTime(toLocalISOString(date));
    setShowDatePicker(false);
  };

  const generateCalendarDays = () => {
    const now = new Date();
    const date = startTime ? new Date(startTime) : now;
    const year = date.getFullYear();
    const month = date.getMonth();
    
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();
    
    const days = [];
    
    // Previous month days
    for (let i = firstDay - 1; i >= 0; i--) {
      days.push({ day: prevMonthDays - i, month: 'prev', date: new Date(year, month - 1, prevMonthDays - i) });
    }
    
    // Current month days
    for (let i = 1; i <= daysInMonth; i++) {
      days.push({ day: i, month: 'current', date: new Date(year, month, i) });
    }
    
    // Next month days
    const remaining = 42 - days.length;
    for (let i = 1; i <= remaining; i++) {
      days.push({ day: i, month: 'next', date: new Date(year, month + 1, i) });
    }
    
    return days;
  };

  const [showDurationPicker, setShowDurationPicker] = useState(false);
  const durationRef = React.useRef(null);
  const hourScrollRef = React.useRef(null);
  const minScrollRef = React.useRef(null);

  // Close duration picker on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (durationRef.current && !durationRef.current.contains(event.target)) {
        setShowDurationPicker(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Force one-step scroll
  useEffect(() => {
    const handleWheel = (e) => {
      e.preventDefault();
      const direction = e.deltaY > 0 ? 1 : -1;
      const currentScroll = e.currentTarget.scrollTop;
      const targetScroll = Math.round(currentScroll / 36) * 36 + (direction * 36);
      e.currentTarget.scrollTo({ top: targetScroll, behavior: 'smooth' });
    };

    const hScroll = hourScrollRef.current;
    const mScroll = minScrollRef.current;

    if (hScroll) hScroll.addEventListener('wheel', handleWheel, { passive: false });
    if (mScroll) mScroll.addEventListener('wheel', handleWheel, { passive: false });

    return () => {
      if (hScroll) hScroll.removeEventListener('wheel', handleWheel);
      if (mScroll) mScroll.removeEventListener('wheel', handleWheel);
    };
  }, [showDurationPicker]);

  const getDurationDisplay = () => {
    if (durationUnit === 'hours') {
      const h = Math.floor(parseFloat(duration));
      const m = Math.round((parseFloat(duration) - h) * 60);
      return `${h}h ${m > 0 ? m + 'm' : ''}`;
    }
    return `${duration}m`;
  };

  const handleCreateBooking = async () => {
    if (!selectedUserVehicle) {
      setError('Please select a registered vehicle before proceeding.');
      return;
    }

    if (!startTime || !selectedSlot) {
      setError('Please select a slot and time window.');
      return;
    }

    if (new Date(startTime) < new Date()) {
      setError('Booking time cannot be in the past.');
      return;
    }

    const finalSlotId = selectedSlot?._id || selectedSlot?.id;
    if (!finalSlotId) {
      setError("Invalid slot selected. Please try again.");
      return;
    }

    try {
      setLoading(true);

      const durationMs =
        durationUnit === 'hours'
          ? parseFloat(duration) * 3600000
          : parseInt(duration) * 60000;

      const bookingData = {
        parkingId: selectedParking._id,
        slotId: finalSlotId,
        vehicleId: selectedUserVehicle._id,
        startTime: new Date(startTime).toISOString(),
        endTime: new Date(
          new Date(startTime).getTime() + durationMs
        ).toISOString(),
        requiresCharging: !!requiresCharging,
        chargingSlotId: selectedSlot?.isEVCharger ? finalSlotId : null,
        bookingAmount,
      };

      console.log("✅ FINAL BOOKING DATA:", bookingData);

      const response = await bookingService.createBooking(bookingData);

    if (response.data.success) {
      const bookingId = response.data.data?._id;

      if (!bookingId) {
        setError("Booking created but ID missing.");
        return;
      }

      navigate(`/payment/${bookingId}`);
    }
  } catch (err) {
    console.error('❌ Booking failed:', err);
    const msg = err.response?.data?.message || 'Booking failed.';
    setError(msg);
  } finally {
    setLoading(false);
  }
};


  return (
    <div className="user-parking">
      <div className="parking-header">
        <div className="header-bg-glow" />
        <div className="header-content">
          <div className="header-intro">
            <div className="header-eyebrow">
              <ParkingSquare size={12} /> SMART PARKING PREMIUM
            </div>
            <h1>Find Your Parking</h1>
            <p>Quick, Easy, and Secure booking at your fingertips.</p>
          </div>
        </div>
      </div>

      <div className="parking-container">
        {error && (
          <div className="error-banner">
            <span><AlertTriangle size={18} /></span>
            <span>{error}</span>
            <button onClick={() => setError('')}><X size={16} /></button>
          </div>
        )}

        {/* STEP 1: Location Loading */}
        {step === 'location' && loading && (
          <div className="step-container">
            <div className="step-icon"><Navigation size={32} /></div>
            <h2>Getting Your Location...</h2>
            <p>Finding nearby parking lots for you</p>
            <div className="spinner"></div>
          </div>
        )}

        {/* STEP 2: Parking List */}
        {step === 'parking' && (
          <>
            <div className="step-controls">
              <div className="search-header-group">
                <h2>Nearby Parking Lots</h2>
                <div className="radius-selector-unified" ref={radiusRef}>
                  <div 
                    className={`radius-pill ${radiusDropdownOpen ? 'active' : ''}`}
                    onClick={() => setRadiusDropdownOpen(!radiusDropdownOpen)}
                  >
                    <span className="pill-label">Search Area:</span>
                    <span className="pill-value">{radius === 5000 ? 'Anywhere (All India)' : `${radius} km`}</span>
                    <ChevronDown size={14} className={`chevron ${radiusDropdownOpen ? 'open' : ''}`} />
                  </div>
                  
                  {radiusDropdownOpen && (
                    <div className="radius-menu">
                      {[5, 10, 15, 20, 5000].map(r => (
                        <div 
                          key={r}
                          className={`radius-option ${radius === r ? 'selected' : ''}`}
                          onClick={() => {
                            setRadius(r);
                            setRadiusDropdownOpen(false);
                          }}
                        >
                          {r === 5000 ? 'Anywhere (All India)' : `${r} km`}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className={`ev-filter-pill ${filterEVLots ? 'active' : ''}`}
                  onClick={() => {
                    const next = !filterEVLots;
                    setFilterEVLots(next);
                    if (userCoords) fetchNearbyParking(userCoords, radius, next);
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '8px 16px',
                    borderRadius: '100px',
                    border: filterEVLots ? '1px solid #10b981' : '1px solid rgba(255,255,255,0.12)',
                    background: filterEVLots ? 'rgba(16, 185, 129, 0.15)' : 'rgba(255,255,255,0.04)',
                    color: filterEVLots ? '#10b981' : '#a1a1aa',
                    fontWeight: 700,
                    fontSize: '12px',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                  }}
                  title="Filter to lots offering EV charging"
                >
                  <Zap size={14} />
                  <span>EV Charging</span>
                </button>
              </div>
              <div className="controls-group">
                <button
                  className="demo-loc-btn"
                  onClick={() => {
                    const coords = { latitude: 30.5158674, longitude: 76.6605828 };
                    setUserCoords(coords);
                    setStep('parking');
                    setRadius(5000); // Set dropdown to Anywhere (All India)
                    fetchNearbyParking(coords, 5000);
                  }}
                  title="Use fixed location if GPS fails"
                >
                  <MapPin size={15} className="inline-icon" /> Use Demo Location
                </button>
                <button className="refresh-btn" onClick={() => getLocation(true)}>
                  <RefreshCw size={18} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {loading ? (
              <div className="loading-spinner">
                <div className="spinner"></div>
                <p>Searching...</p>
              </div>
            ) : parkingLots.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon"><Search size={48} strokeWidth={1} opacity={0.5} /></div>
                <h3>No Parking Found Nearby</h3>
                <p>We couldn't find anything within {radius} km. Try searching across all areas.</p>
                <button
                  className="global-search-btn"
                  onClick={() => {
                    setRadius(5000);
                    if (userCoords) fetchNearbyParking(userCoords, 5000);
                  }}
                  style={{
                    marginTop: '15px',
                    padding: '10px 20px',
                    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                    color: 'white',
                    border: 'none',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontWeight: '600',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px'
                  }}
                >
                  <Search size={16} /> Search Anywhere (All India)
                </button>
              </div>
            ) : (
              <div className="parking-results-container">
                <div className="view-mode-tabs" style={{ display: 'flex', gap: 8, margin: '14px 0', background: 'rgba(0,0,0,0.05)', padding: 4, borderRadius: 12 }}>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  style={{
                    flex: 1,
                    padding: '8px 14px',
                    border: 'none',
                    borderRadius: 8,
                    cursor: 'pointer',
                    fontWeight: 600,
                    fontSize: 13,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    background: viewMode === 'list' ? '#fff' : 'transparent',
                    color: viewMode === 'list' ? '#2563eb' : '#64748b',
                    boxShadow: viewMode === 'list' ? '0 2px 6px rgba(0,0,0,0.08)' : 'none',
                    transition: 'all 0.2s ease',
                  }}
                >
                  <List size={15} /> List View
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('map');
                    if (parkingLots.length > 0 && !previewLot) {
                      setPreviewLot(parkingLots[0]);
                      calculateRouteToLot(parkingLots[0]);
                    }
                  }}
                  style={{
                    flex: 1,
                    padding: '8px 14px',
                    border: 'none',
                    borderRadius: 8,
                    cursor: 'pointer',
                    fontWeight: 600,
                    fontSize: 13,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    background: viewMode === 'map' ? '#fff' : 'transparent',
                    color: viewMode === 'map' ? '#2563eb' : '#64748b',
                    boxShadow: viewMode === 'map' ? '0 2px 6px rgba(0,0,0,0.08)' : 'none',
                    transition: 'all 0.2s ease',
                  }}
                >
                  <Map size={15} /> Interactive Map
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('optimized');
                    fetchOptimizedLots();
                  }}
                  style={{
                    flex: 1,
                    padding: '8px 14px',
                    border: 'none',
                    borderRadius: 8,
                    cursor: 'pointer',
                    fontWeight: 600,
                    fontSize: 13,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    background: viewMode === 'optimized' ? '#fff' : 'transparent',
                    color: viewMode === 'optimized' ? '#2563eb' : '#64748b',
                    boxShadow: viewMode === 'optimized' ? '0 2px 6px rgba(0,0,0,0.08)' : 'none',
                    transition: 'all 0.2s ease',
                  }}
                >
                  <Sparkles size={15} /> Smart Recommendations
                </button>
              </div>

              {viewMode === 'map' ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 16 }}>
                  <ParkingMap
                    userLocation={userCoords ? { lat: userCoords.latitude, lng: userCoords.longitude } : null}
                    lots={parkingLots}
                    selectedLot={previewLot}
                    onSelectLot={(lot) => {
                      setPreviewLot(lot);
                      calculateRouteToLot(lot);
                    }}
                    route={activeRoute}
                    height="480px"
                    onRecenter={() => getLocation(true)}
                  />
                  {previewLot && (
                    <RoutePanel
                      route={activeRoute}
                      selectedProfile={selectedProfile}
                      onSelectProfile={(p) => {
                        setSelectedProfile(p);
                        if (previewLot) calculateRouteToLot(previewLot, p);
                      }}
                      loading={routeLoading}
                      congestion={lotCongestion}
                      arrivalWarning={arrivalWarning}
                      selectedLotName={previewLot.name}
                      onStartNavigation={() => handleParkingSelect(previewLot)}
                    />
                  )}
                </div>
              ) : viewMode === 'optimized' ? (
                <OptimizedLotList
                  rankedLots={rankedLots}
                  selectedLotId={selectedParking?._id}
                  activePreset={activePreset}
                  onChangePreset={(presetId, weights) => {
                    setActivePreset(presetId);
                    fetchOptimizedLots(weights);
                  }}
                  onSelectLot={(lot) => handleParkingSelect(lot)}
                  loading={rankedLoading}
                />
              ) : (
                <div className="parking-grid">
                  {parkingLots.map((parking) => (
                    <div
                      key={parking._id}
                      className={`parking-card ${selectedParking?._id === parking._id ? 'selected' : ''}`}
                      onClick={() => handleParkingSelect(parking)}
                    >
                      <div className="parking-card-body">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                          <div className="parking-name">{parking.name}</div>
                          {parking.congestion && (
                            <TrafficBadge congestion={parking.congestion} />
                          )}
                        </div>
                        <div className="parking-address">
                          <MapPin size={14} className="addr-icon" />
                          {parking.address}
                        </div>

                        {parking.evCharging?.available && (
                          <div style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '3px 8px',
                            borderRadius: '6px',
                            background: 'rgba(16, 185, 129, 0.12)',
                            color: '#10b981',
                            fontSize: '11px',
                            fontWeight: 700,
                            marginTop: '6px',
                            marginBottom: '6px',
                            border: '1px solid rgba(16, 185, 129, 0.25)'
                          }}>
                            <Zap size={11} />
                            EV Chargers: {parking.evChargers ? `${parking.evChargers.freeNow}/${parking.evChargers.total} Free` : 'Available'}
                          </div>
                        )}
                        
                        <div className="parking-info-grid">
                          <div className="info-item">
                            <ParkingSquare size={16} />
                            <div className="info-text">
                              <span className="info-value">{parking.totalSlots}</span>
                              <span className="info-label">Total Slots</span>
                            </div>
                          </div>
                          <div className="info-item">
                            <Banknote size={16} />
                            <div className="info-text">
                              <span className="info-value">₹{parking.hourlyRate}</span>
                              <span className="info-label">per hour</span>
                            </div>
                          </div>
                        </div>

                        {parking.routeDuration != null && (
                          <div style={{ fontSize: 12, color: '#2563eb', fontWeight: 600, marginBottom: 8 }}>
                            🚗 ~{Math.round(parking.routeDuration / 60)} min drive ({parking.routeDistance ? `${(parking.routeDistance/1000).toFixed(1)} km` : ''})
                          </div>
                        )}

                        <button className="select-btn">
                          Select Parking
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            )}
          </>
        )}


        {/* STEP 3: Slots & Booking */}
        {step === 'slots' && selectedParking && (
          <div className="booking-container">
            <div className="booking-sidebar">
              <h3>Booking Details</h3>

              <div className="form-group">
                <label>Selected Parking</label>
                <div className="selected-parking-pill">
                  <div className="sp-info">
                    <MapPin size={16} className="sp-icon" />
                    <span>{selectedParking.name}</span>
                  </div>
                  <button className="change-link-btn" onClick={() => setStep('parking')}>
                    Change
                  </button>
                </div>
              </div>


              {/* Vehicle Selector (Driven by user's registered fleet) */}
              <VehicleSelector
                selectedVehicle={selectedUserVehicle}
                onSelectVehicle={(veh) => {
                  // Same vehicle reported again (just a refreshed availability flag): don't refetch slots
                  if (selectedUserVehicle && veh._id === selectedUserVehicle._id) {
                    setSelectedUserVehicle(veh);
                    return;
                  }
                  setSelectedUserVehicle(veh);
                  setVehicleType(veh.vehicleType);
                  const shouldCharge = veh.isEV && selectedParking?.evCharging?.available;
                  setRequiresCharging(shouldCharge);
                  if (selectedParking) {
                    fetchSlots(selectedParking._id, veh.vehicleType, shouldCharge);
                  }
                }}
                startTime={startTime ? new Date(startTime) : new Date()}
                endTime={startTime ? new Date(new Date(startTime).getTime() + (durationUnit === 'hours' ? parseFloat(duration) * 3600000 : parseInt(duration) * 60000)) : new Date(Date.now() + 3600000)}
              />

              {/* EV Charging Bay Toggle (If lot supports EV) */}
              {selectedParking?.evCharging?.available && (
                <div style={{
                  margin: '12px 0 18px 0',
                  padding: '12px 14px',
                  background: requiresCharging ? 'rgba(16, 185, 129, 0.08)' : 'rgba(255, 255, 255, 0.03)',
                  border: `1px solid ${requiresCharging ? 'rgba(16, 185, 129, 0.3)' : 'rgba(255, 255, 255, 0.08)'}`,
                  borderRadius: '12px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  transition: 'all 0.2s',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '8px',
                      background: requiresCharging ? 'rgba(16, 185, 129, 0.2)' : 'rgba(255, 255, 255, 0.06)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: requiresCharging ? '#10b981' : '#a1a1aa'
                    }}>
                      <Zap size={16} />
                    </div>
                    <div>
                      <div style={{ fontSize: '13px', fontWeight: 700, color: '#f4f4f5' }}>
                        Need EV Charging Bay?
                      </div>
                      <div style={{ fontSize: '11px', color: '#a1a1aa' }}>
                        {selectedUserVehicle?.isEV
                          ? `Rate: ₹${selectedParking.evCharging.rate || 0}/hr · Connector: ${selectedUserVehicle.connectorType || 'Any'}`
                          : 'Available for electric vehicles only'}
                      </div>
                    </div>
                  </div>

                  <label style={{ display: 'flex', alignItems: 'center', cursor: selectedUserVehicle?.isEV ? 'pointer' : 'not-allowed' }}>
                    <input
                      type="checkbox"
                      disabled={!selectedUserVehicle?.isEV}
                      checked={requiresCharging}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setRequiresCharging(checked);
                        fetchSlots(selectedParking._id, selectedUserVehicle?.vehicleType || vehicleType, checked);
                      }}
                      style={{ width: '18px', height: '18px', accentColor: '#10b981', cursor: selectedUserVehicle?.isEV ? 'pointer' : 'not-allowed' }}
                    />
                  </label>
                </div>
              )}

              <div className="form-group">
                <label>Start Date & Time</label>
                <div className="custom-date-container" ref={calendarRef}>
                  <div 
                    className={`date-trigger ${showDatePicker ? 'active' : ''}`}
                    onClick={() => setShowDatePicker(!showDatePicker)}
                  >
                    <Calendar size={18} className="field-icon-inline" />
                    <span>{startTime ? new Date(startTime).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Select Date & Time'}</span>
                    <ChevronDown size={14} className={`chevron ${showDatePicker ? 'open' : ''}`} />
                  </div>

                  {showDatePicker && (
                    <div className="premium-calendar-popup">
                      <div className="calendar-header">
                        <div className="header-date-title">
                          {new Date(startTime || new Date()).toLocaleString('en-US', { weekday: 'long', day: 'numeric', month: 'long' })}
                        </div>
                        <div className="header-year-nav">
                          <span>{new Date(startTime || new Date()).toLocaleString('en-US', { month: 'long', year: 'numeric' })}</span>
                          <div className="nav-arrows">
                            <ChevronDown size={14} className="nav-arrow up" onClick={(e) => {
                              e.stopPropagation();
                              const d = new Date(startTime || new Date());
                              d.setMonth(d.getMonth() - 1);
                              setStartTime(toLocalISOString(d));
                            }} />
                            <ChevronDown size={14} className="nav-arrow" onClick={(e) => {
                              e.stopPropagation();
                              const d = new Date(startTime || new Date());
                              d.setMonth(d.getMonth() + 1);
                              setStartTime(toLocalISOString(d));
                            }} />
                          </div>
                        </div>
                      </div>

                      <div className="calendar-grid">
                        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(day => (
                          <div key={day} className="weekday-label">{day}</div>
                        ))}
                        {generateCalendarDays().map((d, i) => {
                          const isSelected = startTime && new Date(startTime).toDateString() === d.date.toDateString();
                          
                          // Check if date is before today
                          const today = new Date();
                          today.setHours(0, 0, 0, 0);
                          const dCopy = new Date(d.date);
                          dCopy.setHours(0, 0, 0, 0);
                          const isPast = dCopy < today;

                          return (
                            <div 
                              key={i} 
                              className={`calendar-day ${d.month} ${isSelected ? 'selected' : ''} ${isPast ? 'disabled' : ''}`}
                              onClick={() => {
                                if (!isPast) handleDateSelect(d.date);
                              }}
                              style={isPast ? { opacity: 0.3, cursor: 'not-allowed', background: 'transparent' } : {}}
                            >
                              {d.day}
                            </div>
                          );
                        })}
                      </div>

                      <div className="calendar-footer">
                        <div className="time-picker-inline">
                          <Clock size={14} />
                          <input 
                            type="time" 
                            value={startTime ? new Date(startTime).toTimeString().slice(0, 5) : ''}
                            onChange={(e) => {
                              if (!e.target.value) return;
                              const [h, m] = e.target.value.split(':');
                              if (h === undefined || m === undefined) return;
                              
                              const d = startTime ? new Date(startTime) : new Date();
                              d.setHours(parseInt(h, 10));
                              d.setMinutes(parseInt(m, 10));
                              
                              if (!isNaN(d.getTime())) {
                                setStartTime(toLocalISOString(d));
                              }
                            }}
                          />
                        </div>
                        <button className="today-btn" onClick={() => handleDateSelect(new Date())}>Today</button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="form-group">
                <label>Duration</label>
                <div className="custom-duration-container" ref={durationRef}>
                  <div 
                    className={`duration-trigger ${showDurationPicker ? 'active' : ''}`}
                    onClick={() => setShowDurationPicker(!showDurationPicker)}
                  >
                    <Timer size={18} className="field-icon-inline" />
                    <span>{getDurationDisplay()}</span>
                    <ChevronDown size={14} className={`chevron ${showDurationPicker ? 'open' : ''}`} />
                  </div>

                  {showDurationPicker && (
                    <div className="wheel-picker-popup">
                      <div className="manual-input-row">
                        <div className="manual-field">
                          <input 
                            type="number" 
                            value={Math.floor(parseFloat(duration))}
                            onChange={(e) => {
                              const h = parseInt(e.target.value) || 0;
                              const m = Math.round((parseFloat(duration) % 1) * 60);
                              setDuration((h + m/60).toString());
                              setDurationUnit('hours');
                            }}
                          />
                          <span>hours</span>
                        </div>
                        <div className="manual-field">
                          <input 
                            type="number" 
                            value={Math.round((parseFloat(duration) % 1) * 60)}
                            onChange={(e) => {
                              const m = parseInt(e.target.value) || 0;
                              const h = Math.floor(parseFloat(duration));
                              setDuration((h + m/60).toString());
                              setDurationUnit('hours');
                            }}
                          />
                          <span>mins</span>
                        </div>
                      </div>

                      <div className="wheel-labels-row">
                        <div className="wheel-label">Hours</div>
                        <div className="wheel-label">Mins</div>
                      </div>

                      <div className="wheel-picker-container">
                        <div className="wheel-column">
                          <div className="wheel-scroll" ref={hourScrollRef} onScroll={(e) => {
                            const index = Math.round(e.target.scrollTop / 36);
                            if (index >= 0 && index < 24) {
                              const m = Math.round((parseFloat(duration) % 1) * 60);
                              const newDuration = (index + m/60).toString();
                              if (duration !== newDuration) setDuration(newDuration);
                            }
                          }}>
                            <div className="wheel-spacer" />
                            {[...Array(24)].map((_, i) => (
                              <div 
                                key={i} 
                                className={`wheel-item ${durationUnit === 'hours' && Math.floor(parseFloat(duration)) === i ? 'selected' : ''}`}
                                onClick={(e) => {
                                  e.target.parentElement.scrollTo({ top: i * 36, behavior: 'smooth' });
                                }}
                              >
                                {i}
                              </div>
                            ))}
                            <div className="wheel-spacer" />
                          </div>
                        </div>
                        <div className="wheel-column">
                          <div className="wheel-scroll" ref={minScrollRef} onScroll={(e) => {
                            const mOptions = [0, 15, 30, 45];
                            const index = Math.round(e.target.scrollTop / 36);
                            if (index >= 0 && index < mOptions.length) {
                              const m = mOptions[index];
                              const h = Math.floor(parseFloat(duration));
                              const newDuration = (h + m/60).toString();
                              if (duration !== newDuration) setDuration(newDuration);
                            }
                          }}>
                            <div className="wheel-spacer" />
                            {[0, 15, 30, 45].map((m, i) => (
                              <div 
                                key={m} 
                                className={`wheel-item ${durationUnit === 'hours' && Math.round((parseFloat(duration) % 1) * 60) === m ? 'selected' : ''}`}
                                onClick={(e) => {
                                  e.target.parentElement.scrollTo({ top: i * 36, behavior: 'smooth' });
                                }}
                              >
                                {m}
                              </div>
                            ))}
                            <div className="wheel-spacer" />
                          </div>
                        </div>
                      </div>
                      <button className="confirm-btn" onClick={() => setShowDurationPicker(false)}>Confirm</button>
                    </div>
                  )}
                </div>
              </div>

              {arrivalWarning && (
                <div className="eta-warning-banner" style={{ marginBottom: 14 }}>
                  <span style={{ fontSize: 16 }}>⚠️</span>
                  <span>
                    <strong>Traffic Warning:</strong> Current estimated road travel time indicates you may arrive after this booking start time.
                  </span>
                </div>
              )}

              <div className="booking-summary">
                {selectedUserVehicle && (
                  <div className="summary-row" style={{ marginBottom: '8px', paddingBottom: '8px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                    <span style={{ color: '#a1a1aa', fontSize: '12px' }}>Vehicle:</span>
                    <span style={{ fontSize: '13px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {selectedUserVehicle.nickname || `${selectedUserVehicle.make} ${selectedUserVehicle.model}`}
                      <span className={`plate-badge ${selectedUserVehicle.isEV ? 'ev-plate' : ''}`} style={{ fontSize: '10px', padding: '2px 6px', margin: 0 }}>
                        {selectedUserVehicle.plateDisplay || selectedUserVehicle.plateNumber}
                      </span>
                    </span>
                  </div>
                )}

                {requiresCharging && (
                  <div className="summary-row" style={{ marginBottom: '8px', color: '#10b981', fontSize: '12px' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <Zap size={12} /> Charging Bay Included:
                    </span>
                    <span>+₹{(selectedParking?.evCharging?.rate || 0) * Math.max(1, Math.ceil(parseFloat(duration) || 1))}</span>
                  </div>
                )}

                <div className="summary-row">
                  <span>Total Amount:</span>
                  <span className="amount">₹{bookingAmount}</span>
                </div>
              </div>

              <button
                className="book-btn"
                onClick={handleCreateBooking}
                disabled={!selectedSlot || !selectedUserVehicle || loading}
              >
                {loading ? 'Processing...' : 'Proceed to Payment →'}
              </button>
            </div>

            <div className="slots-section">
              <h3>Select a Slot</h3>
              {loading ? (
                <div className="loading-spinner">
                  <div className="spinner"></div>
                </div>
              ) : (
                <SlotGrid
                  slots={slots}
                  selectedSlot={selectedSlot}
                  onSlotSelect={setSelectedSlot}
                  vehicleType={vehicleType}
                />
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default UserParking;
