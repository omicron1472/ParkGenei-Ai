/**
 * supabase_seed.js
 *
 * Creates starter data in Supabase:
 *   - 1 admin user + 1 staff user
 *   - 3 parking lots (Pune) with two-wheeler and four-wheeler slots
 *   - EV charger slots in the first lot
 *
 * Safe to run more than once: it updates existing rows instead of
 * creating duplicates.
 *
 * Run from the backend folder:
 *   node src/utils/supabase_seed.js
 */

require('dotenv').config();
const bcrypt = require('bcryptjs');

// Works whether src/config/supabase.js exports the client directly
// or as { supabase }.
const supabaseModule = require('../config/supabase');
const supabase = supabaseModule.supabase || supabaseModule;

// ─── Starter accounts ─────────────────────────────────────────────────────────
const ADMIN = {
    name: 'Admin User',
    email: 'admin@parking.com',
    phone: '9000000001',
    password: 'Admin@1234',
    role: 'admin',
};

const STAFF = {
    name: 'Staff User',
    email: 'staff@parking.com',
    phone: '9000000002',
    password: 'Staff@1234',
    role: 'staff',
};

// ─── Starter parking lots ─────────────────────────────────────────────────────
const LOTS = [
    {
        key: 'seed-lot-1',
        name: 'City Mall Parking',
        address: 'MG Road',
        city: 'Pune',
        lat: 18.5204,
        lng: 73.8567,
        twoWheeler: 10,
        fourWheeler: 20,
        hourlyRate: 40,
        priceTwo: 15,
        priceFour: 40,
        evChargers: 4, // first 4 four-wheeler slots become EV chargers
    },
    {
        key: 'seed-lot-2',
        name: 'Railway Station Parking',
        address: 'Station Road',
        city: 'Pune',
        lat: 18.5286,
        lng: 73.8744,
        twoWheeler: 15,
        fourWheeler: 15,
        hourlyRate: 30,
        priceTwo: 10,
        priceFour: 30,
        evChargers: 0,
    },
    {
        key: 'seed-lot-3',
        name: 'Tech Park Parking',
        address: 'Hinjewadi Phase 1',
        city: 'Pune',
        lat: 18.5912,
        lng: 73.7389,
        twoWheeler: 20,
        fourWheeler: 30,
        hourlyRate: 50,
        priceTwo: 20,
        priceFour: 50,
        evChargers: 0,
    },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

const pad = (n) => String(n).padStart(2, '0');

async function seedUsers() {
    const rows = [];
    for (const u of [ADMIN, STAFF]) {
        rows.push({
            name: u.name,
            email: u.email,
            phone: u.phone,
            password_hash: await bcrypt.hash(u.password, 10),
            role: u.role,
            verified: true,
        });
    }

    const { data, error } = await supabase
        .from('users')
        .upsert(rows, { onConflict: 'email' })
        .select('id, email, role');
    if (error) throw error;

    console.log('✅ Users ready:', data.map((u) => `${u.email} (${u.role})`).join(', '));
    return data.find((u) => u.email === ADMIN.email);
}

async function seedLots(adminId) {
    for (const lot of LOTS) {
        const hasEv = lot.evChargers > 0;

        const { data: savedLot, error: lotErr } = await supabase
            .from('parking_lots')
            .upsert(
                {
                    legacy_id: lot.key, // used only so re-running does not create duplicates
                    name: lot.name,
                    address: lot.address,
                    city: lot.city,
                    // geography point: longitude first, then latitude
                    location: `SRID=4326;POINT(${lot.lng} ${lot.lat})`,
                    total_slots: lot.twoWheeler + lot.fourWheeler,
                    slots_two_wheeler: lot.twoWheeler,
                    slots_four_wheeler: lot.fourWheeler,
                    hourly_rate: lot.hourlyRate,
                    price_per_hour_two: lot.priceTwo,
                    price_per_hour_four: lot.priceFour,
                    ev_charging_available: hasEv,
                    ev_total_chargers: lot.evChargers,
                    created_by: adminId,
                    is_active: true,
                },
                { onConflict: 'legacy_id' }
            )
            .select('id, name')
            .single();
        if (lotErr) throw lotErr;

        // Build the slots for this lot
        const slots = [];
        for (let i = 1; i <= lot.twoWheeler; i++) {
            slots.push({
                lot_id: savedLot.id,
                slot_number: `T-${pad(i)}`,
                vehicle_type: 'twoWheeler',
                status: 'available',
                is_ev_charger: false,
                connector_type: null,
                charger_power_kw: null,
            });
        }
        for (let i = 1; i <= lot.fourWheeler; i++) {
            const isEv = i <= lot.evChargers;
            slots.push({
                lot_id: savedLot.id,
                slot_number: `C-${pad(i)}`,
                vehicle_type: 'fourWheeler',
                status: 'available',
                is_ev_charger: isEv,
                connector_type: isEv ? 'CCS2' : null,
                charger_power_kw: isEv ? 22 : null,
            });
        }

        const { error: slotErr } = await supabase
            .from('slots')
            .upsert(slots, { onConflict: 'lot_id,slot_number' });
        if (slotErr) throw slotErr;

        console.log(`✅ Lot ready: ${savedLot.name} (${slots.length} slots)`);
    }
}

async function main() {
    console.log('🌱 Seeding Supabase...\n');
    const admin = await seedUsers();
    await seedLots(admin.id);

    console.log('\n🎉 Done! You can now log in with:');
    console.log(`   Admin: ${ADMIN.email} / ${ADMIN.password}`);
    console.log(`   Staff: ${STAFF.email} / ${STAFF.password}`);
    process.exit(0);
}

main().catch((err) => {
    console.error('\n❌ Seed failed:', err.message || err);
    process.exit(1);
});