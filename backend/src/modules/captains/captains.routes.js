const express = require('express');
const { createCaptainsController } = require('./captains.controller');
const { createCaptainsRepository } = require('./captains.repository');
const { createCaptainsService } = require('./captains.service');
const { authenticate, authorizeRoles, requireVerifiedPhone } = require('../../middleware/authenticate');

function createCaptainsRouter({ pool, authService, accountingDispatcher = null }) {
    const router = express.Router();
    const controller = createCaptainsController(
        createCaptainsService(createCaptainsRepository(pool), { accountingDispatcher })
    );
    const requireAuth = authenticate(authService);
    const verifiedPhone = requireVerifiedPhone;

    router.get('/me', requireAuth, authorizeRoles('captain'), verifiedPhone, controller.getMyProfile);
    router.patch('/me/availability', requireAuth, authorizeRoles('captain'), verifiedPhone, controller.updateMyAvailability);
    router.get('/me/deliveries', requireAuth, authorizeRoles('captain'), verifiedPhone, controller.listMyDeliveries);
    router.get('/me/earnings', requireAuth, authorizeRoles('captain'), verifiedPhone, controller.getMyEarnings);

    router.get('/', requireAuth, authorizeRoles('admin', 'manager'), verifiedPhone, controller.listForAdmin);
    router.patch('/:id/status', requireAuth, authorizeRoles('admin', 'manager'), verifiedPhone, controller.updateAdminStatus);

    return router;
}

module.exports = { createCaptainsRouter };
