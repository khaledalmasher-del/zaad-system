const { getConfig } = require('../src/config/env');
const pool = require('../db');
const { hashPassword } = require('../src/modules/auth/password');

async function bootstrapAdmin() {
    const phone = process.env.BOOTSTRAP_ADMIN_PHONE;
    const fullName = process.env.BOOTSTRAP_ADMIN_NAME;
    const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
    if (!phone || !/^\+[1-9]\d{7,14}$/.test(phone)) {
        throw new Error('Set BOOTSTRAP_ADMIN_PHONE in international format.');
    }
    if (!fullName || fullName.trim().length < 2) {
        throw new Error('Set BOOTSTRAP_ADMIN_NAME.');
    }
    if (!password || password.length < 16) {
        throw new Error('Set BOOTSTRAP_ADMIN_PASSWORD to at least 16 characters.');
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const inserted = await client.query(
            `INSERT INTO users (phone, password_hash, full_name, phone_verified_at, status)
             VALUES ($1, $2, $3, NOW(), 'active')
             ON CONFLICT DO NOTHING
             RETURNING id`,
            [phone, await hashPassword(password), fullName.trim()]
        );
        if (!inserted.rows[0]) {
            throw new Error('An account already uses this phone number; bootstrap was not applied.');
        }
        const role = await client.query("SELECT id FROM roles WHERE name = 'admin'");
        if (!role.rows[0]) {
            throw new Error('The admin role is missing; apply the auth migration first.');
        }
        await client.query(
            'INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)',
            [inserted.rows[0].id, role.rows[0].id]
        );
        await client.query('COMMIT');
        console.log('Initial admin account created.');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
        await pool.end();
    }
}

try {
    getConfig();
    bootstrapAdmin().catch((error) => {
        console.error('Admin bootstrap failed:', error.message);
        process.exitCode = 1;
    });
} catch (error) {
    console.error('Admin bootstrap failed:', error.message);
    process.exitCode = 1;
}
