const AppError = require('../../shared/app-error');

const USER_STATUSES = new Set(['active', 'inactive', 'suspended']);

function createUsersService(repository) {
    function parseId(value, fieldName) {
        const id = Number(value);
        if (!Number.isSafeInteger(id) || id <= 0) {
            throw new AppError(400, 'VALIDATION_ERROR', `قيمة ${fieldName} غير صالحة`);
        }
        return id;
    }

    return {
        getMe: async (actor) => {
            const userId = parseId(actor && actor.id, 'userId');
            const user = await repository.getById(userId);
            if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'المستخدم غير موجود');
            return user;
        },

        updateMe: async (actor, input = {}) => {
            const userId = parseId(actor && actor.id, 'userId');
            const fullName = typeof input.fullName === 'string' ? input.fullName.trim() : '';
            if (fullName.length < 2 || fullName.length > 120) {
                throw new AppError(400, 'VALIDATION_ERROR', 'الاسم الكامل يجب أن يكون بين 2 و 120 حرفاً');
            }
            const user = await repository.updateFullName(userId, fullName);
            if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'المستخدم غير موجود');
            return user;
        },

        listForAdmin: (query = {}) => {
            const role = typeof query.role === 'string' && query.role.trim() ? query.role.trim() : null;
            const status = typeof query.status === 'string' && query.status.trim() ? query.status.trim() : null;
            const search = typeof query.search === 'string' && query.search.trim() ? query.search.trim().slice(0, 80) : null;
            return repository.listUsers({
                role,
                status,
                search,
                limit: Math.min(200, Math.max(1, Number(query.limit) || 50)),
                offset: Math.max(0, Number(query.offset) || 0),
            });
        },

        getDetailForAdmin: async (rawId) => {
            const userId = parseId(rawId, 'userId');
            const user = await repository.getById(userId);
            if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'المستخدم غير موجود');
            const activity = await repository.getUserActivity(userId);
            return { ...user, activity };
        },

        updateStatusForAdmin: async (rawId, input = {}, actor) => {
            const userId = parseId(rawId, 'userId');
            if (actor && Number(actor.id) === userId && input.status !== 'active') {
                throw new AppError(409, 'CANNOT_SUSPEND_SELF', 'لا يمكنك إيقاف أو حظر حسابك الشخصي');
            }
            const status = typeof input.status === 'string' ? input.status.trim() : '';
            if (!USER_STATUSES.has(status)) {
                throw new AppError(400, 'INVALID_USER_STATUS', 'حالة المستخدم غير صالحة (active | inactive | suspended)');
            }
            const updated = await repository.updateUserStatus(userId, status);
            if (!updated) throw new AppError(404, 'USER_NOT_FOUND', 'المستخدم غير موجود');
            return updated;
        },
    };
}

module.exports = { createUsersService };
