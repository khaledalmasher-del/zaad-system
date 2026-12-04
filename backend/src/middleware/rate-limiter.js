'use strict';

const AppError = require('../shared/app-error');

/**
 * Lightweight in-memory sliding-window rate limiter middleware.
 * Protects auth/OTP endpoints and payment webhooks against brute-force or replay floods.
 */
function createRateLimiter({
    windowMs = 60 * 1000,
    maxRequests = 30,
    keyGenerator = (req) => req.ip || req.socket?.remoteAddress || 'unknown',
} = {}) {
    const hits = new Map();

    const cleanupTimer = setInterval(() => {
        const cutoff = Date.now() - windowMs;
        for (const [key, timestamps] of hits.entries()) {
            const recent = timestamps.filter((t) => t > cutoff);
            if (recent.length === 0) {
                hits.delete(key);
            } else {
                hits.set(key, recent);
            }
        }
    }, windowMs);
    if (typeof cleanupTimer.unref === 'function') {
        cleanupTimer.unref();
    }

    return (req, _res, next) => {
        const key = String(keyGenerator(req));
        const now = Date.now();
        const cutoff = now - windowMs;
        const recent = (hits.get(key) || []).filter((t) => t > cutoff);

        if (recent.length >= maxRequests) {
            return next(new AppError(429, 'RATE_LIMIT_EXCEEDED', 'تم تجاوز الحد المسموح من الطلبات، يرجى المحاولة لاحقاً'));
        }

        recent.push(now);
        hits.set(key, recent);
        return next();
    };
}

module.exports = { createRateLimiter };
