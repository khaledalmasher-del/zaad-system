const test = require('node:test');
const assert = require('node:assert/strict');
const { createOrdersService } = require('../src/modules/orders/orders.service');
const { createOrdersRepository } = require('../src/modules/orders/orders.repository');

function checkoutData(overrides = {}) {
    return {
        location: {
            restaurantId: '4',
            restaurantName: 'زاد',
            restaurantStatus: 'active',
            branchId: '7',
            branchName: 'الفرع الرئيسي',
            isOpen: true,
            isActive: true,
            storeId: '12',
            recipientName: 'عميل زاد',
            recipientPhone: '+966501234567',
            addressId: '5',
            addressLine: 'شارع الملك فهد',
            city: 'الرياض',
            addressLatitude: '24.7136',
            addressLongitude: '46.6753',
            minimumOrderAmount: '0',
            deliveryFee: '5.00',
            deliveryZoneId: '8',
            preparationTimeMinutes: 20,
            distanceKm: '2',
        },
        products: [
            { id: '10', name: 'وجبة', price: '10.00', currencyCode: 'SAR', isAvailable: true },
        ],
        optionGroups: [
            {
                productId: '10', groupId: '20', name: 'الحجم', selectionType: 'single',
                minSelections: 0, maxSelections: null, isRequired: false,
                optionId: '101', optionName: 'كبير', priceDelta: '1.00',
            },
            {
                productId: '10', groupId: '20', name: 'الحجم', selectionType: 'single',
                minSelections: 0, maxSelections: null, isRequired: false,
                optionId: '102', optionName: 'صغير', priceDelta: '0.00',
            },
        ],
        addonGroups: [
            {
                productId: '10', groupId: '30', name: 'إضافات', minSelections: 0,
                maxSelections: 2, addonId: '201', addonName: 'جبنة', addonPrice: '2.00',
            },
        ],
        coupon: {
            id: '40', code: 'ZAAD20', offerId: null, discountType: 'percentage',
            discountValue: '20', minimumOrderAmount: '0', maximumDiscountAmount: '4.00',
            usageLimit: null, perCustomerLimit: null, totalUsage: 0, customerUsage: 0,
        },
        offers: [
            { id: '50', discountType: 'percentage', discountValue: '10' },
        ],
        ...overrides,
    };
}

function createService(data = checkoutData(), taxRatePercent = 10) {
    const calls = [];
    const repository = {
        quoteCheckout: async (customerId, request, compute) => {
            calls.push({ customerId, request, kind: 'quote' });
            return compute(data);
        },
        createCheckout: async (customerId, request, compute) => {
            calls.push({ customerId, request, kind: 'create' });
            return { id: '99', status: 'pending', ...compute(data).response };
        },
        findForActor: async () => [],
        getForActor: async () => null,
        cancelForCustomer: async () => null,
        getReorderRequest: async () => null,
        updateStatusForActor: async () => null,
    };
    return { service: createOrdersService(repository, { taxRatePercent }), calls };
}

const actor = { id: '6', customerId: '3', roles: ['customer'] };
const request = {
    branchId: 7,
    addressId: 5,
    totalPrice: 0,
    items: [{ productId: 10, quantity: 2, optionIds: [101], addonIds: [201] }],
    couponCode: 'zaad20',
};

test('checkout prices catalog selections and applies one best discount server-side', async () => {
    const { service, calls } = createService();
    const quote = await service.quote(request, actor);

    assert.equal(quote.subtotalAmount, 26);
    assert.equal(quote.discountAmount, 4);
    assert.equal(quote.deliveryFee, 5);
    assert.equal(quote.taxAmount, 2.2);
    assert.equal(quote.totalPrice, 29.2);
    assert.equal(quote.appliedCouponCode, 'ZAAD20');
    assert.equal(quote.items[0].unitPrice, 13);
    assert.equal(calls[0].request.items[0].productId, 10);
});

test('checkout rejects a product choice that is not attached to its product', async () => {
    const { service } = createService();
    await assert.rejects(
        service.quote({
            ...request,
            items: [{ productId: 10, quantity: 1, optionIds: [999], addonIds: [] }],
            couponCode: undefined,
        }, actor),
        (error) => error.errorCode === 'INVALID_PRODUCT_CHOICES'
    );
});

test('checkout rejects closed branches and out-of-scope discount codes', async () => {
    const { service: closedService } = createService(
        checkoutData({ location: { ...checkoutData().location, isOpen: false } })
    );
    await assert.rejects(
        closedService.quote({ ...request, couponCode: undefined }, actor),
        (error) => error.errorCode === 'STORE_CLOSED'
    );

    const { service: couponService } = createService(
        checkoutData({ coupon: null })
    );
    await assert.rejects(
        couponService.quote(request, actor),
        (error) => error.errorCode === 'COUPON_NOT_FOUND'
    );
});

