const express = require('express');
const { createUsersController } = require('./users.controller');
const { createUsersRepository } = require('./users.repository');
const { createUsersService } = require('./users.service');
const { authenticate, authorizeRoles, requireVerifiedPhone } = require('../../middleware/authenticate');

function createUsersRouter({ pool, authService }) {
    const router = express.Router();
    const controller = createUsersController(createUsersService(createUsersRepository(pool)));
    const requireAuth = authenticate(authService);
    const verifiedPhone = requireVerifiedPhone;

    router.get('/me', requireAuth, verifiedPhone, controller.getMe);
    router.patch('/me', requireAuth, verifiedPhone, controller.updateMe);

    router.get('/', requireAuth, authorizeRoles('admin', 'manager'), verifiedPhone, controller.listForAdmin);
    router.get('/:id', requireAuth, authorizeRoles('admin', 'manager'), verifiedPhone, controller.getDetailForAdmin);
    router.patch('/:id/status', requireAuth, authorizeRoles('admin', 'manager'), verifiedPhone, controller.updateStatusForAdmin);

    return router;
}

module.exports = { createUsersRouter };
