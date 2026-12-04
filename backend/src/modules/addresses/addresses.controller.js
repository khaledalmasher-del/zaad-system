const { sendSuccess } = require('../../shared/response');

function createAddressesController(service) {
    return {
        list: async (req, res) => sendSuccess(res, {
            data: await service.list(req.auth),
            message: 'تم جلب العناوين',
        }),
        create: async (req, res) => sendSuccess(res, {
            statusCode: 201,
            data: await service.create(req.body ?? {}, req.auth),
            message: 'تم حفظ العنوان',
        }),
        update: async (req, res) => sendSuccess(res, {
            data: await service.update(req.params.id, req.body ?? {}, req.auth),
            message: 'تم تحديث العنوان',
        }),
        setDefault: async (req, res) => sendSuccess(res, {
            data: await service.setDefault(req.params.id, req.auth),
            message: 'تم اختيار العنوان الافتراضي',
        }),
        delete: async (req, res) => sendSuccess(res, {
            data: await service.delete(req.params.id, req.auth),
            message: 'تم حذف العنوان',
        }),
    };
}

module.exports = { createAddressesController };
