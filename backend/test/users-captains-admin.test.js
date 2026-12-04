'use strict';

/**
 * Unit tests for captains, users, restaurants, and admin service layers.
 * All tests use in-memory mock repositories — no real database needed.
 * Pattern is identical to finance.test.js and orders.test.js.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { createCaptainsService } = require('../src/modules/captains/captains.service');
const { createUsersService } = require('../src/modules/users/users.service');
const { createRestaurantsService } = require('../src/modules/restaurants/restaurants.service');
const { createAdminService } = require('../src/modules/admin/admin.service');

// ─────────────────────────────────────────────────────────────────────────────
// CAPTAINS SERVICE TESTS
// ─────────────────────────────────────────────────────────────────────────────

test('captains service — non-captain actor gets FORBIDDEN on getMyProfile', async () => {
    const repo = {
        getCaptainProfile: async () => ({ id: 1 }),
    };
    const service = createCaptainsService(repo);
    const actor = { id: '5', roles: ['customer'], captainId: null };

    await assert.rejects(
        () => service.getMyProfile(actor),
        (err) => {
            assert.equal(err.errorCode, 'FORBIDDEN');
            return true;
        }
    );
});

test('captains service — unverified captain gets CAPTAIN_UNVERIFIED on updateMyAvailability', async () => {
    const repo = {
        updateOwnAvailability: async () => ({ unverified: true }),
    };
    const service = createCaptainsService(repo);
    const actor = { id: '10', roles: ['captain'], captainId: '10' };

    await assert.rejects(
        () => service.updateMyAvailability(actor, { availabilityStatus: 'available' }),
        (err) => {
            assert.equal(err.errorCode, 'CAPTAIN_UNVERIFIED');
            return true;
        }
    );
});

test('captains service — suspended captain gets CAPTAIN_SUSPENDED on updateMyAvailability', async () => {
    const repo = {
        updateOwnAvailability: async () => ({ suspended: true }),
    };
    const service = createCaptainsService(repo);
    const actor = { id: '11', roles: ['captain'], captainId: '11' };

    await assert.rejects(
        () => service.updateMyAvailability(actor, { availabilityStatus: 'available' }),
        (err) => {
            assert.equal(err.errorCode, 'CAPTAIN_SUSPENDED');
            return true;
        }
    );
});

test('captains service — busy captain cannot go offline → CAPTAIN_BUSY', async () => {
    const repo = {
        updateOwnAvailability: async () => ({ busyWithOrder: true }),
    };
    const service = createCaptainsService(repo);
    const actor = { id: '12', roles: ['captain'], captainId: '12' };

    await assert.rejects(
        () => service.updateMyAvailability(actor, { availabilityStatus: 'offline' }),
        (err) => {
            assert.equal(err.errorCode, 'CAPTAIN_BUSY');
            return true;
        }
    );
});

test('captains service — valid availability transition (available → offline) succeeds', async () => {
    const updated = { id: 12, availabilityStatus: 'offline' };
    const repo = {
        updateOwnAvailability: async (captainId, status) => {
            assert.equal(captainId, 12);
            assert.equal(status, 'offline');
            return updated;
        },
    };
    const service = createCaptainsService(repo);
    const actor = { id: '12', roles: ['captain'], captainId: '12' };

    const result = await service.updateMyAvailability(actor, { availabilityStatus: 'offline' });
    assert.deepEqual(result, updated);
});

test('captains service — invalid availability status for self → INVALID_AVAILABILITY_STATUS', async () => {
    const repo = { updateOwnAvailability: async () => ({}) };
    const service = createCaptainsService(repo);
    const actor = { id: '12', roles: ['captain'], captainId: '12' };

    // 'busy' and 'suspended' are admin-only
    await assert.rejects(
        () => service.updateMyAvailability(actor, { availabilityStatus: 'suspended' }),
        (err) => {
            assert.equal(err.errorCode, 'INVALID_AVAILABILITY_STATUS');
            return true;
        }
    );
});

test('captains service — updateAdminStatus sets verificationStatus', async () => {
    const calls = [];
    const repo = {
        updateCaptainAdminStatus: async (id, payload) => {
            calls.push({ id, payload });
            return { id, ...payload };
        },
    };
    const service = createCaptainsService(repo);
    const result = await service.updateAdminStatus('7', { verificationStatus: 'verified' });
    assert.equal(calls[0].id, 7);
    assert.equal(result.verificationStatus, 'verified');
});

test('captains service — updateAdminStatus with no fields throws VALIDATION_ERROR', async () => {
    const repo = { updateCaptainAdminStatus: async () => ({}) };
    const service = createCaptainsService(repo);

    await assert.rejects(
        () => service.updateAdminStatus('7', {}),
        (err) => {
            assert.equal(err.errorCode, 'VALIDATION_ERROR');
            return true;
        }
    );
});

test('captains service — earnings calls accounting dispatcher when configured', async () => {
    let fetchCalled = false;
    const repo = {
        getEarningsSummary: async () => ({ totalEarnings: '500.00', deliveryCount: 10 }),
    };
    const dispatcher = {
        isConfigured: () => true,
        fetchReport: async (path) => {
            fetchCalled = true;
            assert.ok(path.includes('/CAPTAIN/12/statement'));
            return { data: { summary: { balance: '50.00' } } };
        },
    };
    const service = createCaptainsService(repo, { accountingDispatcher: dispatcher });
    const actor = { id: '12', roles: ['captain'], captainId: '12' };

    const result = await service.getMyEarnings(actor, {});
    assert.ok(fetchCalled, 'accounting dispatcher should have been called');
    assert.equal(result.ledgerSummary.balance, '50.00');
    assert.equal(result.totalEarnings, '500.00');
});

test('captains service — earnings still returns local data if accounting dispatcher fails', async () => {
    const repo = {
        getEarningsSummary: async () => ({ totalEarnings: '300.00', deliveryCount: 6 }),
    };
    const dispatcher = {
        isConfigured: () => true,
        fetchReport: async () => { throw new Error('service unreachable'); },
    };
    const service = createCaptainsService(repo, { accountingDispatcher: dispatcher });
    const actor = { id: '99', roles: ['captain'], captainId: '99' };

    const result = await service.getMyEarnings(actor, {});
    assert.equal(result.ledgerSummary, null);
    assert.equal(result.totalEarnings, '300.00');
});

// ─────────────────────────────────────────────────────────────────────────────
// USERS SERVICE TESTS
// ─────────────────────────────────────────────────────────────────────────────

test('users service — admin trying to suspend themselves gets CANNOT_SUSPEND_SELF', async () => {
    const repo = {
        updateUserStatus: async () => ({ id: 1, status: 'suspended' }),
    };
    const service = createUsersService(repo);
    const actor = { id: '1', roles: ['admin'] };

    await assert.rejects(
        () => service.updateStatusForAdmin('1', { status: 'suspended' }, actor),
        (err) => {
            assert.equal(err.errorCode, 'CANNOT_SUSPEND_SELF');
            return true;
        }
    );
});

test('users service — admin can set their own status to active (not self-suspension)', async () => {
    const repo = {
        updateUserStatus: async (id, status) => ({ id, status }),
    };
    const service = createUsersService(repo);
    const actor = { id: '1', roles: ['admin'] };

    const result = await service.updateStatusForAdmin('1', { status: 'active' }, actor);
    assert.equal(result.status, 'active');
});

test('users service — invalid status value throws INVALID_USER_STATUS', async () => {
    const repo = { updateUserStatus: async () => ({}) };
    const service = createUsersService(repo);

    await assert.rejects(
        () => service.updateStatusForAdmin('5', { status: 'banned' }, { id: '99', roles: ['admin'] }),
        (err) => {
            assert.equal(err.errorCode, 'INVALID_USER_STATUS');
            return true;
        }
    );
});

test('users service — updateStatusForAdmin calls repository.updateUserStatus which revokes sessions', async () => {
    const calls = [];
    const repo = {
        updateUserStatus: async (userId, status) => {
            calls.push({ userId, status });
            return { id: userId, status };
        },
    };
    const service = createUsersService(repo);
    const actor = { id: '99', roles: ['admin'] };

    const result = await service.updateStatusForAdmin('5', { status: 'suspended' }, actor);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].userId, 5);
    assert.equal(calls[0].status, 'suspended');
    assert.equal(result.status, 'suspended');
});

test('users service — getMe returns user for valid actor', async () => {
    const user = { id: 7, fullName: 'خالد', phone: '0501234567' };
    const repo = {
        getById: async (id) => {
            assert.equal(id, 7);
            return user;
        },
    };
    const service = createUsersService(repo);
    const result = await service.getMe({ id: '7', roles: ['customer'] });
    assert.deepEqual(result, user);
});

test('users service — getMe throws USER_NOT_FOUND when repository returns null', async () => {
    const repo = { getById: async () => null };
    const service = createUsersService(repo);

    await assert.rejects(
        () => service.getMe({ id: '99', roles: ['customer'] }),
        (err) => {
            assert.equal(err.errorCode, 'USER_NOT_FOUND');
            return true;
        }
    );
});

test('users service — updateMe validates fullName length', async () => {
    const repo = { updateFullName: async () => ({}) };
    const service = createUsersService(repo);
    const actor = { id: '5', roles: ['customer'] };

    await assert.rejects(
        () => service.updateMe(actor, { fullName: 'A' }),
        (err) => {
            assert.equal(err.errorCode, 'VALIDATION_ERROR');
            return true;
        }
    );
});

test('users service — getDetailForAdmin merges profile and activity', async () => {
    const activity = { orders: [], complaints: [] };
    const repo = {
        getById: async () => ({ id: 3, fullName: 'سارة' }),
        getUserActivity: async () => activity,
    };
    const service = createUsersService(repo);
    const result = await service.getDetailForAdmin('3');
    assert.ok('activity' in result);
    assert.deepEqual(result.activity, activity);
});

// ─────────────────────────────────────────────────────────────────────────────
// ADMIN SERVICE TESTS
// ─────────────────────────────────────────────────────────────────────────────

test('admin service — invalid coupon code format (special chars) → INVALID_COUPON_CODE', async () => {
    const repo = { createCoupon: async () => ({}) };
    const service = createAdminService(repo);

    await assert.rejects(
        () => service.createCoupon({
            code: 'HELLO WORLD!',
            discountType: 'percentage',
            discountValue: 10,
            startsAt: new Date().toISOString(),
            endsAt: new Date(Date.now() + 86400000).toISOString(),
        }),
        (err) => {
            assert.equal(err.errorCode, 'INVALID_COUPON_CODE');
            return true;
        }
    );
});

test('admin service — percentage discount > 100 → VALIDATION_ERROR', async () => {
    const repo = { createCoupon: async () => ({}) };
    const service = createAdminService(repo);

    await assert.rejects(
        () => service.createCoupon({
            code: 'SAVE20',
            discountType: 'percentage',
            discountValue: 101,
            startsAt: new Date().toISOString(),
            endsAt: new Date(Date.now() + 86400000).toISOString(),
        }),
        (err) => {
            assert.equal(err.errorCode, 'VALIDATION_ERROR');
            return true;
        }
    );
});

test('admin service — endsAt before startsAt → VALIDATION_ERROR', async () => {
    const repo = { createCoupon: async () => ({}) };
    const service = createAdminService(repo);
    const now = Date.now();

    await assert.rejects(
        () => service.createCoupon({
            code: 'EARLYBIRD',
            discountType: 'fixed',
            discountValue: 5,
            startsAt: new Date(now + 86400000).toISOString(),
            endsAt: new Date(now).toISOString(),            // ends BEFORE starts
        }),
        (err) => {
            assert.equal(err.errorCode, 'VALIDATION_ERROR');
            return true;
        }
    );
});

test('admin service — duplicate coupon code (DB 23505) → 409 DUPLICATE_COUPON_CODE', async () => {
    const dbError = Object.assign(new Error('duplicate key'), { code: '23505' });
    const repo = { createCoupon: async () => { throw dbError; } };
    const service = createAdminService(repo);
    const now = Date.now();

    await assert.rejects(
        () => service.createCoupon({
            code: 'SALE50',
            discountType: 'percentage',
            discountValue: 50,
            startsAt: new Date(now).toISOString(),
            endsAt: new Date(now + 86400000).toISOString(),
        }),
        (err) => {
            assert.equal(err.errorCode, 'DUPLICATE_COUPON_CODE');
            assert.equal(err.statusCode, 409);
            return true;
        }
    );
});

test('admin service — resolving complaint without resolution text → RESOLUTION_REQUIRED', async () => {
    const repo = { updateComplaint: async () => ({}) };
    const service = createAdminService(repo);

    await assert.rejects(
        () => service.updateComplaint('5', { status: 'resolved', resolution: '' }),
        (err) => {
            assert.equal(err.errorCode, 'RESOLUTION_REQUIRED');
            return true;
        }
    );
});

test('admin service — resolving complaint without passing resolution field → RESOLUTION_REQUIRED', async () => {
    const repo = { updateComplaint: async () => ({}) };
    const service = createAdminService(repo);

    await assert.rejects(
        () => service.updateComplaint('5', { status: 'rejected' }),
        (err) => {
            assert.equal(err.errorCode, 'RESOLUTION_REQUIRED');
            return true;
        }
    );
});

test('admin service — valid complaint resolution succeeds', async () => {
    const updated = { id: 5, status: 'resolved', resolution: 'تم الإرجاع' };
    const repo = {
        updateComplaint: async (id, payload) => {
            assert.equal(id, 5);
            assert.ok(payload.resolution);
            return updated;
        },
    };
    const service = createAdminService(repo);
    const result = await service.updateComplaint('5', { status: 'resolved', resolution: 'تم الإرجاع' });
    assert.equal(result.status, 'resolved');
});

test('admin service — invalid complaint status → INVALID_COMPLAINT_STATUS', async () => {
    const repo = { updateComplaint: async () => ({}) };
    const service = createAdminService(repo);

    await assert.rejects(
        () => service.updateComplaint('3', { status: 'closed' }),
        (err) => {
            assert.equal(err.errorCode, 'INVALID_COMPLAINT_STATUS');
            return true;
        }
    );
});

test('admin service — getOverview fetches accounting summary when dispatcher configured', async () => {
    let fetchCalled = false;
    const repo = {
        getPlatformOverview: async () => ({ totalOrders: 500, activeRestaurants: 30 }),
    };
    const dispatcher = {
        isConfigured: () => true,
        fetchReport: async (path) => {
            fetchCalled = true;
            assert.equal(path, '/api/reports/trial-balance');
            return { data: { totals: { totalDebit: '10000.00', totalCredit: '10000.00' } } };
        },
    };
    const service = createAdminService(repo, { accountingDispatcher: dispatcher });
    const result = await service.getOverview();
    assert.ok(fetchCalled, 'accounting dispatcher should have been called');
    assert.ok(result.accountingSummary);
    assert.equal(result.totalOrders, 500);
});

test('admin service — getOverview still returns overview if accounting dispatcher throws', async () => {
    const repo = {
        getPlatformOverview: async () => ({ totalOrders: 50 }),
    };
    const dispatcher = {
        isConfigured: () => true,
        fetchReport: async () => { throw new Error('timeout'); },
    };
    const service = createAdminService(repo, { accountingDispatcher: dispatcher });
    const result = await service.getOverview();
    assert.equal(result.accountingSummary, null);
    assert.equal(result.totalOrders, 50);
});

// ─────────────────────────────────────────────────────────────────────────────
// RESTAURANTS SERVICE TESTS
// ─────────────────────────────────────────────────────────────────────────────

test('restaurants service — restaurant actor scoped to own restaurant on listOffers', async () => {
    const calls = [];
    const repo = {
        listOffers: async (args) => { calls.push(args); return []; },
    };
    const service = createRestaurantsService(repo);
    const actor = { id: '5', roles: ['restaurant'], restaurantId: '20' };

    // Even if query asks for restaurantId: 999, actor is scoped to 20
    await service.listOffers(actor, { restaurantId: '999' });
    assert.equal(calls[0].restaurantId, 20, 'restaurantId should be clamped to actor.restaurantId');
});

test('restaurants service — admin can list offers for any restaurant', async () => {
    const calls = [];
    const repo = {
        listOffers: async (args) => { calls.push(args); return []; },
    };
    const service = createRestaurantsService(repo);
    const actor = { id: '1', roles: ['admin'] };

    await service.listOffers(actor, { restaurantId: '999' });
    assert.equal(calls[0].restaurantId, 999);
});

test('restaurants service — restaurant actor cannot update another restaurants offer (scope filtering)', async () => {
    const calls = [];
    const repo = {
        // Returns null when restaurantScope doesn't match (simulating DB scope filter)
        updateOffer: async (offerId, restaurantScope, payload) => {
            calls.push({ offerId, restaurantScope });
            // Simulate: DB returns null because scope didn't match
            return null;
        },
    };
    const service = createRestaurantsService(repo);
    const actor = { id: '5', roles: ['restaurant'], restaurantId: '20' };

    await assert.rejects(
        () => service.updateOffer(actor, '99', { isActive: false }),
        (err) => {
            assert.equal(err.errorCode, 'OFFER_NOT_FOUND');
            return true;
        }
    );
    assert.equal(calls[0].restaurantScope, 20, 'scope must be passed as restaurant actor id');
});

test('restaurants service — admin can update any offer (null scope)', async () => {
    const calls = [];
    const repo = {
        updateOffer: async (offerId, restaurantScope, payload) => {
            calls.push({ offerId, restaurantScope });
            return { id: offerId, ...payload };
        },
    };
    const service = createRestaurantsService(repo);
    const actor = { id: '1', roles: ['admin'] };

    await service.updateOffer(actor, '55', { isActive: false });
    assert.equal(calls[0].restaurantScope, null, 'admin scope should be null (no restriction)');
    assert.equal(calls[0].offerId, 55);
});

test('restaurants service — non-restaurant non-admin actor gets FORBIDDEN on listOffers', async () => {
    const repo = { listOffers: async () => [] };
    const service = createRestaurantsService(repo);
    const actor = { id: '99', roles: ['customer'], restaurantId: null };

    let threw = null;
    try {
        service.listOffers(actor, {});
    } catch (err) {
        threw = err;
    }
    assert.ok(threw, 'Expected service.listOffers to throw');
    assert.equal(threw.errorCode, 'FORBIDDEN');
});

test('restaurants service — invalid restaurant status → INVALID_RESTAURANT_STATUS', async () => {
    const repo = { updateRestaurantStatus: async () => ({}) };
    const service = createRestaurantsService(repo);

    await assert.rejects(
        () => service.updateStatus('10', { status: 'deleted' }),
        (err) => {
            assert.equal(err.errorCode, 'INVALID_RESTAURANT_STATUS');
            return true;
        }
    );
});

test('restaurants service — updateStatus succeeds for valid statuses', async () => {
    for (const status of ['active', 'inactive', 'suspended', 'pending']) {
        const repo = {
            updateRestaurantStatus: async (id, s) => ({ id, status: s }),
        };
        const service = createRestaurantsService(repo);
        const result = await service.updateStatus('7', { status });
        assert.equal(result.status, status);
    }
});
