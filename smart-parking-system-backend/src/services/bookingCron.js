const cron = require('node-cron');

// Works whether src/config/supabase.js exports the client directly
// (module.exports = supabase) or as a named export (module.exports = { supabase }).
const supabaseModule = require('../config/supabase');
const supabase = supabaseModule.supabase || supabaseModule;

/**
 * Cron job to check for expired bookings every minute
 * and calculate fines if needed.
 */
const startBookingCron = () => {
    // Run every 5 minutes
    cron.schedule('*/5 * * * *', async () => {
        console.log('Running Cron: Checking for overdue and expired bookings...');
        try {
            const now = new Date();

            // 1. Handle Overdue Bookings (Confirmed/Parked/Overdue) -> Add or update fine
            // Same rule as processExit: the lot's overstay_fine_per_hour (default ₹100)
            // for every started hour of overstay.
            const { data: overdueBookings, error: overdueErr } = await supabase
                .from('bookings')
                .select('*, parking_lots(overstay_fine_per_hour)')
                .lt('end_time', now.toISOString())
                .in('status', ['confirmed', 'parked', 'overdue'])
                .eq('fine_paid', false);
            if (overdueErr) throw overdueErr;

            for (const booking of overdueBookings) {
                const diffMs = now - new Date(booking.end_time);
                const hoursOverstay = Math.ceil(diffMs / (1000 * 60 * 60));

                if (hoursOverstay > 0) {
                    const ratePerHour = booking.parking_lots?.overstay_fine_per_hour || 100;
                    const fine = hoursOverstay * ratePerHour;

                    // Nothing changed since the last run, so skip the update
                    if (booking.status === 'overdue' && Number(booking.fine_amount) === fine) continue;

                    const { error: fineErr } = await supabase
                        .from('bookings')
                        .update({ fine_amount: fine, status: 'overdue' })
                        .eq('id', booking.id);
                    if (fineErr) {
                        console.error(`Failed to update fine for booking ${booking.booking_id}:`, fineErr.message);
                        continue;
                    }
                    console.log(`📑 Updated booking ${booking.booking_id} with fine: ₹${fine} (${hoursOverstay} hour(s) overstay)`);
                }
            }
            // 2. Handle Expired Pending Bookings (Never paid) -> Cancel
            // If its already past endTime and still pending, cancel it.
            const { data: expiredPending, error: expiredErr } = await supabase
                .from('bookings')
                .select('*')
                .lt('end_time', now.toISOString())
                .eq('status', 'pending');
            if (expiredErr) throw expiredErr;

            for (const b of expiredPending) {
                const { error: cancelErr } = await supabase
                    .from('bookings')
                    .update({
                        status: 'cancelled',
                        notes: 'System cancelled: Payment not completed before end time.',
                    })
                    .eq('id', b.id);
                if (cancelErr) {
                    console.error(`Failed to cancel expired booking ${b.booking_id}:`, cancelErr.message);
                    continue;
                }
                console.log(`🚫 Cancelled expired pending booking: ${b.booking_id}`);
            }

            // 3. Optional: Cancel pending bookings older than 30 minutes (even if endTime not reached)
            const thirtyMinsAgo = new Date(now.getTime() - 30 * 60 * 1000);
            const { data: stalePending, error: staleErr } = await supabase
                .from('bookings')
                .select('*')
                .lt('created_at', thirtyMinsAgo.toISOString())
                .eq('status', 'pending');
            if (staleErr) throw staleErr;

            for (const b of stalePending) {
                const { error: cancelErr } = await supabase
                    .from('bookings')
                    .update({
                        status: 'cancelled',
                        notes: 'System cancelled: Payment timeout.',
                    })
                    .eq('id', b.id);
                if (cancelErr) {
                    console.error(`Failed to cancel stale booking ${b.booking_id}:`, cancelErr.message);
                    continue;
                }
                console.log(`⌛ Cancelled stale pending booking: ${b.booking_id}`);
            }

        } catch (error) {
            console.error('Error in Booking Cron Job:', error);
        }
    });

    console.log('✅ Booking Status Cron Job Scheduled');
};

module.exports = startBookingCron;