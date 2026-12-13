import React from 'react';
import PropTypes from 'prop-types';
import { formatDistance, formatDuration } from './coordUtils';
import TrafficBadge from './TrafficBadge';

const PROFILES = [
  { id: 'car', label: 'Car', icon: '🚗' },
  { id: 'bike', label: 'Bike', icon: '🏍️' },
  { id: 'foot', label: 'Walk', icon: '🚶' },
];

const RoutePanel = ({
  route,
  selectedProfile = 'car',
  onSelectProfile,
  onStartNavigation,
  arrivalWarning = false,
  congestion = null,
  loading = false,
  selectedLotName = '',
}) => {
  if (loading) {
    return (
      <div className="route-panel-card" style={{ textAlign: 'center', padding: '30px' }}>
        <div style={{ fontSize: 24, marginBottom: 8 }}>🧭</div>
        <p style={{ margin: 0, color: '#64748b', fontWeight: 500 }}>
          Calculating optimal road route...
        </p>
      </div>
    );
  }

  if (!route) return null;

  const steps = route.steps || [];
  const distanceFormatted = formatDistance(route.distanceMeters);
  const durationFormatted = formatDuration(route.durationSeconds);

  // Format ETA time (e.g., "11:45 AM")
  const etaFormatted = route.ETA
    ? new Date(route.ETA).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <div className="route-panel-card">
      {/* Profile Switcher */}
      <div className="route-profile-tabs">
        {PROFILES.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`route-profile-tab ${selectedProfile === p.id ? 'active' : ''}`}
            onClick={() => onSelectProfile && onSelectProfile(p.id)}
          >
            <span>{p.icon}</span>
            <span>{p.label}</span>
          </button>
        ))}
      </div>

      {/* Summary Banner */}
      <div className="route-summary-bar">
        <div className="route-summary-metric">
          <span className="route-summary-label">Estimated Time</span>
          <span className="route-summary-val" style={{ color: '#2563eb' }}>
            {durationFormatted}
          </span>
        </div>

        <div className="route-summary-metric">
          <span className="route-summary-label">Distance</span>
          <span className="route-summary-val">{distanceFormatted}</span>
        </div>

        {etaFormatted && (
          <div className="route-summary-metric">
            <span className="route-summary-label">Arrival ETA</span>
            <span className="route-summary-val" style={{ color: '#10b981' }}>
              {etaFormatted}
            </span>
          </div>
        )}
      </div>

      {/* Traffic & Provider Note */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <div>
          {congestion && <TrafficBadge congestion={congestion} />}
        </div>
        <span style={{ fontSize: 11, color: '#94a3b8' }}>
          Provider: {route.provider || 'OSRM'} {route.fallback ? '(fallback)' : ''}
        </span>
      </div>

      {/* Late Arrival Warning */}
      {arrivalWarning && (
        <div className="eta-warning-banner">
          <span style={{ fontSize: 18 }}>⚠️</span>
          <span>
            <strong>Traffic Warning:</strong> Your estimated arrival time is after your booking starts.
            Please adjust your schedule or leave immediately.
          </span>
        </div>
      )}

      {/* Start Live Navigation Action */}
      {onStartNavigation && (
        <button
          type="button"
          onClick={onStartNavigation}
          style={{
            width: '100%',
            padding: '12px 18px',
            background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
            color: '#ffffff',
            border: 'none',
            borderRadius: 12,
            fontSize: 15,
            fontWeight: 700,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            boxShadow: '0 4px 14px rgba(37, 99, 235, 0.35)',
            marginBottom: 16,
          }}
        >
          <span>🚀</span>
          <span>Start Navigation to {selectedLotName || 'Parking'}</span>
        </button>
      )}

      {/* Turn-by-turn Step List */}
      {steps.length > 0 && (
        <div>
          <h4 style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 700, textTransform: 'uppercase', color: '#64748b' }}>
            Turn-by-turn Directions ({steps.length} steps)
          </h4>
          <div className="route-steps-list">
            {steps.map((step, idx) => (
              <div key={idx} className="route-step-item">
                <div className="route-step-icon">
                  {idx === steps.length - 1 ? '🏁' : '➡️'}
                </div>
                <div className="route-step-content">
                  <div className="route-step-text">{step.instruction}</div>
                  <div className="route-step-dist">
                    {formatDistance(step.distanceMeters)} • {formatDuration(step.durationSeconds)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

RoutePanel.propTypes = {
  route: PropTypes.shape({
    geometry: PropTypes.object,
    distanceMeters: PropTypes.number,
    durationSeconds: PropTypes.number,
    ETA: PropTypes.string,
    steps: PropTypes.array,
    provider: PropTypes.string,
    fallback: PropTypes.bool,
  }),
  selectedProfile: PropTypes.string,
  onSelectProfile: PropTypes.func,
  onStartNavigation: PropTypes.func,
  arrivalWarning: PropTypes.bool,
  congestion: PropTypes.object,
  loading: PropTypes.bool,
  selectedLotName: PropTypes.string,
};

export default RoutePanel;
