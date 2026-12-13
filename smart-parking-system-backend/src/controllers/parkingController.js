const supabase = require('../config/supabase');
const { fromDb, formatParkingLot, formatSlot } = require('../utils/dbHelpers');
const { calculateDistance } = require('../utils/locationUtil');

// ===============================
// ADMIN: CREATE PARKING LOT
// ===============================
exports.createParking = async (req, res) => {
  try {
    const { name, address, city, latitude, longitude, totalSlots, hourlyRate, evCharging } = req.body;

    if (!name || !address || !latitude || !longitude || !totalSlots) {
      return res.status(400).json({ success: false, message: 'All fields are required' });
    }

    // Insert parking lot — PostGIS point via raw SQL for the geography column
    const { data: parking, error: lotError } = await supabase
      .from('parking_lots')
      .insert({
        name,
        address,
        city: city || '',
        location: `POINT(${Number(longitude)} ${Number(latitude)})`,
        total_slots: totalSlots,
        hourly_rate: hourlyRate || 50,
        created_by: req.user?.userId || null,
        ev_charging_available: evCharging?.available || false,
        ev_total_chargers: evCharging?.totalChargers || 0,
        ev_charger_types: evCharging?.chargerTypes || [],
        ev_pricing_model: evCharging?.pricingModel || 'perHour',
        ev_rate: evCharging?.rate || 0,
      })
      .select()
      .single();

    if (lotError) {
      console.error('CREATE PARKING ERROR:', lotError);
      return res.status(500).json({ success: false, message: 'Failed to create parking lot' });
    }

    // Bulk insert slots
    const slots = Array.from({ length: totalSlots }, (_, i) => ({
      slot_number: `SLOT-${i + 1}`,
      lot_id: parking.id,
      vehicle_type: 'fourWheeler',
      status: 'available',
    }));

    const { error: slotError } = await supabase.from('slots').insert(slots);
    if (slotError) {
      console.error('SLOT INSERT ERROR:', slotError);
    }

    const formatted = formatParkingLot(parking);

    res.status(201).json({
      success: true,
      message: 'Parking created successfully',
      parking: formatted,
    });
  } catch (error) {
    console.error('CREATE PARKING ERROR:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ===============================
// USER: NEARBY PARKING
// ===============================
exports.getNearbyParking = async (req, res) => {
  try {
    let { latitude, longitude, radius, withRoute, evCharging, connectorType } = req.query;

    latitude = Number(latitude);
    longitude = Number(longitude);
    radius = Number(radius) || 5;
    const enrichWithRoute = withRoute === 'true';
    const filterEV = evCharging === 'true' || evCharging === '1';

    if (!latitude || !longitude) {
      return res.status(400).json({ success: false, message: 'Valid latitude & longitude required' });
    }

    // Use the nearby_lots RPC function (PostGIS)
    const { data: nearbyRaw, error } = await supabase
      .rpc('nearby_lots', {
        lat: latitude,
        lng: longitude,
        radius_m: radius * 1000,
      });

    let parkings = [];
    if (!error && nearbyRaw && nearbyRaw.length > 0) {
      // Fetch full lot data for these IDs
      const lotIds = nearbyRaw.map((r) => r.id);
      const { data: fullLots } = await supabase
        .from('parking_lots')
        .select('*')
        .in('id', lotIds);

      // Merge distance from RPC into full lot data
      const distanceMap = {};
      nearbyRaw.forEach((r) => {
        distanceMap[r.id] = r.distance_m;
      });

      parkings = (fullLots || []).map((lot) => {
        const formatted = formatParkingLot(lot);
        formatted.distance = parseFloat(((distanceMap[lot.id] || 0) / 1000).toFixed(2));
        formatted.distanceInKM = formatted.distance;
        return formatted;
      });

      parkings.sort((a, b) => a.distance - b.distance);
    } else {
      // Fallback: fetch all active lots and compute Haversine distance
      const { data: allLots } = await supabase
        .from('parking_lots')
        .select('*')
        .eq('is_active', true);

      parkings = (allLots || []).map((lot) => {
        const formatted = formatParkingLot(lot);
        const coords = formatted.location?.coordinates || [0, 0];
        formatted.distance = parseFloat(
          calculateDistance(latitude, longitude, coords[1], coords[0]).toFixed(2)
        );
        formatted.distanceInKM = formatted.distance;
        return formatted;
      });

      parkings.sort((a, b) => a.distance - b.distance);
      parkings = parkings.filter((p) => p.distance <= radius);
    }

    // Filter EV
    if (filterEV) {
      parkings = parkings.filter((p) => p.evCharging?.available);
    }
    if (connectorType) {
      parkings = parkings.filter((p) => {
        const types = p.evCharging?.chargerTypes || [];
        return types.some((t) => t.connectorType === connectorType);
      });
    }

    // Enrich with EV charger availability stats
    await Promise.all(
      parkings.map(async (lot) => {
        try {
          const { data: chargerSlots } = await supabase
            .from('slots')
            .select('*')
            .eq('lot_id', lot.id)
            .eq('is_ev_charger', true);

          const total = chargerSlots?.length || lot.evCharging?.totalChargers || 0;
          const freeNow = (chargerSlots || []).filter((s) => s.status === 'available').length;
          const compatibleFreeNow = connectorType
            ? (chargerSlots || []).filter((s) => s.status === 'available' && s.connector_type === connectorType).length
            : freeNow;
          const types = [...new Set((chargerSlots || []).map((s) => s.connector_type).filter(Boolean))];

          lot.evChargers = {
            total,
            freeNow,
            compatibleFreeNow,
            connectorTypes: types.length > 0 ? types : (lot.evCharging?.chargerTypes?.map((c) => c.connectorType) || []),
          };
        } catch {
          lot.evChargers = {
            total: lot.evCharging?.totalChargers || 0,
            freeNow: 0,
            compatibleFreeNow: 0,
            connectorTypes: lot.evCharging?.chargerTypes?.map((c) => c.connectorType) || [],
          };
        }
      })
    );

    // Optional route enrichment
    if (enrichWithRoute && parkings.length > 0) {
      const { getETA } = require('../services/routing/routingService');
      await Promise.all(
        parkings.map(async (p) => {
          try {
            const coords = p.location?.coordinates || [0, 0];
            const eta = await getETA({
              from: { lat: latitude, lng: longitude },
              to: { lat: coords[1], lng: coords[0] },
              profile: 'car',
            });
            p.routeDistance = eta.distanceMeters;
            p.routeDuration = eta.durationSeconds;
            p.routeProvider = eta.provider;
          } catch {
            p.routeDistance = null;
            p.routeDuration = null;
            p.routeProvider = 'haversine-fallback';
          }
        })
      );
    }

    res.json({
      success: true,
      count: parkings.length,
      data: parkings,
    });
  } catch (error) {
    console.error('NEARBY ERROR:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ===============================
// USER: GET SLOTS
// ===============================
exports.getSlotsByParking = async (req, res) => {
  try {
    const { data: parking, error: pErr } = await supabase
      .from('parking_lots')
      .select('*')
      .eq('id', req.params.id)
      .single();

    if (pErr || !parking) {
      return res.status(404).json({ success: false, message: 'Parking not found' });
    }

    const { data: slots } = await supabase
      .from('slots')
      .select('*')
      .eq('lot_id', req.params.id)
      .order('slot_number', { ascending: true });

    const slotsArr = (slots || []).map(formatSlot);
    const availableSlots = slotsArr.filter((s) => s.status === 'available').length;

    res.json({
      success: true,
      data: {
        parkingName: parking.name,
        totalSlots: slotsArr.length,
        availableSlots,
        occupiedSlots: slotsArr.length - availableSlots,
        slots: slotsArr,
      },
    });
  } catch (error) {
    console.error('GET SLOTS ERROR:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ===============================
// USER: GET ALL PARKING
// ===============================
exports.getAllParking = async (req, res) => {
  try {
    const { data: parkings } = await supabase
      .from('parking_lots')
      .select('*')
      .order('created_at', { ascending: false });

    const formatted = (parkings || []).map(formatParkingLot);

    res.json({
      success: true,
      count: formatted.length,
      data: formatted,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ===============================
// USER: GET PARKING DETAILS
// ===============================
exports.getParkingDetails = async (req, res) => {
  try {
    const { data: parking, error } = await supabase
      .from('parking_lots')
      .select('*')
      .eq('id', req.params.parkingId)
      .single();

    if (error || !parking) {
      return res.status(404).json({ success: false, message: 'Parking not found' });
    }

    const { data: slots } = await supabase
      .from('slots')
      .select('*')
      .eq('lot_id', parking.id);

    const slotsArr = slots || [];
    const availableSlots = slotsArr.filter((s) => s.status === 'available').length;

    const formatted = formatParkingLot(parking);

    res.json({
      success: true,
      parking: formatted,
      totalSlots: slotsArr.length,
      availableSlots,
      occupiedSlots: slotsArr.length - availableSlots,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ===============================
// ADMIN: UPDATE PARKING
// ===============================
exports.updateParking = async (req, res) => {
  try {
    const { data: parking, error } = await supabase
      .from('parking_lots')
      .select('*')
      .eq('id', req.params.parkingId)
      .single();

    if (error || !parking) {
      return res.status(404).json({ success: false, message: 'Parking not found' });
    }

    const { name, address, totalSlots, hourlyRate } = req.body;
    const updates = {};
    if (name) updates.name = name;
    if (address) updates.address = address;
    if (totalSlots) updates.total_slots = totalSlots;
    if (hourlyRate) updates.hourly_rate = hourlyRate;

    const { error: updateErr } = await supabase
      .from('parking_lots')
      .update(updates)
      .eq('id', req.params.parkingId);

    if (updateErr) {
      return res.status(500).json({ success: false, message: 'Update failed' });
    }

    res.json({ success: true, message: 'Parking updated' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ===============================
// USER: GET PARKING STATISTICS
// ===============================
exports.getParkingStats = async (req, res) => {
  try {
    const { data: parking, error } = await supabase
      .from('parking_lots')
      .select('*')
      .eq('id', req.params.parkingId)
      .single();

    if (error || !parking) {
      return res.status(404).json({ success: false, message: 'Parking not found' });
    }

    const { data: slots } = await supabase
      .from('slots')
      .select('*')
      .eq('lot_id', parking.id);

    const slotsArr = slots || [];
    const availableSlots = slotsArr.filter((s) => s.status === 'available').length;

    res.json({
      success: true,
      data: {
        totalSlots: slotsArr.length,
        availableSlots,
        occupiedSlots: slotsArr.length - availableSlots,
        parkingName: parking.name,
        address: parking.address,
      },
    });
  } catch (error) {
    console.error('STATS ERROR:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};
