import React, { useEffect, useMemo, useRef } from 'react';
import PropTypes from 'prop-types';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import '../../styles/Map.css';
import TrafficBadge from './TrafficBadge';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const toNum = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));

/**
 * Get a Leaflet position [lat, lng] from a parking lot, whatever shape the
 * backend used. Returns null when the lot has no usable coordinates.
 *   - location.coordinates = [lng, lat]   (GeoJSON)
 *   - lat / lng
 *   - latitude / longitude
 *   - coordinates = { lat, lng }
 *   - location = { lat, lng } or { latitude, longitude }
 */
const getLotLatLng = (lot) => {
  if (!lot) return null;

  const c = lot.location?.coordinates;
  if (Array.isArray(c) && c.length >= 2) {
    const lng = toNum(c[0]);
    const lat = toNum(c[1]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) return [lat, lng];
  }

  const lat = toNum(
    lot.lat ?? lot.latitude ?? lot.coordinates?.lat ?? lot.location?.lat ?? lot.location?.latitude
  );
  const lng = toNum(
    lot.lng ?? lot.lon ?? lot.longitude ?? lot.coordinates?.lng ?? lot.location?.lng ?? lot.location?.longitude
  );
  if (Number.isFinite(lat) && Number.isFinite(lng)) return [lat, lng];

  return null;
};

const getLotId = (lot) => lot._id || lot.id;

const hasValidUser = (u) => !!u && Number.isFinite(toNum(u.lat)) && Number.isFinite(toNum(u.lng));

