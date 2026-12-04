const express = require('express');
const { createOrdersController } = require('./orders.controller');
const { createOrdersRepository } = require('./orders.repository');
const { createOrdersService } = require('./orders.service');
const { authenticate, authorizeRoles, requireVerifiedPhone } = require('../../middleware/authenticate');

function createOrdersRouter({
    pool,
    authService,
    taxRatePercent = 0,
    accountingDispatcher = null,
    realtimeHub = null,
    pushService = null,
}) {
    const router = express.Router();
    const controller = createOrdersController(
        createOrdersService(createOrdersRepository(pool), {
            taxRatePercent,
            accountingDispatcher,
            realtimeHub,
            pushService,
        })
    );
    const requireAuth = authenticate(authService);
    const verifiedPhone = requireVerifiedPhone;

    router.post(
        '/quote',
        requireAuth,
        authorizeRoles('customer'),
        verifiedPhone,
        controller.quote
    );
    router.post(
        '/',
        requireAuth,
        authorizeRoles('customer'),
        verifiedPhone,
        controller.create
    );
    router.get(
        '/',
        requireAuth,
        authorizeRoles('customer', 'restaurant', 'captain', 'admin', 'manager'),
        verifiedPhone,
        controller.list
    );
    router.patch(
        '/:id/status',
        requireAuth,
        authorizeRoles('restaurant', 'captain', 'admin', 'manager'),
        verifiedPhone,
        controller.updateStatus
    );
    router.post(
        '/:id/cancel',
        requireAuth,
        authorizeRoles('customer'),
        verifiedPhone,
        controller.cancel
    );
    router.post(
        '/:id/reorder',
        requireAuth,
        authorizeRoles('customer'),
        verifiedPhone,
        controller.reorder
    );
    router.patch(
        '/:id/location',
        requireAuth,
        authorizeRoles('captain'),
        verifiedPhone,
        controller.updateLocation
    );
    router.get(
        '/:id',
        requireAuth,
        authorizeRoles('customer', 'restaurant', 'captain', 'admin', 'manager'),
        verifiedPhone,
        controller.get
    );
    return router;
}

module.exports = { createOrdersRouter };
