const { sendSuccess } = require('../../shared/response');

function createAuthController(authService) {
    return {
        register: async (req, res) => {
            const result = await authService.register(req.body ?? {}, req.ip);
            return sendSuccess(res, {
                statusCode: 201,
                data: result,
                message: 'تم إنشاء الحساب بنجاح',
            });
        },
        login: async (req, res) => {
            const result = await authService.login(req.body ?? {}, req.ip);
            return sendSuccess(res, { data: result, message: 'تم تسجيل الدخول بنجاح' });
        },
        refresh: async (req, res) => {
            const result = await authService.refresh(req.body?.refreshToken);
            return sendSuccess(res, { data: result, message: 'تم تجديد الجلسة بنجاح' });
        },
        logout: async (req, res) => {
            await authService.logout(req.auth.sessionId);
            return sendSuccess(res, { message: 'تم تسجيل الخروج بنجاح' });
        },
        me: async (req, res) => sendSuccess(res, { data: req.auth }),
        requestVerification: async (req, res) => {
            const result = await authService.requestVerification(
                req.auth,
                req.body?.channel,
                req.ip
            );
            return sendSuccess(res, { statusCode: 202, data: result, message: 'تم إرسال رمز التحقق' });
        },
        verifyContact: async (req, res) => {
            const user = await authService.verifyContact(
                req.auth,
                req.body?.channel,
                req.body?.code
            );
            return sendSuccess(res, { data: user, message: 'تم التحقق من بيانات التواصل' });
        },
        requestPasswordReset: async (req, res) => {
            const result = await authService.requestPasswordReset(req.body?.identifier, req.ip);
            return sendSuccess(res, {
                statusCode: 202,
                data: result,
                message: 'إذا كانت البيانات مسجلة فسيتم إرسال تعليمات الاستعادة',
            });
        },
        resetPassword: async (req, res) => {
            const result = await authService.resetPassword(req.body ?? {}, req.ip);
            return sendSuccess(res, { data: result, message: 'تم تحديث كلمة المرور' });
        },
    };
}

module.exports = { createAuthController };
