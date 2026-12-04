function createBranchesRepository(pool) {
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

    async function insertHours(client, branchId, hours) {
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
    }

    async function insertZones(client, branchId, zones) {
        for (const zone of zones) {
            await client.query(
                `INSERT INTO delivery_zones
                    (branch_id, name, center_latitude, center_longitude,
                     radius_meters, delivery_fee, minimum_order_amount, is_active)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
                [
                    branchId,
                    zone.name,
                    zone.latitude,
                    zone.longitude,
                    zone.radiusMeters,
                    zone.deliveryFee,
                    zone.minimumOrderAmount,
                    zone.isActive,
                ]
            );
        }
    }

    return {
        listRestaurants: async () => {
            const result = await pool.query(
                `SELECT r.id, r.name, r.status,
                        COALESCE((
                            SELECT JSON_AGG(JSON_BUILD_OBJECT(
                                'id', b.id,
                                'name', b.name,
                                'addressLine', b.address_line,
                                'city', b.city,
                                'latitude', b.latitude,
                                'longitude', b.longitude,
                                'deliveryRadiusKm', b.delivery_radius_km,
                                'isOpen', b.is_open,
                                'isActive', b.is_active,
                                'openingHours', COALESCE((
                                    SELECT JSON_AGG(JSON_BUILD_OBJECT(
                                        'weekday', h.weekday,
                                        'opensAt', h.opens_at,
                                        'closesAt', h.closes_at,
                                        'isClosed', h.is_closed
                                    ) ORDER BY h.weekday)
                                    FROM restaurant_branch_hours h
                                    WHERE h.branch_id = b.id
                                ), '[]'::JSON),
                                'deliveryZones', COALESCE((
                                    SELECT JSON_AGG(JSON_BUILD_OBJECT(
                                        'id', z.id,
                                        'name', z.name,
                                        'latitude', z.center_latitude,
                                        'longitude', z.center_longitude,
                                        'radiusMeters', z.radius_meters,
                                        'deliveryFee', z.delivery_fee,
                                        'minimumOrderAmount', z.minimum_order_amount,
                                        'isActive', z.is_active
                                    ) ORDER BY z.id)
                                    FROM delivery_zones z
                                    WHERE z.branch_id = b.id
                                ), '[]'::JSON)
                            ) ORDER BY b.id)
                            FROM restaurant_branches b
                            WHERE b.restaurant_id = r.id
                        ), '[]'::JSON) AS branches
                 FROM restaurants r
                 ORDER BY r.name, r.id`
            );
            return result.rows;
        },
        create: (restaurantId, branch) => withTransaction(async (client) => {
            const restaurant = await client.query(
                'SELECT id FROM restaurants WHERE id = $1 FOR UPDATE',
                [restaurantId]
            );
            if (!restaurant.rows[0]) return null;
            const store = await client.query(
                `INSERT INTO stores (name, category, is_open)
                 VALUES ($1, 'مطعم', $2)
                 RETURNING id`,
                [branch.name, branch.isActive && branch.isOpen]
            );
            const result = await client.query(
                `INSERT INTO restaurant_branches
                    (restaurant_id, name, address_line, city, latitude, longitude,
                     delivery_radius_km, legacy_store_id, is_open, is_active)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                 RETURNING id`,
                [
                    restaurantId,
                    branch.name,
                    branch.addressLine,
                    branch.city,
                    branch.latitude,
                    branch.longitude,
                    branch.deliveryRadiusKm,
                    store.rows[0].id,
                    branch.isOpen,
                    branch.isActive,
                ]
            );
            const branchId = result.rows[0].id;
            await insertHours(client, branchId, branch.openingHours);
            await insertZones(client, branchId, branch.deliveryZones);
            return { id: String(branchId), restaurantId: String(restaurantId) };
        }),
        update: (branchId, branch) => withTransaction(async (client) => {
            const result = await client.query(
                `UPDATE restaurant_branches
                 SET name = $2, address_line = $3, city = $4, latitude = $5, longitude = $6,
                     delivery_radius_km = $7, is_open = $8, is_active = $9,
                     updated_at = NOW()
                 WHERE id = $1
                 RETURNING id, restaurant_id AS "restaurantId", legacy_store_id AS "legacyStoreId"`,
                [
                    branchId,
                    branch.name,
                    branch.addressLine,
                    branch.city,
                    branch.latitude,
                    branch.longitude,
                    branch.deliveryRadiusKm,
                    branch.isActive && branch.isOpen,
                    branch.isActive,
                ]
            );
            const updated = result.rows[0];
            if (!updated) return null;
            if (updated.legacyStoreId) {
                await client.query(
                    'UPDATE stores SET name = $2, is_open = $3 WHERE id = $1',
                    [updated.legacyStoreId, branch.name, branch.isActive && branch.isOpen]
                );
            }
            await client.query('DELETE FROM restaurant_branch_hours WHERE branch_id = $1', [branchId]);
            await insertHours(client, branchId, branch.openingHours);
            await client.query('DELETE FROM delivery_zones WHERE branch_id = $1', [branchId]);
            await insertZones(client, branchId, branch.deliveryZones);
            return { id: String(updated.id), restaurantId: String(updated.restaurantId) };
        }),
    };
}

module.exports = { createBranchesRepository };
