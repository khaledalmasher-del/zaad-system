const express = require('express');
const { createRestaurantsController } = require('./restaurants.controller');
const { createRestaurantsRepository } = require('./restaurants.repository');
const { createRestaurantsService } = require('./restaurants.service');
const { authenticate, authorizeRoles, requireVerifiedPhone } = require('../../middleware/authenticate');

function createRestaurantsRouter({ pool, authService }) {
    const router = express.Router();
    const controller = createRestaurantsController(
        createRestaurantsService(createRestaurantsRepository(pool))
    );
    const requireAuth = authenticate(authService);
    const verifiedPhone = requireVerifiedPhone;

    router.get('/offers', requireAuth, authorizeRoles('admin', 'manager', 'restaurant'), verifiedPhone, controller.listOffers);
    router.post('/offers', requireAuth, authorizeRoles('admin', 'manager', 'restaurant'), verifiedPhone, controller.createOffer);
    router.patch('/offers/:offerId', requireAuth, authorizeRoles('admin', 'manager', 'restaurant'), verifiedPhone, controller.updateOffer);

    router.patch('/:id/status', requireAuth, authorizeRoles('admin', 'manager'), verifiedPhone, controller.updateStatus);

    return router;
}

module.exports = { createRestaurantsRouter };
