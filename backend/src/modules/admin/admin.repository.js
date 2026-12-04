function createAdminRepository(pool) {
    return {
        getPlatformOverview: async () => {
            const [ordersRes, entitiesRes, appsRes, complaintsRes, outboxRes] = await Promise.all([
                pool.query(
                    `SELECT
                        COUNT(*)::INTEGER AS "totalOrders",
                        COUNT(*) FILTER (WHERE status = 'pending')::INTEGER AS "pendingOrders",
                        COUNT(*) FILTER (WHERE status IN ('confirmed', 'preparing', 'ready_for_pickup', 'assigned_to_captain', 'picked_up', 'on_the_way'))::INTEGER AS "activeOrders",
                        COUNT(*) FILTER (WHERE status = 'delivered')::INTEGER AS "deliveredOrders",
                        COALESCE(SUM(total_price) FILTER (WHERE status = 'delivered'), 0)::NUMERIC(14, 3) AS "gmvDelivered"
                     FROM orders`
                ),
                pool.query(
                    `SELECT
                        (SELECT COUNT(*)::INTEGER FROM restaurants WHERE status = 'active') AS "activeRestaurants",
                        (SELECT COUNT(*)::INTEGER FROM captains WHERE verification_status = 'verified' AND availability_status = 'available') AS "availableCaptains",
                        (SELECT COUNT(*)::INTEGER FROM captains WHERE verification_status = 'verified' AND availability_status = 'busy') AS "busyCaptains",
                        (SELECT COUNT(*)::INTEGER FROM customers) AS "totalCustomers"`
                ),
                pool.query(
                    `SELECT COUNT(*)::INTEGER AS "pendingApplications"
                     FROM applications
                     WHERE status = 'pending'`
                ),
                pool.query(
                    `SELECT COUNT(*)::INTEGER AS "openComplaints"
                     FROM complaints
                     WHERE status IN ('open', 'in_review')`
                ),
                pool.query(
                    `SELECT
                        COUNT(*) FILTER (WHERE status = 'pending')::INTEGER AS "pendingOutboxEvents",
                        COUNT(*) FILTER (WHERE status = 'failed')::INTEGER AS "failedOutboxEvents"
                     FROM accounting_outbox`
                ).catch(() => ({ rows: [{ pendingOutboxEvents: 0, failedOutboxEvents: 0 }] })),
            ]);

            return {
                orders: ordersRes.rows[0],
                entities: entitiesRes.rows[0],
                pendingApplications: appsRes.rows[0].pendingApplications,
                openComplaints: complaintsRes.rows[0].openComplaints,
                accountingOutbox: outboxRes.rows[0],
            };
        },

        listCoupons: async ({ isActive = null, limit = 50, offset = 0 } = {}) => {
            const result = await pool.query(
                `SELECT
                    c.id,
                    c.offer_id AS "offerId",
                    c.code,
                    c.discount_type AS "discountType",
                    c.discount_value AS "discountValue",
                    c.minimum_order_amount AS "minimumOrderAmount",
                    c.maximum_discount_amount AS "maximumDiscountAmount",
                    c.starts_at AS "startsAt",
                    c.ends_at AS "endsAt",
                    c.usage_limit AS "usageLimit",
                    c.per_customer_limit AS "perCustomerLimit",
                    c.is_active AS "isActive",
                    c.created_at AS "createdAt",
                    (SELECT COUNT(*)::INTEGER FROM coupon_redemptions cr WHERE cr.coupon_id = c.id) AS "redemptionsCount"
                 FROM coupons c
                 WHERE ($1::BOOLEAN IS NULL OR c.is_active = $1)
                 ORDER BY c.is_active DESC, c.created_at DESC, c.id DESC
                 LIMIT $2 OFFSET $3`,
                [isActive, limit, offset]
            );
            return result.rows;
        },

        createCoupon: async ({
            offerId = null,
            code,
            discountType,
            discountValue,
            minimumOrderAmount = 0,
            maximumDiscountAmount = null,
            startsAt,
            endsAt,
            usageLimit = null,
            perCustomerLimit = null,
            isActive = true,
        }) => {
            const result = await pool.query(
                `INSERT INTO coupons (
                    offer_id, code, discount_type, discount_value,
                    minimum_order_amount, maximum_discount_amount,
                    starts_at, ends_at, usage_limit, per_customer_limit, is_active
                 )
                 VALUES ($1, $2, $3, $4, $5, $6, $7::TIMESTAMPTZ, $8::TIMESTAMPTZ, $9, $10, $11)
                 RETURNING
                    id,
                    offer_id AS "offerId",
                    code,
                    discount_type AS "discountType",
                    discount_value AS "discountValue",
                    minimum_order_amount AS "minimumOrderAmount",
                    maximum_discount_amount AS "maximumDiscountAmount",
                    starts_at AS "startsAt",
                    ends_at AS "endsAt",
                    usage_limit AS "usageLimit",
                    per_customer_limit AS "perCustomerLimit",
                    is_active AS "isActive",
                    created_at AS "createdAt"`,
                [
                    offerId,
                    code,
                    discountType,
                    discountValue,
                    minimumOrderAmount,
                    maximumDiscountAmount,
                    startsAt,
                    endsAt,
                    usageLimit,
                    perCustomerLimit,
                    isActive,
                ]
            );
            return result.rows[0];
        },

        updateCoupon: async (couponId, { isActive = null, usageLimit = undefined, endsAt = null }) => {
            const result = await pool.query(
                `UPDATE coupons
                 SET is_active = COALESCE($2, is_active),
                     usage_limit = CASE WHEN $3::BOOLEAN THEN $4 ELSE usage_limit END,
                     ends_at = COALESCE($5::TIMESTAMPTZ, ends_at)
                 WHERE id = $1
                 RETURNING
                    id,
                    code,
                    is_active AS "isActive",
                    usage_limit AS "usageLimit",
                    ends_at AS "endsAt"`,
                [
                    couponId,
                    isActive,
                    usageLimit !== undefined,
                    usageLimit === undefined ? null : usageLimit,
                    endsAt,
                ]
            );
            return result.rows[0] || null;
        },

        deleteCoupon: async (couponId) => {
            const result = await pool.query(
                `DELETE FROM coupons WHERE id = $1 RETURNING id`,
                [couponId]
            );
            return result.rows[0] || null;
        },

        listComplaints: async ({ status = null, category = null, limit = 50, offset = 0 } = {}) => {
            const result = await pool.query(
                `SELECT
                    cp.id,
                    cp.order_id AS "orderId",
                    cp.customer_id AS "customerId",
                    cu.full_name AS "customerName",
                    cu.phone AS "customerPhone",
                    cp.assigned_to_user_id AS "assignedToUserId",
                    au.full_name AS "assignedToName",
                    cp.category,
                    cp.description,
                    cp.status,
                    cp.resolution,
                    cp.resolved_at AS "resolvedAt",
                    cp.created_at AS "createdAt",
                    cp.updated_at AS "updatedAt"
                 FROM complaints cp
                 JOIN customers c ON c.id = cp.customer_id
                 JOIN users cu ON cu.id = c.user_id
                 LEFT JOIN users au ON au.id = cp.assigned_to_user_id
                 WHERE ($1::TEXT IS NULL OR cp.status = $1)
                   AND ($2::TEXT IS NULL OR cp.category = $2)
                 ORDER BY cp.created_at DESC, cp.id DESC
                 LIMIT $3 OFFSET $4`,
                [status, category, limit, offset]
            );
            return result.rows;
        },

        updateComplaint: async (complaintId, { status = null, assignedToUserId = undefined, resolution = undefined }) => {
            const result = await pool.query(
                `UPDATE complaints
                 SET status = COALESCE($2, status),
                     assigned_to_user_id = CASE WHEN $3::BOOLEAN THEN $4 ELSE assigned_to_user_id END,
                     resolution = CASE WHEN $5::BOOLEAN THEN $6 ELSE resolution END,
                     resolved_at = CASE
                         WHEN $2 IN ('resolved', 'rejected') THEN NOW()
                         WHEN $2 IN ('open', 'in_review') THEN NULL
                         ELSE resolved_at
                     END,
                     updated_at = NOW()
                 WHERE id = $1
                 RETURNING
                    id,
                    order_id AS "orderId",
                    assigned_to_user_id AS "assignedToUserId",
                    status,
                    resolution,
                    resolved_at AS "resolvedAt",
                    updated_at AS "updatedAt"`,
                [
                    complaintId,
                    status,
                    assignedToUserId !== undefined,
                    assignedToUserId === undefined ? null : assignedToUserId,
                    resolution !== undefined,
                    resolution === undefined ? null : resolution,
                ]
            );
            return result.rows[0] || null;
        },

        listProductsForAdmin: async () => {
            const result = await pool.query(
                `SELECT p.id, p.restaurant_id AS "restaurantId",
                        r.name AS "restaurantName",
                        r.contract_commission_rate AS "contractCommissionRate",
                        p.name, p.price AS "appPrice",
                        COALESCE(p.merchant_price, p.price) AS "merchantPrice",
                        p.currency_code AS "currencyCode",
                        p.is_available AS "isAvailable"
                 FROM products p
                 JOIN restaurants r ON r.id = p.restaurant_id
                 ORDER BY r.id, p.id`
            );
            return result.rows;
        },

        updateProductAppPrice: async (productId, appPrice) => {
            const result = await pool.query(
                `UPDATE products
                 SET price = $2, updated_at = NOW()
                 WHERE id = $1
                 RETURNING id, restaurant_id AS "restaurantId", name,
                           price AS "appPrice",
                           COALESCE(merchant_price, price) AS "merchantPrice",
                           currency_code AS "currencyCode"`,
                [productId, appPrice]
            );
            return result.rows[0] || null;
        },

        updateRestaurantContractCommission: async (restaurantId, percentageRate) => {
            const result = await pool.query(
                `UPDATE restaurants
                 SET contract_commission_rate = $2, updated_at = NOW()
                 WHERE id = $1
                 RETURNING id, name, contract_commission_rate AS "contractCommissionRate"`,
                [restaurantId, percentageRate]
            );
            return result.rows[0] || null;
        },
    };
}

module.exports = { createAdminRepository };
