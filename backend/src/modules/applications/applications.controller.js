const { sendSuccess } = require('../../shared/response');

function createApplicationsController(service) {
    return {
        submit: async (req, res) => {
            try {
                const result = await service.submit(req.body ?? {}, req.ip, req.files ?? []);
                return sendSuccess(res, {
                    statusCode: 201,
                    data: result,
                    message: 'تم استلام طلب الانضمام وسيُراجع من الإدارة',
                });
            } finally {
                await service.cleanupUploads(req.files ?? []);
            }
        },
        list: async (req, res) => {
            const applications = await service.list(req.query.status);
            return sendSuccess(res, { data: applications, message: 'تم جلب طلبات الانضمام' });
        },
        decide: async (req, res) => {
            const application = await service.decide(
                req.params.id,
                req.body?.decision,
                req.body?.reason,
                req.auth.id
            );
            return sendSuccess(res, { data: application, message: 'تم حفظ قرار المراجعة' });
        },
        document: async (req, res) => {
            const file = await service.readDocument(req.params.id, req.params.documentId);
            const safeName = encodeURIComponent(file.originalName);
            res.set({
                'Content-Type': file.mimeType,
                'Content-Length': file.buffer.length,
                'Content-Disposition': `inline; filename*=UTF-8''${safeName}`,
                'Cache-Control': 'private, no-store',
                'X-Content-Type-Options': 'nosniff',
            });
            return res.send(file.buffer);
        },
    };
}

module.exports = { createApplicationsController };
