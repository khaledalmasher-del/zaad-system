const express = require('express');
const { createAdminController } = require('./admin.controller');
const { createAdminRepository } = require('./admin.repository');
const { createAdminService } = require('./admin.service');
const { authenticate, authorizeRoles, requireVerifiedPhone } = require('../../middleware/authenticate');

function createAdminRouter({ pool, authService, accountingDispatcher = null }) {
    const router = express.Router();
    const controller = createAdminController(
        createAdminService(createAdminRepository(pool), { accountingDispatcher })
    );
    const guard = [authenticate(authService), authorizeRoles('admin', 'manager'), requireVerifiedPhone];

    router.get('/overview', ...guard, controller.getOverview);
    router.get('/coupons', ...guard, controller.listCoupons);
    router.post('/coupons', ...guard, controller.createCoupon);
    router.patch('/coupons/:id', ...guard, controller.updateCoupon);
    router.delete('/coupons/:id', ...guard, controller.deleteCoupon);
    router.get('/complaints', ...guard, controller.listComplaints);
    router.patch('/complaints/:id', ...guard, controller.updateComplaint);
    router.get('/products', ...guard, controller.listProducts);
    router.patch('/products/:id/price', ...guard, controller.updateProductAppPrice);
    router.patch('/restaurants/:id/commission', ...guard, controller.updateRestaurantContractCommission);

    return router;
}

module.exports = { createAdminRouter };
