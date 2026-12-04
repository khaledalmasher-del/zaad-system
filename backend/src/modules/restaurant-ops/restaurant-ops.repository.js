function createRestaurantOpsRepository(pool) {
    async function getProduct(restaurantId, productId) {
        const result = await pool.query(
            `${PRODUCT_SELECT} WHERE p.restaurant_id = $1 AND p.id = $2`,
            [restaurantId, productId]
        );
        const product = result.rows[0];
        return product
            ? { ...product, id: String(product.id), categoryId: product.categoryId === null
                ? null
                : String(product.categoryId) }
            : null;
    }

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

    const PRODUCT_SELECT = `SELECT p.id, p.category_id AS "categoryId",
        p.name, p.description, p.image_url AS "imageUrl", p.sku, p.price,
        COALESCE(p.merchant_price, p.price) AS "merchantPrice",
        p.currency_code AS "currencyCode", p.is_available AS "isAvailable",
        p.inventory_quantity AS "inventoryQuantity"
        FROM products p`;

    return {
        listBranches: async (restaurantId) => {
            const result = await pool.query(
                `SELECT id, name, address_line AS "addressLine", city,
                        is_open AS "isOpen", is_active AS "isActive",
                        preparation_time_minutes AS "preparationTimeMinutes"
                 FROM restaurant_branches
                 WHERE restaurant_id = $1
                 ORDER BY id`,
                [restaurantId]
            );
            const hours = await pool.query(
                `SELECT branch_id AS "branchId", weekday,
                        opens_at AS "opensAt", closes_at AS "closesAt",
                        is_closed AS "isClosed"
                 FROM restaurant_branch_hours
                 WHERE branch_id = ANY($1::BIGINT[])
                 ORDER BY branch_id, weekday`,
                [result.rows.map((branch) => branch.id)]
            );
            const byBranch = new Map();
            for (const day of hours.rows) {
                const list = byBranch.get(String(day.branchId)) || [];
                list.push(day);
                byBranch.set(String(day.branchId), list);
            }
            return result.rows.map((branch) => ({
                ...branch,
                id: String(branch.id),
                openingHours: byBranch.get(String(branch.id)) || [],
            }));
        },
        updateBranch: (restaurantId, branchId, input) => pool.query(
            `UPDATE restaurant_branches
             SET is_open = CASE WHEN $3::BOOLEAN IS NULL THEN is_open
                                ELSE $3 AND is_active END,
                 preparation_time_minutes = COALESCE($4, preparation_time_minutes),
                 updated_at = NOW()
             WHERE id = $1 AND restaurant_id = $2
               AND ($3::BOOLEAN IS NULL OR is_active = TRUE OR $3 = FALSE)
             RETURNING id, is_open AS "isOpen",
                       preparation_time_minutes AS "preparationTimeMinutes"`,
            [branchId, restaurantId, input.isOpen ?? null, input.preparationTimeMinutes ?? null]
        ).then((result) => result.rows[0] || null),
        updateBranchHours: (restaurantId, branchId, hours) => withTransaction(async (client) => {
            const branch = await client.query(
                `SELECT id FROM restaurant_branches
                 WHERE id = $1 AND restaurant_id = $2
                 FOR UPDATE`,
                [branchId, restaurantId]
            );
            if (!branch.rows[0]) return null;
            await client.query('DELETE FROM restaurant_branch_hours WHERE branch_id = $1', [branchId]);
            for (const day of hours) {
                await client.query(
                    `INSERT INTO restaurant_branch_hours
                        (branch_id, weekday, opens_at, closes_at, is_closed)
                     VALUES ($1, $2, $3, $4, $5)`,
                    [
                        branchId,
                        day.weekday,
                        day.isClosed ? null : day.opensAt,
                        day.isClosed ? null : day.closesAt,
                        day.isClosed,
                    ]
                );
            }
            return { branchId: String(branchId), openingHours: hours };
        }),
        listCategories: async (restaurantId) => {
            const result = await pool.query(
                `SELECT id, name, sort_order AS "sortOrder"
                 FROM product_categories
                 WHERE restaurant_id = $1 AND is_active = TRUE
                 ORDER BY sort_order, id`,
                [restaurantId]
            );
            return result.rows.map((category) => ({ ...category, id: String(category.id) }));
        },
        createCategory: async (restaurantId, name) => {
            const result = await pool.query(
                `INSERT INTO product_categories (restaurant_id, name)
                 VALUES ($1, $2)
                 RETURNING id, name, sort_order AS "sortOrder"`,
                [restaurantId, name]
            );
            return { ...result.rows[0], id: String(result.rows[0].id) };
        },
        listProducts: async (restaurantId) => {
            const result = await pool.query(
                `${PRODUCT_SELECT}
                 LEFT JOIN product_categories c ON c.id = p.category_id
                 WHERE p.restaurant_id = $1
                 ORDER BY c.sort_order NULLS LAST, p.id`,
                [restaurantId]
            );
            return result.rows.map((product) => ({
                ...product,
                id: String(product.id),
                categoryId: product.categoryId === null ? null : String(product.categoryId),
            }));
        },
        createProduct: async (restaurantId, input) => {
            const result = await pool.query(
                `INSERT INTO products
                    (restaurant_id, category_id, name, description, image_url, sku, price,
                     merchant_price, currency_code, is_available, inventory_quantity)
                 SELECT $1, $2, $3, $4, $5, $6, $7, $7, $8, $9, $10
                 WHERE $2::BIGINT IS NULL OR EXISTS (
                     SELECT 1 FROM product_categories
                     WHERE id = $2 AND restaurant_id = $1 AND is_active = TRUE
                 )
                 RETURNING id`,
                [
                    restaurantId,
                    input.categoryId,
                    input.name,
                    input.description,
                    input.imageUrl,
                    input.sku,
                    input.price,
                    input.currencyCode,
                    input.isAvailable,
                    input.inventoryQuantity,
                ]
            );
            if (!result.rows[0]) return null;
            return getProduct(restaurantId, result.rows[0].id);
        },
        updateProduct: async (restaurantId, productId, input) => {
            const result = await pool.query(
                `UPDATE products p
                 SET category_id = $3, name = $4, description = $5, image_url = $6, sku = $7,
                     price = CASE WHEN p.price = COALESCE(p.merchant_price, p.price) THEN $8 ELSE p.price END,
                     merchant_price = $8,
                     currency_code = $9, is_available = $10,
                     inventory_quantity = $11, updated_at = NOW()
                 WHERE p.id = $1 AND p.restaurant_id = $2
                   AND ($3::BIGINT IS NULL OR EXISTS (
                       SELECT 1 FROM product_categories c
                       WHERE c.id = $3 AND c.restaurant_id = $2 AND c.is_active = TRUE
                   ))
                 RETURNING p.id`,
                [
                    productId,
                    restaurantId,
                    input.categoryId,
                    input.name,
                    input.description,
                    input.imageUrl,
                    input.sku,
                    input.price,
                    input.currencyCode,
                    input.isAvailable,
                    input.inventoryQuantity,
                ]
            );
            if (!result.rows[0]) return null;
            return getProduct(restaurantId, productId);
        },
        dashboard: async (restaurantId, from, to, branchId) => {
            const result = await pool.query(
                `SELECT COUNT(*)::INTEGER AS "ordersCount",
                        COUNT(*) FILTER (WHERE o.status = 'delivered')::INTEGER AS "completedCount",
                        COUNT(*) FILTER (WHERE o.status IN ('cancelled', 'rejected'))::INTEGER AS "cancelledCount",
                        COUNT(*) FILTER (WHERE o.status IN ('pending', 'confirmed', 'preparing', 'ready_for_pickup'))::INTEGER
                            AS "activeCount",
                        COALESCE(SUM(COALESCE(o.merchant_subtotal, o.subtotal_amount, 0)) FILTER (WHERE o.status = 'delivered'), 0)::NUMERIC(14,3)
                            AS "merchantGrossTotal",
                        COALESCE(SUM(
                            COALESCE(
                                cm.commission_amount,
                                ROUND(COALESCE(o.merchant_subtotal, o.subtotal_amount, 0) * COALESCE(r.contract_commission_rate, 15.00) / 100, 3)
                            )
                        ) FILTER (WHERE o.status = 'delivered'), 0)::NUMERIC(14,3) AS "commissionTotal",
                        COALESCE(SUM(
                            COALESCE(o.merchant_subtotal, o.subtotal_amount, 0)
                            - COALESCE(
                                cm.commission_amount,
                                ROUND(COALESCE(o.merchant_subtotal, o.subtotal_amount, 0) * COALESCE(r.contract_commission_rate, 15.00) / 100, 3)
                            )
                        ) FILTER (WHERE o.status = 'delivered'), 0)::NUMERIC(14,3) AS "salesTotal",
                        COALESCE(AVG(
                            COALESCE(o.merchant_subtotal, o.subtotal_amount, 0)
                            - COALESCE(
                                cm.commission_amount,
                                ROUND(COALESCE(o.merchant_subtotal, o.subtotal_amount, 0) * COALESCE(r.contract_commission_rate, 15.00) / 100, 3)
                            )
                        ) FILTER (WHERE o.status = 'delivered'), 0)::NUMERIC(14,3) AS "averageOrderValue",
                        COALESCE(MAX(r.contract_commission_rate), 15.00)::NUMERIC(5,2) AS "contractCommissionRate"
                 FROM orders o
                 LEFT JOIN restaurants r ON r.id = o.restaurant_id
                 LEFT JOIN commissions cm ON cm.order_id = o.id AND cm.restaurant_id = o.restaurant_id
                 WHERE o.restaurant_id = $1
                   AND o.created_at >= $2::DATE
                   AND o.created_at < ($3::DATE + INTERVAL '1 day')
                   AND ($4::BIGINT IS NULL OR o.branch_id = $4)`,
                [restaurantId, from, to, branchId]
            );
            return result.rows[0];
        },
        listReviews: async (restaurantId) => {
            const result = await pool.query(
                `SELECT rv.id, rv.order_id AS "orderId", rv.rating, rv.comment,
                        rv.restaurant_reply AS "restaurantReply",
                        rv.restaurant_replied_at AS "restaurantRepliedAt",
                        rv.created_at AS "createdAt", u.full_name AS "customerName"
                 FROM reviews rv
                 JOIN customers c ON c.id = rv.customer_id
                 JOIN users u ON u.id = c.user_id
                 WHERE rv.restaurant_id = $1
                 ORDER BY rv.created_at DESC, rv.id DESC
                 LIMIT 100`,
                [restaurantId]
            );
            return result.rows.map((review) => ({ ...review, id: String(review.id) }));
        },
        replyToReview: async (restaurantId, reviewId, reply) => {
            const result = await pool.query(
                `UPDATE reviews
                 SET restaurant_reply = $3, restaurant_replied_at = NOW()
                 WHERE id = $1 AND restaurant_id = $2
                 RETURNING id, restaurant_reply AS "restaurantReply",
                           restaurant_replied_at AS "restaurantRepliedAt"`,
                [reviewId, restaurantId, reply]
            );
            return result.rows[0] ? { ...result.rows[0], id: String(result.rows[0].id) } : null;
        },
        listQuickReplies: async (restaurantId) => {
            const result = await pool.query(
                `SELECT id, reply_type AS "replyType", content
                 FROM restaurant_quick_replies
                 WHERE restaurant_id = $1
                 ORDER BY reply_type, id`,
                [restaurantId]
            );
            return result.rows.map((reply) => ({ ...reply, id: String(reply.id) }));
        },
        createQuickReply: async (restaurantId, replyType, content) => {
            const result = await pool.query(
                `INSERT INTO restaurant_quick_replies (restaurant_id, reply_type, content)
                 VALUES ($1, $2, $3)
                 ON CONFLICT (restaurant_id, reply_type, content) DO NOTHING
                 RETURNING id, reply_type AS "replyType", content`,
                [restaurantId, replyType, content]
            );
            return result.rows[0] ? { ...result.rows[0], id: String(result.rows[0].id) } : null;
        },
        deleteQuickReply: async (restaurantId, replyId) => {
            const result = await pool.query(
                'DELETE FROM restaurant_quick_replies WHERE id = $1 AND restaurant_id = $2',
                [replyId, restaurantId]
            );
            return result.rowCount > 0;
        },
        consumeNotifications: (restaurantId) => withTransaction(async (client) => {
            const result = await client.query(
                `WITH unread AS (
                     SELECT id FROM notifications
                     WHERE user_id = (
                         SELECT owner_user_id FROM restaurants WHERE id = $1
                     )
                       AND notification_type = 'new_order'
                       AND read_at IS NULL
                     ORDER BY created_at, id
                     LIMIT 20
                     FOR UPDATE SKIP LOCKED
                 ), marked AS (
                     UPDATE notifications
                     SET read_at = NOW()
                     WHERE id IN (SELECT id FROM unread)
                     RETURNING id, title, body, payload, created_at AS "createdAt"
                 )
                 SELECT * FROM marked ORDER BY "createdAt", id`,
                [restaurantId]
            );
            return result.rows;
        }),
    };
}

module.exports = { createRestaurantOpsRepository };
