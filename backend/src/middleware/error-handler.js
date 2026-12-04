const AppError = require('../shared/app-error');

function notFoundHandler(req, res, next) {
    next(new AppError(404, 'ROUTE_NOT_FOUND', 'المسار المطلوب غير موجود'));
}

function errorHandler({ logger }) {
    return (error, req, res, next) => {
        if (res.headersSent) {
            return next(error);
        }

        const isAppError = error instanceof AppError;
        const statusCode = isAppError
            ? error.statusCode
            : Number.isInteger(error.status) && error.status >= 400 && error.status < 500
                ? error.status
                : 500;
        const errorCode = isAppError
            ? error.errorCode
            : error.type === 'entity.parse.failed'
                ? 'INVALID_JSON'
                : 'INTERNAL_SERVER_ERROR';
        const message = isAppError
            ? error.message
            : errorCode === 'INVALID_JSON'
                ? 'صيغة JSON غير صالحة'
                : statusCode === 404
                    ? 'المسار المطلوب غير موجود'
                    : 'حدث خطأ داخلي في الخادم';

        logger.error('request.failed', {
            method: req.method,
            path: req.path,
            statusCode,
            errorCode,
            error,
        });

        const body = {
            success: false,
            data: null,
            message,
            errorCode,
        };
        if (isAppError && error.validationErrors) {
            body.validationErrors = error.validationErrors;
        }
        return res.status(statusCode).json(body);
    };
}

module.exports = { notFoundHandler, errorHandler };
