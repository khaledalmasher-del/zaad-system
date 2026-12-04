'use strict';

const express = require('express');
const { authenticate, requireVerifiedPhone } = require('../middleware/authenticate');
const { ok } = require('../shared/response');
const { isAdminActor } = require('../shared/validators');
const AppError = require('../shared/app-error');

function createRealtimeRouter({ pool = null, authService, realtimeHub, pushService }) {
    const router = express.Router();
    const auth = authenticate(authService);

    async function filterAuthorizedOrderIds(actor, requestedIds) {
        if (!requestedIds.length) return [];
        const numericIds = requestedIds
            .map((id) => Number(id))
            .filter((n) => Number.isSafeInteger(n) && n > 0);
        if (!numericIds.length) return [];

        if (isAdminActor(actor) || !pool || typeof pool.query !== 'function') {
            return numericIds.map(String);
        }

        const result = await pool.query(
            `SELECT id
             FROM orders
             WHERE id = ANY($1::bigint[])
               AND (
                 ($2::bigint IS NOT NULL AND customer_id = $2::bigint)
                 OR ($3::bigint IS NOT NULL AND restaurant_id = $3::bigint)
                 OR ($4::bigint IS NOT NULL AND captain_id = $4::bigint)
               )`,
            [
                numericIds,
                actor.customerId ? Number(actor.customerId) : null,
                actor.restaurantId ? Number(actor.restaurantId) : null,
                actor.captainId ? Number(actor.captainId) : null,
            ]
        );
        return (result.rows || []).map((row) => String(row.id));
    }

    // SSE stream for live order & captain location updates (IDOR-protected)
    router.get('/events', auth, requireVerifiedPhone, async (req, res, next) => {
        try {
            const rawOrderIds = typeof req.query.orderIds === 'string'
                ? req.query.orderIds.split(',').map((s) => s.trim()).filter(Boolean)
                : [];
            const authorizedOrderIds = await filterAuthorizedOrderIds(req.auth, rawOrderIds);
            realtimeHub.addClient(res, req.auth, authorizedOrderIds);
        } catch (err) {
            return next(err);
        }
    });

    // Register FCM / APNs device token
    router.post('/device-tokens', auth, requireVerifiedPhone, async (req, res, next) => {
        try {
            const { token, platform } = req.body || {};
            if (!token || typeof token !== 'string' || token.trim().length < 8) {
                throw new AppError(400, 'VALIDATION_ERROR', 'رمز الجهاز token غير صالح');
            }
            const saved = await pushService.registerDeviceToken(req.auth.id, {
                token: token.trim(),
                platform: platform || 'android',
            });
            return ok(res, saved, 201);
        } catch (err) {
            return next(err);
        }
    });

    return router;
}

module.exports = { createRealtimeRouter };
