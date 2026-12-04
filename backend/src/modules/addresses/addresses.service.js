const AppError = require('../../shared/app-error');
const { createAddressesRepository } = require('./addresses.repository');

const PHONE_PATTERN = /^\+[1-9]\d{7,14}$/;

function createAddressesService(pool) {
    const repository = createAddressesRepository(pool);

    function validateAddress(input) {
        const recipientName = typeof input.recipientName === 'string'
            ? input.recipientName.trim()
            : '';
        const recipientPhone = typeof input.recipientPhone === 'string'
            ? input.recipientPhone.trim()
            : '';
        const addressLine = typeof input.addressLine === 'string' ? input.addressLine.trim() : '';
        const city = typeof input.city === 'string' ? input.city.trim() : '';
        const label = typeof input.label === 'string' && input.label.trim()
            ? input.label.trim().slice(0, 60)
            : null;
        const deliveryInstructions = typeof input.deliveryInstructions === 'string'
            ? input.deliveryInstructions.trim().slice(0, 500)
            : null;
        const latitude = input.latitude === '' ? Number.NaN : Number(input.latitude);
        const longitude = input.longitude === '' ? Number.NaN : Number(input.longitude);
        if (recipientName.length < 2 || recipientName.length > 120
            || !PHONE_PATTERN.test(recipientPhone)
            || !addressLine || addressLine.length > 300
            || !city || city.length > 120
            || input.latitude === undefined || !Number.isFinite(latitude) || latitude < -90 || latitude > 90
            || input.longitude === undefined || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
            throw new AppError(400, 'INVALID_ADDRESS', 'يرجى إدخال بيانات عنوان صحيحة');
        }
        return {
            label,
            recipientName,
            recipientPhone,
            addressLine,
            city,
            latitude,
            longitude,
            deliveryInstructions,
            isDefault: input.isDefault === true,
        };
    }

    function addressId(rawId) {
        const id = Number(rawId);
        if (!Number.isSafeInteger(id) || id <= 0) {
            throw new AppError(400, 'INVALID_ADDRESS_ID', 'رقم العنوان غير صالح');
        }
        return id;
    }

    function customerId(actor) {
        if (!actor || !actor.customerId) {
            throw new AppError(403, 'CUSTOMER_PROFILE_REQUIRED', 'لا يوجد ملف عميل مرتبط بهذا الحساب');
        }
        return actor.customerId;
    }

    return {
        list: (actor) => repository.list(customerId(actor)),
        create: (input, actor) => repository.create(customerId(actor), validateAddress(input)),
        update: async (rawId, input, actor) => {
            const result = await repository.update(
                customerId(actor),
                addressId(rawId),
                validateAddress(input)
            );
            if (!result) throw new AppError(404, 'ADDRESS_NOT_FOUND', 'العنوان غير موجود');
            return result;
        },
        setDefault: async (rawId, actor) => {
            const result = await repository.setDefault(customerId(actor), addressId(rawId));
            if (!result) throw new AppError(404, 'ADDRESS_NOT_FOUND', 'العنوان غير موجود');
            return result;
        },
        delete: async (rawId, actor) => {
            const result = await repository.delete(customerId(actor), addressId(rawId));
            if (!result) throw new AppError(404, 'ADDRESS_NOT_FOUND', 'العنوان غير موجود');
            return { id: String(result.id) };
        },
    };
}

module.exports = { createAddressesService };
