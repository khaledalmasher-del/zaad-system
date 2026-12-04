'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createPaymentsService } = require('../src/modules/payments/payments.service');
const { createPaymentsRepository } = require('../src/modules/payments/payments.repository');
const { createRateLimiter } = require('../src/middleware/rate-limiter');

test('payments service — creates online payment intent for customer order', async () => {
    const repo = {
        getOrderForPayment: async (orderId, customerId) => ({
            id: orderId,
            customerId,
            totalAmount: '45.50',
            currencyCode: 'SAR',
            status: 'pending',
        }),
        createPaymentRecord: async (payload) => ({ id: '90', ...payload, status: 'pending' }),
    };
    const service = createPaymentsService(repo);
    const result = await service.createIntent(
        { id: '1', customerId: '5', roles: ['customer'] },
        { orderId: 101, provider: 'moyasar' },
    );

    assert.equal(result.payment.provider, 'moyasar');
    assert.equal(result.payment.amount, 45.5);
    assert.ok(result.checkoutUrl.includes('moyasar/checkout/'));
});

test('payments service — rejects invalid HMAC webhook signature', async () => {
    const service = createPaymentsService({}, { webhookSecret: 'top-secret' });
    await assert.rejects(
        () => service.handleWebhook('moyasar', { id: 'pay_1', status: 'paid' }, 'bad-sig'),
        (err) => err.errorCode === 'INVALID_WEBHOOK_SIGNATURE',
    );
});

test('payments service — accepts valid HMAC webhook signature and marks paid', async () => {
    const secret = 'top-secret';
    const payload = { externalReference: 'moyasar_101_abc', status: 'paid' };
    const sig = crypto.createHmac('sha256', secret).update(JSON.stringify(payload)).digest('hex');

    const repo = {
        markPaymentByWebhook: async ({ externalReference, status }) => ({
            id: '90',
            orderId: '101',
            externalReference,
            status,
        }),
    };
    const service = createPaymentsService(repo, { webhookSecret: secret });
    const updated = await service.handleWebhook('moyasar', payload, sig);
    assert.equal(updated.status, 'paid');
});

test('payments repository — markPaymentByWebhook is idempotent when already paid', async () => {
    const queries = [];
    const client = {
        query: async (sql) => {
            queries.push(sql);
            if (sql.includes('FROM payments') && sql.includes('FOR UPDATE')) {
                return {
                    rows: [{ id: '90', orderId: '101', provider: 'moyasar', status: 'paid', amount: '45.50' }],
                };
            }
            return { rows: [] };
        },
        release: () => {},
    };
    const repo = createPaymentsRepository({ connect: async () => client });
    const res = await repo.markPaymentByWebhook({ externalReference: 'moyasar_101_abc', status: 'paid', rawPayload: {} });
    assert.equal(res.status, 'paid');
    assert.equal(res.idempotent, true);
    assert.equal(queries.some((q) => q.includes('UPDATE payments')), false);
});

test('rate limiter — blocks requests exceeding maxRequests with 429', () => {
    const limiter = createRateLimiter({ windowMs: 60000, maxRequests: 2 });
    const req = { ip: '127.0.0.1' };
    const errors = [];
    const next = (err) => { if (err) errors.push(err); };

    limiter(req, {}, next);
    limiter(req, {}, next);
    limiter(req, {}, next);

    assert.equal(errors.length, 1);
    assert.equal(errors[0].statusCode, 429);
    assert.equal(errors[0].errorCode, 'RATE_LIMIT_EXCEEDED');
});
