import React, { useState, useEffect, useCallback, useRef } from 'react';
import { vehicleAPI } from '../../services/api';
import VehicleForm from './VehicleForm';
import {
  Bike,
  Car,
  Truck,
  Zap,
  Star,
  Plus,
  AlertTriangle,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import '../../styles/Vehicle.css';

const PROMPT_KEY = 'vehiclePromptDismissed';

// True for a user with no vehicles who has not closed the pop-up yet this session
const shouldPrompt = (list) => list.length === 0 && !sessionStorage.getItem(PROMPT_KEY);

/**
 * VehicleSelector — Vehicle picker for the booking flow.
 * Shows available vehicles, flags overlapping conflicts for the chosen time range,
 * auto-preselects the primary vehicle, and offers inline 'Add Vehicle'.
 */
const VehicleSelector = ({
  selectedVehicle,
  onSelectVehicle,
  startTime,
  endTime,
  disabled = false,
}) => {
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const debounceRef = useRef(null);

  // Closing the pop-up means "not now": don't show it again until the next login
  const closeAddModal = () => {
    sessionStorage.setItem(PROMPT_KEY, '1');
    setShowAddModal(false);
  };

  // Load vehicles and check availability
  const loadVehicles = useCallback(async () => {
    try {
      setLoading(true);
      if (startTime && endTime) {
        const startISO = new Date(startTime).toISOString();
        const endISO = new Date(endTime).toISOString();
        const res = await vehicleAPI.checkAvailability({ start: startISO, end: endISO });
        const list = res.data?.data || [];
        setVehicles(list);
        if (shouldPrompt(list)) setShowAddModal(true);

        // Preselect primary if none selected or if selected vehicle is now conflicting
        if (list.length > 0) {
          if (!selectedVehicle) {
            const primary = list.find((v) => v.isPrimary && v.available) || list.find((v) => v.available) || list[0];
            if (primary && onSelectVehicle) onSelectVehicle(primary);
          } else {
            const updated = list.find((v) => v._id === selectedVehicle._id);
            // Only tell the parent when something really changed.
            // Calling onSelectVehicle every time causes the endless loop.
            if (updated && onSelectVehicle && updated.available !== selectedVehicle.available) {
              onSelectVehicle(updated);
            }
          }
        }
      } else {
        const res = await vehicleAPI.list();
        const list = res.data?.data || [];
        setVehicles(list);
        if (shouldPrompt(list)) setShowAddModal(true);

        if (list.length > 0 && !selectedVehicle) {
          const primary = list.find((v) => v.isPrimary) || list[0];
          if (primary && onSelectVehicle) onSelectVehicle(primary);
        }
      }
    } catch (err) {
      console.error('Failed to load vehicles in selector:', err);
    } finally {
      setLoading(false);
    }
  }, [startTime, endTime, selectedVehicle, onSelectVehicle]);

  // Debounced load when time window changes
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      loadVehicles();
    }, 250);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startTime?.getTime(), endTime?.getTime()]);

  const handleCardClick = (v) => {
    if (disabled) return;
    if (v.available === false) return; // Conflicting vehicle cannot be chosen
    if (onSelectVehicle) onSelectVehicle(v);
  };

  const handleNewVehicleSaved = (newVehicle) => {
    setShowAddModal(false);
    loadVehicles();
    if (onSelectVehicle && newVehicle) {
      onSelectVehicle(newVehicle);
    }
  };

  const formatConflictTime = (conflict) => {
    if (!conflict) return 'Already booked';
    try {
      const s = new Date(conflict.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const e = new Date(conflict.end).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return `Already booked ${s} – ${e}`;
    } catch {
      return 'Already booked';
    }
  };

  return (
    <div className="vehicle-selector-container">
      <div className="vehicle-selector-header">
        <label>
          <Car size={16} color="#a78bfa" />
          Select Your Vehicle
        </label>
        <button
          type="button"
          className="add-vehicle-inline-btn"
          onClick={() => setShowAddModal(true)}
          disabled={disabled || vehicles.length >= 5}
        >
          <Plus size={14} />
          Add Vehicle
        </button>
      </div>

      {loading ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '16px', color: '#a1a1aa', fontSize: '13px' }}>
          <Loader2 className="animate-spin" size={16} />
          Checking vehicle availability...
        </div>
      ) : vehicles.length === 0 ? (
        <div
          style={{
            padding: '20px',
            background: 'rgba(239, 68, 68, 0.05)',
            border: '1px dashed rgba(239, 68, 68, 0.3)',
            borderRadius: '12px',
            textAlign: 'center',
          }}
        >
          <p style={{ color: '#ef4444', fontSize: '13px', margin: '0 0 10px 0', fontWeight: 600 }}>
            No registered vehicles found. You must register a vehicle to proceed with booking.
          </p>
          <button
            type="button"
            className="add-vehicle-btn"
            style={{ margin: '0 auto' }}
            onClick={() => setShowAddModal(true)}
          >
            <Plus size={14} />
            Register Vehicle Now
          </button>
        </div>
      ) : (
        <div className="vehicle-options-grid">
          {vehicles.map((v) => {
            const isSelected = selectedVehicle && selectedVehicle._id === v._id;
            const hasConflict = v.available === false;
            const TypeIcon = v.vehicleType === 'twoWheeler' ? Bike
              : v.vehicleType === 'heavyVehicle' ? Truck
              : Car;

            return (
              <div
                key={v._id}
                className={`vehicle-option-card ${isSelected ? 'selected' : ''} ${hasConflict ? 'disabled' : ''}`}
                onClick={() => handleCardClick(v)}
                title={hasConflict ? 'This vehicle has a conflicting active booking in this time window' : ''}
              >
                <div className="voc-top">
                  <div className="voc-info">
                    <div className={`voc-icon ${v.isEV ? 'ev' : ''}`}>
                      <TypeIcon size={18} />
                    </div>
                    <div>
                      <h5 className="voc-title">{v.nickname || `${v.make} ${v.model}`}</h5>
                      <p className="voc-subtitle">
                        {v.make} {v.model}
                      </p>
                    </div>
                  </div>
                  {isSelected && (
                    <CheckCircle2 size={16} color="#8b5cf6" />
                  )}
                </div>

                <div className="voc-middle">
                  <div className={`plate-badge ${v.isEV ? 'ev-plate' : ''}`} style={{ margin: 0, padding: '4px 10px', fontSize: '12px' }}>
                    {v.plateDisplay || v.plateNumber}
                  </div>
                  <div style={{ display: 'flex', gap: '4px' }}>
                    {v.isPrimary && (
                      <span className="badge-primary" style={{ padding: '2px 6px', fontSize: '9px' }}>
                        <Star size={8} /> Primary
                      </span>
                    )}
                    {v.isEV ? (
                      <span className="badge-ev" style={{ padding: '2px 6px', fontSize: '9px' }}>
                        <Zap size={8} /> EV
                      </span>
                    ) : (
                      <span className="badge-fuel" style={{ padding: '2px 6px', fontSize: '9px' }}>
                        {v.fuelType}
                      </span>
                    )}
                  </div>
                </div>

                {hasConflict && (
                  <div className="voc-conflict">
                    <AlertTriangle size={12} />
                    <span>{formatConflictTime(v.conflict)}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Inline Add Vehicle Modal */}
      {showAddModal && (
        <VehicleForm
          onClose={closeAddModal}
          onSaved={handleNewVehicleSaved}
        />
      )}
    </div>
  );
};

export default VehicleSelector;