// Created once (not on every render)
const userIcon = L.divIcon({
  className: 'custom-user-marker',
  html: '<div class="user-pulse-dot"></div>',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

// Create custom DOM icon for Parking Lot pins
const createLotIcon = (lot, isSelected) => {
  let availClass = 'avail-high';
  const totalSlots = lot.totalSlots || 0;
  const availableSlots = lot.availableSlots ?? totalSlots;
  const availRatio = totalSlots > 0 ? availableSlots / totalSlots : 1;

  if (availableSlots === 0) {
    availClass = 'avail-full';
  } else if (availRatio < 0.15) {
    availClass = 'avail-low';
  } else if (availRatio < 0.4) {
    availClass = 'avail-moderate';
  }

  return L.divIcon({
    className: `custom-lot-marker ${availClass} ${isSelected ? 'selected' : ''}`,
    html: `<div class="lot-icon-inner">${availableSlots}</div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 36],
    popupAnchor: [0, -36],
  });
};

// ─── Auto-pan / zoom helper ───────────────────────────────────────────────────
// Before: the map re-fitted on EVERY live-location update, so you could not
// pan or zoom (it snapped back every second). Now it only re-fits when:
//   - the first location arrives, or
//   - the set of lots changes, or
//   - a new route is drawn.
// In live-navigation mode it follows the user on purpose.
function MapAutoFitter({ userLocation, lots, routeGeometry, isLiveNav }) {
  const map = useMap();

  const userLat = toNum(userLocation?.lat);
  const userLng = toNum(userLocation?.lng);
  const hasUser = hasValidUser(userLocation);

  // Always holds the newest values, without re-running the effects below
  const latest = useRef({});
  latest.current = { userLat, userLng, hasUser, lots, routeGeometry };

  // Simple text "fingerprints" of the lots and of the route
  const lotsKey = lots.map((l) => `${getLotId(l)}`).join(',');
  const coords = routeGeometry?.coordinates;
  const routeKey =
    Array.isArray(coords) && coords.length > 0
      ? `${coords.length}:${coords[0]}:${coords[coords.length - 1]}`
      : '';

  // 1) Live navigation: follow the user
  useEffect(() => {
    if (!map || !isLiveNav || !hasUser) return;
    map.setView([userLat, userLng], 17, { animate: true });
  }, [map, isLiveNav, hasUser, userLat, userLng]);

  // 2) Normal mode: fit once per "scene"
  useEffect(() => {
    if (!map || isLiveNav) return;

    const cur = latest.current;
    const bounds = [];

    if (cur.hasUser) bounds.push([cur.userLat, cur.userLng]);

    const rc = cur.routeGeometry?.coordinates;
    if (Array.isArray(rc) && rc.length > 0) {
      // GeoJSON [lng, lat] -> Leaflet [lat, lng]
      rc.forEach((coord) => bounds.push([coord[1], coord[0]]));
    } else {
      cur.lots.forEach((lot) => {
        const pos = getLotLatLng(lot);
        if (pos) bounds.push(pos);
      });
    }

    if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 16 });
    } else if (bounds.length === 1) {
      map.setView(bounds[0], 14);
    }
  }, [map, isLiveNav, hasUser, lotsKey, routeKey]);

  return null;
}

// ─── Main component ───────────────────────────────────────────────────────────

const ParkingMap = ({
  userLocation,
  lots = [],
  selectedLot = null,
  onSelectLot,
  route = null,
  alternativeRoutes = [],
  height = '520px',
  isLiveNav = false,
  onRecenter,
}) => {
  const tileUrl =
    process.env.REACT_APP_TILE_URL ||
    'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

  // Tell the developer when lots arrive but none can be drawn
  useEffect(() => {
    if (lots.length > 0 && !lots.some((l) => getLotLatLng(l))) {
      console.warn(
        `ParkingMap: received ${lots.length} lot(s) but none has usable coordinates. First lot:`,
        lots[0]
      );
    }
  }, [lots]);

  // Starting center: userLocation, or first lot, or a generic fallback
  const defaultCenter = useMemo(() => {
    if (hasValidUser(userLocation)) {
      return [toNum(userLocation.lat), toNum(userLocation.lng)];
    }
    const firstPos = lots.map(getLotLatLng).find(Boolean);
    if (firstPos) return firstPos;
    return [28.6139, 77.209]; // Fallback center
  }, [userLocation, lots]);

  // Convert main route geometry GeoJSON [lng, lat] to Leaflet [lat, lng]
  const mainRoutePositions = useMemo(() => {
    if (!route?.geometry?.coordinates) return [];
    return route.geometry.coordinates.map((coord) => [coord[1], coord[0]]);
  }, [route]);

  // Convert alternative route geometries
  const altRoutePolylines = useMemo(() => {
    if (!alternativeRoutes || alternativeRoutes.length === 0) return [];
    return alternativeRoutes.map((alt) => ({
      ...alt,
      positions: (alt.geometry?.coordinates || []).map((coord) => [coord[1], coord[0]]),
    }));
  }, [alternativeRoutes]);

  return (
    <div className="map-container-wrapper" style={{ height }}>
      {/* Floating control buttons */}
      <div className="map-floating-controls">
        {userLocation && (
          <button
            type="button"
            className="map-control-btn"
            onClick={onRecenter}
            title="Recenter on my location"
          >
            📍 My Location
          </button>
        )}
      </div>

      <MapContainer
        center={defaultCenter}
        zoom={13}
        scrollWheelZoom={true}
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url={tileUrl}
        />

        {/* Auto-fitter */}
        <MapAutoFitter
          userLocation={userLocation}
          lots={lots}
          routeGeometry={route?.geometry}
          isLiveNav={isLiveNav}
        />

        {/* User Location Marker */}
        {hasValidUser(userLocation) && (
          <Marker position={[toNum(userLocation.lat), toNum(userLocation.lng)]} icon={userIcon}>
            <Popup>
              <strong>You are here</strong>
            </Popup>
          </Marker>
        )}

        {/* Parking Lot Markers */}
        {lots.map((lot) => {
          const pos = getLotLatLng(lot);
          if (!pos) return null;
          const lotId = getLotId(lot);
          const isSelected = selectedLot && getLotId(selectedLot) === lotId;

          return (
            <Marker
              key={lotId}
              position={pos}
              icon={createLotIcon(lot, isSelected)}
              eventHandlers={{
                click: () => onSelectLot && onSelectLot(lot),
              }}
            >
              <Popup>
                <div style={{ minWidth: 160 }}>
                  <h4 style={{ margin: '0 0 4px', fontWeight: 700, fontSize: 14 }}>
                    {lot.name}
                  </h4>
                  <p style={{ margin: '0 0 6px', fontSize: 12, color: '#64748b' }}>
                    {lot.address || 'Smart Parking Lot'}
                  </p>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
                    <span>Rate: <strong>₹{lot.hourlyRate || lot.pricing?.car || 50}/hr</strong></span>
                    <span>Free: <strong>{lot.availableSlots ?? lot.totalSlots}</strong>/{lot.totalSlots}</span>
                  </div>
                  {lot.congestion && (
                    <div style={{ marginBottom: 8 }}>
                      <TrafficBadge congestion={lot.congestion} />
                    </div>
                  )}
                  {onSelectLot && (
                    <button
                      type="button"
                      style={{
                        width: '100%',
                        padding: '6px 10px',
                        background: '#2563eb',
                        color: '#fff',
                        border: 'none',
                        borderRadius: 6,
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                      onClick={() => onSelectLot(lot)}
                    >
                      {isSelected ? '✓ Selected' : 'Select Lot'}
                    </button>
                  )}
                </div>
              </Popup>
            </Marker>
          );
        })}

        {/* Alternative Routes (lighter polyline) */}
        {altRoutePolylines.map((alt, idx) => (
          <Polyline
            key={`alt-route-${idx}`}
            positions={alt.positions}
            pathOptions={{
              color: '#94a3b8',
              weight: 4,
              dashArray: '6, 8',
              opacity: 0.7,
            }}
          />
        ))}

        {/* Primary Active Route */}
        {mainRoutePositions.length > 0 && (
          <Polyline
            positions={mainRoutePositions}
            pathOptions={{
              color: '#2563eb',
              weight: 6,
              opacity: 0.85,
            }}
          />
        )}
      </MapContainer>
    </div>
  );
};

ParkingMap.propTypes = {
  userLocation: PropTypes.shape({ lat: PropTypes.number, lng: PropTypes.number }),
  lots: PropTypes.array,
  selectedLot: PropTypes.object,
  onSelectLot: PropTypes.func,
  route: PropTypes.shape({
    geometry: PropTypes.object,
    distanceMeters: PropTypes.number,
    durationSeconds: PropTypes.number,
  }),
  alternativeRoutes: PropTypes.array,
  height: PropTypes.string,
  isLiveNav: PropTypes.bool,
  onRecenter: PropTypes.func,
};

export default ParkingMap;
