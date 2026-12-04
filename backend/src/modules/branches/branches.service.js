const AppError = require('../../shared/app-error');
const { createBranchesRepository } = require('./branches.repository');

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function numberInRange(value, field, minimum, maximum) {
    const number = typeof value === 'number' ? value : Number(value);
    if (value === undefined || value === null || String(value).trim() === ''
        || !Number.isFinite(number) || number < minimum || number > maximum) {
        throw new AppError(400, 'VALIDATION_ERROR', `قيمة ${field} غير صالحة`);
    }
    return number;
}

function createBranchesService(pool) {
    const repository = createBranchesRepository(pool);

    function validateBranch(input) {
        const name = typeof input.name === 'string' ? input.name.trim() : '';
        const addressLine = typeof input.addressLine === 'string' ? input.addressLine.trim() : '';
        const city = typeof input.city === 'string' ? input.city.trim() : '';
        if (!name || name.length > 120 || !addressLine || addressLine.length > 300 || !city || city.length > 120) {
            throw new AppError(400, 'VALIDATION_ERROR', 'اسم الفرع والمدينة والعنوان مطلوبة');
        }
        if (typeof input.isOpen !== 'boolean' || typeof input.isActive !== 'boolean') {
            throw new AppError(400, 'VALIDATION_ERROR', 'حالة الفرع غير صالحة');
        }
        const latitude = numberInRange(input.latitude, 'latitude', -90, 90);
        const longitude = numberInRange(input.longitude, 'longitude', -180, 180);
        const deliveryRadiusKm = numberInRange(input.deliveryRadiusKm, 'deliveryRadiusKm', 0.1, 200);
        const hoursInput = input.openingHours;
        if (!Array.isArray(hoursInput) || hoursInput.length !== 7) {
            throw new AppError(400, 'INVALID_OPENING_HOURS', 'يجب تحديد ساعات العمل لكل أيام الأسبوع');
        }
        const weekdays = new Set();
        const openingHours = hoursInput.map((day) => {
            const weekday = Number(day.weekday);
            if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6 || weekdays.has(weekday)
                || typeof day.isClosed !== 'boolean') {
                throw new AppError(400, 'INVALID_OPENING_HOURS', 'جدول ساعات العمل غير صالح');
            }
            weekdays.add(weekday);
            const opensAt = day.isClosed ? null : String(day.opensAt || '');
            const closesAt = day.isClosed ? null : String(day.closesAt || '');
            if (!day.isClosed && (!TIME_PATTERN.test(opensAt) || !TIME_PATTERN.test(closesAt)
                || closesAt <= opensAt)) {
                throw new AppError(400, 'INVALID_OPENING_HOURS', 'وقت الإغلاق يجب أن يأتي بعد وقت الفتح');
            }
            return { weekday, opensAt, closesAt, isClosed: day.isClosed };
        });
        if (input.isOpen && !input.isActive) {
            throw new AppError(400, 'INACTIVE_BRANCH_CANNOT_OPEN', 'لا يمكن فتح فرع موقوف');
        }
        if (input.isOpen && openingHours.every((day) => day.isClosed)) {
            throw new AppError(400, 'BRANCH_HAS_NO_OPENING_HOURS', 'لا يمكن فتح فرع مغلق طوال الأسبوع');
        }

        if (!Array.isArray(input.deliveryZones) || input.deliveryZones.length > 20) {
            throw new AppError(400, 'INVALID_DELIVERY_ZONES', 'قائمة مناطق التوصيل غير صالحة');
        }
        const zoneNames = new Set();
        const deliveryZones = input.deliveryZones.map((zone) => {
            const zoneName = typeof zone.name === 'string' ? zone.name.trim() : '';
            if (!zoneName || zoneName.length > 120 || zoneNames.has(zoneName.toLowerCase())) {
                throw new AppError(400, 'INVALID_DELIVERY_ZONES', 'اسم منطقة التوصيل مفقود أو مكرر');
            }
            zoneNames.add(zoneName.toLowerCase());
            if (typeof zone.isActive !== 'boolean') {
                throw new AppError(400, 'INVALID_DELIVERY_ZONES', 'حالة منطقة التوصيل غير صالحة');
            }
            return {
                name: zoneName,
                latitude: numberInRange(zone.latitude, 'latitude', -90, 90),
                longitude: numberInRange(zone.longitude, 'longitude', -180, 180),
                radiusMeters: numberInRange(zone.radiusMeters, 'radiusMeters', 100, 200000),
                deliveryFee: numberInRange(zone.deliveryFee, 'deliveryFee', 0, 100000),
                minimumOrderAmount: numberInRange(zone.minimumOrderAmount ?? 0, 'minimumOrderAmount', 0, 100000),
                isActive: zone.isActive,
            };
        });
        if (input.isOpen && !deliveryZones.some((zone) => zone.isActive)) {
            throw new AppError(400, 'BRANCH_HAS_NO_DELIVERY_ZONE', 'أضف منطقة توصيل نشطة قبل فتح الفرع');
        }
        return {
            name,
            addressLine,
            city,
            latitude,
            longitude,
            deliveryRadiusKm,
            isOpen: input.isOpen,
            isActive: input.isActive,
            openingHours,
            deliveryZones,
        };
    }

    return {
        listRestaurants: () => repository.listRestaurants(),
        create: async (rawRestaurantId, input) => {
            const restaurantId = Number(rawRestaurantId);
            if (!Number.isSafeInteger(restaurantId) || restaurantId <= 0) {
                throw new AppError(400, 'INVALID_RESTAURANT_ID', 'رقم المطعم غير صالح');
            }
            const branch = validateBranch(input);
            const result = await repository.create(restaurantId, branch);
            if (!result) throw new AppError(404, 'RESTAURANT_NOT_FOUND', 'المطعم غير موجود');
            return result;
        },
        update: async (rawBranchId, input) => {
            const branchId = Number(rawBranchId);
            if (!Number.isSafeInteger(branchId) || branchId <= 0) {
                throw new AppError(400, 'INVALID_BRANCH_ID', 'رقم الفرع غير صالح');
            }
            const result = await repository.update(branchId, validateBranch(input));
            if (!result) throw new AppError(404, 'BRANCH_NOT_FOUND', 'الفرع غير موجود');
            return result;
        },
    };
}

module.exports = { createBranchesService };
