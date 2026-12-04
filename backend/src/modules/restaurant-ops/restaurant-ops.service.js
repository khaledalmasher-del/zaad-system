const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const AppError = require('../../shared/app-error');
const { createRestaurantOpsRepository } = require('./restaurant-ops.repository');

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const PRODUCT_IMAGE_TYPES = new Map([
    ['image/jpeg', 'jpg'],
    ['image/jpg', 'jpg'],
    ['image/png', 'png'],
    ['image/webp', 'webp'],
]);

function hasValidImageMagicBytes(buffer, ext) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
    if (ext === 'jpg') {
        return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }
    if (ext === 'png') {
        return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    }
    if (ext === 'webp') {
        return buffer.subarray(0, 4).toString('ascii') === 'RIFF'
            && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    }
    return false;
}

function createRestaurantOpsService(
    pool,
    { publicUploadDir = path.resolve(__dirname, '../../../var/public-uploads') } = {}
) {
    const repository = createRestaurantOpsRepository(pool);

    function restaurantId(actor) {
        const id = Number(actor.restaurantId);
        if (!actor.roles.includes('restaurant') || !Number.isSafeInteger(id) || id <= 0) {
            throw new AppError(403, 'RESTAURANT_PROFILE_REQUIRED', 'لا يوجد ملف مطعم مرتبط بالحساب');
        }
        return id;
    }

    function parseId(value, field) {
        const id = Number(value);
        if (!Number.isSafeInteger(id) || id <= 0) {
            throw new AppError(400, 'VALIDATION_ERROR', `قيمة ${field} غير صالحة`);
        }
        return id;
    }

    function validateProduct(input) {
        const name = typeof input.name === 'string' ? input.name.trim() : '';
        const description = typeof input.description === 'string' ? input.description.trim() : '';
        const rawImageUrl = typeof input.imageUrl === 'string' ? input.imageUrl.trim() : '';
        const imageUrl = rawImageUrl || null;
        const validImageUrl = imageUrl === null
            || (imageUrl.length <= 1000
                && (/^https?:\/\/\S+$/i.test(imageUrl) || /^\/uploads\/products\/[a-zA-Z0-9._-]+$/.test(imageUrl)));
        const sku = typeof input.sku === 'string' && input.sku.trim() ? input.sku.trim() : null;
        const price = Number(input.price);
        const currencyCode = typeof input.currencyCode === 'string'
            ? input.currencyCode.trim().toUpperCase()
            : 'JOD';
        const inventoryQuantity = input.inventoryQuantity === null || input.inventoryQuantity === ''
            || input.inventoryQuantity === undefined
            ? null
            : Number(input.inventoryQuantity);
        if (!name || name.length > 160 || description.length > 2000 || !validImageUrl
            || (sku !== null && sku.length > 80)
            || !Number.isFinite(price) || price < 0 || price > 100000000
            || Math.abs(price * 1000 - Math.round(price * 1000)) > 0.000001
            || !/^[A-Z]{3}$/.test(currencyCode)
            || typeof input.isAvailable !== 'boolean'
            || (inventoryQuantity !== null
                && (!Number.isSafeInteger(inventoryQuantity) || inventoryQuantity < 0
                    || inventoryQuantity > 10000000))) {
            throw new AppError(400, 'INVALID_PRODUCT', 'بيانات المنتج أو السعر أو الصورة أو المخزون غير صالحة');
        }
        const categoryId = input.categoryId === null || input.categoryId === ''
            || input.categoryId === undefined
            ? null
            : parseId(input.categoryId, 'category_id');
        return { name, description: description || null, imageUrl, sku, price, currencyCode,
            isAvailable: input.isAvailable, inventoryQuantity, categoryId };
    }

    function validateHours(rawHours) {
        if (!Array.isArray(rawHours) || rawHours.length !== 7) {
            throw new AppError(400, 'INVALID_OPENING_HOURS', 'يجب تحديد جدول ساعات العمل للأسبوع كاملًا');
        }
        const weekdays = new Set();
        return rawHours.map((day) => {
            const weekday = Number(day.weekday);
            if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6
                || weekdays.has(weekday) || typeof day.isClosed !== 'boolean') {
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
    }

    function validateDate(value, field) {
        const date = typeof value === 'string' && DATE_PATTERN.test(value)
            ? new Date(`${value}T00:00:00Z`)
            : null;
        if (!date || Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== value) {
            throw new AppError(400, 'INVALID_DATE_RANGE', `قيمة ${field} غير صالحة`);
        }
        return value;
    }

    return {
        listBranches: (actor) => repository.listBranches(restaurantId(actor)),
        updateBranch: async (rawBranchId, input, actor) => {
            const branchId = parseId(rawBranchId, 'branch_id');
            const changes = {};
            if (input.isOpen !== undefined) {
                if (typeof input.isOpen !== 'boolean') {
                    throw new AppError(400, 'INVALID_BRANCH_STATUS', 'حالة الفرع غير صالحة');
                }
                changes.isOpen = input.isOpen;
            }
            if (input.preparationTimeMinutes !== undefined) {
                const minutes = Number(input.preparationTimeMinutes);
                if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) {
                    throw new AppError(400, 'INVALID_PREPARATION_TIME', 'وقت التحضير يجب أن يكون من 1 إلى 240 دقيقة');
                }
                changes.preparationTimeMinutes = minutes;
            }
            if (Object.keys(changes).length === 0) {
                throw new AppError(400, 'EMPTY_BRANCH_UPDATE', 'أرسل حالة الفرع أو وقت التحضير لتحديثه');
            }
            const result = await repository.updateBranch(restaurantId(actor), branchId, changes);
            if (!result) throw new AppError(404, 'BRANCH_NOT_FOUND', 'الفرع غير موجود');
            return result;
        },
        updateBranchHours: async (rawBranchId, input, actor) => {
            const result = await repository.updateBranchHours(
                restaurantId(actor),
                parseId(rawBranchId, 'branch_id'),
                validateHours(input.openingHours)
            );
            if (!result) throw new AppError(404, 'BRANCH_NOT_FOUND', 'الفرع غير موجود');
            return result;
        },
        listCategories: (actor) => repository.listCategories(restaurantId(actor)),
        createCategory: async (input, actor) => {
            const name = typeof input.name === 'string' ? input.name.trim() : '';
            if (!name || name.length > 120) {
                throw new AppError(400, 'INVALID_CATEGORY', 'اسم القسم مطلوب وبحد أقصى 120 حرفًا');
            }
            try {
                return await repository.createCategory(restaurantId(actor), name);
            } catch (error) {
                if (error.code === '23505') {
                    throw new AppError(409, 'CATEGORY_ALREADY_EXISTS', 'يوجد قسم بهذا الاسم');
                }
                throw error;
            }
        },
        listProducts: (actor) => repository.listProducts(restaurantId(actor)),
        createProduct: async (input, actor) => {
            let product;
            try {
                product = await repository.createProduct(
                    restaurantId(actor),
                    validateProduct(input)
                );
            } catch (error) {
                if (error.code === '23505') {
                    throw new AppError(409, 'PRODUCT_CONFLICT', 'رمز المنتج مستخدم مسبقًا');
                }
                throw error;
            }
            if (!product) throw new AppError(400, 'INVALID_PRODUCT_CATEGORY', 'القسم غير موجود في مطعمك');
            return product;
        },
        updateProduct: async (rawProductId, input, actor) => {
            let product;
            try {
                product = await repository.updateProduct(
                    restaurantId(actor),
                    parseId(rawProductId, 'product_id'),
                    validateProduct(input)
                );
            } catch (error) {
                if (error.code === '23505') {
                    throw new AppError(409, 'PRODUCT_CONFLICT', 'رمز المنتج مستخدم مسبقًا');
                }
                throw error;
            }
            if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'المنتج أو قسمه غير موجود في مطعمك');
            return product;
        },
        uploadProductImage: async (input, actor) => {
            restaurantId(actor);
            const rawMime = typeof input.mimeType === 'string'
                ? input.mimeType.trim().toLowerCase()
                : '';
            const ext = PRODUCT_IMAGE_TYPES.get(rawMime);
            if (!ext) {
                throw new AppError(400, 'UNSUPPORTED_IMAGE_TYPE', 'يسمح برفع صور JPG أو PNG أو WEBP فقط');
            }
            const rawBase64 = typeof input.dataBase64 === 'string' ? input.dataBase64.trim() : '';
            const cleanedBase64 = rawBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
            if (!cleanedBase64 || cleanedBase64.length > 7 * 1024 * 1024) {
                throw new AppError(400, 'INVALID_IMAGE_DATA', 'حجم الصورة غير صالح (الحد الأقصى 5 ميغابايت)');
            }
            const buffer = Buffer.from(cleanedBase64, 'base64');
            if (buffer.length > 5 * 1024 * 1024 || !hasValidImageMagicBytes(buffer, ext)) {
                throw new AppError(400, 'INVALID_IMAGE_FILE', 'ملف الصورة غير صالح أو يتجاوز 5 ميغابايت');
            }
            const productsDir = path.join(publicUploadDir, 'products');
            await fs.mkdir(productsDir, { recursive: true, mode: 0o755 });
            const fileName = `${crypto.randomUUID()}.${ext}`;
            await fs.writeFile(path.join(productsDir, fileName), buffer, { mode: 0o644 });
            return { imageUrl: `/uploads/products/${fileName}` };
        },
        dashboard: async (query, actor) => {
            const today = new Date().toISOString().slice(0, 10);
            const from = query.from === undefined ? today : validateDate(query.from, 'from');
            const to = query.to === undefined ? today : validateDate(query.to, 'to');
            const start = Date.parse(`${from}T00:00:00Z`);
            const end = Date.parse(`${to}T00:00:00Z`);
            if (end < start || end - start > 90 * 24 * 60 * 60 * 1000) {
                throw new AppError(400, 'INVALID_DATE_RANGE', 'الفترة لا يمكن أن تتجاوز 90 يومًا');
            }
            const branchId = query.branchId === undefined || query.branchId === ''
                ? null
                : parseId(query.branchId, 'branch_id');
            const result = await repository.dashboard(restaurantId(actor), from, to, branchId);
            return Object.fromEntries(
                Object.entries(result).map(([key, value]) => [key, Number(value)])
            );
        },
        listReviews: (actor) => repository.listReviews(restaurantId(actor)),
        replyToReview: async (rawReviewId, input, actor) => {
            const reply = typeof input.reply === 'string' ? input.reply.trim() : '';
            if (!reply || reply.length > 1000) {
                throw new AppError(400, 'INVALID_REVIEW_REPLY', 'الرد مطلوب وبحد أقصى 1000 حرف');
            }
            const result = await repository.replyToReview(
                restaurantId(actor),
                parseId(rawReviewId, 'review_id'),
                reply
            );
            if (!result) throw new AppError(404, 'REVIEW_NOT_FOUND', 'التقييم غير موجود');
            return result;
        },
        listQuickReplies: (actor) => repository.listQuickReplies(restaurantId(actor)),
        createQuickReply: async (input, actor) => {
            const replyType = input.replyType;
            const content = typeof input.content === 'string' ? input.content.trim() : '';
            if (!['rejection', 'comment'].includes(replyType)
                || !content || content.length > 300) {
                throw new AppError(400, 'INVALID_QUICK_REPLY', 'نوع الرد أو نصه غير صالح');
            }
            const result = await repository.createQuickReply(restaurantId(actor), replyType, content);
            if (!result) throw new AppError(409, 'QUICK_REPLY_ALREADY_EXISTS', 'قالب الرد موجود مسبقًا');
            return result;
        },
        deleteQuickReply: async (rawReplyId, actor) => {
            const deleted = await repository.deleteQuickReply(
                restaurantId(actor),
                parseId(rawReplyId, 'quick_reply_id')
            );
            if (!deleted) throw new AppError(404, 'QUICK_REPLY_NOT_FOUND', 'قالب الرد غير موجود');
            return { deleted: true };
        },
        consumeNotifications: (actor) => repository.consumeNotifications(restaurantId(actor)),
    };
}

module.exports = { createRestaurantOpsService };
