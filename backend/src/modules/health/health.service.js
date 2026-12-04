const AppError = require('../../shared/app-error');

function createHealthService(repository) {
    return {
        check: async () => {
            try {
                await repository.checkDatabase();
                return { status: 'ok', database: 'connected' };
            } catch (error) {
                throw new AppError(
                    503,
                    'DATABASE_UNAVAILABLE',
                    'الخادم غير قادر على الاتصال بقاعدة البيانات',
                    { cause: error }
                );
            }
        },
    };
}

module.exports = { createHealthService };
