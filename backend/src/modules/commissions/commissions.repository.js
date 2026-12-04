const { enqueueAccountingEvent } = require('../../shared/accounting-outbox');
const { withTransaction: runWithTx } = require('../../shared/db-tx');

function createCommissionsRepository(pool) {
    const withTransaction = (work) => runWithTx(pool, work);

    return {
        listRules: async ({ restaurantId = null, captainId = null } = {}) => {
            const result = await pool.query(
                `SELECT
                    cr.id,
                    cr.restaurant_id AS "restaurantId",
                    r.name AS "restaurantName",
                    cr.captain_id AS "captainId",
                    u.full_name AS "captainName",
                    cr.percentage_rate AS "percentageRate",
                    cr.fixed_amount AS "fixedAmount",
                    cr.starts_at AS "startsAt",
                    cr.ends_at AS "endsAt",
                    cr.is_active AS "isActive",
                    cr.created_at AS "createdAt"
                 FROM commission_rules cr
                 LEFT JOIN restaurants r ON r.id = cr.restaurant_id
                 LEFT JOIN captains c ON c.id = cr.captain_id
                 LEFT JOIN users u ON u.id = c.user_id
                 WHERE ($1::BIGINT IS NULL OR cr.restaurant_id = $1)
                   AND ($2::BIGINT IS NULL OR cr.captain_id = $2)
                 ORDER BY cr.is_active DESC, cr.starts_at DESC, cr.id DESC`,
                [restaurantId, captainId]
            );
            return result.rows;
        },

        createRule: async ({ restaurantId = null, captainId = null, percentageRate, fixedAmount, startsAt, endsAt, isActive = true }) => {
            const result = await pool.query(
                `INSERT INTO commission_rules
                    (restaurant_id, captain_id, percentage_rate, fixed_amount, starts_at, ends_at, is_active)
                 VALUES ($1, $2, $3, $4, COALESCE($5::TIMESTAMPTZ, NOW()), $6::TIMESTAMPTZ, $7)
                 RETURNING
                    id,
                    restaurant_id AS "restaurantId",
                    captain_id AS "captainId",
                    percentage_rate AS "percentageRate",
                    fixed_amount AS "fixedAmount",
                    starts_at AS "startsAt",
                    ends_at AS "endsAt",
                    is_active AS "isActive",
                    created_at AS "createdAt"`,
                [restaurantId, captainId, percentageRate, fixedAmount, startsAt || null, endsAt || null, isActive]
            );
            return result.rows[0];
        },

        listCommissions: async ({ restaurantId = null, captainId = null, status = null, limit = 50, offset = 0 } = {}) => {
            const result = await pool.query(
                `SELECT
                    cm.id,
                    cm.order_id AS "orderId",
                    cm.restaurant_id AS "restaurantId",
                    r.name AS "restaurantName",
                    cm.captain_id AS "captainId",
                    u.full_name AS "captainName",
                    cm.gross_amount AS "grossAmount",
                    cm.commission_amount AS "commissionAmount",
                    (cm.gross_amount - cm.commission_amount)::NUMERIC(12, 2) AS "netPayableAmount",
                    cm.currency_code AS "currencyCode",
                    cm.status,
                    cm.created_at AS "createdAt"
                 FROM commissions cm
                 LEFT JOIN restaurants r ON r.id = cm.restaurant_id
                 LEFT JOIN captains c ON c.id = cm.captain_id
                 LEFT JOIN users u ON u.id = c.user_id
                 WHERE ($1::BIGINT IS NULL OR cm.restaurant_id = $1)
                   AND ($2::BIGINT IS NULL OR cm.captain_id = $2)
                   AND ($3::TEXT IS NULL OR cm.status = $3)
                 ORDER BY cm.created_at DESC, cm.id DESC
                 LIMIT $4 OFFSET $5`,
                [restaurantId, captainId, status, limit, offset]
            );
            return result.rows;
        },

        getWalletForEntity: ({ restaurantId = null, captainId = null, currencyCode = 'SAR' }) => withTransaction(async (client) => {
            const walletRes = await client.query(
                `SELECT id, restaurant_id AS "restaurantId", captain_id AS "captainId",
                        currency_code AS "currencyCode", balance, status,
                        created_at AS "createdAt", updated_at AS "updatedAt"
                 FROM wallets
                 WHERE currency_code = $3
                   AND (($1::BIGINT IS NOT NULL AND restaurant_id = $1)
                     OR ($2::BIGINT IS NOT NULL AND captain_id = $2))`,
                [restaurantId, captainId, currencyCode]
            );
            const wallet = walletRes.rows[0] || {
                id: null,
                restaurantId,
                captainId,
                currencyCode,
                balance: '0.00',
                status: 'active',
            };

            let transactions = [];
            if (wallet.id) {
                const txRes = await client.query(
                    `SELECT id, transaction_type AS "transactionType", amount,
                            balance_after AS "balanceAfter",
                            reference_type AS "referenceType",
                            reference_id AS "referenceId",
                            description,
                            created_at AS "createdAt"
                     FROM wallet_transactions
                     WHERE wallet_id = $1
                     ORDER BY created_at DESC, id DESC
                     LIMIT 50`,
                    [wallet.id]
                );
                transactions = txRes.rows;
            }
            return { wallet, transactions };
        }, true),

        listSettlements: async ({ restaurantId = null, captainId = null, status = null, limit = 50, offset = 0 } = {}) => {
            const result = await pool.query(
                `SELECT
                    s.id,
                    s.restaurant_id AS "restaurantId",
                    r.name AS "restaurantName",
                    s.captain_id AS "captainId",
                    u.full_name AS "captainName",
                    s.period_start AS "periodStart",
                    s.period_end AS "periodEnd",
                    s.total_amount AS "totalAmount",
                    s.currency_code AS "currencyCode",
                    s.status,
                    s.external_reference AS "externalReference",
                    s.paid_at AS "paidAt",
                    s.created_at AS "createdAt"
                 FROM settlements s
                 LEFT JOIN restaurants r ON r.id = s.restaurant_id
                 LEFT JOIN captains c ON c.id = s.captain_id
                 LEFT JOIN users u ON u.id = c.user_id
                 WHERE ($1::BIGINT IS NULL OR s.restaurant_id = $1)
                   AND ($2::BIGINT IS NULL OR s.captain_id = $2)
                   AND ($3::TEXT IS NULL OR s.status = $3)
                 ORDER BY s.created_at DESC, s.id DESC
                 LIMIT $4 OFFSET $5`,
                [restaurantId, captainId, status, limit, offset]
            );
            return result.rows;
        },

        createSettlement: ({ restaurantId = null, captainId = null, periodStart, periodEnd, currencyCode = 'JOD' }) => withTransaction(async (client) => {
            const commissionsRes = await client.query(
                `SELECT cm.id,
                        (cm.gross_amount - cm.commission_amount)::NUMERIC(12, 3) AS "netAmount"
                 FROM commissions cm
                 WHERE cm.status = 'pending'
                   AND cm.currency_code = $3
                   AND cm.created_at >= $4::DATE
                   AND cm.created_at < ($5::DATE + INTERVAL '1 day')
                   AND (($1::BIGINT IS NOT NULL AND cm.restaurant_id = $1)
                     OR ($2::BIGINT IS NOT NULL AND cm.captain_id = $2))
                   AND NOT EXISTS (
                       SELECT 1 FROM settlement_items si WHERE si.commission_id = cm.id
                   )
                 ORDER BY cm.id
                 FOR UPDATE`,
                [restaurantId, captainId, currencyCode, periodStart, periodEnd]
            );

            if (commissionsRes.rows.length === 0) {
                return { empty: true };
            }

            let totalFils = 0;
            for (const row of commissionsRes.rows) {
                totalFils += Math.round(Number(row.netAmount) * 1000);
            }
            const totalAmount = (totalFils / 1000).toFixed(3);

            const settlementRes = await client.query(
                `INSERT INTO settlements
                    (restaurant_id, captain_id, period_start, period_end, total_amount, currency_code, status)
                 VALUES ($1, $2, $3::DATE, $4::DATE, $5, $6, 'pending')
                 RETURNING
                    id,
                    restaurant_id AS "restaurantId",
                    captain_id AS "captainId",
                    period_start AS "periodStart",
                    period_end AS "periodEnd",
                    total_amount AS "totalAmount",
                    currency_code AS "currencyCode",
                    status,
                    created_at AS "createdAt"`,
                [restaurantId, captainId, periodStart, periodEnd, totalAmount, currencyCode]
            );
            const settlement = settlementRes.rows[0];

            for (const row of commissionsRes.rows) {
                await client.query(
                    `INSERT INTO settlement_items (settlement_id, commission_id, amount)
                     VALUES ($1, $2, $3)`,
                    [settlement.id, row.id, row.netAmount]
                );
            }

            return {
                ...settlement,
                itemsCount: commissionsRes.rows.length,
            };
        }),

        markSettlementPaid: (settlementId, { externalReference = null } = {}) => withTransaction(async (client) => {
            const existingRes = await client.query(
                `SELECT s.id,
                        s.restaurant_id AS "restaurantId",
                        r.name AS "restaurantName",
                        s.captain_id AS "captainId",
                        u.full_name AS "captainName",
                        s.total_amount AS "totalAmount",
                        s.currency_code AS "currencyCode",
                        s.status
                 FROM settlements s
                 LEFT JOIN restaurants r ON r.id = s.restaurant_id
                 LEFT JOIN captains c ON c.id = s.captain_id
                 LEFT JOIN users u ON u.id = c.user_id
                 WHERE s.id = $1
                 FOR UPDATE OF s`,
                [settlementId]
            );
            const settlement = existingRes.rows[0];
            if (!settlement) return null;
            if (!['pending', 'processing'].includes(settlement.status)) {
                return { invalidStatus: true, currentStatus: settlement.status };
            }

            const updatedRes = await client.query(
                `UPDATE settlements
                 SET status = 'paid',
                     external_reference = COALESCE($2, external_reference),
                     paid_at = NOW()
                 WHERE id = $1
                 RETURNING
                    id,
                    restaurant_id AS "restaurantId",
                    captain_id AS "captainId",
                    total_amount AS "totalAmount",
                    currency_code AS "currencyCode",
                    status,
                    external_reference AS "externalReference",
                    paid_at AS "paidAt"`,
                [settlementId, externalReference]
            );

            await client.query(
                `UPDATE commissions cm
                 SET status = 'settled'
                 FROM settlement_items si
                 WHERE si.commission_id = cm.id
                   AND si.settlement_id = $1`,
                [settlementId]
            );

            const totalAmount = Number(settlement.totalAmount);
            if (totalAmount > 0) {
                let walletRes;
                if (settlement.restaurantId) {
                    walletRes = await client.query(
                        `INSERT INTO wallets (restaurant_id, currency_code, balance)
                         VALUES ($1, $2, 0)
                         ON CONFLICT (restaurant_id, currency_code) WHERE restaurant_id IS NOT NULL
                         DO UPDATE SET updated_at = NOW()
                         RETURNING id, balance`,
                        [settlement.restaurantId, settlement.currencyCode]
                    );
                } else {
                    walletRes = await client.query(
                        `INSERT INTO wallets (captain_id, currency_code, balance)
                         VALUES ($1, $2, 0)
                         ON CONFLICT (captain_id, currency_code) WHERE captain_id IS NOT NULL
                         DO UPDATE SET updated_at = NOW()
                         RETURNING id, balance`,
                        [settlement.captainId, settlement.currencyCode]
                    );
                }
                const wallet = walletRes.rows[0];
                const newBalance = (Number(wallet.balance) + totalAmount).toFixed(2);
                await client.query(
                    `UPDATE wallets SET balance = $2, updated_at = NOW() WHERE id = $1`,
                    [wallet.id, newBalance]
                );
                await client.query(
                    `INSERT INTO wallet_transactions
                        (wallet_id, transaction_type, amount, balance_after, reference_type, reference_id, description)
                     VALUES ($1, 'credit', $2, $3, 'settlement', $4, $5)`,
                    [
                        wallet.id,
                        totalAmount.toFixed(2),
                        newBalance,
                        settlementId,
                        `تسوية مالية رقم #${settlementId}`,
                    ]
                );

                const isMerchant = Boolean(settlement.restaurantId);
                const settlementType = isMerchant ? 'MERCHANT_PAYOUT' : 'CAPTAIN_PAYOUT';
                await enqueueAccountingEvent(client, {
                    eventType: settlementType,
                    aggregateId: settlementId,
                    idempotencyKey: `${settlementType}:${settlementId}`,
                    endpointPath: '/api/webhooks/settlement',
                    payload: {
                        settlementId: String(settlementId),
                        settlementType,
                        partyId: String(isMerchant ? settlement.restaurantId : settlement.captainId),
                        entityId: String(isMerchant ? settlement.restaurantId : settlement.captainId),
                        entityName: isMerchant ? settlement.restaurantName : settlement.captainName,
                        amount: totalAmount,
                    },
                });
            }

            return updatedRes.rows[0];
        }),

        recordCaptainCodDeposit: ({ captainId, amount, mode = 'bank', reference = null }) => withTransaction(async (client) => {
            const capRes = await client.query(
                `SELECT c.id, u.full_name AS "captainName"
                 FROM captains c
                 JOIN users u ON u.id = c.user_id
                 WHERE c.id = $1`,
                [captainId],
            );
            const captain = capRes.rows[0];
            if (!captain) return null;

            const settlementType = mode === 'netting' ? 'CAPTAIN_COD_NETTING' : 'CAPTAIN_COD_DEPOSIT';
            const depositId = reference || `cod-${captainId}-${Date.now()}`;
            const amountStr = Number(amount).toFixed(3);
            const outbox = await enqueueAccountingEvent(client, {
                eventType: settlementType,
                aggregateId: depositId,
                idempotencyKey: `${settlementType}:${depositId}`,
                endpointPath: '/api/webhooks/settlement',
                payload: {
                    settlementId: String(depositId),
                    settlementType,
                    partyId: String(captainId),
                    entityId: String(captainId),
                    entityName: captain.captainName,
                    amount: amountStr,
                },
            });

            return {
                id: outbox?.id || null,
                captainId,
                settlementType,
                amount: amountStr,
                depositId,
            };
        }),

        listOutboxEvents: async ({ status = null, limit = 50 } = {}) => {
            const result = await pool.query(
                `SELECT
                    id,
                    event_type AS "eventType",
                    aggregate_id AS "aggregateId",
                    idempotency_key AS "idempotencyKey",
                    endpoint_path AS "endpointPath",
                    status,
                    attempts,
                    next_attempt_at AS "nextAttemptAt",
                    last_error AS "lastError",
                    sent_at AS "sentAt",
                    created_at AS "createdAt"
                 FROM accounting_outbox
                 WHERE ($1::TEXT IS NULL OR status = $1)
                 ORDER BY id DESC
                 LIMIT $2`,
                [status, limit]
            );
            return result.rows;
        },
    };
}

module.exports = { createCommissionsRepository };
