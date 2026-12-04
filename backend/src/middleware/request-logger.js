function createRequestLogger(logger) {
    return (req, res, next) => {
        const startedAt = Date.now();
        res.on('finish', () => {
            logger.info('request.completed', {
                method: req.method,
                path: req.path,
                statusCode: res.statusCode,
                durationMs: Date.now() - startedAt,
            });
        });
        next();
    };
}

module.exports = { createRequestLogger };
