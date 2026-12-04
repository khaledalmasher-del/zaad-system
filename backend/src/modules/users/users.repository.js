const { withTransaction: runWithTx } = require('../../shared/db-tx');
const { escapeLikePattern } = require('../../shared/validators');

function createUsersRepository(pool) {
    const withTransaction = (work) => runWithTx(pool, work);

    return {
        getById: async (userId) => {
            const result = await pool.query(
                `SELECT
                    u.id,
                    u.full_name AS "fullName",
                    u.email,
                    u.phone,
                    u.status,
                    u.email_verified_at AS "emailVerifiedAt",
                    u.phone_verified_at AS "phoneVerifiedAt",
                    u.created_at AS "createdAt",
                    u.updated_at AS "updatedAt",
                    c.id AS "customerId",
                    r.id AS "restaurantId",
                    cap.id AS "captainId",
                    COALESCE(
                        ARRAY_AGG(rl.name ORDER BY rl.name) FILTER (WHERE rl.name IS NOT NULL),
                        '{}'::TEXT[]
                    ) AS roles
                 FROM users u
                 LEFT JOIN user_roles ur ON ur.user_id = u.id
                 LEFT JOIN roles rl ON rl.id = ur.role_id
                 LEFT JOIN customers c ON c.user_id = u.id
                 LEFT JOIN LATERAL (
                     SELECT id, name, status FROM restaurants
                     WHERE owner_user_id = u.id
                     ORDER BY id ASC LIMIT 1
                 ) r ON TRUE
                 LEFT JOIN captains cap ON cap.user_id = u.id
                 WHERE u.id = $1
                 GROUP BY u.id, c.id, r.id, r.name, r.status, cap.id`,
                [userId]
            );
            return result.rows[0] || null;
        },

        updateFullName: async (userId, fullName) => {
            const result = await pool.query(
                `UPDATE users
                 SET full_name = $2, updated_at = NOW()
                 WHERE id = $1
                 RETURNING id, full_name AS "fullName", email, phone, status, updated_at AS "updatedAt"`,
                [userId, fullName]
            );
            return result.rows[0] || null;
        },

        listUsers: async ({ role = null, status = null, search = null, limit = 50, offset = 0 } = {}) => {
            const safeSearch = search ? escapeLikePattern(search) : null;
            const result = await pool.query(
                `SELECT
                    u.id,
                    u.full_name AS "fullName",
                    u.email,
                    u.phone,
                    u.status,
                    u.phone_verified_at AS "phoneVerifiedAt",
                    u.created_at AS "createdAt",
                    COALESCE(
                        ARRAY_AGG(DISTINCT rl.name) FILTER (WHERE rl.name IS NOT NULL),
                        '{}'::TEXT[]
                    ) AS roles,
                    c.id AS "customerId",
                    (SELECT COUNT(*)::INTEGER FROM orders o WHERE o.customer_id = c.id) AS "ordersCount",
                    (SELECT COALESCE(SUM(o.total_price), 0)::NUMERIC(14, 3)
                     FROM orders o WHERE o.customer_id = c.id AND o.status = 'delivered') AS "totalSpent"
                 FROM users u
                 LEFT JOIN user_roles ur ON ur.user_id = u.id
                 LEFT JOIN roles rl ON rl.id = ur.role_id
                 LEFT JOIN customers c ON c.user_id = u.id
                 WHERE ($1::TEXT IS NULL OR EXISTS (
                     SELECT 1 FROM user_roles ur2
                     JOIN roles rl2 ON rl2.id = ur2.role_id
                     WHERE ur2.user_id = u.id AND rl2.name = $1
                 ))
                   AND ($2::TEXT IS NULL OR u.status = $2)
                   AND ($3::TEXT IS NULL
                     OR u.full_name ILIKE '%' || $3 || '%' ESCAPE '\\'
                     OR u.phone ILIKE '%' || $3 || '%' ESCAPE '\\'
                     OR u.email ILIKE '%' || $3 || '%' ESCAPE '\\')
                 GROUP BY u.id, c.id
                 ORDER BY u.created_at DESC, u.id DESC
                 LIMIT $4 OFFSET $5`,
                [role, status, safeSearch, limit, offset]
            );
            return result.rows;
        },

        getUserActivity: async (userId) => {
            const [ordersRes, complaintsRes, sessionsRes] = await Promise.all([
                pool.query(
                    `SELECT o.id, o.status, o.total_price AS "totalPrice", o.created_at AS "createdAt",
                            r.name AS "restaurantName"
                     FROM orders o
                     JOIN customers c ON c.id = o.customer_id
                     LEFT JOIN restaurants r ON r.id = o.restaurant_id
                     WHERE c.user_id = $1
                     ORDER BY o.created_at DESC, o.id DESC
                     LIMIT 20`,
                    [userId]
                ),
                pool.query(
                    `SELECT cp.id, cp.order_id AS "orderId", cp.category, cp.status,
                            cp.created_at AS "createdAt"
                     FROM complaints cp
                     JOIN customers c ON c.id = cp.customer_id
                     WHERE c.user_id = $1
                     ORDER BY cp.created_at DESC, cp.id DESC
                     LIMIT 20`,
                    [userId]
                ),
                pool.query(
                    `SELECT id, family_id AS "familyId",
                            revoked_at AS "revokedAt", expires_at AS "expiresAt",
                            created_at AS "createdAt"
                     FROM auth_refresh_tokens
                     WHERE user_id = $1
                     ORDER BY created_at DESC, id DESC
                     LIMIT 10`,
                    [userId]
                ),
            ]);

            return {
                recentOrders: ordersRes.rows,
                recentComplaints: complaintsRes.rows,
                recentSessions: sessionsRes.rows,
            };
        },

        updateUserStatus: (userId, status) => withTransaction(async (client) => {
            const result = await client.query(
                `UPDATE users
                 SET status = $2, updated_at = NOW()
                 WHERE id = $1
                 RETURNING id, full_name AS "fullName", email, phone, status, updated_at AS "updatedAt"`,
                [userId, status]
            );
            const user = result.rows[0];
            if (!user) return null;

            if (status !== 'active') {
                await client.query(
                    `UPDATE auth_refresh_tokens
                     SET revoked_at = NOW()
                     WHERE user_id = $1 AND revoked_at IS NULL`,
                    [userId]
                );
            }
            return user;
        }),
    };
}

module.exports = { createUsersRepository };
