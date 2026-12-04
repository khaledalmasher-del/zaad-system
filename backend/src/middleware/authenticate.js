const AppError = require('../shared/app-error');

function authenticate(authService) {
    return async (req, res, next) => {
        const authorization = req.get('authorization') || '';
        const match = authorization.match(/^Bearer ([A-Za-z0-9._~-]+)$/);
        if (!match) {
            return next(new AppError(401, 'UNAUTHENTICATED', 'يلزم تسجيل الدخول'));
        }

        try {
            req.auth = await authService.authenticateAccessToken(match[1]);
            return next();
        } catch (error) {
            return next(error);
        }
    };
}

function authorizeRoles(...allowedRoles) {
    return (req, res, next) => {
        const user = req.auth;
        if (!user || !user.roles.some((role) => allowedRoles.includes(role))) {
            return next(new AppError(403, 'FORBIDDEN', 'لا تملك صلاحية تنفيذ هذا الإجراء'));
        }

        if (user.roles.includes('restaurant') && allowedRoles.includes('restaurant')
            && user.restaurantStatus !== 'active'
            && !user.roles.some((role) => ['admin', 'manager'].includes(role))) {
            return next(new AppError(403, 'ROLE_PENDING_APPROVAL', 'حساب المطعم بانتظار الموافقة'));
        }
        if (user.roles.includes('captain') && allowedRoles.includes('captain')
            && user.captainStatus !== 'verified'
            && !user.roles.some((role) => ['admin', 'manager'].includes(role))) {
            return next(new AppError(403, 'ROLE_PENDING_APPROVAL', 'حساب الكابتن بانتظار التحقق'));
        }
        return next();
    };
}

function requireVerifiedPhone(req, res, next) {
    if (!req.auth || !req.auth.phoneVerifiedAt) {
        return next(new AppError(403, 'PHONE_NOT_VERIFIED', 'تحقق من رقم هاتفك قبل تنفيذ هذا الإجراء'));
    }
    return next();
}

module.exports = { authenticate, authorizeRoles, requireVerifiedPhone };
