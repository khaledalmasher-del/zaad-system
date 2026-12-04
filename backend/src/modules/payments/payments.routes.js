'use strict';

const express = require('express');
const { authenticate, requireVerifiedPhone } = require('../../middleware/authenticate');
const { createRateLimiter } = require('../../middleware/rate-limiter');
const { createPaymentsRepository } = require('./payments.repository');
const { createPaymentsService } = require('./payments.service');
const { createPaymentsController } = require('./payments.controller');

function createPaymentsRouter({ pool, authService }) {
    const repository = createPaymentsRepository(pool);
    const service = createPaymentsService(repository);
    const controller = createPaymentsController(service);
    const webhookRateLimit = createRateLimiter({ windowMs: 60_000, maxRequests: 60 });

    const router = express.Router();
    router.post('/intents', authenticate(authService), requireVerifiedPhone, controller.createIntent);
    router.post('/webhooks/:provider', webhookRateLimit, controller.handleWebhook);
    return router;
}

module.exports = { createPaymentsRouter };
