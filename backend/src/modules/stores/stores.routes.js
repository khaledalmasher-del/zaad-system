const express = require('express');
const { createStoresController } = require('./stores.controller');
const { createStoresRepository } = require('./stores.repository');
const { createStoresService } = require('./stores.service');

function createStoresRouter({ pool }) {
    const router = express.Router();
    const controller = createStoresController(createStoresService(createStoresRepository(pool)));
    router.get('/', controller.list);
    return router;
}

module.exports = { createStoresRouter };
