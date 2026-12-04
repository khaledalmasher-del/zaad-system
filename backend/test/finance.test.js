const test = require('node:test');
const assert = require('node:assert/strict');
const { createOrdersRepository } = require('../src/modules/orders/orders.repository');
const { createCommissionsRepository } = require('../src/modules/commissions/commissions.repository');
const { createCommissionsService } = require('../src/modules/commissions/commissions.service');

test('delivering an order marks COD paid, records commissions, and enqueues accounting outbox', async () => {
    const statements = [];
    const client = {
        query: async (sql, values = []) => {
            statements.push({ sql, values });
            if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
                return { rows: [] };
            }
            if (sql.includes('FROM orders o') && sql.includes('FOR UPDATE OF o')) {
                return {
                    rows: [{
                        id: '101',
                        status: 'on_the_way',
                        restaurantId: '12',
                        branchId: '7',
                        captainId: '5',
                    }],
                };
            }
            if (sql.includes('UPDATE orders')) {
                return { rows: [{ id: '101', status: 'delivered', captainId: '5' }] };
            }
            if (sql.includes('COALESCE(o.subtotal_amount')) {
                return {
                    rows: [{
                        id: '101',
                        restaurantId: '12',
                        merchantName: 'مطعم زاد',
                        captainId: '5',
                        captainName: 'أحمد',
                        itemsSubtotal: '100.00',
                        taxAmount: '15.00',
                        deliveryFee: '10.00',
                        discountAmount: '5.00',
                        currencyCode: 'JOD',
                        paymentMethod: 'cash',
                    }],
                };
            }
            if (sql.includes('FROM commission_rules') && sql.includes('restaurant_id = $1')) {
                return { rows: [{ percentageRate: '12.00' }] };
            }
            if (sql.includes('FROM commission_rules') && sql.includes('captain_id = $1')) {
                return { rows: [{ percentageRate: '20.00', fixedAmount: '0.00' }] };
            }
            return { rows: [] };
        },
        release: () => {},
    };

    const repository = createOrdersRepository({ connect: async () => client });
    const result = await repository.updateStatusForActor(
        101,
        'delivered',
        { id: '30', captainId: '5', roles: ['captain'] },
        null,
        null
    );

    assert.equal(result.status, 'delivered');
    const codUpdate = statements.find(({ sql }) => sql.includes("payment_method = 'cash'"));
    assert.ok(codUpdate, 'Expected COD payment to be marked paid');

    const restaurantCommission = statements.find(({ sql }) =>
        sql.includes('INSERT INTO commissions') && sql.includes('restaurant_id')
    );
    assert.deepEqual(restaurantCommission.values, [101, '12', 100, 12, 'JOD']);

    const captainCommission = statements.find(({ sql }) =>
        sql.includes('INSERT INTO commissions') && sql.includes('captain_id')
    );
    assert.deepEqual(captainCommission.values, [101, '5', 10, 2, 'JOD']);

    const outboxInsert = statements.find(({ sql }) => sql.includes('INSERT INTO accounting_outbox'));
    assert.ok(outboxInsert, 'Expected ORDER_COMPLETED outbox event');
    const payload = JSON.parse(outboxInsert.values[4]);
    assert.equal(payload.orderId, '101');
    assert.equal(payload.paymentMethod, 'COD');
    assert.equal(payload.merchantCommissionRate, 0.12);
    assert.equal(payload.captainShare, 8);
    assert.equal(statements.at(-1).sql, 'COMMIT');
});

test('markSettlementPaid settles commissions, credits wallet, and enqueues payout outbox', async () => {
    const statements = [];
    const client = {
        query: async (sql, values = []) => {
            statements.push({ sql, values });
            if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
                return { rows: [] };
            }
            if (sql.includes('FROM settlements s') && sql.includes('FOR UPDATE OF s')) {
                return {
                    rows: [{
                        id: '44',
                        restaurantId: '12',
                        restaurantName: 'مطعم زاد',
                        captainId: null,
                        captainName: null,
                        totalAmount: '88.00',
                        currencyCode: 'SAR',
                        status: 'pending',
                    }],
                };
            }
            if (sql.includes('UPDATE settlements')) {
                return {
                    rows: [{
                        id: '44',
                        restaurantId: '12',
                        captainId: null,
                        totalAmount: '88.00',
                        currencyCode: 'SAR',
                        status: 'paid',
                    }],
                };
            }
            if (sql.includes('INSERT INTO wallets')) {
                return { rows: [{ id: '9', balance: '10.00' }] };
            }
            return { rows: [] };
        },
        release: () => {},
    };

    const repository = createCommissionsRepository({ connect: async () => client });
    let dispatched = false;
    const service = createCommissionsService(repository, {
        accountingDispatcher: {
            isConfigured: () => true,
            dispatchPendingEvents: async () => {
                dispatched = true;
                return { dispatched: 1, failed: 0 };
            },
        },
    });

    const paid = await service.markSettlementPaid(44, { externalReference: 'BANK-REF-1' });
    assert.equal(paid.status, 'paid');
    assert.equal(dispatched, true);

    const walletTx = statements.find(({ sql }) => sql.includes('INSERT INTO wallet_transactions'));
    assert.deepEqual(walletTx.values, ['9', '88.00', '98.00', 44, 'تسوية مالية رقم #44']);

    const outboxInsert = statements.find(({ sql }) => sql.includes('INSERT INTO accounting_outbox'));
    assert.equal(outboxInsert.values[0], 'MERCHANT_PAYOUT');
    assert.equal(outboxInsert.values[2], 'MERCHANT_PAYOUT:44');
});

test('commissions service enforces entity scoping for restaurant and captain actors', async () => {
    const calls = [];
    const service = createCommissionsService({
        listCommissions: async (args) => {
            calls.push(args);
            return [];
        },
    });

    await service.listCommissions(
        { id: '1', restaurantId: '12', roles: ['restaurant'] },
        { restaurantId: '999', captainId: '5' }
    );
    assert.equal(calls[0].restaurantId, 12);
    assert.equal(calls[0].captainId, null);

    await assert.rejects(
        async () => service.listCommissions({ id: '2', roles: ['customer'] }, {}),
        (err) => err.errorCode === 'FORBIDDEN'
    );
});
