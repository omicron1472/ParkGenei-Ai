import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Car } from 'lucide-react';
import '../../styles/Vehicle.css';

/**
 * CompulsoryVehicleGate — Enforces that users must register at least one vehicle
 * before making bookings. Staff and Admin are exempt.
 */
const CompulsoryVehicleGate = () => {
  const { user, isAuthenticated, isAdmin, isStaff, hasVehicle } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  // Exempt non-logged in, staff, admin, and users who already have vehicles
  if (!isAuthenticated || !user || isAdmin || isStaff || hasVehicle) {
    return null;
  }

  // Exempt auth pages
  const exemptPaths = ['/login', '/register', '/unauthorized'];
  if (exemptPaths.includes(location.pathname)) {
    return null;
  }

  const isProfilePage = location.pathname === '/profile';
  const isBookingPage = location.pathname.startsWith('/bookings') || location.pathname.startsWith('/navigate');

  if (!isBookingPage && isProfilePage) {
    return null;
  }

  return (
    <div className="vehicle-gate-overlay">
      <div className="vehicle-gate-card">
        <div className="vehicle-gate-icon">
          <Car size={36} />
        </div>
        <h2>Vehicle Registration Required</h2>
        <p>
          To book parking slots and access EV charging facilities, you must register at least one vehicle with its registration number plate.
        </p>
        <div className="vehicle-gate-actions">
          <button
            type="button"
            className="vehicle-gate-btn"
            onClick={() => navigate('/profile', { state: { openAddVehicle: true } })}
          >
            Register Vehicle Now
          </button>
        </div>
      </div>
    </div>
  );
};

export default CompulsoryVehicleGate;
