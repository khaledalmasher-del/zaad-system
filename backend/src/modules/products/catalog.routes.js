const express = require('express');
const { createCatalogController } = require('./catalog.controller');
const { createCatalogService } = require('./catalog.service');

function createCatalogRouter({ pool }) {
    const router = express.Router();
    const controller = createCatalogController(createCatalogService(pool));
    router.get('/', controller.listRestaurants);
    router.get('/:restaurantId/menu', controller.getMenu);
    return router;
}

module.exports = { createCatalogRouter };
