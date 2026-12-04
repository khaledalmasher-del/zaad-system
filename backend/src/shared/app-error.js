class AppError extends Error {
    constructor(statusCode, errorCode, message, options = {}) {
        super(message, options);
        this.name = 'AppError';
        this.statusCode = statusCode;
        this.errorCode = errorCode;
        this.validationErrors = options.validationErrors;
    }
}

module.exports = AppError;
