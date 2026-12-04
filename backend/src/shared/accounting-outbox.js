'use strict';

const AppError = require('./app-error');

const MAX_ATTEMPTS = 10;
const REQUEST_TIMEOUT_MS = 8000;

async function fetchWithTimeout(url, options) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
        return await fetch(url, { ...options, signal: controller.signal });
    } finally {
        clearTimeout(timer);
    }
}

async function enqueueAccountingEvent(client, {
    eventType,
    aggregateId,
    idempotencyKey,
    endpointPath,
    payload,
}) {
    const result = await client.query(
        `INSERT INTO accounting_outbox
            (event_type, aggregate_id, idempotency_key, endpoint_path, payload)
         VALUES ($1, $2, $3, $4, $5::jsonb)
         ON CONFLICT (idempotency_key) DO NOTHING
         RETURNING id`,
        [
            eventType,
            String(aggregateId),
            idempotencyKey,
            endpointPath,
            JSON.stringify(payload),
        ]
    );
    return result.rows[0] || null;
}

function createAccountingDispatcher({ pool, logger, accountingConfig }) {
    let running = false;

    function isConfigured() {
        return Boolean(accountingConfig && accountingConfig.url && accountingConfig.webhookSecret);
    }

    async function sendEvent(event) {
        const targetUrl = new URL(event.endpointPath, accountingConfig.url).toString();
        const response = await fetchWithTimeout(targetUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-webhook-secret': accountingConfig.webhookSecret,
            },
            body: JSON.stringify(event.payload),
        });
        if (!response.ok) {
            const text = await response.text().catch(() => '');
            throw new Error(`Accounting service HTTP ${response.status}: ${text.slice(0, 300)}`);
        }
        return response.json().catch(() => ({ ok: true }));
    }

    async function claimPendingBatch(batchSize) {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            const pending = await client.query(
                `SELECT id, event_type AS "eventType", aggregate_id AS "aggregateId",
                        endpoint_path AS "endpointPath", payload, attempts
                 FROM accounting_outbox
                 WHERE status = 'pending' AND next_attempt_at <= NOW()
                 ORDER BY next_attempt_at ASC, id ASC
                 LIMIT $1
                 FOR UPDATE SKIP LOCKED`,
                [batchSize]
            );
            await client.query('COMMIT');
            return pending.rows;
        } catch (err) {
            await client.query('ROLLBACK').catch(() => {});
            throw err;
        } finally {
            client.release();
        }
    }

    async function dispatchPendingEvents({ batchSize = 20 } = {}) {
        if (!isConfigured() || running) return { dispatched: 0, failed: 0 };
        running = true;
        let dispatched = 0;
        let failed = 0;

        try {
            const events = await claimPendingBatch(batchSize);
            for (const event of events) {
                try {
                    await sendEvent(event);
                    await pool.query(
                        `UPDATE accounting_outbox
                         SET status = 'sent', sent_at = NOW(), updated_at = NOW(), last_error = NULL
                         WHERE id = $1`,
                        [event.id]
                    );
                    dispatched += 1;
                } catch (err) {
                    const nextAttempts = Number(event.attempts) + 1;
                    const terminal = nextAttempts >= MAX_ATTEMPTS;
                    const delaySeconds = Math.min(3600, Math.pow(2, nextAttempts) * 15);
                    await pool.query(
                        `UPDATE accounting_outbox
                         SET attempts = $2,
                             status = $3,
                             next_attempt_at = NOW() + ($4 * INTERVAL '1 second'),
                             last_error = $5,
                             updated_at = NOW()
                         WHERE id = $1`,
                        [
                            event.id,
                            nextAttempts,
                            terminal ? 'failed' : 'pending',
                            delaySeconds,
                            err.message.slice(0, 500),
                        ]
                    );
                    failed += 1;
                    if (logger) {
                        logger.error('accounting_outbox.dispatch_failed', err, {
                            outboxId: event.id,
                            eventType: event.eventType,
                            aggregateId: event.aggregateId,
                            attempts: nextAttempts,
                        });
                    }
                }
            }
        } catch (err) {
            if (logger) {
                logger.error('accounting_outbox.batch_failed', err);
            }
        } finally {
            running = false;
        }
        return { dispatched, failed };
    }

    async function fetchReport(pathAndQuery) {
        if (!isConfigured()) {
            return null;
        }
        try {
            const targetUrl = new URL(pathAndQuery, accountingConfig.url).toString();
            const response = await fetchWithTimeout(targetUrl, {
                method: 'GET',
                headers: {
                    'x-webhook-secret': accountingConfig.webhookSecret,
                },
            });
            if (!response.ok) {
                const text = await response.text().catch(() => '');
                throw new AppError(502, 'ACCOUNTING_UNAVAILABLE', `Accounting report HTTP ${response.status}: ${text.slice(0, 200)}`);
            }
            return await response.json();
        } catch (err) {
            if (err instanceof AppError) throw err;
            throw new AppError(502, 'ACCOUNTING_UNAVAILABLE', 'تعذر الاتصال بخدمة المحاسبة');
        }
    }

    return {
        isConfigured,
        dispatchPendingEvents,
        fetchReport,
    };
}

module.exports = {
    enqueueAccountingEvent,
    createAccountingDispatcher,
};
