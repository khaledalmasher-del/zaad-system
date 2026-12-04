const express = require('express');
const { authenticate, authorizeRoles } = require('../../middleware/authenticate');
const { createBranchesController } = require('./branches.controller');
const { createBranchesService } = require('./branches.service');

function createBranchesRouter({ pool, authService }) {
    const router = express.Router();
    const controller = createBranchesController(createBranchesService(pool));
    const requireReviewer = [authenticate(authService), authorizeRoles('admin', 'manager')];
    router.get('/restaurants', ...requireReviewer, controller.list);
    router.post('/restaurants/:restaurantId/branches', ...requireReviewer, controller.create);
    router.patch('/branches/:branchId', ...requireReviewer, controller.update);
    return router;
}

module.exports = { createBranchesRouter };
