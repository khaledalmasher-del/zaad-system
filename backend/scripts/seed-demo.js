'use strict';

const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const pool = require('../db');
const { hashPassword } = require('../src/modules/auth/password');

const DEMO_PHONES = ['+962791111111', '+962792222222', '+962793333333'];
const DEMO_SLUG = 'um-omar-karak-kitchen-demo';
const DEMO_COUPON = 'ZAAD10';

async function cleanDemoData(client) {
    const users = await client.query(
        'SELECT id FROM users WHERE phone = ANY($1::text[])',
        [DEMO_PHONES],
    );
    const userIds = users.rows.map((r) => r.id);

    const restRes = await client.query(
        'SELECT id FROM restaurants WHERE slug = $1',
        [DEMO_SLUG],
    );
    const restIds = restRes.rows.map((r) => r.id);

    // Delete orders linked to demo restaurant or demo users first
    if (restIds.length > 0 || userIds.length > 0) {
        await client.query(
            `DELETE FROM payments WHERE order_id IN (
               SELECT id FROM orders WHERE restaurant_id = ANY($1::bigint[])
                  OR customer_id IN (SELECT id FROM customers WHERE user_id = ANY($2::bigint[]))
             )`,
            [restIds, userIds],
        );
        await client.query(
            `DELETE FROM commissions WHERE order_id IN (
               SELECT id FROM orders WHERE restaurant_id = ANY($1::bigint[])
                  OR customer_id IN (SELECT id FROM customers WHERE user_id = ANY($2::bigint[]))
             )`,
            [restIds, userIds],
        );
        await client.query(
            `DELETE FROM orders WHERE restaurant_id = ANY($1::bigint[])
                OR customer_id IN (SELECT id FROM customers WHERE user_id = ANY($2::bigint[]))`,
            [restIds, userIds],
        );
    }

    await client.query('DELETE FROM coupons WHERE code = $1', [DEMO_COUPON]);
    await client.query('DELETE FROM restaurants WHERE slug = $1', [DEMO_SLUG]);
    await client.query("DELETE FROM stores WHERE name = 'مطبخ أم عمر الكركية (تجريبي)'");
    if (userIds.length > 0) {
        await client.query('DELETE FROM users WHERE id = ANY($1::bigint[])', [userIds]);
    }
}

