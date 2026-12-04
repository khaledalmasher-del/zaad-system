const AppError = require('../../shared/app-error');
const { isAdminActor, DEFAULT_CURRENCY } = require('../../shared/validators');

const ORDER_STATUSES = new Set([
    'draft',
    'pending',
    'confirmed',
    'preparing',
    'ready_for_pickup',
    'assigned_to_captain',
    'picked_up',
    'on_the_way',
    'delivered',
    'cancelled',
    'rejected',
    'refunded',
]);
const MAX_AMOUNT_CENTS = 999999999999;

function createOrdersService(repository, {
    taxRatePercent = 0,
    accountingDispatcher = null,
    realtimeHub = null,
    pushService = null,
} = {}) {
    function parseId(value, field) {
        const id = Number(value);
        if (!Number.isSafeInteger(id) || id <= 0) {
            const fieldName = field.replace(/_([a-z])/g, (_match, letter) => letter.toUpperCase());
            throw new AppError(400, 'VALIDATION_ERROR', `قيمة ${fieldName} غير صالحة`, {
                validationErrors: [{ field: fieldName, message: 'يجب أن يكون رقمًا صحيحًا موجبًا' }],
            });
        }
        return id;
    }

    function normalizeRequest(input) {
        const branchId = parseId(input.branchId, 'branch_id');
        const addressId = parseId(input.addressId, 'address_id');
        if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 50) {
            throw new AppError(400, 'INVALID_ORDER_ITEMS', 'يجب أن يحتوي الطلب على منتجات');
        }
        const items = input.items.map((item) => {
            const productId = parseId(item.productId, 'product_id');
            const quantity = Number(item.quantity);
            if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 99) {
                throw new AppError(400, 'INVALID_QUANTITY', 'كمية المنتج غير صالحة');
            }
            const ids = (rawIds, field) => {
                if (rawIds === undefined) return [];
                if (!Array.isArray(rawIds) || rawIds.length > 30) {
                    throw new AppError(400, 'INVALID_PRODUCT_CHOICES', `اختيارات ${field} غير صالحة`);
                }
                const values = rawIds.map((value) => parseId(value, field));
                if (new Set(values).size !== values.length) {
                    throw new AppError(400, 'DUPLICATE_PRODUCT_CHOICE', 'لا يمكن تكرار الخيار نفسه');
                }
                return values;
            };
            const specialInstructions = typeof item.specialInstructions === 'string'
                ? item.specialInstructions.trim().slice(0, 300)
                : '';
            return {
                productId,
                quantity,
                optionIds: ids(item.optionIds, 'option_id'),
                addonIds: ids(item.addonIds, 'addon_id'),
                specialInstructions,
            };
        });
        const couponCode = typeof input.couponCode === 'string' && input.couponCode.trim()
            ? input.couponCode.trim().toUpperCase()
            : null;
        if (couponCode && (couponCode.length > 60 || !/^[A-Z0-9_-]+$/.test(couponCode))) {
            throw new AppError(400, 'INVALID_COUPON', 'رمز الخصم غير صالح');
        }
        const orderNotes = typeof input.orderNotes === 'string'
            ? input.orderNotes.trim().slice(0, 500)
            : '';
        return { branchId, addressId, items, couponCode, orderNotes };
    }

    function cents(value) {
        const number = Number(value);
        if (!Number.isFinite(number)) {
            throw new AppError(500, 'INVALID_CATALOG_PRICE', 'تعذر احتساب سعر أحد المنتجات');
        }
        return Math.round(number * 1000);
    }

    function money(value) {
        return Number((value / 1000).toFixed(3));
    }

    function calculateDiscount(subtotalCents, type, value, maximumCents = null) {
        let discount = type === 'percentage'
            ? Math.round(subtotalCents * Number(value) / 100)
            : cents(value);
        if (maximumCents !== null) discount = Math.min(discount, maximumCents);
        return Math.min(subtotalCents, discount);
    }

    function calculateCheckout(data, request) {
        const location = data.location;
        if (!location || location.restaurantStatus !== 'active' || !location.isActive) {
            throw new AppError(404, 'STORE_NOT_FOUND', 'المطعم أو الفرع غير متاح');
        }
        if (!location.isOpen) {
            throw new AppError(409, 'STORE_CLOSED', 'المطعم مغلق حاليًا');
        }
        if (!location.storeId) {
            throw new AppError(409, 'STORE_NOT_READY', 'فرع المطعم غير مهيأ لاستقبال الطلبات');
        }
        if (!location.deliveryZoneId) {
            throw new AppError(400, 'DELIVERY_UNAVAILABLE', 'عنوان التوصيل خارج نطاق الخدمة');
        }

        const products = new Map(data.products.map((product) => [String(product.id), product]));
        if (products.size !== new Set(request.items.map((item) => item.productId)).size) {
            throw new AppError(400, 'PRODUCT_UNAVAILABLE', 'أحد المنتجات لم يعد متاحًا');
        }

        const groupMaps = (rows, groupIdField, choiceIdField, choiceNameField, choicePriceField) => {
            const byProduct = new Map();
            for (const row of rows) {
                const productKey = String(row.productId);
                let groups = byProduct.get(productKey);
                if (!groups) {
                    groups = new Map();
                    byProduct.set(productKey, groups);
                }
                const groupKey = String(row.groupId);
                let group = groups.get(groupKey);
                if (!group) {
                    group = {
                        id: groupKey,
                        name: row.name,
                        min: Number(row.minSelections) || 0,
                        max: row.maxSelections === null ? null : Number(row.maxSelections),
                        isRequired: row.isRequired === true,
                        selectionType: row.selectionType,
                        choices: new Map(),
                    };
                    groups.set(groupKey, group);
                }
                const choiceId = row[choiceIdField];
                if (choiceId !== null && choiceId !== undefined) {
                    group.choices.set(String(choiceId), {
                        id: String(choiceId),
                        name: row[choiceNameField],
                        priceCents: cents(row[choicePriceField]),
                    });
                }
            }
            return byProduct;
        };
        const optionGroupsByProduct = groupMaps(
            data.optionGroups, 'groupId', 'optionId', 'optionName', 'priceDelta'
        );
        const addonGroupsByProduct = groupMaps(
            data.addonGroups, 'groupId', 'addonId', 'addonName', 'addonPrice'
        );

        let subtotalCents = 0;
        let merchantSubtotalCents = 0;
        let currencyCode = null;
        const pricedItems = [];
        const requestedQtyByProduct = new Map();
        for (const item of request.items) {
            const key = String(item.productId);
            requestedQtyByProduct.set(key, (requestedQtyByProduct.get(key) || 0) + item.quantity);
        }
        for (const item of request.items) {
            const product = products.get(String(item.productId));
            if (!product || !product.isAvailable) {
                throw new AppError(400, 'PRODUCT_UNAVAILABLE', 'أحد المنتجات لم يعد متاحًا');
            }
            const totalQtyForProduct = requestedQtyByProduct.get(String(item.productId)) || item.quantity;
            if (product.inventoryQuantity !== null
                && product.inventoryQuantity !== undefined
                && Number(product.inventoryQuantity) < totalQtyForProduct) {
                throw new AppError(409, 'INSUFFICIENT_STOCK', `الكمية المتاحة من ${product.name} غير كافية`);
            }
            if (currencyCode && currencyCode !== product.currencyCode) {
                throw new AppError(409, 'CURRENCY_MISMATCH', 'لا يمكن جمع منتجات بعملات مختلفة');
            }
            currencyCode = product.currencyCode;
            let unitCents = cents(product.price);
            let merchantUnitCents = cents(product.merchantPrice ?? product.price);
            const selectedOptions = [];
            const matchedOptionIds = new Set();
            const matchedAddonIds = new Set();
            const optionGroups = [...(optionGroupsByProduct.get(String(item.productId)) || new Map()).values()];
            for (const group of optionGroups) {
                const selected = item.optionIds.filter((id) => group.choices.has(String(id)));
                const min = Math.max(group.min, group.isRequired ? 1 : 0);
                const max = group.selectionType === 'single' ? 1 : group.max;
                if (selected.length < min || (max !== null && selected.length > max)) {
                    throw new AppError(400, 'INVALID_PRODUCT_CHOICES', `يرجى اختيار خيارات ${group.name} بشكل صحيح`);
                }
                for (const id of selected) {
                    const choice = group.choices.get(String(id));
                    matchedOptionIds.add(id);
                    unitCents += choice.priceCents;
                    merchantUnitCents += choice.priceCents;
                    selectedOptions.push({
                        kind: 'option',
                        id: choice.id,
                        groupId: group.id,
                        groupName: group.name,
                        name: choice.name,
                        priceDelta: money(choice.priceCents),
                    });
                }
            }
            if (matchedOptionIds.size !== item.optionIds.length) {
                throw new AppError(400, 'INVALID_PRODUCT_CHOICES', 'خيار محدد لا ينتمي إلى هذا المنتج');
            }

            const addonGroups = [...(addonGroupsByProduct.get(String(item.productId)) || new Map()).values()];
            for (const group of addonGroups) {
                const selected = item.addonIds.filter((id) => group.choices.has(String(id)));
                if (selected.length < group.min
                    || (group.max !== null && selected.length > group.max)) {
                    throw new AppError(400, 'INVALID_PRODUCT_CHOICES', `يرجى اختيار إضافات ${group.name} بشكل صحيح`);
                }
                for (const id of selected) {
                    const choice = group.choices.get(String(id));
                    matchedAddonIds.add(id);
                    unitCents += choice.priceCents;
                    merchantUnitCents += choice.priceCents;
                    selectedOptions.push({
                        kind: 'addon',
                        id: choice.id,
                        groupId: group.id,
                        groupName: group.name,
                        name: choice.name,
                        price: money(choice.priceCents),
                    });
                }
            }
            if (matchedAddonIds.size !== item.addonIds.length) {
                throw new AppError(400, 'INVALID_PRODUCT_CHOICES', 'إضافة محددة لا تنتمي إلى هذا المنتج');
            }
            if (unitCents < 0) {
                throw new AppError(409, 'INVALID_PRODUCT_PRICE', 'سعر المنتج بعد الخيارات غير صالح');
            }
            const lineCents = unitCents * item.quantity;
            const merchantLineCents = merchantUnitCents * item.quantity;
            subtotalCents += lineCents;
            merchantSubtotalCents += merchantLineCents;
            pricedItems.push({
                productId: String(product.id),
                productName: product.name,
                quantity: item.quantity,
                unitPrice: money(unitCents),
                lineTotal: money(lineCents),
                merchantUnitPrice: money(merchantUnitCents),
                merchantLineTotal: money(merchantLineCents),
                selectedOptions,
                specialInstructions: item.specialInstructions,
            });
        }
        if (subtotalCents < cents(location.minimumOrderAmount)) {
            throw new AppError(400, 'MINIMUM_ORDER_NOT_MET', 'قيمة الطلب أقل من الحد الأدنى للتوصيل');
        }

        const offerDiscounts = data.offers.map((offer) => ({
            offerId: String(offer.id),
            couponId: null,
            discount: calculateDiscount(subtotalCents, offer.discountType, offer.discountValue),
        }));
        let couponDiscount = null;
        if (request.couponCode) {
            const coupon = data.coupon;
            if (!coupon) {
                throw new AppError(400, 'COUPON_NOT_FOUND', 'رمز الخصم غير صالح أو منتهي الصلاحية');
            }
            if (subtotalCents < cents(coupon.minimumOrderAmount)) {
                throw new AppError(400, 'COUPON_MINIMUM_NOT_MET', 'قيمة الطلب لا تحقق الحد الأدنى للكوبون');
            }
            if ((coupon.usageLimit !== null && coupon.totalUsage >= coupon.usageLimit)
                || (coupon.perCustomerLimit !== null && coupon.customerUsage >= coupon.perCustomerLimit)) {
                throw new AppError(409, 'COUPON_LIMIT_REACHED', 'تم استنفاد استخدام هذا الكوبون');
            }
            couponDiscount = {
                offerId: coupon.offerId ? String(coupon.offerId) : null,
                couponId: String(coupon.id),
                discount: calculateDiscount(
                    subtotalCents,
                    coupon.discountType,
                    coupon.discountValue,
                    coupon.maximumDiscountAmount === null ? null : cents(coupon.maximumDiscountAmount)
                ),
            };
        }
        const bestOffer = offerDiscounts.sort((a, b) => b.discount - a.discount)[0] || null;
        const selectedPromotion = couponDiscount
            && (!bestOffer || couponDiscount.discount >= bestOffer.discount)
            ? couponDiscount
            : bestOffer;
        const discountCents = selectedPromotion ? selectedPromotion.discount : 0;
        const taxableCents = Math.max(0, subtotalCents - discountCents);
        const taxCents = Math.round(taxableCents * taxRatePercent / 100);
        const deliveryFeeCents = cents(location.deliveryFee);
        const totalCents = taxableCents + taxCents + deliveryFeeCents;
        if (subtotalCents > MAX_AMOUNT_CENTS
            || deliveryFeeCents > MAX_AMOUNT_CENTS
            || totalCents > MAX_AMOUNT_CENTS) {
            throw new AppError(400, 'ORDER_AMOUNT_TOO_LARGE', 'قيمة الطلب تتجاوز الحد المسموح');
        }
        const expectedDeliveryMinutes = Math.max(
            5,
            Math.min(240, Math.ceil(Number(location.preparationTimeMinutes) + Number(location.distanceKm) * 4 + 5))
        );
        const summary = pricedItems
            .map((item) => `${item.productName} × ${item.quantity}`)
            .join('، ')
            .slice(0, 2000);
        const totalPrice = money(totalCents);
        return {
            items: pricedItems,
            itemsSummary: summary,
            subtotalAmount: money(subtotalCents),
            merchantSubtotal: money(merchantSubtotalCents),
            deliveryFee: money(deliveryFeeCents),
            discountAmount: money(discountCents),
            taxAmount: money(taxCents),
            totalPrice,
            totalCents,
            currencyCode: currencyCode || DEFAULT_CURRENCY,
            couponId: selectedPromotion ? selectedPromotion.couponId : null,
            offerId: selectedPromotion ? selectedPromotion.offerId : null,
            expectedDeliveryMinutes,
            response: {
                subtotalAmount: money(subtotalCents),
                deliveryFee: money(deliveryFeeCents),
                discountAmount: money(discountCents),
                taxAmount: money(taxCents),
                totalPrice,
                currencyCode: currencyCode || DEFAULT_CURRENCY,
                expectedDeliveryMinutes,
                appliedCouponCode: selectedPromotion && selectedPromotion.couponId
                    ? data.coupon.code
                    : null,
                appliedOfferId: selectedPromotion && selectedPromotion.offerId
                    ? String(selectedPromotion.offerId)
                    : null,
                items: pricedItems,
            },
        };
    }

    function requireCustomer(actor) {
        if (!actor || !actor.customerId || !actor.roles.includes('customer')) {
            throw new AppError(403, 'CUSTOMER_PROFILE_REQUIRED', 'لا يوجد ملف عميل مرتبط بهذا الحساب');
        }
        return actor.customerId;
    }

    function notifyRealtimeOrder(orderPayload) {
        if (realtimeHub && typeof realtimeHub.emitOrderUpdated === 'function') {
            realtimeHub.emitOrderUpdated(orderPayload);
        }
        if (pushService && typeof pushService.notifyOrderStatusChange === 'function') {
            void pushService.notifyOrderStatusChange(orderPayload).catch(() => {});
        }
    }

    async function computeCheckout(request, customerId, create) {
        const compute = (data) => calculateCheckout(data, request);
        if (create) {
            const created = await repository.createCheckout(customerId, request, compute);
            notifyRealtimeOrder({ ...created, status: 'pending', customerId });
            return created;
        }
        const quote = await repository.quoteCheckout(customerId, request, compute);
        return quote.response;
    }

    return {
        quote: (input, actor) => computeCheckout(normalizeRequest(input), requireCustomer(actor), false),
        create: (input, actor) => computeCheckout(normalizeRequest(input), requireCustomer(actor), true),
        list: (actor, query = {}) => {
            const rawLimit = Number(query.limit);
            const rawOffset = Number(query.offset);
            const limit = Number.isInteger(rawLimit) && rawLimit >= 1
                ? Math.min(rawLimit, 200)
                : 100;
            const offset = Number.isInteger(rawOffset) && rawOffset >= 0
                ? rawOffset
                : 0;
            return repository.findForActor(actor, { limit, offset });
        },
        get: async (rawOrderId, actor) => {
            const orderId = parseId(rawOrderId, 'order_id');
            const order = await repository.getForActor(orderId, actor);
            if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'الطلب غير موجود');
            return order;
        },
        cancel: async (rawOrderId, input, actor) => {
            const customerId = requireCustomer(actor);
            const orderId = parseId(rawOrderId, 'order_id');
            const note = typeof input.note === 'string' ? input.note.trim().slice(0, 300) : null;
            const order = await repository.cancelForCustomer(orderId, customerId, actor.id, note);
            if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'الطلب غير موجود');
            if (order.notCancellable) {
                throw new AppError(409, 'ORDER_NOT_CANCELLABLE', 'يمكن إلغاء الطلب فقط قبل قبول المطعم');
            }
            notifyRealtimeOrder({ ...order, customerId });
            return order;
        },
        reorder: async (rawOrderId, actor) => {
            const customerId = requireCustomer(actor);
            const orderId = parseId(rawOrderId, 'order_id');
            const request = await repository.getReorderRequest(orderId, customerId);
            if (!request) throw new AppError(404, 'ORDER_NOT_FOUND', 'الطلب غير موجود');
            if (request.items.some((item) => !item.productId)) {
                throw new AppError(400, 'PRODUCT_UNAVAILABLE', 'أحد المنتجات في هذا الطلب لم يعد متوفراً');
            }
            if (!request.addressId) {
                throw new AppError(409, 'REORDER_ADDRESS_REQUIRED', 'احفظ عنوان توصيل قبل إعادة الطلب');
            }
            return computeCheckout({
                ...request,
                couponCode: null,
            }, customerId, true);
        },
        updateLocation: async (rawOrderId, input, actor) => {
            if (!actor || !actor.roles.includes('captain') || !actor.captainId) {
                throw new AppError(403, 'FORBIDDEN', 'لا تملك صلاحية تحديث الموقع');
            }
            const orderId = parseId(rawOrderId, 'order_id');
            const latitude = Number(input.latitude);
            const longitude = Number(input.longitude);
            const accuracyMeters = input.accuracyMeters === undefined
                ? null
                : Number(input.accuracyMeters);
            if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
                || !Number.isFinite(longitude) || longitude < -180 || longitude > 180
                || (accuracyMeters !== null
                    && (!Number.isFinite(accuracyMeters) || accuracyMeters < 0 || accuracyMeters > 10000))) {
                throw new AppError(400, 'INVALID_LOCATION', 'إحداثيات الموقع غير صالحة');
            }
            const result = await repository.updateCaptainLocation(orderId, actor, {
                latitude,
                longitude,
                accuracyMeters,
            });
            if (!result) throw new AppError(404, 'ORDER_NOT_FOUND', 'الطلب غير موجود أو غير مسند إليك');
            if (realtimeHub && typeof realtimeHub.emitCaptainLocation === 'function') {
                realtimeHub.emitCaptainLocation({ orderId, captainId: actor.captainId, latitude, longitude, accuracyMeters });
            }
            return result;
        },
        updateStatus: async (rawOrderId, status, note, actor, rawPreparationMinutes) => {
            const orderId = parseId(rawOrderId, 'order_id');
            if (typeof status !== 'string' || !ORDER_STATUSES.has(status)) {
                throw new AppError(400, 'INVALID_ORDER_STATUS', 'حالة الطلب غير صالحة');
            }
            const isAdmin = isAdminActor(actor);
            if (!isAdmin) {
                if (actor.roles.includes('restaurant')
                    && !['confirmed', 'preparing', 'ready_for_pickup', 'rejected'].includes(status)) {
                    throw new AppError(403, 'FORBIDDEN', 'لا تملك صلاحية تعيين هذه الحالة');
                }
                if (actor.roles.includes('captain')
                    && !['assigned_to_captain', 'picked_up', 'on_the_way', 'delivered'].includes(status)) {
                    throw new AppError(403, 'FORBIDDEN', 'لا تملك صلاحية تعيين هذه الحالة');
                }
            }
            if (!actor.roles.some((role) => ['restaurant', 'captain', 'admin', 'manager'].includes(role))) {
                throw new AppError(403, 'FORBIDDEN', 'لا تملك صلاحية تعيين هذه الحالة');
            }
            const normalizedNote = typeof note === 'string' ? note.trim().slice(0, 300) : '';
            if (!isAdmin && actor.roles.includes('restaurant') && status === 'rejected' && !normalizedNote) {
                throw new AppError(400, 'REJECTION_REASON_REQUIRED', 'يرجى اختيار أو كتابة سبب الرفض');
            }
            if (rawPreparationMinutes !== undefined && rawPreparationMinutes !== null
                && (!actor.roles.includes('restaurant') || status !== 'confirmed')) {
                throw new AppError(403, 'FORBIDDEN', 'لا تملك صلاحية تعديل وقت التحضير');
            }
            let preparationMinutes = null;
            if (rawPreparationMinutes !== undefined && rawPreparationMinutes !== null) {
                preparationMinutes = Number(rawPreparationMinutes);
                if (!Number.isInteger(preparationMinutes)
                    || preparationMinutes < 1 || preparationMinutes > 240) {
                    throw new AppError(400, 'INVALID_PREPARATION_TIME', 'وقت التحضير يجب أن يكون من 1 إلى 240 دقيقة');
                }
            }
            const order = await repository.updateStatusForActor(
                orderId,
                status,
                actor,
                normalizedNote || null,
                preparationMinutes
            );
            if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'الطلب غير موجود');
            if (order.stockUnavailable) {
                throw new AppError(409, 'INSUFFICIENT_STOCK', 'لا تتوفر كمية كافية لقبول هذا الطلب');
            }
            if (order.invalidTransition) {
                throw new AppError(
                    409,
                    'INVALID_ORDER_TRANSITION',
                    'لا يمكن نقل الطلب إلى هذه الحالة من حالته الحالية'
                );
            }
            notifyRealtimeOrder(order);
            if (status === 'delivered' && accountingDispatcher && typeof accountingDispatcher.dispatchPendingEvents === 'function') {
                void accountingDispatcher.dispatchPendingEvents().catch(() => {});
            }
            return order;
        },
    };
}

module.exports = { createOrdersService };
