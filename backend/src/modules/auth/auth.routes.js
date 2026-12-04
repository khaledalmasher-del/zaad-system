const express = require('express');
const { authenticate } = require('../../middleware/authenticate');
const { createAuthController } = require('./auth.controller');

function createAuthRouter({ authService }) {
    const router = express.Router();
    const controller = createAuthController(authService);
    const requireAuth = authenticate(authService);

    router.post('/register', controller.register);
    router.post('/login', controller.login);
    router.post('/refresh', controller.refresh);
    router.post('/password/forgot', controller.requestPasswordReset);
    router.post('/password/reset', controller.resetPassword);
    router.get('/me', requireAuth, controller.me);
    router.post('/logout', requireAuth, controller.logout);
    router.post('/otp/request', requireAuth, controller.requestVerification);
    router.post('/otp/verify', requireAuth, controller.verifyContact);
    return router;
}

module.exports = { createAuthRouter };