async function seedDemoData() {
    const isClean = process.argv.includes('--clean');
    const client = await pool.connect();

    try {
        await client.query('BEGIN');
        await cleanDemoData(client);

        if (isClean) {
            await client.query('COMMIT');
            console.log('Demo data cleaned successfully.');
            return;
        }

        const passwordHash = await hashPassword('ZaadDemo@2026');

        const rolesRes = await client.query('SELECT id, name FROM roles');
        const roleId = new Map(rolesRes.rows.map((r) => [r.name, r.id]));

        // 1. Demo Customer
        const custUser = (await client.query(
            `INSERT INTO users (phone, password_hash, full_name, phone_verified_at, status)
             VALUES ($1, $2, $3, NOW(), 'active') RETURNING id`,
            ['+962791111111', passwordHash, 'سارة العميل (تجريبي)'],
        )).rows[0];
        await client.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)', [
            custUser.id,
            roleId.get('customer'),
        ]);
        const customer = (await client.query(
            'INSERT INTO customers (user_id) VALUES ($1) RETURNING id',
            [custUser.id],
        )).rows[0];
        const addr = (await client.query(
            `INSERT INTO customer_addresses
                (customer_id, label, recipient_name, recipient_phone, address_line, city, latitude, longitude, delivery_instructions, is_default)
             VALUES ($1, 'المنزل', 'سارة العميل', '+962791111111', 'شارع وصفي التل، عمارة 14', 'عمّان - خلدا', 31.995000, 35.845000, 'الطابق الثاني', TRUE)
             RETURNING id`,
            [customer.id],
        )).rows[0];
        await client.query('UPDATE customers SET default_address_id = $1 WHERE id = $2', [
            addr.id,
            customer.id,
        ]);

        // 2. Demo Restaurant Partner
        const restUser = (await client.query(
            `INSERT INTO users (phone, password_hash, full_name, phone_verified_at, status)
             VALUES ($1, $2, $3, NOW(), 'active') RETURNING id`,
            ['+962792222222', passwordHash, 'أم عمر الكركية (تجريبي)'],
        )).rows[0];
        await client.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)', [
            restUser.id,
            roleId.get('restaurant'),
        ]);
        const store = (await client.query(
            `INSERT INTO stores (name, category, is_open)
             VALUES ('مطبخ أم عمر الكركية (تجريبي)', 'home_kitchen', TRUE) RETURNING id`,
        )).rows[0];
        const restaurant = (await client.query(
            `INSERT INTO restaurants (owner_user_id, name, slug, description, phone, status, restaurant_type)
             VALUES ($1, 'مطبخ أم عمر الكركية', $2, 'أكلات أردنية بيتية طازجة يومياً بالدينار الأردني', '+962792222222', 'active', 'home_kitchen')
             RETURNING id`,
            [restUser.id, DEMO_SLUG],
        )).rows[0];
        const branch = (await client.query(
            `INSERT INTO restaurant_branches
                (restaurant_id, name, phone, address_line, city, latitude, longitude, is_open, is_active, legacy_store_id, preparation_time_minutes, delivery_radius_km)
             VALUES ($1, 'فرع خلدا الرئيسي', '+962792222222', 'خلدا قرب إشارة البنك العربي', 'عمّان', 31.992000, 35.842000, TRUE, TRUE, $2, 25, 25.0)
             RETURNING id`,
            [restaurant.id, store.id],
        )).rows[0];

        for (let day = 0; day < 7; day += 1) {
            await client.query(
                `INSERT INTO restaurant_branch_hours (branch_id, weekday, is_closed, opens_at, closes_at)
                 VALUES ($1, $2, FALSE, '00:00', '23:59')`,
                [branch.id, day],
            );
        }
        await client.query(
            `INSERT INTO delivery_zones (branch_id, name, center_latitude, center_longitude, radius_meters, delivery_fee, minimum_order_amount, is_active)
             VALUES ($1, 'عمّان الغربية', 31.992000, 35.842000, 25000, 1.500, 3.000, TRUE)`,
            [branch.id],
        );

        const catMain = (await client.query(
            `INSERT INTO product_categories (restaurant_id, name, sort_order, is_active)
             VALUES ($1, 'الأطباق الرئيسية', 1, TRUE) RETURNING id`,
            [restaurant.id],
        )).rows[0];
        const catDessert = (await client.query(
            `INSERT INTO product_categories (restaurant_id, name, sort_order, is_active)
             VALUES ($1, 'المقبلات والحلويات', 2, TRUE) RETURNING id`,
            [restaurant.id],
        )).rows[0];

        const products = [
            [catMain.id, 'منسف لحم بلدي (وجبة كاملة)', 'لحم بلدي بالجميد الكركي مع الأرز واللوز', 'DEMO-MANSAF', '12.500'],
            [catMain.id, 'مقلوبة دجاج منزلية', 'مقلوبة باذنجان وزهرة مع سلطة خضراء ولبن', 'DEMO-MAQLUBA', '6.750'],
            [catDessert.id, 'صحن كبة مقلية (6 حبات)', 'كبة برغل مقرمشة محشوة لحم وصنوبر', 'DEMO-KIBBEH', '3.250'],
            [catDessert.id, 'كنافة ناعمة منزلية', 'كنافة بالجبنة النابلسية والقطر الساخن', 'DEMO-KUNAFA', '4.500'],
        ];
        for (const [catId, name, desc, sku, price] of products) {
            await client.query(
                `INSERT INTO products (restaurant_id, category_id, name, description, sku, price, currency_code, is_available, inventory_quantity)
                 VALUES ($1, $2, $3, $4, $5, $6, 'JOD', TRUE, 50)`,
                [restaurant.id, catId, name, desc, sku, price],
            );
        }

        // 3. Demo Captain
        const capUser = (await client.query(
            `INSERT INTO users (phone, password_hash, full_name, phone_verified_at, status)
             VALUES ($1, $2, $3, NOW(), 'active') RETURNING id`,
            ['+962793333333', passwordHash, 'رامي الخلايلة (تجريبي)'],
        )).rows[0];
        await client.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)', [
            capUser.id,
            roleId.get('captain'),
        ]);
        const captain = (await client.query(
            `INSERT INTO captains (user_id, availability_status, verification_status)
             VALUES ($1, 'available', 'verified') RETURNING id`,
            [capUser.id],
        )).rows[0];
        await client.query(
            `INSERT INTO captain_vehicles (captain_id, vehicle_type, make, model, manufacture_year, color, plate_number, is_primary)
             VALUES ($1, 'car', 'Kia', 'Cerato', 2022, 'أبيض', '22-48190', TRUE)`,
            [captain.id],
        );

        // 4. Demo Coupon
        await client.query(
            `INSERT INTO coupons (code, discount_type, discount_value, minimum_order_amount, is_active, starts_at, ends_at)
             VALUES ($1, 'percentage', 10.000, 5.000, TRUE, NOW() - INTERVAL '1 day', NOW() + INTERVAL '30 days')`,
            [DEMO_COUPON],
        );

        await client.query('COMMIT');
        console.log('Jordanian JOD demo data seeded successfully!');
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
        await pool.end();
    }
}

seedDemoData().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
});
