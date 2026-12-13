import React from 'react';
import PropTypes from 'prop-types';
import { formatDistance, formatDuration } from './coordUtils';
import TrafficBadge from './TrafficBadge';

const PRESETS = [
  { id: 'balanced', label: 'Balanced (Recommended)', weights: { time: 0.35, price: 0.20, availability: 0.30, walk: 0.15 } },
  { id: 'fastest',  label: 'Fastest Route',        weights: { time: 0.70, price: 0.10, availability: 0.10, walk: 0.10 } },
  { id: 'cheapest', label: 'Cheapest Price',       weights: { time: 0.10, price: 0.70, availability: 0.10, walk: 0.10 } },
  { id: 'available',label: 'Most Slots Free',      weights: { time: 0.15, price: 0.15, availability: 0.60, walk: 0.10 } },
];

const OptimizedLotList = ({
  rankedLots = [],
  selectedLotId = null,
  onSelectLot,
  activePreset = 'balanced',
  onChangePreset,
  loading = false,
}) => {
  return (
    <div className="optimized-lot-list" style={{ marginTop: 16 }}>
      {/* Preset Filter Tabs */}
      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 8, marginBottom: 12 }}>
        {PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => onChangePreset && onChangePreset(preset.id, preset.weights)}
            style={{
              padding: '6px 12px',
              borderRadius: 20,
              fontSize: 12,
              fontWeight: 600,
              border: activePreset === preset.id ? '2px solid #2563eb' : '1px solid #cbd5e1',
              background: activePreset === preset.id ? 'rgba(37, 99, 235, 0.1)' : 'transparent',
              color: activePreset === preset.id ? '#2563eb' : '#64748b',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: 'all 0.15s ease',
            }}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {loading && (
        <div style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>
          Finding & ranking smart parking lots...
        </div>
      )}

      {!loading && rankedLots.length === 0 && (
        <div style={{ textAlign: 'center', padding: '24px', color: '#94a3b8' }}>
          No parking lots found within selected radius.
        </div>
      )}

      {!loading &&
        rankedLots.map((item, idx) => {
          const lot = item.lot || item;
          const isSelected = selectedLotId && (lot._id === selectedLotId || lot.id === selectedLotId);
          const isBest = idx === 0;
          const breakdown = item.breakdown || {};

          return (
            <div
              key={lot._id || lot.id || idx}
              className={`optimized-lot-card ${isBest ? 'best-pick' : ''}`}
              style={{
                borderColor: isSelected ? '#2563eb' : undefined,
                boxShadow: isSelected ? '0 0 0 2px rgba(37, 99, 235, 0.3)' : undefined,
              }}
              onClick={() => onSelectLot && onSelectLot(lot)}
            >
              {isBest && <span className="best-pick-pill">★ #1 Best Match</span>}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                <div>
                  <h4 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                    {lot.name}
                  </h4>
                  <p style={{ margin: '2px 0 0', fontSize: 12, color: '#64748b' }}>
                    {lot.address || 'Smart Parking Facility'}
                  </p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span style={{ fontSize: 16, fontWeight: 800, color: '#2563eb' }}>
                    ₹{lot.hourlyRate || lot.pricing?.car || 50}
                  </span>
                  <span style={{ fontSize: 11, color: '#94a3b8' }}>/hr</span>
                </div>
              </div>

              {/* Metrics Row */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 12, marginTop: 8, color: '#475569' }}>
                {breakdown.travelSeconds != null && (
                  <span>⏱️ <strong>{formatDuration(breakdown.travelSeconds)}</strong> away</span>
                )}
                <span>
                  🟢 <strong>{lot.availableSlots ?? lot.totalSlots}</strong>/{lot.totalSlots} free
                </span>
                {breakdown.walkMeters != null && breakdown.walkMeters > 0 && (
                  <span>🚶 {formatDistance(breakdown.walkMeters)} walk</span>
                )}
                {lot.congestion && (
                  <TrafficBadge congestion={lot.congestion} />
                )}
              </div>

              {/* Score Breakdown visualization */}
              {item.score != null && (
                <div className="score-progress-row">
                  <span>Match Score</span>
                  <div className="score-progress-bar">
                    <div
                      className="score-progress-fill"
                      style={{ width: `${Math.max(10, Math.min(100, Math.round((1 - item.score) * 100)))}%` }}
                    />
                  </div>
                  <span>{Math.round((1 - item.score) * 100)}%</span>
                </div>
              )}
            </div>
          );
        })}
    </div>
  );
};

OptimizedLotList.propTypes = {
  rankedLots: PropTypes.array,
  selectedLotId: PropTypes.string,
  onSelectLot: PropTypes.func,
  activePreset: PropTypes.string,
  onChangePreset: PropTypes.func,
  loading: PropTypes.bool,
};

export default OptimizedLotList;
