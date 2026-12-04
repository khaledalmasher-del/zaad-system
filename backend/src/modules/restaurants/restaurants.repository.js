function createRestaurantsRepository(pool) {
    return {
        updateRestaurantStatus: async (restaurantId, status) => {
            const result = await pool.query(
                `UPDATE restaurants
                 SET status = $2, updated_at = NOW()
                 WHERE id = $1
                 RETURNING id, name, slug, status, updated_at AS "updatedAt"`,
                [restaurantId, status]
            );
            return result.rows[0] || null;
        },

        listOffers: async ({ restaurantId = null, isActive = null, limit = 50, offset = 0 } = {}) => {
            const result = await pool.query(
                `SELECT
                    o.id,
                    o.restaurant_id AS "restaurantId",
                    r.name AS "restaurantName",
                    o.title,
                    o.description,
                    o.discount_type AS "discountType",
                    o.discount_value AS "discountValue",
                    o.starts_at AS "startsAt",
                    o.ends_at AS "endsAt",
                    o.is_active AS "isActive",
                    o.created_at AS "createdAt"
                 FROM offers o
                 JOIN restaurants r ON r.id = o.restaurant_id
                 WHERE ($1::BIGINT IS NULL OR o.restaurant_id = $1)
                   AND ($2::BOOLEAN IS NULL OR o.is_active = $2)
                 ORDER BY o.is_active DESC, o.starts_at DESC, o.id DESC
                 LIMIT $3 OFFSET $4`,
                [restaurantId, isActive, limit, offset]
            );
            return result.rows;
        },

        createOffer: async ({ restaurantId, title, description = null, discountType, discountValue, startsAt, endsAt, isActive = true }) => {
            const result = await pool.query(
                `INSERT INTO offers
                    (restaurant_id, title, description, discount_type, discount_value, starts_at, ends_at, is_active)
                 VALUES ($1, $2, $3, $4, $5, $6::TIMESTAMPTZ, $7::TIMESTAMPTZ, $8)
                 RETURNING
                    id,
                    restaurant_id AS "restaurantId",
                    title,
                    description,
                    discount_type AS "discountType",
                    discount_value AS "discountValue",
                    starts_at AS "startsAt",
                    ends_at AS "endsAt",
                    is_active AS "isActive",
                    created_at AS "createdAt"`,
                [restaurantId, title, description, discountType, discountValue, startsAt, endsAt, isActive]
            );
            return result.rows[0];
        },

        updateOffer: async (offerId, restaurantIdScope, { title = null, description = undefined, isActive = null, endsAt = null }) => {
            const result = await pool.query(
                `UPDATE offers
                 SET title = COALESCE($3, title),
                     description = CASE WHEN $4::TEXT IS NULL THEN description ELSE $4 END,
                     is_active = COALESCE($5, is_active),
                     ends_at = COALESCE($6::TIMESTAMPTZ, ends_at)
                 WHERE id = $1
                   AND ($2::BIGINT IS NULL OR restaurant_id = $2)
                 RETURNING
                    id,
                    restaurant_id AS "restaurantId",
                    title,
                    description,
                    discount_type AS "discountType",
                    discount_value AS "discountValue",
                    starts_at AS "startsAt",
                    ends_at AS "endsAt",
                    is_active AS "isActive"`,
                [
                    offerId,
                    restaurantIdScope,
                    title,
                    description === undefined ? null : description,
                    isActive,
                    endsAt,
                ]
            );
            return result.rows[0] || null;
        },
    };
}

module.exports = { createRestaurantsRepository };
