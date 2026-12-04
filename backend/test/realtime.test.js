'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

const { createRealtimeHub } = require('../src/realtime/realtime.hub');
const { createPushNotificationService } = require('../src/realtime/push-notifications.service');

function createMockSseResponse() {
    const res = new EventEmitter();
    res.chunks = [];
    res.headers = null;
    res.writeHead = (_status, headers) => {
        res.headers = headers;
    };
    res.write = (chunk) => {
        res.chunks.push(String(chunk));
        return true;
    };
    return res;
}

test('realtime hub — broadcasts order.updated only to matching customer, restaurant, captain, or admin', () => {
    const hub = createRealtimeHub();

    const customerRes = createMockSseResponse();
    const otherCustomerRes = createMockSseResponse();
    const adminRes = createMockSseResponse();

    hub.addClient(customerRes, { id: '1', roles: ['customer'], customerId: '50' });
    hub.addClient(otherCustomerRes, { id: '2', roles: ['customer'], customerId: '99' });
    hub.addClient(adminRes, { id: '3', roles: ['admin'] });

    hub.emitOrderUpdated({
        id: '700',
        status: 'on_the_way',
        customerId: '50',
        restaurantId: '10',
        captainId: '5',
    });

    const customerText = customerRes.chunks.join('');
    const adminText = adminRes.chunks.join('');
    const otherText = otherCustomerRes.chunks.join('');

    assert.ok(customerText.includes('event: order.updated') && customerText.includes('"700"'));
    assert.ok(adminText.includes('event: order.updated') && adminText.includes('"700"'));
    assert.equal(otherText.includes('order.updated'), false);

    customerRes.emit('close');
    otherCustomerRes.emit('close');
    adminRes.emit('close');
    assert.equal(hub.getClientCount(), 0);
});

test('realtime hub — emits captain.location to orderId subscribers', () => {
    const hub = createRealtimeHub();
    const subRes = createMockSseResponse();
    hub.addClient(subRes, { id: '1', roles: ['customer'], customerId: '50' }, ['700']);

    hub.emitCaptainLocation(700, { latitude: 31.95, longitude: 35.91, accuracyMeters: 8 });
    const subText = subRes.chunks.join('');
    assert.ok(subText.includes('event: captain.location') && subText.includes('31.95'));

    subRes.emit('close');
});

test('push notification service — registers device token and sends dry-run / FCM request', async () => {
    const sentPayloads = [];
    const push = createPushNotificationService({
        fcmServerKey: 'test-fcm-key',
        fetchImpl: async (_url, opts) => {
            sentPayloads.push(JSON.parse(opts.body));
            return { ok: true };
        },
    });

    await push.registerDeviceToken('42', { token: 'fcm-token-abc-123', platform: 'android' });
    assert.deepEqual(push.getTokensForUser('42'), ['fcm-token-abc-123']);

    await push.notifyOrderStatusChange({
        id: '700',
        status: 'on_the_way',
        customerUserId: '42',
    });

    assert.equal(sentPayloads.length, 1);
    assert.equal(sentPayloads[0].to, 'fcm-token-abc-123');
    assert.equal(sentPayloads[0].data.orderId, '700');
});
