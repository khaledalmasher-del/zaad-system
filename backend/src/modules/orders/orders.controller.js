const { sendSuccess } = require('../../shared/response');

function createOrdersController(service) {
    return {
        create: async (req, res) => {
            const order = await service.create(req.body ?? {}, req.auth);
            return sendSuccess(res, {
                statusCode: 201,
                data: order,
                message: 'تم إنشاء الطلب بنجاح',
            });
        },
        quote: async (req, res) => {
            const quote = await service.quote(req.body ?? {}, req.auth);
            return sendSuccess(res, { data: quote, message: 'تم احتساب ملخص الطلب' });
        },
        list: async (req, res) => {
            const orders = await service.list(req.auth, req.query);
            return sendSuccess(res, { data: orders, message: 'تم جلب الطلبات بنجاح' });
        },
        get: async (req, res) => {
            const order = await service.get(req.params.id, req.auth);
            return sendSuccess(res, { data: order, message: 'تم جلب تفاصيل الطلب' });
        },
        cancel: async (req, res) => {
            const order = await service.cancel(req.params.id, req.body ?? {}, req.auth);
            return sendSuccess(res, { data: order, message: 'تم إلغاء الطلب' });
        },
        reorder: async (req, res) => {
            const order = await service.reorder(req.params.id, req.auth);
            return sendSuccess(res, {
                statusCode: 201,
                data: order,
                message: 'تم إنشاء الطلب مجددًا',
            });
        },
        updateLocation: async (req, res) => {
            const result = await service.updateLocation(req.params.id, req.body ?? {}, req.auth);
            return sendSuccess(res, { data: result, message: 'تم تحديث موقع الكابتن' });
        },
        updateStatus: async (req, res) => {
            const order = await service.updateStatus(
                req.params.id,
                req.body?.status,
                req.body?.note,
                req.auth,
                req.body?.preparationMinutes
            );
            return sendSuccess(res, { data: order, message: 'تم تحديث حالة الطلب بنجاح' });
        },
    };
}

module.exports = { createOrdersController };
