const { sendSuccess } = require('../../shared/response');

function createCatalogController(service) {
    return {
        listRestaurants: async (req, res) => sendSuccess(res, {
            data: await service.listRestaurants(req.query),
            message: 'تم جلب المطاعم',
        }),
        getMenu: async (req, res) => sendSuccess(res, {
            data: await service.getMenu(req.params.restaurantId, req.query.branchId),
            message: 'تم جلب قائمة المطعم',
        }),
    };
}

module.exports = { createCatalogController };
