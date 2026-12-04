const { sendSuccess } = require('../../shared/response');

function createBranchesController(service) {
    return {
        list: async (req, res) => sendSuccess(res, {
            data: await service.listRestaurants(),
            message: 'تم جلب المطاعم وفروعها',
        }),
        create: async (req, res) => sendSuccess(res, {
            statusCode: 201,
            data: await service.create(req.params.restaurantId, req.body ?? {}),
            message: 'تم إنشاء الفرع',
        }),
        update: async (req, res) => sendSuccess(res, {
            data: await service.update(req.params.branchId, req.body ?? {}),
            message: 'تم تحديث إعدادات الفرع',
        }),
    };
}

module.exports = { createBranchesController };
