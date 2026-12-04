'use strict';

const { withTransaction } = require('../../shared/db-tx');

function createPaymentsRepository(pool) {
    return {
        async getOrderForPayment(orderId, customerId) {
            const { rows } = await pool.query(
                `SELECT id, customer_id AS "customerId", total_price AS "totalAmount",
                        currency_code AS "currencyCode", status
                 FROM orders
                 WHERE id = $1 AND customer_id = $2`,
                [orderId, customerId],
            );
            return rows[0] || null;
        },

        async createPaymentRecord({ orderId, provider, amount, currencyCode, externalReference }) {
            const { rows } = await pool.query(
                `INSERT INTO payments (
                    order_id, payment_method, status, amount, currency_code,
                    provider_reference, idempotency_key
                 )
                 VALUES ($1, 'card', 'pending', $2, $3, $4, $4)
                 RETURNING id, order_id AS "orderId", payment_method AS "paymentMethod",
                           status, amount, currency_code AS "currencyCode",
                           provider_reference AS "externalReference"`,
                [orderId, amount, currencyCode, externalReference],
            );
            return rows[0] ? { ...rows[0], provider } : null;
        },

        async markPaymentByWebhook({ externalReference, status }) {
            return withTransaction(pool, async (client) => {
                const existing = await client.query(
                    `SELECT id, order_id AS "orderId", payment_method AS "paymentMethod",
                            status, amount, currency_code AS "currencyCode",
                            provider_reference AS "externalReference"
                     FROM payments
                     WHERE provider_reference = $1
                     FOR UPDATE`,
                    [externalReference],
                );
                const current = existing.rows[0] || null;
                if (!current) {
                    return null;
                }
                if (current.status === 'paid') {
                    return { ...current, idempotent: true };
                }

                const { rows } = await client.query(
                    `UPDATE payments
                     SET status = $1,
                         paid_at = CASE WHEN $1 = 'paid' THEN COALESCE(paid_at, NOW()) ELSE paid_at END,
                         updated_at = NOW()
                     WHERE id = $2
                     RETURNING id, order_id AS "orderId", payment_method AS "paymentMethod",
                               status, amount, currency_code AS "currencyCode",
                               provider_reference AS "externalReference"`,
                    [status, current.id],
                );
                return rows[0] || null;
            });
        },
    };
}

module.exports = { createPaymentsRepository };
