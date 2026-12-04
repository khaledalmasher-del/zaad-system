const express = require('express');
const { createHealthController } = require('./health.controller');
const { createHealthRepository } = require('./health.repository');
const { createHealthService } = require('./health.service');

function createHealthRouter({ pool }) {
    const router = express.Router();
    const controller = createHealthController(createHealthService(createHealthRepository(pool)));
    router.get('/', controller.getHealth);
    return router;
}

module.exports = { createHealthRouter };
