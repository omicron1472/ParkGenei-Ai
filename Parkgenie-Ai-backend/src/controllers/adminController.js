const supabase = require('../config/supabase');
const { fromDb, formatBooking } = require('../utils/dbHelpers');

// @desc    Get dashboard summary
// @route   GET /api/admin/dashboard-summary
exports.getDashboardSummary = async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Total Revenue (All time) - from completed payments
    const { data: completedPayments } = await supabase
      .from('payments').select('amount, payment_type').eq('status', 'completed');

    let totalBookingRevenue = 0;
    let totalFineRevenue = 0;
    (completedPayments || []).forEach((p) => {
      if (p.payment_type === 'fine') totalFineRevenue += Number(p.amount);
      else totalBookingRevenue += Number(p.amount);
    });
    const totalRevenue = totalBookingRevenue + totalFineRevenue;

    // Total Bookings
    const { count: totalBookings } = await supabase
      .from('bookings').select('*', { count: 'exact', head: true });

    // Occupancy Stats
    const { count: totalSlots } = await supabase
      .from('slots').select('*', { count: 'exact', head: true });

    const { count: occupiedSlots } = await supabase
      .from('slots').select('*', { count: 'exact', head: true })
      .in('status', ['occupied', 'reserved']);

    const occupancyPercentage = totalSlots > 0 ? ((occupiedSlots / totalSlots) * 100).toFixed(2) : 0;

    // Today's stats
    const { count: vehiclesParkedToday } = await supabase
      .from('bookings').select('*', { count: 'exact', head: true })
      .in('status', ['parked', 'confirmed', 'completed', 'pending', 'overdue'])
      .gte('created_at', today.toISOString());

    return res.status(200).json({
      success: true,
      data: {
        totalBookingRevenue, totalFineRevenue, totalRevenue,
        totalBookings: totalBookings || 0,
        occupiedSlots: occupiedSlots || 0,
        availableSlots: (totalSlots || 0) - (occupiedSlots || 0),
        occupancyPercentage,
        vehiclesParkedToday: vehiclesParkedToday || 0,
        totalSlots: totalSlots || 0,
      },
    });
  } catch (error) {
    console.error('Get dashboard summary error:', error);
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Get vehicle type statistics
// @route   GET /api/admin/vehicle-stats
exports.getVehicleStats = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;

    let query = supabase.from('bookings').select('vehicle_type').neq('status', 'cancelled');
    if (startDate) query = query.gte('created_at', new Date(startDate).toISOString());
    if (endDate) query = query.lte('created_at', new Date(endDate).toISOString());

    const { data: bookings } = await query;

    // Group by vehicle_type in JS
    const counts = {};
    (bookings || []).forEach((b) => {
      counts[b.vehicle_type] = (counts[b.vehicle_type] || 0) + 1;
    });

    const totalBookings = Object.values(counts).reduce((sum, c) => sum + c, 0);
    const byType = Object.entries(counts)
      .map(([vehicleType, count]) => ({
        vehicleType, count,
        percentage: ((count / totalBookings) * 100).toFixed(2),
      }))
      .sort((a, b) => b.count - a.count);

    return res.status(200).json({
      success: true, data: { totalBookings, byType },
    });
  } catch (error) {
    console.error('Get vehicle stats error:', error);
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Get revenue statistics
// @route   GET /api/admin/revenue-stats
exports.getRevenueStats = async (req, res) => {
  try {
    const { days = 7 } = req.query;
    const dateFrom = new Date();
    dateFrom.setDate(dateFrom.getDate() - parseInt(days));

    const { data: payments } = await supabase
      .from('payments').select('amount, payment_type, created_at')
      .eq('status', 'completed')
      .gte('created_at', dateFrom.toISOString());

    // Group by day in JS
    const dailyMap = {};
    (payments || []).forEach((p) => {
      const day = p.created_at.substring(0, 10); // YYYY-MM-DD
      if (!dailyMap[day]) dailyMap[day] = { _id: day, bookingRevenue: 0, fineRevenue: 0 };
      if (p.payment_type === 'fine') dailyMap[day].fineRevenue += Number(p.amount);
      else dailyMap[day].bookingRevenue += Number(p.amount);
    });

    const dailyRevenue = Object.values(dailyMap).sort((a, b) => a._id.localeCompare(b._id));
    const totalBookingRevenue = dailyRevenue.reduce((sum, d) => sum + d.bookingRevenue, 0);
    const totalFineRevenue = dailyRevenue.reduce((sum, d) => sum + d.fineRevenue, 0);

    return res.status(200).json({
      success: true,
      data: {
        period: `Last ${days} days`,
        totalBookingRevenue, totalFineRevenue,
        totalRevenue: totalBookingRevenue + totalFineRevenue,
        dailyBreakdown: dailyRevenue,
      },
    });
  } catch (error) {
    console.error('Get revenue stats error:', error);
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Get booking trends
// @route   GET /api/admin/booking-trends
exports.getBookingTrends = async (req, res) => {
  try {
    const { days = 7 } = req.query;
    const dateFrom = new Date();
    dateFrom.setDate(dateFrom.getDate() - parseInt(days));

    const { data: bookings } = await supabase
      .from('bookings').select('status, created_at')
      .gte('created_at', dateFrom.toISOString());

    const dailyMap = {};
    (bookings || []).forEach((b) => {
      const day = b.created_at.substring(0, 10);
      if (!dailyMap[day]) dailyMap[day] = { _id: day, totalBookings: 0, completedBookings: 0, cancelledBookings: 0 };
      dailyMap[day].totalBookings++;
      if (b.status === 'completed') dailyMap[day].completedBookings++;
      if (b.status === 'cancelled') dailyMap[day].cancelledBookings++;
    });

    const trends = Object.values(dailyMap).sort((a, b) => a._id.localeCompare(b._id));

    return res.status(200).json({
      success: true, data: { period: `Last ${days} days`, trends },
    });
  } catch (error) {
    console.error('Get booking trends error:', error);
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Get fine statistics
// @route   GET /api/admin/fine-stats
exports.getFineStats = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;

    let query = supabase.from('payments').select('amount')
      .eq('payment_type', 'fine').eq('status', 'completed');
    if (startDate) query = query.gte('created_at', new Date(startDate).toISOString());
    if (endDate) query = query.lte('created_at', new Date(endDate).toISOString());

    const { data: fines } = await query;

    const totalFines = (fines || []).reduce((sum, f) => sum + Number(f.amount), 0);
    const totalFineCount = (fines || []).length;
    const averageFine = totalFineCount > 0 ? totalFines / totalFineCount : 0;

    const { count: bookingsWithFines } = await supabase
      .from('bookings').select('*', { count: 'exact', head: true })
      .gt('fine_amount', 0);

    return res.status(200).json({
      success: true,
      data: { totalFines, totalFineCount, averageFine, bookingsWithFines: bookingsWithFines || 0 },
    });
  } catch (error) {
    console.error('Get fine stats error:', error);
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Get parking lot performance
// @route   GET /api/admin/parking-performance
exports.getParkingPerformance = async (req, res) => {
  try {
    const { data: parkingLots } = await supabase
      .from('parking_lots').select('*').eq('is_active', true);

    const performance = await Promise.all(
      (parkingLots || []).map(async (parking) => {
        const { data: slots } = await supabase
          .from('slots').select('status').eq('lot_id', parking.id);
        const { data: bookings } = await supabase
          .from('bookings').select('status, total_paid').eq('lot_id', parking.id);

        const slotsArr = slots || [];
        const bookingsArr = bookings || [];
        const occupiedSlots = slotsArr.filter((s) => s.status === 'occupied').length;

        return {
          parkingId: parking.id, _id: parking.id,
          parkingName: parking.name, address: parking.address,
          location: parking.location,
          hourlyRate: parking.hourly_rate,
          totalSlots: parking.total_slots,
          occupiedSlots,
          availableSlots: Math.max(0, parking.total_slots - occupiedSlots),
          occupancyRate: ((occupiedSlots / parking.total_slots) * 100).toFixed(2),
          totalBookings: bookingsArr.length,
          completedBookings: bookingsArr.filter((b) => b.status === 'completed').length,
          revenue: bookingsArr.reduce((sum, b) => sum + (Number(b.total_paid) || 0), 0),
        };
      })
    );

    return res.status(200).json({
      success: true, count: performance.length,
      data: performance.sort((a, b) => b.revenue - a.revenue),
    });
  } catch (error) {
    console.error('Get parking performance error:', error);
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// @desc    Get hourly parking trends
// @route   GET /api/admin/hourly-trends
exports.getHourlyTrends = async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const { data: bookings } = await supabase
      .from('bookings').select('created_at')
      .gte('created_at', today.toISOString())
      .lt('created_at', tomorrow.toISOString());

    // Group by hour in JS
    const hourlyCounts = {};
    (bookings || []).forEach((b) => {
      const hour = new Date(b.created_at).getHours();
      hourlyCounts[hour] = (hourlyCounts[hour] || 0) + 1;
    });

    const hourlyTrends = [];
    for (let hour = 0; hour < 24; hour++) {
      hourlyTrends.push({ hour: `${hour}:00`, vehicles: hourlyCounts[hour] || 0 });
    }

    return res.status(200).json({ success: true, data: hourlyTrends });
  } catch (error) {
    console.error('Get hourly trends error:', error);
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};
