function sendSuccess(res, { statusCode = 200, data = null, message = 'تم تنفيذ الطلب بنجاح' } = {}) {
    return res.status(statusCode).json({
        success: true,
        data,
        message,
        errorCode: null,
    });
}

function ok(res, data = null, statusCode = 200, message = 'تم تنفيذ الطلب بنجاح') {
    return sendSuccess(res, { statusCode, data, message });
}

module.exports = { sendSuccess, ok };
