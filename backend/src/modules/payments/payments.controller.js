'use strict';

const { ok } = require('../../shared/response');

function createPaymentsController(service) {
    return {
        createIntent: async (req, res, next) => {
            try {
                const result = await service.createIntent(req.auth, req.body);
                return ok(res, result, 201);
            } catch (err) {
                return next(err);
            }
        },

        handleWebhook: async (req, res, next) => {
            try {
                const sig = req.headers['x-webhook-signature'] || req.headers['stripe-signature'] || '';
                const result = await service.handleWebhook(req.params.provider, req.body, sig);
                return ok(res, result);
            } catch (err) {
                return next(err);
            }
        },
    };
}

module.exports = { createPaymentsController };
