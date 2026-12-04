function createAddressesRepository(pool) {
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

    async function setDefault(client, customerId, addressId) {
        await client.query(
            'UPDATE customer_addresses SET is_default = FALSE WHERE customer_id = $1 AND is_default',
            [customerId]
        );
        await client.query(
            'UPDATE customer_addresses SET is_default = TRUE WHERE customer_id = $1 AND id = $2',
            [customerId, addressId]
        );
        await client.query(
            'UPDATE customers SET default_address_id = $2, updated_at = NOW() WHERE id = $1',
            [customerId, addressId]
        );
    }

    return {
        list: async (customerId) => {
            const result = await pool.query(
                `SELECT id, label, recipient_name AS "recipientName",
                        recipient_phone AS "recipientPhone", address_line AS "addressLine",
                        city, latitude, longitude, delivery_instructions AS "deliveryInstructions",
                        is_default AS "isDefault", created_at AS "createdAt"
                 FROM customer_addresses
                 WHERE customer_id = $1
                 ORDER BY is_default DESC, created_at DESC, id DESC`,
                [customerId]
            );
            return result.rows;
        },
        create: (customerId, address) => withTransaction(async (client) => {
            await client.query('SELECT id FROM customers WHERE id = $1 FOR UPDATE', [customerId]);
            const result = await client.query(
                `INSERT INTO customer_addresses
                    (customer_id, label, recipient_name, recipient_phone, address_line,
                     city, latitude, longitude, delivery_instructions, is_default)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, FALSE)
                 RETURNING id, label, recipient_name AS "recipientName",
                           recipient_phone AS "recipientPhone", address_line AS "addressLine",
                           city, latitude, longitude,
                           delivery_instructions AS "deliveryInstructions",
                           is_default AS "isDefault", created_at AS "createdAt"`,
                [
                    customerId,
                    address.label,
                    address.recipientName,
                    address.recipientPhone,
                    address.addressLine,
                    address.city,
                    address.latitude,
                    address.longitude,
                    address.deliveryInstructions,
                ]
            );
            if (address.isDefault) {
                await setDefault(client, customerId, result.rows[0].id);
                result.rows[0].isDefault = true;
            }
            return result.rows[0];
        }),
        update: (customerId, addressId, address) => withTransaction(async (client) => {
            await client.query('SELECT id FROM customers WHERE id = $1 FOR UPDATE', [customerId]);
            const result = await client.query(
                `UPDATE customer_addresses
                 SET label = $3, recipient_name = $4, recipient_phone = $5,
                     address_line = $6, city = $7, latitude = $8, longitude = $9,
                     delivery_instructions = $10
                 WHERE customer_id = $1 AND id = $2
                 RETURNING id, label, recipient_name AS "recipientName",
                           recipient_phone AS "recipientPhone", address_line AS "addressLine",
                           city, latitude, longitude,
                           delivery_instructions AS "deliveryInstructions",
                           is_default AS "isDefault", created_at AS "createdAt"`,
                [
                    customerId,
                    addressId,
                    address.label,
                    address.recipientName,
                    address.recipientPhone,
                    address.addressLine,
                    address.city,
                    address.latitude,
                    address.longitude,
                    address.deliveryInstructions,
                ]
            );
            const updated = result.rows[0];
            if (updated && address.isDefault) {
                await setDefault(client, customerId, addressId);
                updated.isDefault = true;
            }
            return updated || null;
        }),
        setDefault: (customerId, addressId) => withTransaction(async (client) => {
            await client.query('SELECT id FROM customers WHERE id = $1 FOR UPDATE', [customerId]);
            const result = await client.query(
                'SELECT id FROM customer_addresses WHERE customer_id = $1 AND id = $2',
                [customerId, addressId]
            );
            if (!result.rows[0]) return null;
            await setDefault(client, customerId, addressId);
            return { id: String(addressId), isDefault: true };
        }),
        delete: (customerId, addressId) => withTransaction(async (client) => {
            await client.query('SELECT id FROM customers WHERE id = $1 FOR UPDATE', [customerId]);
            const result = await client.query(
                'DELETE FROM customer_addresses WHERE customer_id = $1 AND id = $2 RETURNING id',
                [customerId, addressId]
            );
            return result.rows[0] || null;
        }),
    };
}

module.exports = { createAddressesRepository };
