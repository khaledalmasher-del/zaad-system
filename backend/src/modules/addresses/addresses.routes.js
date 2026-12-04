const express = require('express');
const { authenticate, authorizeRoles, requireVerifiedPhone } = require('../../middleware/authenticate');
const { createAddressesController } = require('./addresses.controller');
const { createAddressesService } = require('./addresses.service');

function createAddressesRouter({ pool, authService }) {
    const router = express.Router();
    const controller = createAddressesController(createAddressesService(pool));
    const requireCustomer = [
        authenticate(authService),
        authorizeRoles('customer'),
        requireVerifiedPhone,
    ];
    router.get('/', ...requireCustomer, controller.list);
    router.post('/', ...requireCustomer, controller.create);
    router.patch('/:id', ...requireCustomer, controller.update);
    router.patch('/:id/default', ...requireCustomer, controller.setDefault);
    router.delete('/:id', ...requireCustomer, controller.delete);
    return router;
}

module.exports = { createAddressesRouter };
