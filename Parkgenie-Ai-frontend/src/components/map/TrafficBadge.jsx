import React from 'react';
import PropTypes from 'prop-types';

/**
 * TrafficBadge component.
 * Displays traffic congestion level ('low' | 'moderate' | 'high')
 * and predicted available slots if available.
 */
const TrafficBadge = ({ congestion, predictedSlots, showDetails = false }) => {
  if (!congestion) return null;

  const level = typeof congestion === 'string' ? congestion : congestion.level || 'low';
  const slots = predictedSlots ?? (typeof congestion === 'object' ? congestion.predictedFreeSlots : null);

  const levelLabels = {
    low: 'Low Traffic',
    moderate: 'Moderate Traffic',
    high: 'Heavy Traffic',
  };

  return (
    <div className={`traffic-badge ${level}`} title="Predicted congestion based on historical booking trends">
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          backgroundColor: 'currentColor',
          display: 'inline-block',
        }}
      />
      <span>{levelLabels[level] || 'Normal'}</span>
      {slots != null && (
        <span style={{ opacity: 0.85, marginLeft: 4, fontWeight: 500 }}>
          • ~{slots} slots free
        </span>
      )}
      {showDetails && (
        <span style={{ fontSize: 9, opacity: 0.7, marginLeft: 2 }}>(Est.)</span>
      )}
    </div>
  );
};

TrafficBadge.propTypes = {
  congestion: PropTypes.oneOfType([
    PropTypes.string,
    PropTypes.shape({
      level: PropTypes.string,
      multiplier: PropTypes.number,
      predictedFreeSlots: PropTypes.number,
    }),
  ]),
  predictedSlots: PropTypes.number,
  showDetails: PropTypes.bool,
};

export default TrafficBadge;
