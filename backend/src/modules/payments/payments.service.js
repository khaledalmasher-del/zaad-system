'use strict';

const crypto = require('node:crypto');
const AppError = require('../../shared/app-error');
const { DEFAULT_CURRENCY, parsePositiveId } = require('../../shared/validators');

const SUPPORTED_PROVIDERS = new Set(['moyasar', 'tap', 'stripe', 'hyperpay']);

function createPaymentsService(repository, {
    webhookSecret = process.env.PAYMENT_WEBHOOK_SECRET || '',
} = {}) {
    function verifyWebhookSignature(rawBody, signatureHeader) {
        if (!webhookSecret) return false;
        if (!signatureHeader || typeof signatureHeader !== 'string') return false;
        const expected = crypto
            .createHmac('sha256', webhookSecret)
            .update(typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody || {}))
            .digest('hex');
        const a = Buffer.from(expected, 'utf8');
        const b = Buffer.from(signatureHeader.trim(), 'utf8');
        if (a.length !== b.length) return false;
        return crypto.timingSafeEqual(a, b);
    }

    return {
        async createIntent(actor, input = {}) {
            if (!actor || !actor.customerId) {
                throw new AppError(403, 'FORBIDDEN', 'هذا المسار مخصص للعملاء فقط');
            }
            const orderId = parsePositiveId(input.orderId, 'رقم الطلب غير صالح');
            const provider = typeof input.provider === 'string' ? input.provider.trim().toLowerCase() : 'moyasar';
            if (!SUPPORTED_PROVIDERS.has(provider)) {
                throw new AppError(400, 'UNSUPPORTED_PROVIDER', 'بوابة الدفع غير مدعومة');
            }

            const order = await repository.getOrderForPayment(orderId, Number(actor.customerId));
            if (!order) {
                throw new AppError(404, 'ORDER_NOT_FOUND', 'الطلب غير موجود');
            }

            const externalReference = `${provider}_${order.id}_${crypto.randomBytes(6).toString('hex')}`;
            const payment = await repository.createPaymentRecord({
                orderId: order.id,
                provider,
                amount: Number(order.totalAmount),
                currencyCode: order.currencyCode || DEFAULT_CURRENCY,
                externalReference,
            });

            return {
                payment,
                checkoutUrl: `https://pay.zaad.local/${provider}/checkout/${externalReference}`,
            };
        },

        async handleWebhook(provider, payload = {}, signatureHeader = '') {
            const normalizedProvider = String(provider || '').trim().toLowerCase();
            if (!SUPPORTED_PROVIDERS.has(normalizedProvider)) {
                throw new AppError(400, 'UNSUPPORTED_PROVIDER', 'بوابة الدفع غير مدعومة');
            }
            if (!verifyWebhookSignature(payload, signatureHeader)) {
                throw new AppError(401, 'INVALID_WEBHOOK_SIGNATURE', 'توقيع الويب هوك غير صالح');
            }

            const externalReference = String(payload.externalReference || payload.id || '').trim();
            if (!externalReference) {
                throw new AppError(400, 'VALIDATION_ERROR', 'معرف العملية المرجعي مفقود');
            }
            const rawStatus = String(payload.status || '').toLowerCase();
            const status = ['paid', 'captured', 'succeeded'].includes(rawStatus) ? 'paid' : 'failed';

            const updated = await repository.markPaymentByWebhook({
                externalReference,
                status,
                rawPayload: payload,
            });
            if (!updated) {
                throw new AppError(404, 'PAYMENT_NOT_FOUND', 'عملية الدفع غير موجودة');
            }
            return updated;
        },
    };
}

module.exports = { createPaymentsService };
