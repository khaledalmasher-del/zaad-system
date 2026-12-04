const AppError = require('../../shared/app-error');

function createOtpSender({ sms, email, nodeEnv = 'development' }) {
    async function send(channel, destination, code, purpose) {
        const provider = channel === 'phone' ? sms : email;
        if (!provider || !provider.url || !provider.apiKey) {
            throw new AppError(
                503,
                'OTP_DELIVERY_NOT_CONFIGURED',
                'خدمة إرسال رمز التحقق غير مهيأة'
            );
        }

        const url = new URL(provider.url);
        if (url.protocol !== 'https:' && !(nodeEnv === 'development' && url.protocol === 'http:')) {
            throw new AppError(503, 'OTP_DELIVERY_NOT_CONFIGURED', 'يجب استخدام HTTPS لخدمة إرسال الرموز');
        }

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8000);
        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    authorization: `Bearer ${provider.apiKey}`,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({ to: destination, code, purpose }),
                signal: controller.signal,
            });
            if (!response.ok) {
                throw new AppError(502, 'OTP_DELIVERY_FAILED', 'تعذر إرسال رمز التحقق');
            }
        } catch (error) {
            if (error instanceof AppError) {
                throw error;
            }
            throw new AppError(502, 'OTP_DELIVERY_FAILED', 'تعذر إرسال رمز التحقق');
        } finally {
            clearTimeout(timeout);
        }
    }

    return { send };
}

module.exports = { createOtpSender };