test('checkout rejects quantities above tracked inventory', async () => {
    const data = checkoutData({
        products: [
            {
                id: '10',
                name: 'وجبة',
                price: '10.00',
                currencyCode: 'SAR',
                isAvailable: true,
                inventoryQuantity: 1,
            },
        ],
    });
    const { service } = createService(data);
    await assert.rejects(
        service.quote(request, actor),
        (error) => error.errorCode === 'INSUFFICIENT_STOCK'
    );
});

test('order creation accepts only customer-owned authenticated profiles', async () => {
    const { service, calls } = createService();
    const result = await service.create(request, actor);
    assert.equal(result.id, '99');
    assert.equal(calls[0].kind, 'create');
    await assert.rejects(
        async () => service.create(request, { roles: ['customer'] }),
        (error) => error.errorCode === 'CUSTOMER_PROFILE_REQUIRED'
    );
});

test('checkout writes prices, items, history, and cash payment in one transaction', async () => {
    const data = checkoutData({
        optionGroups: [],
        addonGroups: [],
        coupon: null,
        offers: [],
    });
    const statements = [];
    let released = false;
    const client = {
        query: async (sql, values = []) => {
            statements.push({ sql, values });
            if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
                return { rows: [] };
            }
            if (sql.includes('SELECT id FROM customers')) return { rows: [{ id: '3' }] };
            if (sql.includes('FROM restaurant_branches b')) return { rows: [data.location] };
            if (sql.includes('FROM products')) return { rows: data.products };
            if (sql.includes('FROM product_option_group_products')
                || sql.includes('FROM product_addon_group_products')) return { rows: [] };
            if (sql.includes('FROM offers')) return { rows: [] };
            if (sql.includes('INSERT INTO orders')) {
                return {
                    rows: [{ id: '99', status: 'pending', createdAt: '2026-01-01T00:00:00Z' }],
                };
            }
            if (sql.includes('INSERT INTO order_items')) return { rows: [] };
            if (sql.includes('INSERT INTO order_status_history')) return { rows: [] };
            if (sql.includes('INSERT INTO payments')) return { rows: [] };
            if (sql.includes('INSERT INTO notifications')) return { rows: [] };
            throw new Error(`Unexpected SQL in checkout test: ${sql}`);
        },
        release: () => {
            released = true;
        },
    };
    const repository = createOrdersRepository({
        connect: async () => client,
    });
    const service = createOrdersService(repository);

    const order = await service.create({
        branchId: 7,
        addressId: 5,
        items: [{ productId: 10, quantity: 2 }],
        totalPrice: 0.01,
    }, actor);

    const orderInsert = statements.find(({ sql }) => sql.includes('INSERT INTO orders'));
    assert.equal(order.totalPrice, 25);
    assert.equal(orderInsert.values[13], 25);
    assert.deepEqual(JSON.parse(orderInsert.values[5]), {
        recipientName: 'عميل زاد',
        recipientPhone: '+966501234567',
        addressLine: 'شارع الملك فهد',
        city: 'الرياض',
        latitude: '24.7136',
        longitude: '46.6753',
    });
    assert.equal(statements.some(({ sql }) => sql.includes('INSERT INTO order_items')), true);
    assert.equal(statements.some(({ sql }) => sql.includes('INSERT INTO order_status_history')), true);
    assert.equal(statements.some(({ sql }) => sql.includes('INSERT INTO payments')), true);
    assert.equal(statements.some(({ sql }) => sql.includes('INSERT INTO notifications')), true);
    assert.equal(statements[0].sql, 'BEGIN');
    assert.equal(statements.at(-1).sql, 'COMMIT');
    assert.equal(released, true);
});

test('customers may cancel only pending orders', async () => {
    async function cancelFor(status) {
        const statements = [];
        const repository = createOrdersRepository({
            connect: async () => ({
                query: async (sql) => {
                    statements.push(sql);
                    if (sql.includes('SELECT status FROM orders')) {
                        return { rows: [{ status }] };
                    }
                    if (sql.includes("UPDATE orders SET status = 'cancelled'")) {
                        return { rows: [{ id: '99', status: 'cancelled' }] };
                    }
                    return { rows: [] };
                },
                release: () => {},
            }),
        });

        const result = await repository.cancelForCustomer(99, 3, 6, 'changed my mind');
        return { result, statements };
    }

    const pending = await cancelFor('pending');
    assert.equal(pending.result.status, 'cancelled');
    assert.equal(
        pending.statements.some((sql) => sql.includes("UPDATE orders SET status = 'cancelled'")),
        true
    );

    const accepted = await cancelFor('confirmed');
    assert.equal(accepted.result.notCancellable, true);
    assert.equal(
        accepted.statements.some((sql) => sql.includes("UPDATE orders SET status = 'cancelled'")),
        false
    );
});

