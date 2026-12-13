import React from 'react';
import { Bike, Car, Truck, Star, Zap, Pencil, Trash2, Crown, Plug, Palette, Tag } from 'lucide-react';

/**
 * VehicleCard — displays a single vehicle with plate, make/model, badges,
 * and action buttons (edit, delete, set primary).
 */
const VehicleCard = ({ vehicle, onEdit, onDelete, onSetPrimary, loading = false }) => {
  const {
    vehicleType, fuelType, make, model, category, plateNumber, plateDisplay,
    color, nickname, isPrimary, isEV, connectorType,
  } = vehicle;

  const TypeIcon = vehicleType === 'twoWheeler' ? Bike
    : vehicleType === 'heavyVehicle' ? Truck
    : Car;

  const displayName = nickname || `${make} ${model}`;

  return (
    <div className={`vehicle-card ${isPrimary ? 'primary' : ''}`}>
      <div className="vehicle-card-top">
        <div className="vehicle-card-info">
          <div className={`vehicle-type-icon ${isEV ? 'ev' : ''}`}>
            <TypeIcon size={22} />
          </div>
          <div className="vehicle-name-group">
            <h4>{displayName}</h4>
            <p>{make} {model}{category ? ` · ${category}` : ''}</p>
          </div>
        </div>
        <div className="vehicle-badges">
          {isPrimary && (
            <span className="badge-primary">
              <Star size={10} /> Primary
            </span>
          )}
          {isEV ? (
            <span className="badge-ev">
              <Zap size={10} /> Electric
            </span>
          ) : (
            <span className="badge-fuel">{fuelType}</span>
          )}
        </div>
      </div>

      {/* Plate Badge */}
      <div className={`plate-badge ${isEV ? 'ev-plate' : ''}`}>
        {plateDisplay || plateNumber}
      </div>

      {/* Detail Chips */}
      <div className="vehicle-card-details">
        {vehicleType === 'twoWheeler' && (
          <span className="vehicle-detail-chip">
            <Bike size={13} /> 2 Wheeler
          </span>
        )}
        {vehicleType === 'fourWheeler' && (
          <span className="vehicle-detail-chip">
            <Car size={13} /> 4 Wheeler
          </span>
        )}
        {connectorType && (
          <span className="vehicle-detail-chip">
            <Plug size={13} /> {connectorType}
          </span>
        )}
        {color && (
          <span className="vehicle-detail-chip">
            <Palette size={13} /> {color}
          </span>
        )}
        {nickname && (
          <span className="vehicle-detail-chip">
            <Tag size={13} /> {nickname}
          </span>
        )}
      </div>

      {/* Actions */}
      <div className="vehicle-card-actions">
        <button
          className="vehicle-action-btn"
          onClick={() => onEdit(vehicle)}
          disabled={loading}
        >
          <Pencil size={13} /> Edit
        </button>
        {!isPrimary && (
          <button
            className="vehicle-action-btn primary-action"
            onClick={() => onSetPrimary(vehicle._id)}
            disabled={loading}
          >
            <Crown size={13} /> Set Primary
          </button>
        )}
        <button
          className="vehicle-action-btn danger"
          onClick={() => onDelete(vehicle._id)}
          disabled={loading}
        >
          <Trash2 size={13} /> Remove
        </button>
      </div>
    </div>
  );
};

export default VehicleCard;
