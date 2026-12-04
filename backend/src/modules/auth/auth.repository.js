function createAuthRepository(pool) {
    async function withTransaction(work) {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            const result = await work(client);
            await client.query('COMMIT');
            return result;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    const identitySelect = `
        SELECT
            u.id,
            u.phone,
            u.email,
            u.full_name AS "fullName",
            u.status,
            u.phone_verified_at AS "phoneVerifiedAt",
            u.email_verified_at AS "emailVerifiedAt",
            COALESCE((
                SELECT ARRAY_AGG(r.name ORDER BY r.name)
                FROM user_roles ur JOIN roles r ON r.id = ur.role_id
                WHERE ur.user_id = u.id
            ), ARRAY[]::TEXT[]) AS roles,
            (SELECT id FROM customers WHERE user_id = u.id) AS "customerId",
            (SELECT id FROM captains WHERE user_id = u.id) AS "captainId",
            (SELECT verification_status FROM captains WHERE user_id = u.id) AS "captainStatus",
            (SELECT id FROM restaurants WHERE owner_user_id = u.id ORDER BY id LIMIT 1) AS "restaurantId",
            (SELECT status FROM restaurants WHERE owner_user_id = u.id ORDER BY id LIMIT 1) AS "restaurantStatus"
        FROM users u`;

    return {
        createUser: (values) => withTransaction(async (client) => {
            const result = await client.query(
                `INSERT INTO users (phone, email, password_hash, full_name)
                 VALUES ($1, $2, $3, $4)
                 RETURNING id`,
                [values.phone, values.email, values.passwordHash, values.fullName]
            );
            const userId = result.rows[0].id;
            const roleResult = await client.query('SELECT id FROM roles WHERE name = $1', [values.role]);
            if (!roleResult.rows[0]) {
                throw new Error(`Required role is missing from database: ${values.role}`);
            }
            await client.query(
                'INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)',
                [userId, roleResult.rows[0].id]
            );

            if (values.role === 'customer') {
                await client.query('INSERT INTO customers (user_id) VALUES ($1)', [userId]);
            } else if (values.role === 'captain') {
                await client.query(
                    `INSERT INTO captains (user_id, availability_status, verification_status)
                     VALUES ($1, 'offline', 'pending')`,
                    [userId]
                );
            } else if (values.role === 'restaurant') {
                await client.query(
                    `INSERT INTO restaurants (owner_user_id, name, slug, status)
                     VALUES ($1, $2, $3, 'pending')`,
                    [userId, values.restaurantName, values.restaurantSlug]
                );
            }
            const identity = await client.query(`${identitySelect} WHERE u.id = $1`, [userId]);
            return identity.rows[0];
        }),
        findUserByLogin: async (login) => {
            const result = await pool.query(
                `SELECT id, password_hash AS "passwordHash", status
                 FROM users
                 WHERE phone = $1 OR LOWER(email) = LOWER($1)
                 LIMIT 1`,
                [login]
            );
            return result.rows[0] || null;
        },
        getIdentity: async (userId) => {
            const result = await pool.query(`${identitySelect} WHERE u.id = $1`, [userId]);
            return result.rows[0] || null;
        },
        isSessionActive: async (sessionId, userId) => {
            const result = await pool.query(
                `SELECT 1 FROM auth_refresh_tokens
                 WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL AND expires_at > NOW()`,
                [sessionId, userId]
            );
            return result.rowCount > 0;
        },
        createRefreshSession: async ({ id, familyId, userId, tokenHash, expiresAt }) => {
            await pool.query(
                `INSERT INTO auth_refresh_tokens (id, family_id, user_id, token_hash, expires_at)
                 VALUES ($1, $2, $3, $4, $5)`,
                [id, familyId, userId, tokenHash, expiresAt]
            );
        },
        rotateRefreshSession: ({ oldTokenHash, id, tokenHash, expiresAt }) => withTransaction(async (client) => {
            const result = await client.query(
                `SELECT id, family_id AS "familyId", user_id AS "userId", expires_at AS "expiresAt", revoked_at AS "revokedAt"
                 FROM auth_refresh_tokens
                 WHERE token_hash = $1
                 FOR UPDATE`,
                [oldTokenHash]
            );
            const session = result.rows[0];
            if (!session) {
                return null;
            }
            if (session.revokedAt || new Date(session.expiresAt) <= new Date()) {
                if (session.revokedAt) {
                    await client.query(
                        `UPDATE auth_refresh_tokens SET revoked_at = COALESCE(revoked_at, NOW())
                         WHERE family_id = $1`,
                        [session.familyId]
                    );
                }
                return null;
            }

            await client.query(
                `INSERT INTO auth_refresh_tokens (id, family_id, user_id, token_hash, expires_at)
                 VALUES ($1, $2, $3, $4, $5)`,
                [id, session.familyId, session.userId, tokenHash, expiresAt]
            );
            await client.query(
                `UPDATE auth_refresh_tokens SET revoked_at = NOW(), replaced_by = $2 WHERE id = $1`,
                [session.id, id]
            );
            return { userId: session.userId, sessionId: id };
        }),
        revokeSession: async (sessionId) => {
            await pool.query(
                `UPDATE auth_refresh_tokens SET revoked_at = COALESCE(revoked_at, NOW())
                 WHERE id = $1`,
                [sessionId]
            );
        },
        consumeRateLimit: async ({ scope, subjectHash, windowStartedAt, limit }) => {
            await pool.query(
                `DELETE FROM auth_rate_limits
                 WHERE window_started_at < NOW() - INTERVAL '1 day'`
            );
            const result = await pool.query(
                `INSERT INTO auth_rate_limits (scope, subject_hash, window_started_at, request_count)
                 VALUES ($1, $2, $3, 1)
                 ON CONFLICT (scope, subject_hash, window_started_at)
                 DO UPDATE SET request_count = auth_rate_limits.request_count + 1
                 WHERE auth_rate_limits.request_count < $4
                 RETURNING id`,
                [scope, subjectHash, windowStartedAt, limit]
            );
            return result.rowCount > 0;
        },
        findUserByContact: async (channel, destination) => {
            const query = channel === 'phone'
                ? 'SELECT id FROM users WHERE phone = $1 LIMIT 1'
                : 'SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1';
            const result = await pool.query(query, [destination]);
            return result.rows[0] || null;
        },
        createVerificationCode: (values) => withTransaction(async (client) => {
            await client.query(
                `UPDATE verification_codes SET consumed_at = NOW()
                 WHERE user_id = $1 AND channel = $2 AND purpose = $3 AND consumed_at IS NULL`,
                [values.userId, values.channel, values.purpose]
            );
            await client.query(
                `INSERT INTO verification_codes
                    (user_id, channel, purpose, destination, code_hash, expires_at)
                 VALUES ($1, $2, $3, $4, $5, $6)`,
                [values.userId, values.channel, values.purpose, values.destination, values.codeHash, values.expiresAt]
            );
        }),
        verifyCode: (values) => withTransaction(async (client) => {
            const result = await client.query(
                `SELECT id, code_hash AS "codeHash", attempts
                 FROM verification_codes
                 WHERE user_id = $1 AND channel = $2 AND purpose = $3 AND destination = $4
                   AND consumed_at IS NULL AND expires_at > NOW()
                 ORDER BY created_at DESC
                 LIMIT 1
                 FOR UPDATE`,
                [values.userId, values.channel, values.purpose, values.destination]
            );
            const challenge = result.rows[0];
            if (!challenge || challenge.attempts >= 5) {
                return false;
            }
            const matches = challenge.codeHash.length === values.codeHash.length
                && require('crypto').timingSafeEqual(challenge.codeHash, values.codeHash);
            if (!matches) {
                await client.query(
                    'UPDATE verification_codes SET attempts = attempts + 1 WHERE id = $1',
                    [challenge.id]
                );
                return false;
            }
            await client.query(
                'UPDATE verification_codes SET consumed_at = NOW() WHERE id = $1',
                [challenge.id]
            );
            return true;
        }),
        markContactVerified: async (userId, channel) => {
            const column = channel === 'phone' ? 'phone_verified_at' : 'email_verified_at';
            await pool.query(`UPDATE users SET ${column} = NOW(), updated_at = NOW() WHERE id = $1`, [userId]);
        },
        updatePassword: (userId, passwordHash) => withTransaction(async (client) => {
            await client.query(
                'UPDATE users SET password_hash = $2, updated_at = NOW() WHERE id = $1',
                [userId, passwordHash]
            );
            await client.query(
                `UPDATE auth_refresh_tokens SET revoked_at = COALESCE(revoked_at, NOW())
                 WHERE user_id = $1`,
                [userId]
            );
        }),
    };
}

module.exports = { createAuthRepository };
