const express = require('express');
const { authenticate, authorizeRoles, requireVerifiedPhone } = require('../../middleware/authenticate');
const { createRestaurantOpsController } = require('./restaurant-ops.controller');
const { createRestaurantOpsService } = require('./restaurant-ops.service');

function createRestaurantOpsRouter({ pool, authService, publicUploadDir }) {
    const router = express.Router();
    const controller = createRestaurantOpsController(createRestaurantOpsService(pool, { publicUploadDir }));
    router.use(authenticate(authService), authorizeRoles('restaurant'), requireVerifiedPhone);

    router.get('/dashboard', controller.dashboard);
    router.get('/notifications', controller.consumeNotifications);
    router.get('/branches', controller.listBranches);
    router.patch('/branches/:branchId', controller.updateBranch);
    router.put('/branches/:branchId/hours', controller.updateBranchHours);
    router.get('/categories', controller.listCategories);
    router.post('/categories', controller.createCategory);
    router.get('/products', controller.listProducts);
    router.post('/products/image', controller.uploadProductImage);
    router.post('/products', controller.createProduct);
    router.patch('/products/:productId', controller.updateProduct);
    router.get('/reviews', controller.listReviews);
    router.patch('/reviews/:reviewId/reply', controller.replyToReview);
    router.get('/quick-replies', controller.listQuickReplies);
    router.post('/quick-replies', controller.createQuickReply);
    router.delete('/quick-replies/:replyId', controller.deleteQuickReply);
    return router;
}

module.exports = { createRestaurantOpsRouter };
