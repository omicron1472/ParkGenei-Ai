import React, { useState, useEffect, useRef, useCallback } from 'react';
import PropTypes from 'prop-types';
import { useNavigate, useParams } from 'react-router-dom';
import ParkingMap from './ParkingMap';
import { formatDistance, formatDuration, haversineMeters } from './coordUtils';
import { mapsAPI, bookingService } from '../../services/api';
import '../../styles/Map.css';

const REROUTE_THRESHOLD_METERS = 60; // deviation distance that triggers reroute

const NavigationView = ({
  initialRoute = null,
  destination = null,
  destinationName = '',
  onExitNavigation,
}) => {
  const navigate = useNavigate();
  const { bookingId } = useParams();

  const [currentPos, setCurrentPos] = useState(null);
  const [activeRoute, setActiveRoute] = useState(initialRoute);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [distanceToNextStep, setDistanceToNextStep] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isRerouting, setIsRerouting] = useState(false);
  const [lotDest, setLotDest] = useState(destination);
  const [lotName, setLotName] = useState(destinationName);

  const watchIdRef = useRef(null);
  const lastSpokenStepRef = useRef(-1);
  const isReroutingRef = useRef(false);

  // If opened via /navigate/:bookingId, fetch booking details to get parking lot location
  useEffect(() => {
    if (bookingId && !lotDest) {
      const fetchBookingLot = async () => {
        try {
          const res = await bookingService.getUserBookings();
          const bookings = res.data?.data?.bookings || res.data?.bookings || [];
          const b = bookings.find((item) => item._id === bookingId);
          if (b && b.parkingLot?.location?.coordinates) {
            const [lng, lat] = b.parkingLot.location.coordinates;
            setLotDest({ lat, lng });
            setLotName(b.parkingLot.name || 'Parking Spot');
          }
        } catch (err) {
          console.error('Failed to load booking destination for navigation', err);
        }
      };
      fetchBookingLot();
    }
  }, [bookingId, lotDest]);

  // Voice announcement helper
  const speakInstruction = useCallback(
    (text) => {
      if (!voiceEnabled || !('speechSynthesis' in window)) return;
      try {
        window.speechSynthesis.cancel(); // Cancel any ongoing speech
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 1.05;
        window.speechSynthesis.speak(utterance);
      } catch (err) {
        console.warn('Speech synthesis error:', err);
      }
    },
    [voiceEnabled]
  );

  // Recalculate route when off track
  const triggerReroute = useCallback(
    async (fromPos, destPos) => {
      if (isReroutingRef.current || !destPos) return;
      isReroutingRef.current = true;
      setIsRerouting(true);

      try {
        const res = await mapsAPI.getRoute({
          from: fromPos,
          to: destPos,
          profile: 'car',
        });
        const newRoute = res.data?.data || res.data;
        if (newRoute) {
          setActiveRoute(newRoute);
          setCurrentStepIndex(0);
          lastSpokenStepRef.current = -1;
          speakInstruction('Route updated.');
        }
      } catch (err) {
        console.error('Reroute failed:', err);
      } finally {
        isReroutingRef.current = false;
        setIsRerouting(false);
      }
    },
    [speakInstruction]
  );

  // Watch user position via HTML5 Geolocation API
  useEffect(() => {
    if (!navigator.geolocation) {
      console.warn('Geolocation not supported by this browser.');
      return;
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const newPos = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setCurrentPos(newPos);

        // Fetch initial route if not present yet
        if (!activeRoute && lotDest) {
          triggerReroute(newPos, lotDest);
          return;
        }

        // Check distance to current step & check for reroute
        if (activeRoute?.steps?.length > 0) {
          const steps = activeRoute.steps;
          const currentStep = steps[currentStepIndex];

          if (currentStep?.location) {
            const stepLoc = {
              lat: currentStep.location[1] ?? currentStep.location.lat,
              lng: currentStep.location[0] ?? currentStep.location.lng,
            };
            const dist = haversineMeters(newPos, stepLoc);
            setDistanceToNextStep(dist);

            // If within 25m of current step waypoint, advance to next step
            if (dist < 25 && currentStepIndex < steps.length - 1) {
              const nextIdx = currentStepIndex + 1;
              setCurrentStepIndex(nextIdx);
              if (lastSpokenStepRef.current !== nextIdx) {
                speakInstruction(steps[nextIdx].instruction);
                lastSpokenStepRef.current = nextIdx;
              }
            } else if (dist > REROUTE_THRESHOLD_METERS && lotDest) {
              // Off-track deviation detected: recalculate route to destination
              triggerReroute(newPos, lotDest);
            } else if (lastSpokenStepRef.current !== currentStepIndex) {
              speakInstruction(currentStep.instruction);
              lastSpokenStepRef.current = currentStepIndex;
            }
          }
        }
      },
      (err) => {
        console.warn('Geolocation watch error:', err);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 10000,
      }
    );

    return () => {
      if (watchIdRef.current != null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [activeRoute, lotDest, currentStepIndex, speakInstruction, triggerReroute]);

  const handleExit = () => {
    if (onExitNavigation) {
      onExitNavigation();
    } else {
      navigate(-1);
    }
  };

  const currentStep = activeRoute?.steps?.[currentStepIndex];
  const stepsRemaining = (activeRoute?.steps || []).slice(currentStepIndex);
  const remainingDist = stepsRemaining.reduce((acc, s) => acc + (s.distanceMeters || 0), 0);
  const remainingSecs = stepsRemaining.reduce((acc, s) => acc + (s.durationSeconds || 0), 0);

  const etaClock = activeRoute?.ETA
    ? new Date(activeRoute.ETA).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : formatDuration(remainingSecs || activeRoute?.durationSeconds);

  return (
    <div style={{ position: 'relative', width: '100%', height: 'calc(100vh - 80px)', minHeight: 600 }}>
      {/* Top Turn HUD */}
      <div className="nav-hud-overlay">
        <div className="nav-hud-turn-icon">
          {currentStepIndex >= (activeRoute?.steps?.length || 1) - 1 ? '🏁' : '⬆️'}
        </div>

        <div className="nav-hud-instruction">
          <div className="nav-hud-instruction-text">
            {isRerouting
              ? 'Recalculating route...'
              : currentStep?.instruction || `Heading to ${lotName || 'Destination'}`}
          </div>
          <div className="nav-hud-distance-to-turn">
            {distanceToNextStep > 0 ? `In ${formatDistance(distanceToNextStep)}` : 'On route'}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="nav-voice-btn"
            onClick={() => setVoiceEnabled(!voiceEnabled)}
            title={voiceEnabled ? 'Mute voice' : 'Enable voice'}
          >
            {voiceEnabled ? '🔊 Voice' : '🔇 Muted'}
          </button>
        </div>
      </div>

      {/* Main Full-Screen Map */}
      <ParkingMap
        userLocation={currentPos}
        lots={lotDest ? [{ _id: 'dest', name: lotName, location: { coordinates: [lotDest.lng, lotDest.lat] } }] : []}
        route={activeRoute}
        height="100%"
        isLiveNav={true}
      />

      {/* Bottom HUD */}
      <div className="nav-hud-bottom-bar">
        <div className="nav-hud-metric-group">
          <div>
            <div className="nav-hud-eta">{etaClock}</div>
            <div className="nav-hud-submetric">Estimated Arrival</div>
          </div>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700 }}>
              {formatDuration(remainingSecs || activeRoute?.durationSeconds)}
            </div>
            <div className="nav-hud-submetric">
              {formatDistance(remainingDist || activeRoute?.distanceMeters)} remaining
            </div>
          </div>
        </div>

        <button type="button" className="nav-cancel-btn" onClick={handleExit}>
          ✕ Exit Navigation
        </button>
      </div>
    </div>
  );
};

NavigationView.propTypes = {
  initialRoute: PropTypes.object,
  destination: PropTypes.shape({ lat: PropTypes.number, lng: PropTypes.number }),
  destinationName: PropTypes.string,
  onExitNavigation: PropTypes.func,
};

export default NavigationView;
