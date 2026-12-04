function createCatalogRepository(pool) {
    return {
        listRestaurants: async ({ latitude, longitude, type, status, city, search }) => {
            const result = await pool.query(
                `SELECT r.id AS "restaurantId", b.id AS "branchId",
                        r.name, r.restaurant_type AS "restaurantType",
                        s.category, b.name AS "branchName", b.city,
                        b.address_line AS "addressLine", b.latitude, b.longitude,
                        b.is_open AS "isOpen", b.delivery_radius_km AS "deliveryRadiusKm"
                 FROM restaurants r
                 JOIN restaurant_branches b ON b.restaurant_id = r.id
                 LEFT JOIN stores s ON s.id = b.legacy_store_id
                 WHERE r.status = 'active' AND b.is_active = TRUE
                   AND ($1::DOUBLE PRECISION IS NULL OR EXISTS (
                       SELECT 1
                       FROM delivery_zones z
                       WHERE z.branch_id = b.id AND z.is_active = TRUE
                         AND 6371000 * 2 * ASIN(SQRT(
                             POWER(SIN(RADIANS($1 - z.center_latitude) / 2), 2)
                             + COS(RADIANS($1)) * COS(RADIANS(z.center_latitude))
                             * POWER(SIN(RADIANS($2 - z.center_longitude) / 2), 2)
                         )) <= z.radius_meters
                   ))
                   AND ($3::TEXT IS NULL OR r.restaurant_type = $3)
                   AND ($4::TEXT IS NULL OR ($4 = 'open' AND b.is_open)
                        OR ($4 = 'closed' AND NOT b.is_open))
                   AND ($5::TEXT IS NULL OR LOWER(b.city) = LOWER($5))
                   AND ($6::TEXT IS NULL OR (
                       r.name ILIKE '%' || $6 || '%'
                       OR b.name ILIKE '%' || $6 || '%'
                       OR b.city ILIKE '%' || $6 || '%'
                   ))
                 ORDER BY b.is_open DESC, r.name, b.name, b.id`,
                [latitude, longitude, type, status, city, search]
            );
            return result.rows;
        },
        findMenuLocation: async (restaurantId, branchId) => {
            const result = await pool.query(
                `SELECT r.id AS "restaurantId", r.name AS "restaurantName",
                        r.restaurant_type AS "restaurantType", r.status AS "restaurantStatus",
                        b.id AS "branchId", b.name AS "branchName", b.city,
                        b.address_line AS "addressLine", b.latitude, b.longitude,
                        b.is_open AS "isOpen", b.is_active AS "isActive",
                        b.preparation_time_minutes AS "preparationTimeMinutes"
                 FROM restaurants r
                 JOIN restaurant_branches b ON b.restaurant_id = r.id
                 WHERE r.id = $1 AND b.id = $2`,
                [restaurantId, branchId]
            );
            return result.rows[0] || null;
        },
        listCategories: async (restaurantId) => {
            const result = await pool.query(
                `SELECT id, name, sort_order AS "sortOrder"
                 FROM product_categories
                 WHERE restaurant_id = $1 AND is_active = TRUE
                 ORDER BY sort_order, id`,
                [restaurantId]
            );
            return result.rows;
        },
        listProducts: async (restaurantId) => {
            const result = await pool.query(
                `SELECT p.id, p.category_id AS "categoryId", p.name, p.description,
                        p.image_url AS "imageUrl", p.price, p.currency_code AS "currencyCode"
                 FROM products p
                 LEFT JOIN product_categories c ON c.id = p.category_id
                 WHERE p.restaurant_id = $1 AND p.is_available = TRUE
                   AND (p.inventory_quantity IS NULL OR p.inventory_quantity > 0)
                   AND (p.category_id IS NULL OR c.is_active = TRUE)
                 ORDER BY c.sort_order NULLS LAST, p.id`,
                [restaurantId]
            );
            return result.rows;
        },
        listProductChoices: async (restaurantId) => {
            const options = await pool.query(
                `SELECT link.product_id AS "productId",
                        g.id AS "groupId", g.name, g.selection_type AS "selectionType",
                        g.min_selections AS "minSelections", g.max_selections AS "maxSelections",
                        g.is_required AS "isRequired",
                        COALESCE(JSON_AGG(JSON_BUILD_OBJECT(
                            'id', o.id, 'name', o.name, 'priceDelta', o.price_delta
                        ) ORDER BY o.sort_order, o.id)
                        FILTER (WHERE o.id IS NOT NULL), '[]'::JSON) AS options
                 FROM product_option_group_products link
                 JOIN product_option_groups g ON g.id = link.option_group_id
                 LEFT JOIN product_options o ON o.option_group_id = g.id AND o.is_available = TRUE
                 WHERE g.restaurant_id = $1
                 GROUP BY link.product_id, g.id
                 ORDER BY link.product_id, g.id`,
                [restaurantId]
            );
            const addons = await pool.query(
                `SELECT link.product_id AS "productId",
                        g.id AS "groupId", g.name,
                        g.min_selections AS "minSelections", g.max_selections AS "maxSelections",
                        COALESCE(JSON_AGG(JSON_BUILD_OBJECT(
                            'id', a.id, 'name', a.name, 'price', a.price
                        ) ORDER BY a.id)
                        FILTER (WHERE a.id IS NOT NULL), '[]'::JSON) AS addons
                 FROM product_addon_group_products link
                 JOIN product_addon_groups g ON g.id = link.addon_group_id
                 LEFT JOIN product_addons a ON a.addon_group_id = g.id AND a.is_available = TRUE
                 WHERE g.restaurant_id = $1
                 GROUP BY link.product_id, g.id
                 ORDER BY link.product_id, g.id`,
                [restaurantId]
            );
            return { options: options.rows, addons: addons.rows };
        },
        listOffers: async (restaurantId) => {
            const result = await pool.query(
                `SELECT id, title, description, discount_type AS "discountType",
                        discount_value AS "discountValue", starts_at AS "startsAt",
                        ends_at AS "endsAt"
                 FROM offers
                 WHERE restaurant_id = $1 AND is_active = TRUE
                   AND starts_at <= NOW() AND ends_at > NOW()
                 ORDER BY discount_value DESC, id`,
                [restaurantId]
            );
            return result.rows;
        },
    };
}

module.exports = { createCatalogRepository };
