const Razorpay = require('razorpay');
const crypto = require('crypto');
const supabase = require('../config/supabase');
const { fromDb, formatBooking, formatPayment } = require('../utils/dbHelpers');

// Razorpay initialization (keep exactly as-is — just change the DB queries)
console.log("\n🔍 === RAZORPAY INITIALIZATION ===");
const hasValidFormat = process.env.RAZORPAY_KEY_ID?.startsWith('rzp_') && process.env.RAZORPAY_KEY_SECRET && process.env.RAZORPAY_KEY_SECRET.length >= 20;
let razorpay = null;
if (hasValidFormat) {
    try { razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET }); console.log("✅ Razorpay SDK initialized"); } catch (error) { console.error("❌ Razorpay initialization failed:", error.message); }
} else { console.warn("⚠️ RAZORPAY NOT INITIALIZED"); }

exports.createOrder = async (req, res) => {
    try {
        const { bookingId, type, simulate = false } = req.body;

        const { data: booking, error: bookingError } = await supabase
            .from('bookings')
            .select('*')
            .eq('id', bookingId)
            .single();

        if (bookingError || !booking) {
            return res.status(404).json({ success: false, message: "Booking not found" });
        }

        if (req.user && booking.user_id !== req.user.userId && req.user.role === 'user') {
            return res.status(403).json({ success: false, message: "Unauthorized access to this booking" });
        }

        if (type === 'FINE') {
            if (booking.fine_paid) {
                return res.status(400).json({ success: false, message: "Fine is already paid" });
            }
        } else if (booking.payment_status === 'completed') {
            return res.status(400).json({ success: false, message: "Booking payment is already completed" });
        }

        let amount;
        if (type === 'FINE') {
            amount = Number(booking.fine_amount);
        } else {
            amount = Number(booking.amount);
        }

        if (!amount || isNaN(amount) || amount <= 0) {
            return res.status(400).json({ success: false, message: "Invalid booking amount" });
        }

        const options = { amount: Math.round(amount * 100), currency: "INR", receipt: `receipt_${bookingId}` };

        if (simulate || !razorpay) {
            const mockOrder = {
                id: `order_demo_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`,
                amount: options.amount,
                currency: options.currency,
                receipt: options.receipt
            };
            await supabase
                .from('bookings')
                .update({ razorpay_order_id: mockOrder.id })
                .eq('id', bookingId);

            return res.json({
                success: true,
                data: {
                    order_id: mockOrder.id,
                    amount: mockOrder.amount,
                    currency: mockOrder.currency,
                    key_id: "demo_mode",
                    isDemoMode: true
                }
            });
        }

        try {
            const order = await razorpay.orders.create(options);
            await supabase
                .from('bookings')
                .update({ razorpay_order_id: order.id })
                .eq('id', bookingId);

            res.json({
                success: true,
                data: {
                    order_id: order.id,
                    amount: order.amount,
                    currency: order.currency,
                    key_id: process.env.RAZORPAY_KEY_ID,
                    isDemoMode: false
                }
            });
        } catch (razorpayError) {
            const mockOrder = {
                id: `order_demo_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`,
                amount: options.amount,
                currency: options.currency,
                receipt: options.receipt
            };
            await supabase
                .from('bookings')
                .update({ razorpay_order_id: mockOrder.id })
                .eq('id', bookingId);

            return res.json({
                success: true,
                data: {
                    order_id: mockOrder.id,
                    amount: mockOrder.amount,
                    currency: mockOrder.currency,
                    key_id: "demo_mode_fallback",
                    isDemoMode: true,
                    fallbackReason: `Razorpay API Error: ${razorpayError.message}`
                }
            });
        }
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

exports.verifyPayment = async (req, res) => {
    try {
        const { razorpay_order_id, razorpay_payment_id, razorpay_signature, bookingId, type } = req.body;

        if (!bookingId) {
            return res.status(400).json({ success: false, message: 'Booking ID is required' });
        }

        const isDemoMode = razorpay_order_id?.startsWith('order_demo_') || !razorpay;

        let isSignatureValid = false;
        if (isDemoMode) {
            isSignatureValid = true;
        } else if (process.env.RAZORPAY_KEY_SECRET) {
            const sign = razorpay_order_id + "|" + razorpay_payment_id;
            const expectedSign = crypto
                .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
                .update(sign.toString())
                .digest("hex");
            isSignatureValid = razorpay_signature === expectedSign;
        } else {
            return res.status(500).json({ success: false, message: "Razorpay configuration error" });
        }

        if (!isSignatureValid) {
            return res.status(400).json({ success: false, message: 'Payment verification failed' });
        }

        // Fetch booking
        const { data: booking, error: bookingError } = await supabase
            .from('bookings')
            .select('*')
            .eq('id', bookingId)
            .single();

        if (bookingError || !booking) {
            return res.status(404).json({ success: false, message: 'Booking not found' });
        }

        // Idempotency guard for already completed payments
        if (type === 'FINE' && booking.fine_paid) {
            return res.status(200).json({ success: true, message: 'Fine already paid', isDemoMode });
        }
        if (type !== 'FINE' && booking.payment_status === 'completed' && booking.status === 'confirmed') {
            return res.status(200).json({ success: true, message: 'Payment already verified', isDemoMode });
        }

        // Fetch user to verify existence (equivalent of populate('userId'))
        if (!booking.user_id) {
            return res.status(400).json({ success: false, message: 'Booking user information missing' });
        }

        const { data: user, error: userError } = await supabase
            .from('users')
            .select('id')
            .eq('id', booking.user_id)
            .single();

        if (userError || !user) {
            return res.status(400).json({ success: false, message: 'Booking user information missing' });
        }

        const isFine = type === 'FINE';
        const amountPaid = Number(isFine ? booking.fine_amount : booking.amount) || 0;
        const paymentId = razorpay_payment_id || (isDemoMode ? `pay_sim_${Date.now()}` : '');
        const transactionId = `TXN-${Date.now()}-${paymentId.slice(-6)}`;
        // payments.payment_method only allows ('qr','card','upi','wallet') in schema
        const paymentMethod = isDemoMode ? 'wallet' : 'card';

        // Create payment record first so failed inserts don't leave booking/slot half-updated
        const { error: paymentError } = await supabase
            .from('payments')
            .insert({
                transaction_id: transactionId,
                booking_id: bookingId,
                user_id: booking.user_id,
                amount: amountPaid,
                payment_type: isFine ? 'fine' : 'booking',
                payment_method: paymentMethod,
                provider: isDemoMode ? 'demo' : 'razorpay',
                description: isDemoMode ? 'Demo payment simulation' : 'Razorpay payment',
                status: 'completed',
                provider_order_id: razorpay_order_id || booking.razorpay_order_id || null,
                provider_payment_id: paymentId
            })
            .select()
            .single();

        if (paymentError) {
            console.error('Payment insert error:', paymentError);
            return res.status(500).json({ success: false, message: 'Failed to create payment record' });
        }

        let bookingUpdate = {};

        if (isFine) {
            bookingUpdate.fine_paid = true;
            bookingUpdate.status = 'completed';
            bookingUpdate.exit_time = new Date().toISOString();
            bookingUpdate.is_parked = false;

            // Update slot to available
            if (booking.slot_id) {
                const { data: slot } = await supabase
                    .from('slots')
                    .select('*')
                    .eq('id', booking.slot_id)
                    .single();

                if (slot) {
                    await supabase
                        .from('slots')
                        .update({ status: 'available', current_booking_id: null })
                        .eq('id', slot.id);
                }
            }
        } else {
            bookingUpdate.payment_status = 'completed';
            bookingUpdate.status = 'confirmed';
            bookingUpdate.payment_method = paymentMethod;

            // Update slot to reserved
            if (booking.slot_id) {
                const { data: slot } = await supabase
                    .from('slots')
                    .select('*')
                    .eq('id', booking.slot_id)
                    .single();

                if (slot) {
                    await supabase
                        .from('slots')
                        .update({ status: 'reserved', current_booking_id: booking.id })
                        .eq('id', slot.id);
                }
            }
        }

        bookingUpdate.transaction_id = transactionId;
        bookingUpdate.razorpay_order_id = razorpay_order_id || booking.razorpay_order_id || null;
        bookingUpdate.razorpay_payment_id = paymentId;
        bookingUpdate.total_paid = Number(booking.total_paid || 0) + amountPaid;

        // Update booking
        const { error: updateError } = await supabase
            .from('bookings')
            .update(bookingUpdate)
            .eq('id', bookingId);

        if (updateError) {
            console.error('Booking update error:', updateError);
            return res.status(500).json({ success: false, message: 'Failed to update booking' });
        }

        return res.status(200).json({
            success: true,
            message: "Payment verified successfully",
            isDemoMode,
            data: {
                bookingId,
                slotId: booking.slot_id,
                status: bookingUpdate.status,
                paymentStatus: bookingUpdate.payment_status || booking.payment_status,
                transactionId,
            },
        });
    } catch (error) {
        console.error('Verify payment error:', error);
        return res.status(500).json({ success: false, message: 'Server error during verification' });
    }
};
