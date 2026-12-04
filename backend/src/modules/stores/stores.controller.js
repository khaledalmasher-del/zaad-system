const { sendSuccess } = require('../../shared/response');

function createStoresController(service) {
    return {
        list: async (req, res) => {
            const stores = await service.list();
            return sendSuccess(res, { data: stores, message: 'تم جلب المتاجر بنجاح' });
        },
    };
}

module.exports = { createStoresController };
