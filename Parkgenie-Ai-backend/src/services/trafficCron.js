/**
 * trafficCron.js
 *
 * Nightly cron job that pre-computes hour-of-week aggregates
 * from the bookings table into the traffic_stats table.
 *
 * Runs at 02:00 AM every night (low-traffic server time).
 * Each (lot, dayOfWeek, hour) bucket gets an upsert with:
 *   - avg_occupancy  (bookings that started in that hour / total slots)
 *   - avg_bookings   (average count of bookings per week in that slot)
 *   - sample_count   (total number of bookings in the bucket)
 */

const cron = require('node-cron');

// Works whether src/config/supabase.js exports the client directly
// (module.exports = supabase) or as a named export (module.exports = { supabase }).
const supabaseModule = require('../config/supabase');
const supabase = supabaseModule.supabase || supabaseModule;

const PAGE_SIZE = 1000; // Supabase returns max 1000 rows per request

/**
 * ISO week key ("isoYear-isoWeek"), equivalent to the old
 * $isoWeekYear + $isoWeek concat in the Mongo pipeline (UTC based).
 */
const isoWeekKey = (date) => {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7; // Mon=1 … Sun=7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum); // move to the Thursday of this ISO week
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-${week}`;
};

/**
 * Fetch every start_time for a lot's counted bookings, page by page.
 */
const fetchBookingStartTimes = async (lotId) => {
  const all = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('bookings')
      .select('start_time')
      .eq('lot_id', lotId)
      .in('status', ['confirmed', 'parked', 'completed'])
      .not('start_time', 'is', null)
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    all.push(...data);
    if (data.length < PAGE_SIZE) break;
  }
  return all;
};

/**
 * Aggregate booking data and upsert traffic_stats records.
 * Exposed separately so it can be called manually / in tests.
 */
const computeTrafficStats = async () => {
  console.log('[trafficCron] Starting nightly traffic stat computation…');

  try {
    const { data: lots, error: lotsErr } = await supabase
      .from('parking_lots')
      .select('id')
      .eq('is_active', true);
    if (lotsErr) throw lotsErr;

    let totalUpserts = 0;

    for (const lot of lots) {
      const lotId = lot.id;

      // Count total slots for this lot (used to compute occupancy fraction)
      const { count: totalSlots, error: slotErr } = await supabase
        .from('slots')
        .select('id', { count: 'exact', head: true })
        .eq('lot_id', lotId);
      if (slotErr) throw slotErr;
      if (!totalSlots) continue;

      // Group bookings by (dayOfWeek, hour) in JS (UTC, same as Mongo's $dayOfWeek/$hour)
      const bookings = await fetchBookingStartTimes(lotId);
      const buckets = new Map();

      for (const b of bookings) {
        const d = new Date(b.start_time);
        if (isNaN(d.getTime())) continue;

        const dayOfWeek = d.getUTCDay(); // 0=Sun
        const hour = d.getUTCHours();
        const key = `${dayOfWeek}-${hour}`;

        if (!buckets.has(key)) {
          buckets.set(key, { dayOfWeek, hour, totalBookings: 0, weeks: new Set() });
        }
        const bucket = buckets.get(key);
        bucket.totalBookings += 1;
        bucket.weeks.add(isoWeekKey(d));
      }

      const rows = [];
      for (const r of buckets.values()) {
        const weekCount = Math.max(1, r.weeks.size);
        const avgBookings = parseFloat((r.totalBookings / weekCount).toFixed(2));
        // Occupancy fraction: bookings that started in this hour / total slots
        // Clamped to [0, 1]
        const avgOccupancy = Math.min(1, parseFloat((avgBookings / totalSlots).toFixed(4)));

        rows.push({
          lot_id: lotId,
          vehicle_type: 'all',
          day_of_week: r.dayOfWeek,
          hour: r.hour,
          avg_occupancy: avgOccupancy,
          avg_bookings: avgBookings,
          sample_count: r.totalBookings,
        });
      }

      if (rows.length > 0) {
        const { error: upsertErr } = await supabase
          .from('traffic_stats')
          .upsert(rows, { onConflict: 'lot_id,vehicle_type,day_of_week,hour' });
        if (upsertErr) throw upsertErr;
        totalUpserts += rows.length;
      }
    }

    console.log(`[trafficCron] Done. Upserted ${totalUpserts} traffic_stats records across ${lots.length} lots.`);
  } catch (err) {
    console.error('[trafficCron] Error during computation:', err);
  }
};

/**
 * Register the nightly cron job.
 * Called once from server.js, just like startBookingCron().
 */
const startTrafficCron = () => {
  // Run at 02:00 AM every night
  cron.schedule('0 2 * * *', computeTrafficStats);
  console.log('✅ Traffic Stat Cron Job Scheduled (nightly 02:00 AM)');
};

module.exports = startTrafficCron;
module.exports.computeTrafficStats = computeTrafficStats; // exported for manual runs / tests