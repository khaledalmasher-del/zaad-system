function createCaptainsRepository(pool) {
    return {
        getCaptainProfile: async (captainId) => {
            const captainRes = await pool.query(
                `SELECT
                    c.id,
                    c.user_id AS "userId",
                    u.full_name AS "fullName",
                    u.phone,
                    u.email,
                    u.status AS "userStatus",
                    c.availability_status AS "availabilityStatus",
                    c.verification_status AS "verificationStatus",
                    c.created_at AS "createdAt",
                    c.updated_at AS "updatedAt"
                 FROM captains c
                 JOIN users u ON u.id = c.user_id
                 WHERE c.id = $1`,
                [captainId]
            );
            const captain = captainRes.rows[0];
            if (!captain) return null;

            const vehiclesRes = await pool.query(
                `SELECT
                    id,
                    vehicle_type AS "vehicleType",
                    plate_number AS "plateNumber",
                    model,
                    color,
                    is_primary AS "isPrimary",
                    created_at AS "createdAt"
                 FROM captain_vehicles
                 WHERE captain_id = $1
                 ORDER BY is_primary DESC, id ASC`,
                [captainId]
            );
            return { ...captain, vehicles: vehiclesRes.rows };
        },

        updateOwnAvailability: async (captainId, availabilityStatus) => {
            const existingRes = await pool.query(
                `SELECT id, availability_status AS "availabilityStatus", verification_status AS "verificationStatus"
                 FROM captains
                 WHERE id = $1`,
                [captainId]
            );
            const existing = existingRes.rows[0];
            if (!existing) return null;
            if (existing.verificationStatus !== 'verified') {
                return { unverified: true };
            }
            if (existing.availabilityStatus === 'suspended') {
                return { suspended: true };
            }
            if (existing.availabilityStatus === 'busy' && availabilityStatus === 'offline') {
                return { busyWithOrder: true };
            }

            const result = await pool.query(
                `UPDATE captains
                 SET availability_status = $2, updated_at = NOW()
                 WHERE id = $1
                 RETURNING id, availability_status AS "availabilityStatus", verification_status AS "verificationStatus", updated_at AS "updatedAt"`,
                [captainId, availabilityStatus]
            );
            return result.rows[0];
        },

        listDeliveriesForCaptain: async (captainId, { status = null, limit = 50, offset = 0 } = {}) => {
            const result = await pool.query(
                `SELECT
                    o.id,
                    o.status,
                    o.customer_name AS "customerName",
                    o.items_summary AS "itemsSummary",
                    o.delivery_fee AS "deliveryFee",
                    o.total_price AS "totalPrice",
                    o.currency_code AS "currencyCode",
                    o.delivery_address_snapshot AS "deliveryAddress",
                    o.delivered_at AS "deliveredAt",
                    o.created_at AS "createdAt",
                    r.name AS "restaurantName",
                    b.name AS "branchName",
                    COALESCE(p.payment_method, 'cash') AS "paymentMethod"
                 FROM orders o
                 LEFT JOIN restaurants r ON r.id = o.restaurant_id
                 LEFT JOIN restaurant_branches b ON b.id = o.branch_id
                 LEFT JOIN LATERAL (
                     SELECT payment_method FROM payments WHERE order_id = o.id ORDER BY id DESC LIMIT 1
                 ) p ON TRUE
                 WHERE o.captain_id = $1
                   AND ($2::TEXT IS NULL OR o.status = $2)
                 ORDER BY o.created_at DESC, o.id DESC
                 LIMIT $3 OFFSET $4`,
                [captainId, status, limit, offset]
            );
            return result.rows;
        },

        getEarningsSummary: async (captainId, { fromDate = null, toDate = null } = {}) => {
            const summaryRes = await pool.query(
                `SELECT
                    COUNT(*) FILTER (WHERE o.status = 'delivered')::INTEGER AS "deliveredCount",
                    COALESCE(SUM(cm.gross_amount), 0)::NUMERIC(14, 3) AS "grossDeliveryFees",
                    COALESCE(SUM(cm.commission_amount), 0)::NUMERIC(14, 3) AS "platformCommissions",
                    COALESCE(SUM(cm.gross_amount - cm.commission_amount), 0)::NUMERIC(14, 3) AS "netEarnings",
                    COALESCE(SUM(o.total_price) FILTER (
                        WHERE o.status = 'delivered'
                          AND COALESCE(p.payment_method, 'cash') = 'cash'
                    ), 0)::NUMERIC(14, 3) AS "codCollectedTotal"
                 FROM orders o
                 LEFT JOIN commissions cm ON cm.order_id = o.id AND cm.captain_id = $1
                 LEFT JOIN LATERAL (
                     SELECT payment_method FROM payments WHERE order_id = o.id ORDER BY id DESC LIMIT 1
                 ) p ON TRUE
                 WHERE o.captain_id = $1
                   AND ($2::DATE IS NULL OR COALESCE(o.delivered_at, o.created_at) >= $2::DATE)
                   AND ($3::DATE IS NULL OR COALESCE(o.delivered_at, o.created_at) < ($3::DATE + INTERVAL '1 day'))`,
                [captainId, fromDate, toDate]
            );

            const walletRes = await pool.query(
                `SELECT balance, currency_code AS "currencyCode", status
                 FROM wallets
                 WHERE captain_id = $1 AND currency_code = 'JOD'`,
                [captainId]
            );

            return {
                ...summaryRes.rows[0],
                wallet: walletRes.rows[0] || { balance: '0.000', currencyCode: 'JOD', status: 'active' },
            };
        },

        listCaptainsForAdmin: async ({ availabilityStatus = null, verificationStatus = null, limit = 50, offset = 0 } = {}) => {
            const result = await pool.query(
                `SELECT
                    c.id,
                    c.user_id AS "userId",
                    u.full_name AS "fullName",
                    u.phone,
                    u.email,
                    u.status AS "userStatus",
                    c.availability_status AS "availabilityStatus",
                    c.verification_status AS "verificationStatus",
                    c.created_at AS "createdAt",
                    (SELECT COUNT(*)::INTEGER FROM captain_vehicles cv WHERE cv.captain_id = c.id) AS "vehiclesCount",
                    (SELECT COUNT(*)::INTEGER FROM orders o
                     WHERE o.captain_id = c.id AND o.status IN ('assigned_to_captain', 'picked_up', 'on_the_way')) AS "activeOrdersCount",
                    (SELECT COUNT(*)::INTEGER FROM orders o
                     WHERE o.captain_id = c.id AND o.status = 'delivered') AS "deliveredOrdersCount"
                 FROM captains c
                 JOIN users u ON u.id = c.user_id
                 WHERE ($1::TEXT IS NULL OR c.availability_status = $1)
                   AND ($2::TEXT IS NULL OR c.verification_status = $2)
                 ORDER BY c.created_at DESC, c.id DESC
                 LIMIT $3 OFFSET $4`,
                [availabilityStatus, verificationStatus, limit, offset]
            );
            return result.rows;
        },

        updateCaptainAdminStatus: async (captainId, { availabilityStatus = null, verificationStatus = null }) => {
            const result = await pool.query(
                `UPDATE captains
                 SET availability_status = COALESCE($2, availability_status),
                     verification_status = COALESCE($3, verification_status),
                     updated_at = NOW()
                 WHERE id = $1
                 RETURNING
                    id,
                    user_id AS "userId",
                    availability_status AS "availabilityStatus",
                    verification_status AS "verificationStatus",
                    updated_at AS "updatedAt"`,
                [captainId, availabilityStatus, verificationStatus]
            );
            return result.rows[0] || null;
        },
    };
}

module.exports = { createCaptainsRepository };
