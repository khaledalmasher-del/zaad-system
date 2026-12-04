const AppError = require('../../shared/app-error');

const DISCOUNT_TYPES = new Set(['percentage', 'fixed']);
const COMPLAINT_STATUSES = new Set(['open', 'in_review', 'resolved', 'rejected']);

function createAdminService(repository, { accountingDispatcher = null } = {}) {
    function parseId(value, fieldName) {
        const id = Number(value);
        if (!Number.isSafeInteger(id) || id <= 0) {
            throw new AppError(400, 'VALIDATION_ERROR', `قيمة ${fieldName} غير صالحة`);
        }
        return id;
    }

    return {
        getOverview: async () => {
            const overview = await repository.getPlatformOverview();
            let accountingSummary = null;
            if (accountingDispatcher && accountingDispatcher.isConfigured()) {
                try {
                    const report = await accountingDispatcher.fetchReport('/api/reports/trial-balance');
                    accountingSummary = report ? report.data.totals : null;
                } catch {
                    accountingSummary = null;
                }
            }
            return {
                ...overview,
                accountingSummary,
            };
        },

        listCoupons: (query = {}) => {
            const isActive = query.isActive === undefined
                ? null
                : String(query.isActive).toLowerCase() === 'true';
            return repository.listCoupons({
                isActive,
                limit: Math.min(200, Math.max(1, Number(query.limit) || 50)),
                offset: Math.max(0, Number(query.offset) || 0),
            });
        },

        createCoupon: async (input = {}) => {
            const code = typeof input.code === 'string' ? input.code.trim().toUpperCase() : '';
            if (code.length < 3 || code.length > 60 || !/^[A-Z0-9_-]+$/.test(code)) {
                throw new AppError(400, 'INVALID_COUPON_CODE', 'رمز الكوبون يجب أن يتكون من 3 إلى 60 حرفاً أو رقماً');
            }
            const discountType = typeof input.discountType === 'string' ? input.discountType.trim() : '';
            if (!DISCOUNT_TYPES.has(discountType)) {
                throw new AppError(400, 'VALIDATION_ERROR', 'نوع الخصم يجب أن يكون percentage أو fixed');
            }
            const discountValue = Number(input.discountValue);
            if (!Number.isFinite(discountValue) || discountValue <= 0 || (discountType === 'percentage' && discountValue > 100)) {
                throw new AppError(400, 'VALIDATION_ERROR', 'قيمة الخصم غير صالحة');
            }
            const minimumOrderAmount = Number(input.minimumOrderAmount ?? 0);
            if (!Number.isFinite(minimumOrderAmount) || minimumOrderAmount < 0) {
                throw new AppError(400, 'VALIDATION_ERROR', 'الحد الأدنى للطلب غير صالح');
            }
            const maximumDiscountAmount = input.maximumDiscountAmount === undefined || input.maximumDiscountAmount === null
                ? null
                : Number(input.maximumDiscountAmount);
            if (maximumDiscountAmount !== null && (!Number.isFinite(maximumDiscountAmount) || maximumDiscountAmount < 0)) {
                throw new AppError(400, 'VALIDATION_ERROR', 'الحد الأقصى للخصم غير صالح');
            }
            const startsAt = new Date(input.startsAt);
            const endsAt = new Date(input.endsAt);
            if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) {
                throw new AppError(400, 'VALIDATION_ERROR', 'فترة صلاحية الكوبون غير صالحة');
            }
            const offerId = input.offerId ? parseId(input.offerId, 'offerId') : null;
            const usageLimit = input.usageLimit === undefined || input.usageLimit === null
                ? null
                : parseId(input.usageLimit, 'usageLimit');
            const perCustomerLimit = input.perCustomerLimit === undefined || input.perCustomerLimit === null
                ? null
                : parseId(input.perCustomerLimit, 'perCustomerLimit');

            try {
                return await repository.createCoupon({
                    offerId,
                    code,
                    discountType,
                    discountValue,
                    minimumOrderAmount,
                    maximumDiscountAmount,
                    startsAt: startsAt.toISOString(),
                    endsAt: endsAt.toISOString(),
                    usageLimit,
                    perCustomerLimit,
                    isActive: input.isActive !== false,
                });
            } catch (error) {
                if (error && error.code === '23505') {
                    throw new AppError(409, 'DUPLICATE_COUPON_CODE', 'رمز الكوبون مستخدم مسبقاً');
                }
                throw error;
            }
        },

        updateCoupon: async (rawId, input = {}) => {
            const couponId = parseId(rawId, 'couponId');
            const isActive = typeof input.isActive === 'boolean' ? input.isActive : null;
            let usageLimit;
            if (input.usageLimit !== undefined) {
                usageLimit = input.usageLimit === null ? null : parseId(input.usageLimit, 'usageLimit');
            }
            let endsAt = null;
            if (input.endsAt !== undefined) {
                const parsed = new Date(input.endsAt);
                if (Number.isNaN(parsed.getTime())) {
                    throw new AppError(400, 'VALIDATION_ERROR', 'تاريخ انتهاء الكوبون غير صالح');
                }
                endsAt = parsed.toISOString();
            }
            const updated = await repository.updateCoupon(couponId, { isActive, usageLimit, endsAt });
            if (!updated) throw new AppError(404, 'COUPON_NOT_FOUND', 'الكوبون غير موجود');
            return updated;
        },

        deleteCoupon: async (rawId) => {
            const couponId = parseId(rawId, 'couponId');
            const deleted = await repository.deleteCoupon(couponId);
            if (!deleted) throw new AppError(404, 'COUPON_NOT_FOUND', 'الكوبون غير موجود');
            return { id: deleted.id, deleted: true };
        },

        listComplaints: (query = {}) => {
            const status = typeof query.status === 'string' && query.status.trim() ? query.status.trim() : null;
            const category = typeof query.category === 'string' && query.category.trim() ? query.category.trim() : null;
            return repository.listComplaints({
                status,
                category,
                limit: Math.min(200, Math.max(1, Number(query.limit) || 50)),
                offset: Math.max(0, Number(query.offset) || 0),
            });
        },

        updateComplaint: async (rawId, input = {}) => {
            const complaintId = parseId(rawId, 'complaintId');
            const status = input.status === undefined ? null : String(input.status).trim();
            if (status !== null && !COMPLAINT_STATUSES.has(status)) {
                throw new AppError(400, 'INVALID_COMPLAINT_STATUS', 'حالة الشكوى غير صالحة');
            }
            let assignedToUserId;
            if (input.assignedToUserId !== undefined) {
                assignedToUserId = input.assignedToUserId === null
                    ? null
                    : parseId(input.assignedToUserId, 'assignedToUserId');
            }
            const resolution = input.resolution === undefined
                ? undefined
                : (input.resolution === null ? null : String(input.resolution).trim().slice(0, 1000));

            if (['resolved', 'rejected'].includes(status) && !resolution) {
                throw new AppError(400, 'RESOLUTION_REQUIRED', 'يرجى كتابة قرار أو نتيجة معالجة الشكوى');
            }

            const updated = await repository.updateComplaint(complaintId, {
                status,
                assignedToUserId,
                resolution,
            });
            if (!updated) throw new AppError(404, 'COMPLAINT_NOT_FOUND', 'الشكوى غير موجودة');
            return updated;
        },

        listProducts: () => repository.listProductsForAdmin(),

        updateProductAppPrice: async (rawProductId, input = {}) => {
            const productId = parseId(rawProductId, 'productId');
            const appPrice = Number(input.appPrice ?? input.price);
            if (!Number.isFinite(appPrice) || appPrice < 0 || appPrice > 100000) {
                throw new AppError(400, 'VALIDATION_ERROR', 'سعر التطبيق غير صالح');
            }
            const updated = await repository.updateProductAppPrice(productId, Number(appPrice.toFixed(3)));
            if (!updated) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'المنتج غير موجود');
            return updated;
        },

        updateRestaurantContractCommission: async (rawRestaurantId, input = {}) => {
            const restaurantId = parseId(rawRestaurantId, 'restaurantId');
            const rate = Number(input.percentageRate ?? input.contractCommissionRate);
            if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
                throw new AppError(400, 'VALIDATION_ERROR', 'نسبة العقد يجب أن تكون بين 0 و 100');
            }
            const updated = await repository.updateRestaurantContractCommission(restaurantId, Number(rate.toFixed(2)));
            if (!updated) throw new AppError(404, 'RESTAURANT_NOT_FOUND', 'المطعم غير موجود');
            return updated;
        },
    };
}

module.exports = { createAdminService };
