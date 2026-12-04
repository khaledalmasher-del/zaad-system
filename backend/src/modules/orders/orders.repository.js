const { enqueueAccountingEvent } = require('../../shared/accounting-outbox');
const { withTransaction: runWithTx } = require('../../shared/db-tx');

function createOrdersRepository(pool) {
    async function withTransaction(work, readOnly = false) {
        if (readOnly) {
            const client = await pool.connect();
            try {
                await client.query('BEGIN READ ONLY');
                const result = await work(client);
                await client.query('COMMIT');
                return result;
            } catch (error) {
                await client.query('ROLLBACK').catch(() => {});
                throw error;
            } finally {
                client.release();
            }
        }
        return runWithTx(pool, work);
    }

    async function loadCheckoutData(client, customerId, branchId, addressId, productIds, couponCode, lockCoupon) {
        const locationResult = await client.query(
            `SELECT r.id AS "restaurantId", r.name AS "restaurantName",
                    r.status AS "restaurantStatus", b.id AS "branchId",
                    b.name AS "branchName", b.is_open AS "isOpen",
                    b.is_active AS "isActive", b.legacy_store_id AS "storeId",
                    b.latitude AS "branchLatitude", b.longitude AS "branchLongitude",
                    b.preparation_time_minutes AS "preparationTimeMinutes",
                    a.id AS "addressId", a.recipient_name AS "recipientName",
                    a.recipient_phone AS "recipientPhone",
                    a.address_line AS "addressLine", a.city,
                    a.latitude AS "addressLatitude", a.longitude AS "addressLongitude",
                    z.id AS "deliveryZoneId", z.delivery_fee AS "deliveryFee",
                    z.minimum_order_amount AS "minimumOrderAmount",
                    CASE WHEN z.id IS NULL THEN NULL ELSE
                        6371 * 2 * ASIN(SQRT(
                            POWER(SIN(RADIANS(a.latitude - COALESCE(
                                CASE WHEN b.latitude IS NOT NULL AND b.longitude IS NOT NULL
                                    THEN b.latitude END,
                                z.center_latitude
                            )) / 2), 2)
                            + COS(RADIANS(a.latitude))
                            * COS(RADIANS(COALESCE(
                                CASE WHEN b.latitude IS NOT NULL AND b.longitude IS NOT NULL
                                    THEN b.latitude END,
                                z.center_latitude
                            )))
                            * POWER(SIN(RADIANS(a.longitude - COALESCE(
                                CASE WHEN b.latitude IS NOT NULL AND b.longitude IS NOT NULL
                                    THEN b.longitude END,
                                z.center_longitude
                            )) / 2), 2)
                        ))
                    END AS "distanceKm"
             FROM restaurant_branches b
             JOIN restaurants r ON r.id = b.restaurant_id
             JOIN customer_addresses a ON a.id = $3 AND a.customer_id = $1
             LEFT JOIN LATERAL (
                 SELECT zone.id, zone.delivery_fee, zone.minimum_order_amount,
                        zone.center_latitude, zone.center_longitude
                 FROM delivery_zones zone
                 WHERE zone.branch_id = b.id AND zone.is_active = TRUE
                   AND 6371000 * 2 * ASIN(SQRT(
                       POWER(SIN(RADIANS(a.latitude - zone.center_latitude) / 2), 2)
                       + COS(RADIANS(a.latitude)) * COS(RADIANS(zone.center_latitude))
                       * POWER(SIN(RADIANS(a.longitude - zone.center_longitude) / 2), 2)
                   )) <= zone.radius_meters
                 ORDER BY zone.delivery_fee, zone.id
                 LIMIT 1
             ) z ON TRUE
             WHERE b.id = $2`,
            [customerId, branchId, addressId]
        );
        const location = locationResult.rows[0] || null;
        if (!location) return { location: null, products: [], optionGroups: [], addonGroups: [], coupon: null, offers: [] };
        const productsResult = await client.query(
            `SELECT id, name, price,
                    COALESCE(merchant_price, price) AS "merchantPrice",
                    currency_code AS "currencyCode",
                    is_available AS "isAvailable",
                    inventory_quantity AS "inventoryQuantity"
             FROM products
             WHERE restaurant_id = $1 AND id = ANY($2::BIGINT[])`,
            [location.restaurantId, productIds]
        );
        const optionGroupsResult = await client.query(
            `SELECT link.product_id AS "productId", g.id AS "groupId", g.name,
                    g.selection_type AS "selectionType", g.min_selections AS "minSelections",
                    g.max_selections AS "maxSelections", g.is_required AS "isRequired",
                    o.id AS "optionId", o.name AS "optionName", o.price_delta AS "priceDelta"
             FROM product_option_group_products link
             JOIN product_option_groups g ON g.id = link.option_group_id
             LEFT JOIN product_options o ON o.option_group_id = g.id AND o.is_available = TRUE
             WHERE g.restaurant_id = $1 AND link.product_id = ANY($2::BIGINT[])
             ORDER BY link.product_id, g.id, o.sort_order, o.id`,
            [location.restaurantId, productIds]
        );
        const addonGroupsResult = await client.query(
            `SELECT link.product_id AS "productId", g.id AS "groupId", g.name,
                    g.min_selections AS "minSelections", g.max_selections AS "maxSelections",
                    a.id AS "addonId", a.name AS "addonName", a.price AS "addonPrice"
             FROM product_addon_group_products link
             JOIN product_addon_groups g ON g.id = link.addon_group_id
             LEFT JOIN product_addons a ON a.addon_group_id = g.id AND a.is_available = TRUE
             WHERE g.restaurant_id = $1 AND link.product_id = ANY($2::BIGINT[])
             ORDER BY link.product_id, g.id, a.id`,
            [location.restaurantId, productIds]
        );
        let coupon = null;
        if (couponCode) {
            const lockClause = lockCoupon ? 'FOR UPDATE OF c' : '';
            const couponResult = await client.query(
                `SELECT c.id, c.code, c.offer_id AS "offerId",
                        c.discount_type AS "discountType", c.discount_value AS "discountValue",
                        c.minimum_order_amount AS "minimumOrderAmount",
                        c.maximum_discount_amount AS "maximumDiscountAmount",
                        c.usage_limit AS "usageLimit", c.per_customer_limit AS "perCustomerLimit",
                        o.restaurant_id AS "offerRestaurantId"
                 FROM coupons c
                 LEFT JOIN offers o ON o.id = c.offer_id
                 WHERE LOWER(c.code) = LOWER($1) AND c.is_active = TRUE
                   AND c.starts_at <= NOW() AND c.ends_at > NOW()
                   AND (c.offer_id IS NULL OR (
                       o.restaurant_id = $2 AND o.is_active = TRUE
                       AND o.starts_at <= NOW() AND o.ends_at > NOW()
                   ))
                 ${lockClause}`,
                [couponCode, location.restaurantId]
            );
            coupon = couponResult.rows[0] || null;
            if (coupon) {
                const usageResult = await client.query(
                    `SELECT COUNT(*)::INTEGER AS total,
                            COUNT(*) FILTER (WHERE customer_id = $2)::INTEGER AS "customerTotal"
                     FROM coupon_redemptions WHERE coupon_id = $1`,
                    [coupon.id, customerId]
                );
                coupon.totalUsage = usageResult.rows[0].total;
                coupon.customerUsage = usageResult.rows[0].customerTotal;
            }
        }
        const offersResult = await client.query(
            `SELECT id, discount_type AS "discountType", discount_value AS "discountValue"
             FROM offers
             WHERE restaurant_id = $1 AND is_active = TRUE
               AND starts_at <= NOW() AND ends_at > NOW()
             ORDER BY id`,
            [location.restaurantId]
        );
        return {
            location,
            products: productsResult.rows,
            optionGroups: optionGroupsResult.rows,
            addonGroups: addonGroupsResult.rows,
            coupon,
            offers: offersResult.rows,
        };
    }

    async function getOrderForActor(client, orderId, actor, lock = false) {
        const role = actor.roles.some((entry) => ['admin', 'manager'].includes(entry))
            ? 'admin'
            : actor.roles.find((entry) => ['customer', 'restaurant', 'captain'].includes(entry));
        const scope = role === 'customer'
            ? 'o.customer_id = $2'
            : role === 'restaurant'
                ? 'o.restaurant_id = $2'
                : role === 'captain'
                    ? '(o.captain_id = $2 OR (o.captain_id IS NULL AND o.status = $3))'
                    : 'TRUE';
        const actorId = role === 'customer' ? actor.customerId
            : role === 'restaurant' ? actor.restaurantId
                : role === 'captain' ? actor.captainId : null;
        const values = [orderId];
        if (role === 'customer' || role === 'restaurant') {
            values.push(actorId);
        } else if (role === 'captain') {
            values.push(actorId, 'ready_for_pickup');
        }
        const result = await client.query(
            `SELECT o.id, o.store_id AS "storeId", o.customer_id AS "customerId",
                    o.restaurant_id AS "restaurantId", o.branch_id AS "branchId",
                    o.captain_id AS "captainId", o.customer_name AS "customerName",
                    o.status, o.items_summary AS "itemsSummary",
                    o.rejection_reason AS "rejectionReason",
                    o.preparation_minutes AS "preparationMinutes",
                    o.subtotal_amount AS "subtotalAmount", o.delivery_fee AS "deliveryFee",
                    o.discount_amount AS "discountAmount", o.tax_amount AS "taxAmount",
                    o.total_price AS "totalPrice", o.currency_code AS "currencyCode",
                    o.order_notes AS "orderNotes", o.expected_delivery_at AS "expectedDeliveryAt",
                    o.expected_delivery_minutes AS "expectedDeliveryMinutes",
                    o.created_at AS "createdAt", r.name AS "restaurantName",
                    b.name AS "branchName",
                    COALESCE(a.address_line, o.delivery_address_snapshot->>'addressLine')
                        AS "addressLine",
                    COALESCE(a.city, o.delivery_address_snapshot->>'city') AS city
             FROM orders o
             LEFT JOIN restaurants r ON r.id = o.restaurant_id
             LEFT JOIN restaurant_branches b ON b.id = o.branch_id
             LEFT JOIN customer_addresses a ON a.id = o.delivery_address_id
             WHERE o.id = $1 AND ${scope}
             ${lock ? 'FOR UPDATE OF o' : ''}`,
            values
        );
        return result.rows[0] || null;
    }

    const ORDER_SELECT = `SELECT o.id, o.store_id AS "storeId",
        o.customer_id AS "customerId", o.restaurant_id AS "restaurantId",
        o.branch_id AS "branchId", o.captain_id AS "captainId",
        o.customer_name AS "customerName", o.status,
        o.items_summary AS "itemsSummary", o.subtotal_amount AS "subtotalAmount",
        COALESCE(o.merchant_subtotal, o.subtotal_amount, o.total_price) AS "merchantSubtotal",
        COALESCE(
            cm.commission_amount,
            ROUND(COALESCE(o.merchant_subtotal, o.subtotal_amount, 0) * COALESCE(r.contract_commission_rate, 15.00) / 100, 3)
        ) AS "commissionAmount",
        (
            COALESCE(o.merchant_subtotal, o.subtotal_amount, 0)
            - COALESCE(
                cm.commission_amount,
                ROUND(COALESCE(o.merchant_subtotal, o.subtotal_amount, 0) * COALESCE(r.contract_commission_rate, 15.00) / 100, 3)
            )
        ) AS "merchantNet",
        COALESCE(r.contract_commission_rate, 15.00) AS "contractCommissionRate",
        o.rejection_reason AS "rejectionReason",
        o.preparation_minutes AS "preparationMinutes",
        o.delivery_fee AS "deliveryFee", o.discount_amount AS "discountAmount",
        o.tax_amount AS "taxAmount", o.total_price AS "totalPrice",
        o.currency_code AS "currencyCode", o.order_notes AS "orderNotes",
        o.expected_delivery_at AS "expectedDeliveryAt",
        o.expected_delivery_minutes AS "expectedDeliveryMinutes",
        o.created_at AS "createdAt", r.name AS "restaurantName",
        b.name AS "branchName",
        COALESCE(a.address_line, o.delivery_address_snapshot->>'addressLine')
            AS "addressLine",
        COALESCE(a.city, o.delivery_address_snapshot->>'city') AS city
        FROM orders o
        LEFT JOIN restaurants r ON r.id = o.restaurant_id
        LEFT JOIN restaurant_branches b ON b.id = o.branch_id
        LEFT JOIN customer_addresses a ON a.id = o.delivery_address_id
        LEFT JOIN commissions cm ON cm.order_id = o.id AND cm.restaurant_id = o.restaurant_id`;

    return {
        quoteCheckout: (customerId, request, compute) => withTransaction(async (client) => {
            const data = await loadCheckoutData(
                client, customerId, request.branchId, request.addressId,
                request.items.map((item) => item.productId), request.couponCode, false
            );
            return compute(data);
        }, true),
        createCheckout: (customerId, request, compute) => withTransaction(async (client) => {
            await client.query('SELECT id FROM customers WHERE id = $1 FOR UPDATE', [customerId]);
            const data = await loadCheckoutData(
                client, customerId, request.branchId, request.addressId,
                request.items.map((item) => item.productId), request.couponCode, true
            );
            const checkout = compute(data);
            const location = data.location;
            const orderResult = await client.query(
                `INSERT INTO orders
                    (store_id, customer_id, restaurant_id, branch_id, delivery_address_id,
                     delivery_address_snapshot, customer_name, items_summary,
                     subtotal_amount, merchant_subtotal, delivery_fee,
                     discount_amount, tax_amount, total_price, currency_code, status,
                     coupon_id, offer_id, delivery_zone_id, order_notes,
                     expected_delivery_at, expected_delivery_minutes)
                 VALUES ($1, $2, $3, $4, $5, $6::JSONB, $7, $8, $9, $10, $11, $12, $13,
                         $14, $15, 'pending', $16, $17, $18, $19,
                         NOW() + ($20 * INTERVAL '1 minute'), $20)
                 RETURNING id, status, created_at AS "createdAt"`,
                [
                    location.storeId,
                    customerId,
                    location.restaurantId,
                    location.branchId,
                    location.addressId,
                    JSON.stringify({
                        recipientName: location.recipientName,
                        recipientPhone: location.recipientPhone,
                        addressLine: location.addressLine,
                        city: location.city,
                        latitude: location.addressLatitude,
                        longitude: location.addressLongitude,
                    }),
                    location.recipientName,
                    checkout.itemsSummary,
                    checkout.subtotalAmount,
                    checkout.merchantSubtotal ?? checkout.subtotalAmount,
                    checkout.deliveryFee,
                    checkout.discountAmount,
                    checkout.taxAmount,
                    checkout.totalPrice,
                    checkout.currencyCode,
                    checkout.couponId,
                    checkout.offerId,
                    location.deliveryZoneId,
                    request.orderNotes,
                    checkout.expectedDeliveryMinutes,
                ]
            );
            const order = orderResult.rows[0];
            for (const item of checkout.items) {
                await client.query(
                    `INSERT INTO order_items
                        (order_id, product_id, product_name, quantity, unit_price,
                         line_total, merchant_unit_price, merchant_line_total,
                         selected_options, special_instructions)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::JSONB, $10)`,
                    [
                        order.id,
                        item.productId,
                        item.productName,
                        item.quantity,
                        item.unitPrice,
                        item.lineTotal,
                        item.merchantUnitPrice ?? item.unitPrice,
                        item.merchantLineTotal ?? item.lineTotal,
                        JSON.stringify(item.selectedOptions),
                        item.specialInstructions,
                    ]
                );
            }
            await client.query(
                `INSERT INTO order_status_history (order_id, from_status, to_status, note)
                 VALUES ($1, NULL, 'pending', 'تم إنشاء الطلب')`,
                [order.id]
            );
            if (checkout.couponId) {
                await client.query(
                    `INSERT INTO coupon_redemptions
                        (coupon_id, customer_id, order_id, discount_amount)
                     VALUES ($1, $2, $3, $4)`,
                    [checkout.couponId, customerId, order.id, checkout.discountAmount]
                );
            }
            if (checkout.totalCents > 0) {
                await client.query(
                    `INSERT INTO payments (order_id, amount, currency_code, payment_method, status)
                     VALUES ($1, $2, $3, 'cash', 'pending')`,
                    [order.id, checkout.totalPrice, checkout.currencyCode]
                );
            }
            await client.query(
                `INSERT INTO notifications (user_id, notification_type, title, body, payload)
                 SELECT owner_user_id, 'new_order', 'طلب جديد',
                        'تم استلام طلب جديد من العميل ' || $2,
                        jsonb_build_object('orderId', $1::TEXT)
                 FROM restaurants
                 WHERE id = $3 AND owner_user_id IS NOT NULL`,
                [order.id, location.recipientName, location.restaurantId]
            );
            return { ...order, ...checkout.response };
        }),
        findForActor: async (actor, { limit = 100, offset = 0 } = {}) => {
            const safeLimit = Math.max(1, Math.min(200, Number(limit) || 100));
            const safeOffset = Math.max(0, Number(offset) || 0);
            if (actor.roles.some((role) => ['admin', 'manager'].includes(role))) {
                const result = await pool.query(
                    `${ORDER_SELECT} ORDER BY o.created_at DESC, o.id DESC LIMIT $1 OFFSET $2`,
                    [safeLimit, safeOffset]
                );
                return result.rows;
            }
            if (actor.roles.includes('customer')) {
                const result = await pool.query(
                    `${ORDER_SELECT} WHERE o.customer_id = $1 ORDER BY o.created_at DESC, o.id DESC LIMIT $2 OFFSET $3`,
                    [actor.customerId, safeLimit, safeOffset]
                );
                return result.rows;
            }
            if (actor.roles.includes('restaurant')) {
                const result = await pool.query(
                    `${ORDER_SELECT} WHERE o.restaurant_id = $1 ORDER BY o.created_at DESC, o.id DESC LIMIT $2 OFFSET $3`,
                    [actor.restaurantId, safeLimit, safeOffset]
                );
                return result.rows;
            }
            if (actor.roles.includes('captain')) {
                const result = await pool.query(
                    `${ORDER_SELECT}
                     WHERE EXISTS (
                         SELECT 1 FROM captains c
                         WHERE c.id = $1 AND c.verification_status = 'verified'
                           AND c.availability_status <> 'suspended'
                     )
                       AND (o.captain_id = $1 OR (
                           o.captain_id IS NULL AND o.status = 'ready_for_pickup'
                       ))
                     ORDER BY o.created_at DESC, o.id DESC
                     LIMIT $2 OFFSET $3`,
                    [actor.captainId, safeLimit, safeOffset]
                );
                return result.rows;
            }
            return [];
        },
        getForActor: async (orderId, actor) => withTransaction(async (client) => {
            const order = await getOrderForActor(client, orderId, actor);
            if (!order) return null;
            const [items, history] = await Promise.all([
                client.query(
                    `SELECT id, product_id AS "productId", product_name AS "productName",
                            quantity, unit_price AS "unitPrice", line_total AS "lineTotal",
                            selected_options AS "selectedOptions",
                            special_instructions AS "specialInstructions"
                     FROM order_items WHERE order_id = $1 ORDER BY id`,
                    [orderId]
                ),
                client.query(
                    `SELECT from_status AS "fromStatus", to_status AS "toStatus",
                            note, created_at AS "createdAt"
                     FROM order_status_history WHERE order_id = $1 ORDER BY created_at, id`,
                    [orderId]
                ),
            ]);
            const shouldTrack = Boolean(order.captainId
                && actor.roles.includes('customer')
                && ['assigned_to_captain', 'picked_up', 'on_the_way'].includes(order.status));
            const tracking = shouldTrack
                ? await client.query(
                    `SELECT latitude, longitude, accuracy_meters AS "accuracyMeters",
                            recorded_at AS "recordedAt"
                     FROM driver_locations
                     WHERE captain_id = $1
                       AND recorded_at >= COALESCE((
                           SELECT created_at FROM order_status_history
                           WHERE order_id = $2 AND to_status = 'assigned_to_captain'
                           ORDER BY created_at DESC, id DESC LIMIT 1
                       ), $3)
                     ORDER BY recorded_at DESC, id DESC
                     LIMIT 1`,
                    [order.captainId, orderId, order.createdAt]
                )
                : { rows: [] };
            return {
                ...order,
                items: items.rows,
                statusHistory: history.rows,
                captainLocation: tracking.rows[0] || null,
            };
        }, true),
        cancelForCustomer: (orderId, customerId, userId, note) => withTransaction(async (client) => {
            const currentResult = await client.query(
                'SELECT status FROM orders WHERE id = $1 AND customer_id = $2 FOR UPDATE',
                [orderId, customerId]
            );
            const current = currentResult.rows[0];
            if (!current) return null;
            if (current.status !== 'pending') {
                return { notCancellable: true, status: current.status };
            }
            const result = await client.query(
                `UPDATE orders SET status = 'cancelled', cancelled_at = NOW()
                 WHERE id = $1 AND customer_id = $2 AND status = 'pending'
                 RETURNING id, status`,
                [orderId, customerId]
            );
            const order = result.rows[0];
            if (!order) return null;
            await client.query(
                `UPDATE payments SET status = 'cancelled', updated_at = NOW()
                 WHERE order_id = $1 AND status = 'pending'`,
                [orderId]
            );
            await client.query(
                `INSERT INTO order_status_history
                    (order_id, from_status, to_status, changed_by_user_id, note)
                 VALUES ($1, 'pending', 'cancelled', $2, $3)`,
                [orderId, userId, note]
            );
            return order;
        }),
        updateStatusForActor: (orderId, status, actor, note, preparationMinutes) => withTransaction(async (client) => {
            const current = await getOrderForActor(client, orderId, actor, true);
            if (!current) return null;
            const transitions = {
                restaurant: {
                    pending: ['confirmed', 'rejected'],
                    confirmed: ['preparing', 'rejected'],
                    preparing: ['ready_for_pickup'],
                },
                captain: {
                    ready_for_pickup: ['assigned_to_captain'],
                    assigned_to_captain: ['picked_up'],
                    picked_up: ['on_the_way'],
                    on_the_way: ['delivered'],
                },
            };
            const role = actor.roles.some((entry) => ['admin', 'manager'].includes(entry))
                ? 'admin'
                : actor.roles.includes('restaurant') ? 'restaurant' : 'captain';
            const allowed = role === 'admin'
                ? !['draft', 'cancelled', 'rejected', 'refunded'].includes(current.status)
                : (transitions[role][current.status] || []).includes(status);
            if (!allowed) return { invalidTransition: true, currentStatus: current.status };
            if (role === 'restaurant' && status === 'confirmed' && current.status === 'pending') {
                const itemResult = await client.query(
                    `SELECT product_id AS "productId", SUM(quantity)::INTEGER AS quantity
                     FROM order_items
                     WHERE order_id = $1 AND product_id IS NOT NULL
                     GROUP BY product_id
                     ORDER BY product_id`,
                    [orderId]
                );
                const productIds = itemResult.rows.map((item) => item.productId);
                if (productIds.length) {
                    const products = await client.query(
                        `SELECT id, is_available AS "isAvailable",
                                inventory_quantity AS "inventoryQuantity"
                         FROM products
                         WHERE restaurant_id = $1 AND id = ANY($2::BIGINT[])
                         ORDER BY id
                         FOR UPDATE`,
                        [current.restaurantId, productIds]
                    );
                    const byId = new Map(products.rows.map((product) => [String(product.id), product]));
                    const unavailable = itemResult.rows.find((item) => {
                        const product = byId.get(String(item.productId));
                        return !product || !product.isAvailable
                            || (product.inventoryQuantity !== null
                                && Number(product.inventoryQuantity) < Number(item.quantity));
                    });
                    if (unavailable) {
                        return { stockUnavailable: true, productId: String(unavailable.productId) };
                    }
                    for (const item of itemResult.rows) {
                        await client.query(
                            `UPDATE products
                             SET inventory_quantity = inventory_quantity - $3,
                                 updated_at = NOW()
                             WHERE id = $1 AND restaurant_id = $2
                               AND inventory_quantity IS NOT NULL`,
                            [item.productId, current.restaurantId, item.quantity]
                        );
                    }
                }
            }
            if (role === 'restaurant' && status === 'rejected' && current.status === 'confirmed') {
                await client.query(
                    `UPDATE products p
                     SET inventory_quantity = p.inventory_quantity + items.quantity,
                         updated_at = NOW()
                     FROM (
                         SELECT product_id, SUM(quantity)::INTEGER AS quantity
                         FROM order_items
                         WHERE order_id = $1 AND product_id IS NOT NULL
                         GROUP BY product_id
                     ) AS items
                     WHERE p.id = items.product_id AND p.restaurant_id = $2
                       AND p.inventory_quantity IS NOT NULL`,
                    [orderId, current.restaurantId]
                );
            }
            if (role === 'admin' && status === 'refunded') {
                const payment = await client.query(
                    `UPDATE payments SET status = 'refunded', updated_at = NOW()
                     WHERE order_id = $1 AND status IN ('authorized', 'paid')
                     RETURNING id`,
                    [orderId]
                );
                if (!payment.rows[0]) {
                    return { invalidTransition: true, currentStatus: current.status };
                }
            }
            if (role === 'captain' && status === 'assigned_to_captain') {
                const captain = await client.query(
                    `SELECT id FROM captains
                     WHERE id = $1 AND verification_status = 'verified'
                       AND availability_status <> 'suspended'`,
                    [actor.captainId]
                );
                if (!captain.rows[0]) {
                    return { invalidTransition: true, currentStatus: current.status };
                }
            }
            const captainId = role === 'captain' && status === 'assigned_to_captain'
                ? actor.captainId
                : current.captainId;
            const update = await client.query(
                `UPDATE orders
                 SET status = $2,
                     captain_id = $3,
                    accepted_at = CASE WHEN $2 = 'confirmed' THEN NOW() ELSE accepted_at END,
                    preparation_minutes = CASE WHEN $2 = 'confirmed'
                        THEN COALESCE(
                            $4,
                            preparation_minutes,
                            (SELECT preparation_time_minutes
                             FROM restaurant_branches WHERE id = $6)
                        )
                        ELSE preparation_minutes END,
                    expected_delivery_minutes = CASE WHEN $2 = 'confirmed'
                        THEN GREATEST(
                            5,
                            COALESCE(expected_delivery_minutes, 0)
                            - COALESCE(
                                (SELECT preparation_time_minutes
                                 FROM restaurant_branches WHERE id = $6),
                                0
                            )
                            + COALESCE(
                                $4,
                                preparation_minutes,
                                (SELECT preparation_time_minutes
                                 FROM restaurant_branches WHERE id = $6)
                            )
                        )
                        ELSE expected_delivery_minutes END,
                    expected_delivery_at = CASE WHEN $2 = 'confirmed'
                        THEN NOW() + (
                            GREATEST(
                                5,
                                COALESCE(expected_delivery_minutes, 0)
                                - COALESCE(
                                    (SELECT preparation_time_minutes
                                     FROM restaurant_branches WHERE id = $6),
                                    0
                                )
                                + COALESCE(
                                    $4,
                                    preparation_minutes,
                                    (SELECT preparation_time_minutes
                                     FROM restaurant_branches WHERE id = $6)
                                )
                            ) * INTERVAL '1 minute'
                        )
                        ELSE expected_delivery_at END,
                    rejection_reason = CASE WHEN $2 = 'rejected' THEN $5
                                            WHEN $2 = 'confirmed' THEN NULL
                                            ELSE rejection_reason END,
                    delivered_at = CASE WHEN $2 = 'delivered' THEN NOW() ELSE delivered_at END
                 WHERE id = $1
                 RETURNING id, status,
                           customer_id AS "customerId",
                           restaurant_id AS "restaurantId",
                           captain_id AS "captainId",
                           preparation_minutes AS "preparationMinutes",
                           expected_delivery_minutes AS "expectedDeliveryMinutes",
                           expected_delivery_at AS "expectedDeliveryAt",
                           rejection_reason AS "rejectionReason",
                           delivered_at AS "deliveredAt"`,
                [
                    orderId,
                    status,
                    captainId,
                    preparationMinutes,
                    status === 'rejected' ? note : null,
                    current.branchId,
                ]
            );
            await client.query(
                `INSERT INTO order_status_history
                    (order_id, from_status, to_status, changed_by_user_id, note)
                 VALUES ($1, $2, $3, $4, $5)`,
                [orderId, current.status, status, actor.id, note || null]
            );
            if (role === 'captain' && status === 'assigned_to_captain') {
                await client.query(
                    `UPDATE captains SET availability_status = 'busy', updated_at = NOW()
                     WHERE id = $1`,
                    [actor.captainId]
                );
            } else if (role === 'captain' && status === 'delivered') {
                await client.query(
                    `UPDATE captains SET availability_status = 'available', updated_at = NOW()
                     WHERE id = $1 AND availability_status = 'busy'`,
                    [actor.captainId]
                );
                await client.query(
                    'DELETE FROM driver_locations WHERE captain_id = $1',
                    [actor.captainId]
                );
            }
            if (status === 'rejected') {
                await client.query(
                    `UPDATE payments SET status = 'cancelled', updated_at = NOW()
                     WHERE order_id = $1 AND status = 'pending'`,
                    [orderId]
                );
            }
            if (status === 'delivered' && current.status !== 'delivered') {
                await client.query(
                    `UPDATE payments
                     SET status = 'paid', paid_at = NOW(), updated_at = NOW()
                     WHERE order_id = $1 AND status = 'pending' AND payment_method = 'cash'`,
                    [orderId]
                );

                const detailsRes = await client.query(
                    `SELECT
                        o.id,
                        o.customer_id AS "customerId",
                        o.restaurant_id AS "restaurantId",
                        COALESCE(r.name, o.customer_name) AS "merchantName",
                        o.captain_id AS "captainId",
                        COALESCE(cu.full_name, 'Captain') AS "captainName",
                        COALESCE(o.subtotal_amount, o.total_price, 0) AS "itemsSubtotal",
                        COALESCE(o.merchant_subtotal, o.subtotal_amount, o.total_price, 0) AS "merchantSubtotal",
                        COALESCE(r.contract_commission_rate, 15.00) AS "contractCommissionRate",
                        COALESCE(o.tax_amount, 0) AS "taxAmount",
                        COALESCE(o.delivery_fee, 0) AS "deliveryFee",
                        COALESCE(o.discount_amount, 0) AS "discountAmount",
                        o.currency_code AS "currencyCode",
                        COALESCE(
                            (SELECT payment_method FROM payments WHERE order_id = o.id ORDER BY id DESC LIMIT 1),
                            'cash'
                        ) AS "paymentMethod"
                     FROM orders o
                     LEFT JOIN restaurants r ON r.id = o.restaurant_id
                     LEFT JOIN captains c ON c.id = o.captain_id
                     LEFT JOIN users cu ON cu.id = c.user_id
                     WHERE o.id = $1`,
                    [orderId]
                );
                const orderDetails = detailsRes.rows[0];
                if (orderDetails) {
                    let merchantCommissionRate = Number(orderDetails.contractCommissionRate ?? 15) / 100;
                    if (orderDetails.restaurantId) {
                        const ruleRes = await client.query(
                            `SELECT percentage_rate AS "percentageRate"
                             FROM commission_rules
                             WHERE restaurant_id = $1
                               AND is_active = TRUE
                               AND starts_at <= NOW()
                               AND (ends_at IS NULL OR ends_at > NOW())
                             ORDER BY starts_at DESC, id DESC
                             LIMIT 1`,
                            [orderDetails.restaurantId]
                        );
                        if (ruleRes.rows[0]) {
                            merchantCommissionRate = Number(ruleRes.rows[0].percentageRate) / 100;
                        }
                        const grossAmount = Number(orderDetails.merchantSubtotal ?? orderDetails.itemsSubtotal ?? 0);
                        const commissionAmount = Number((grossAmount * merchantCommissionRate).toFixed(3));
                        await client.query(
                            `INSERT INTO commissions
                                (order_id, restaurant_id, gross_amount, commission_amount, currency_code, status)
                             VALUES ($1, $2, $3, $4, COALESCE($5, 'JOD'), 'pending')
                             ON CONFLICT (order_id, restaurant_id) WHERE restaurant_id IS NOT NULL DO NOTHING`,
                            [
                                orderId,
                                orderDetails.restaurantId,
                                grossAmount,
                                commissionAmount,
                                orderDetails.currencyCode,
                            ]
                        );
                    }

                    const deliveryFee = Number(orderDetails.deliveryFee || 0);
                    let captainShare = orderDetails.captainId ? deliveryFee : 0;
                    if (orderDetails.captainId) {
                        const captainRuleRes = await client.query(
                            `SELECT percentage_rate AS "percentageRate", fixed_amount AS "fixedAmount"
                             FROM commission_rules
                             WHERE captain_id = $1
                               AND is_active = TRUE
                               AND starts_at <= NOW()
                               AND (ends_at IS NULL OR ends_at > NOW())
                             ORDER BY starts_at DESC, id DESC
                             LIMIT 1`,
                            [orderDetails.captainId]
                        );
                        let platformDeliveryFee = 0;
                        if (captainRuleRes.rows[0]) {
                            const rate = Number(captainRuleRes.rows[0].percentageRate || 0) / 100;
                            const fixed = Number(captainRuleRes.rows[0].fixedAmount || 0);
                            platformDeliveryFee = Math.min(deliveryFee, Number((deliveryFee * rate + fixed).toFixed(3)));
                            captainShare = Math.max(0, Number((deliveryFee - platformDeliveryFee).toFixed(3)));
                        }
                        await client.query(
                            `INSERT INTO commissions
                                (order_id, captain_id, gross_amount, commission_amount, currency_code, status)
                             VALUES ($1, $2, $3, $4, COALESCE($5, 'JOD'), 'pending')
                             ON CONFLICT (order_id, captain_id) WHERE captain_id IS NOT NULL DO NOTHING`,
                            [
                                orderId,
                                orderDetails.captainId,
                                deliveryFee,
                                platformDeliveryFee,
                                orderDetails.currencyCode,
                            ]
                        );
                    }

                    const paymentMethod = orderDetails.paymentMethod === 'cash' ? 'COD' : 'ONLINE';
                    await enqueueAccountingEvent(client, {
                        eventType: 'ORDER_COMPLETED',
                        aggregateId: orderId,
                        idempotencyKey: `ORDER_COMPLETED:${orderId}`,
                        endpointPath: '/api/webhooks/order-completed',
                        payload: {
                            orderId: String(orderId),
                            paymentMethod,
                            customerId: orderDetails.customerId ? String(orderDetails.customerId) : null,
                            merchantId: orderDetails.restaurantId ? String(orderDetails.restaurantId) : null,
                            merchantName: orderDetails.merchantName || null,
                            captainId: orderDetails.captainId ? String(orderDetails.captainId) : null,
                            captainName: orderDetails.captainName || null,
                            itemsSubtotal: Number(orderDetails.itemsSubtotal || 0),
                            merchantSubtotal: Number(orderDetails.merchantSubtotal ?? orderDetails.itemsSubtotal ?? 0),
                            taxAmount: Number(orderDetails.taxAmount || 0),
                            deliveryFee,
                            merchantCommissionRate,
                            captainShare,
                            discountAmount: Number(orderDetails.discountAmount || 0),
                        },
                    });
                }
            }
            return update.rows[0];
        }),
        updateCaptainLocation: (orderId, actor, location) => withTransaction(async (client) => {
            const order = await client.query(
                `SELECT id FROM orders
                 WHERE id = $1 AND captain_id = $2
                   AND status IN ('assigned_to_captain', 'picked_up', 'on_the_way')
                 FOR UPDATE`,
                [orderId, actor.captainId]
            );
            if (!order.rows[0]) return null;
            const captain = await client.query(
                `SELECT id FROM captains
                 WHERE id = $1 AND verification_status = 'verified'
                   AND availability_status <> 'suspended'`,
                [actor.captainId]
            );
            if (!captain.rows[0]) return null;
            await client.query(
                'DELETE FROM driver_locations WHERE captain_id = $1',
                [actor.captainId]
            );
            await client.query(
                `INSERT INTO driver_locations
                    (captain_id, latitude, longitude, accuracy_meters)
                 VALUES ($1, $2, $3, $4)`,
                [actor.captainId, location.latitude, location.longitude, location.accuracyMeters]
            );
            return { orderId: String(orderId), recorded: true };
        }),
        getReorderRequest: async (orderId, customerId) => {
            const orderResult = await pool.query(
                `SELECT o.branch_id AS "branchId",
                        COALESCE(o.delivery_address_id, c.default_address_id) AS "addressId",
                        o.order_notes AS "orderNotes"
                 FROM orders o
                 JOIN customers c ON c.id = o.customer_id
                 WHERE o.id = $1 AND o.customer_id = $2`,
                [orderId, customerId]
            );
            const order = orderResult.rows[0];
            if (!order) return null;
            const itemsResult = await pool.query(
                `SELECT product_id AS "productId", quantity,
                        selected_options AS "selectedOptions",
                        special_instructions AS "specialInstructions"
                 FROM order_items WHERE order_id = $1 ORDER BY id`,
                [orderId]
            );
            return {
                ...order,
                items: itemsResult.rows.map((item) => {
                    if (!item.productId) {
                        return { productId: null, quantity: item.quantity, optionIds: [], addonIds: [], specialInstructions: item.specialInstructions };
                    }
                    return {
                        productId: Number(item.productId),
                        quantity: item.quantity,
                        optionIds: (item.selectedOptions || []).filter((entry) => entry.kind === 'option').map((entry) => Number(entry.id)),
                        addonIds: (item.selectedOptions || []).filter((entry) => entry.kind === 'addon').map((entry) => Number(entry.id)),
                        specialInstructions: item.specialInstructions,
                    };
                }),
            };
        },
    };
}

module.exports = { createOrdersRepository };