test('restaurant rejection requires a reason and preparation time is bounded', async () => {
    const { service } = createService();
    const restaurant = { id: '20', restaurantId: '4', roles: ['restaurant'] };
    await assert.rejects(
        service.updateStatus(99, 'rejected', '', restaurant),
        (error) => error.errorCode === 'REJECTION_REASON_REQUIRED'
    );
    await assert.rejects(
        service.updateStatus(99, 'confirmed', null, restaurant, 241),
        (error) => error.errorCode === 'INVALID_PREPARATION_TIME'
    );
});

test('restaurant acceptance checks inventory before changing the order', async () => {
    const statements = [];
    const client = {
        query: async (sql) => {
            statements.push(sql);
            if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
                return { rows: [] };
            }
            if (sql.includes('FROM orders o')) {
                return { rows: [{ id: '99', status: 'pending', restaurantId: '4' }] };
            }
            if (sql.includes('FROM order_items')) {
                return { rows: [{ productId: '10', quantity: 2 }] };
            }
            if (sql.includes('FROM products')) {
                return {
                    rows: [{ id: '10', isAvailable: true, inventoryQuantity: 1 }],
                };
            }
            throw new Error(`Unexpected SQL in inventory test: ${sql}`);
        },
        release: () => {},
    };
    const repository = createOrdersRepository({ connect: async () => client });

    const result = await repository.updateStatusForActor(
        99,
        'confirmed',
        { id: '20', restaurantId: '4', roles: ['restaurant'] },
        null,
        25
    );

    assert.equal(result.stockUnavailable, true);
    assert.equal(statements.some((sql) => sql.includes('UPDATE orders')), false);
    assert.equal(statements.some((sql) => sql.includes('UPDATE products')), false);
});

test('restaurant acceptance decrements stock and saves its prep estimate transactionally', async () => {
    const statements = [];
    const client = {
        query: async (sql, values = []) => {
            statements.push({ sql, values });
            if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
                return { rows: [] };
            }
            if (sql.includes('FROM orders o')) {
                return {
                    rows: [{
                        id: '99',
                        status: 'pending',
                        restaurantId: '4',
                        branchId: '7',
                    }],
                };
            }
            if (sql.includes('FROM order_items')) {
                return { rows: [{ productId: '10', quantity: 2 }] };
            }
            if (sql.includes('FROM products')) {
                return {
                    rows: [{ id: '10', isAvailable: true, inventoryQuantity: 5 }],
                };
            }
            if (sql.includes('UPDATE orders')) {
                return {
                    rows: [{
                        id: '99',
                        status: 'confirmed',
                        preparationMinutes: 25,
                        expectedDeliveryMinutes: 35,
                    }],
                };
            }
            if (sql.includes('UPDATE products')) return { rows: [] };
            if (sql.includes('INSERT INTO order_status_history')) return { rows: [] };
            throw new Error(`Unexpected SQL in acceptance test: ${sql}`);
        },
        release: () => {},
    };
    const repository = createOrdersRepository({ connect: async () => client });

    const result = await repository.updateStatusForActor(
        99,
        'confirmed',
        { id: '20', restaurantId: '4', roles: ['restaurant'] },
        null,
        25
    );

    const stockUpdate = statements.find(({ sql }) => sql.includes('UPDATE products'));
    const orderUpdate = statements.find(({ sql }) => sql.includes('UPDATE orders'));
    assert.deepEqual(stockUpdate.values, ['10', '4', 2]);
    assert.equal(orderUpdate.values[3], 25);
    assert.match(orderUpdate.sql, /expected_delivery_at = CASE WHEN/);
    assert.equal(result.expectedDeliveryMinutes, 35);
    assert.equal(statements.at(-1).sql, 'COMMIT');
});

test('order detail lookups bind IDs according to the caller role', async () => {
    const calls = [];
    const repository = createOrdersRepository({
        connect: async () => ({
            query: async (sql, values = []) => {
                calls.push({ sql, values });
                if (sql.includes('FROM orders o')) {
                    return {
                        rows: [{
                            id: '99',
                            captainId: null,
                            status: 'pending',
                            createdAt: new Date('2026-01-01T00:00:00Z'),
                        }],
                    };
                }
                return { rows: [] };
            },
            release: () => {},
        }),
    });

    await repository.getForActor(99, { id: '6', customerId: '3', roles: ['customer'] });
    await repository.getForActor(99, { id: '1', roles: ['manager'] });

    const detailQueries = calls.filter(({ sql }) => sql.includes('FROM orders o'));
    assert.equal(detailQueries[0].values.length, 2);
    assert.equal(detailQueries[1].values.length, 1);
});
