const supabase = require('../config/supabase');
const { fromDb } = require('../utils/dbHelpers');

exports.submitFeedback = async (req, res) => {
    try {
        const { subject, message, rating } = req.body;
        const userId = req.user.userId;

        // Look up user
        const { data: user, error: userError } = await supabase
            .from('users')
            .select('id, name, email')
            .eq('id', userId)
            .single();

        if (userError || !user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        // Create feedback
        const { data: feedback, error } = await supabase
            .from('feedback')
            .insert({
                user_id: userId,
                name: user.name,
                email: user.email,
                subject,
                message,
                rating
            })
            .select()
            .single();

        if (error) {
            return res.status(500).json({ success: false, message: 'Failed to submit feedback', error: error.message });
        }

        const formatted = fromDb(feedback);

        res.status(201).json({ success: true, message: 'Feedback submitted successfully', data: formatted });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Server error', error: error.message });
    }
};

exports.getAllFeedback = async (req, res) => {
    try {
        const { data: feedbacks, error } = await supabase
            .from('feedback')
            .select('*, users!user_id(id, name, email)')
            .order('created_at', { ascending: false });

        if (error) {
            return res.status(500).json({ success: false, message: 'Failed to fetch feedback', error: error.message });
        }

        const formatted = (feedbacks || []).map(fb => {
            const result = fromDb(fb);
            // Transform the joined user data to match the populate format
            if (fb.users) {
                result.userId = fromDb(fb.users);
            }
            delete result.users;
            return result;
        });

        res.status(200).json({ success: true, count: formatted.length, data: formatted });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Server error', error: error.message });
    }
};

exports.updateFeedbackStatus = async (req, res) => {
    try {
        const { status } = req.body;

        const { data: feedback, error } = await supabase
            .from('feedback')
            .update({ status })
            .eq('id', req.params.id)
            .select()
            .single();

        if (error || !feedback) {
            return res.status(404).json({ success: false, message: 'Feedback not found' });
        }

        const formatted = fromDb(feedback);

        res.status(200).json({ success: true, message: 'Feedback status updated', feedback: formatted });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Server error', error: error.message });
    }
};
