const { sendSuccess } = require('../../shared/response');

function createRestaurantOpsController(service) {
    return {
        listBranches: async (req, res) => sendSuccess(res, {
            data: await service.listBranches(req.auth),
            message: 'تم جلب الفروع',
        }),
        updateBranch: async (req, res) => sendSuccess(res, {
            data: await service.updateBranch(req.params.branchId, req.body ?? {}, req.auth),
            message: 'تم تحديث الفرع',
        }),
        updateBranchHours: async (req, res) => sendSuccess(res, {
            data: await service.updateBranchHours(req.params.branchId, req.body ?? {}, req.auth),
            message: 'تم تحديث ساعات العمل',
        }),
        listCategories: async (req, res) => sendSuccess(res, {
            data: await service.listCategories(req.auth),
            message: 'تم جلب الأقسام',
        }),
        createCategory: async (req, res) => sendSuccess(res, {
            statusCode: 201,
            data: await service.createCategory(req.body ?? {}, req.auth),
            message: 'تم إنشاء القسم',
        }),
        listProducts: async (req, res) => sendSuccess(res, {
            data: await service.listProducts(req.auth),
            message: 'تم جلب المنتجات',
        }),
        createProduct: async (req, res) => sendSuccess(res, {
            statusCode: 201,
            data: await service.createProduct(req.body ?? {}, req.auth),
            message: 'تم إنشاء المنتج',
        }),
        updateProduct: async (req, res) => sendSuccess(res, {
            data: await service.updateProduct(req.params.productId, req.body ?? {}, req.auth),
            message: 'تم تحديث المنتج',
        }),
        uploadProductImage: async (req, res) => sendSuccess(res, {
            statusCode: 201,
            data: await service.uploadProductImage(req.body ?? {}, req.auth),
            message: 'تم رفع صورة الطبق بنجاح',
        }),
        dashboard: async (req, res) => sendSuccess(res, {
            data: await service.dashboard(req.query, req.auth),
            message: 'تم جلب إحصاءات المطعم',
        }),
        listReviews: async (req, res) => sendSuccess(res, {
            data: await service.listReviews(req.auth),
            message: 'تم جلب التقييمات',
        }),
        replyToReview: async (req, res) => sendSuccess(res, {
            data: await service.replyToReview(req.params.reviewId, req.body ?? {}, req.auth),
            message: 'تم إرسال الرد على التقييم',
        }),
        listQuickReplies: async (req, res) => sendSuccess(res, {
            data: await service.listQuickReplies(req.auth),
            message: 'تم جلب قوالب الردود',
        }),
        createQuickReply: async (req, res) => sendSuccess(res, {
            statusCode: 201,
            data: await service.createQuickReply(req.body ?? {}, req.auth),
            message: 'تم حفظ قالب الرد',
        }),
        deleteQuickReply: async (req, res) => sendSuccess(res, {
            data: await service.deleteQuickReply(req.params.replyId, req.auth),
            message: 'تم حذف قالب الرد',
        }),
        consumeNotifications: async (req, res) => sendSuccess(res, {
            data: await service.consumeNotifications(req.auth),
            message: 'تم جلب إشعارات الطلبات',
        }),
    };
}

module.exports = { createRestaurantOpsController };
