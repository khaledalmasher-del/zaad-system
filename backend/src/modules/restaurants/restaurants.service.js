const AppError = require('../../shared/app-error');

const RESTAURANT_STATUSES = new Set(['pending', 'active', 'inactive', 'suspended']);
const DISCOUNT_TYPES = new Set(['percentage', 'fixed']);

function createRestaurantsService(repository) {
    function parseId(value, fieldName) {
        const id = Number(value);
        if (!Number.isSafeInteger(id) || id <= 0) {
            throw new AppError(400, 'VALIDATION_ERROR', `قيمة ${fieldName} غير صالحة`);
        }
        return id;
    }

    function isAdmin(actor) {
        return Boolean(actor && actor.roles.some((r) => ['admin', 'manager'].includes(r)));
    }

    function resolveRestaurantScope(actor, requestedId = null) {
        if (isAdmin(actor)) {
            return requestedId ? parseId(requestedId, 'restaurantId') : null;
        }
        if (actor && actor.roles.includes('restaurant') && actor.restaurantId) {
            return Number(actor.restaurantId);
        }
        throw new AppError(403, 'FORBIDDEN', 'لا تملك صلاحية إدارة عروض المطعم');
    }

    return {
        updateStatus: async (rawId, input = {}) => {
            const restaurantId = parseId(rawId, 'restaurantId');
            const status = typeof input.status === 'string' ? input.status.trim() : '';
            if (!RESTAURANT_STATUSES.has(status)) {
                throw new AppError(400, 'INVALID_RESTAURANT_STATUS', 'حالة المطعم غير صالحة');
            }
            const updated = await repository.updateRestaurantStatus(restaurantId, status);
            if (!updated) throw new AppError(404, 'RESTAURANT_NOT_FOUND', 'المطعم غير موجود');
            return updated;
        },

        listOffers: (actor, query = {}) => {
            const restaurantId = resolveRestaurantScope(actor, query.restaurantId);
            const isActive = query.isActive === undefined
                ? null
                : String(query.isActive).toLowerCase() === 'true';
            return repository.listOffers({
                restaurantId,
                isActive,
                limit: Math.min(200, Math.max(1, Number(query.limit) || 50)),
                offset: Math.max(0, Number(query.offset) || 0),
            });
        },

        createOffer: (actor, input = {}) => {
            const restaurantId = resolveRestaurantScope(actor, input.restaurantId);
            if (!restaurantId) {
                throw new AppError(400, 'VALIDATION_ERROR', 'معرف المطعم restaurantId مطلوب');
            }
            const title = typeof input.title === 'string' ? input.title.trim() : '';
            if (title.length < 2 || title.length > 150) {
                throw new AppError(400, 'VALIDATION_ERROR', 'عنوان العرض يجب أن يكون بين 2 و 150 حرفاً');
            }
            const discountType = typeof input.discountType === 'string' ? input.discountType.trim() : '';
            if (!DISCOUNT_TYPES.has(discountType)) {
                throw new AppError(400, 'VALIDATION_ERROR', 'نوع الخصم يجب أن يكون percentage أو fixed');
            }
            const discountValue = Number(input.discountValue);
            if (!Number.isFinite(discountValue) || discountValue <= 0 || (discountType === 'percentage' && discountValue > 100)) {
                throw new AppError(400, 'VALIDATION_ERROR', 'قيمة الخصم غير صالحة');
            }
            const startsAt = new Date(input.startsAt);
            const endsAt = new Date(input.endsAt);
            if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) {
                throw new AppError(400, 'VALIDATION_ERROR', 'تواريخ بداية ونهاية العرض غير صالحة');
            }
            return repository.createOffer({
                restaurantId,
                title,
                description: typeof input.description === 'string' ? input.description.trim().slice(0, 500) : null,
                discountType,
                discountValue,
                startsAt: startsAt.toISOString(),
                endsAt: endsAt.toISOString(),
                isActive: input.isActive !== false,
            });
        },

        updateOffer: async (actor, rawOfferId, input = {}) => {
            const offerId = parseId(rawOfferId, 'offerId');
            const restaurantScope = isAdmin(actor) ? null : resolveRestaurantScope(actor);
            const title = typeof input.title === 'string' ? input.title.trim().slice(0, 150) : null;
            const isActive = typeof input.isActive === 'boolean' ? input.isActive : null;
            let endsAt = null;
            if (input.endsAt !== undefined) {
                const parsed = new Date(input.endsAt);
                if (Number.isNaN(parsed.getTime())) {
                    throw new AppError(400, 'VALIDATION_ERROR', 'تاريخ انتهاء العرض غير صالح');
                }
                endsAt = parsed.toISOString();
            }
            const updated = await repository.updateOffer(offerId, restaurantScope, {
                title: title || null,
                description: typeof input.description === 'string' ? input.description.trim().slice(0, 500) : undefined,
                isActive,
                endsAt,
            });
            if (!updated) throw new AppError(404, 'OFFER_NOT_FOUND', 'العرض غير موجود');
            return updated;
        },
    };
}

module.exports = { createRestaurantsService };
