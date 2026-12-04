'use strict';

/**
 * Push Notification Service (FCM HTTP v1 / Legacy & APNs-ready adapter).
 * Stores device tokens per userId in memory (or DB if pool is provided) and
 * dispatches push notifications when FCM_SERVER_KEY / FCM_PROJECT_ID is configured,
 * falling back to structured logging in local/test environments.
 */
function createPushNotificationService({
    pool = null,
    logger = console,
    fcmServerKey = process.env.FCM_SERVER_KEY || '',
    fetchImpl = global.fetch,
} = {}) {
    // In-memory fallback store: Map<userId, Map<token, { platform, updatedAt }>>
    const memoryTokens = new Map();

    async function registerDeviceToken(userId, { token, platform = 'android' }) {
        if (!userId || !token || typeof token !== 'string') {
            throw new TypeError('userId and token are required');
        }
        const key = String(userId);
        if (!memoryTokens.has(key)) {
            memoryTokens.set(key, new Map());
        }
        memoryTokens.get(key).set(token.trim(), {
            platform: String(platform).toLowerCase(),
            updatedAt: new Date().toISOString(),
        });

        if (pool && typeof pool.query === 'function') {
            try {
                await pool.query(
                    `INSERT INTO device_tokens (user_id, token, platform)
                     VALUES ($1, $2, $3)
                     ON CONFLICT (user_id, token) DO UPDATE SET
                       platform = EXCLUDED.platform,
                       updated_at = NOW()`,
                    [key, token.trim(), String(platform).toLowerCase()],
                );
            } catch (err) {
                logger.error('push.register_device_token_failed', err, { userId: key });
            }
        }
        return { userId: key, token: token.trim(), platform };
    }

    function getTokensForUser(userId) {
        const entry = memoryTokens.get(String(userId));
        return entry ? Array.from(entry.keys()) : [];
    }

    async function sendToUser(userId, { title, body, data = {} }) {
        let tokens = getTokensForUser(userId);
        if (tokens.length === 0 && pool && typeof pool.query === 'function') {
            try {
                const dbTokens = await pool.query(
                    'SELECT token FROM device_tokens WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 10',
                    [String(userId)],
                );
                tokens = (dbTokens.rows || []).map((row) => row.token).filter(Boolean);
            } catch (_) {
                // fallback silently to memory tokens
            }
        }
        if (tokens.length === 0) {
            return { sent: 0, skipped: true, reason: 'NO_DEVICE_TOKENS' };
        }

        if (!fcmServerKey || typeof fetchImpl !== 'function') {
            logger.info('push.dry_run', { userId, title, tokenCount: tokens.length });
            return { sent: tokens.length, dryRun: true };
        }

        let sent = 0;
        for (const token of tokens) {
            try {
                const res = await fetchImpl('https://fcm.googleapis.com/fcm/send', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `key=${fcmServerKey}`,
                    },
                    body: JSON.stringify({
                        to: token,
                        notification: { title, body },
                        data,
                    }),
                });
                if (res.ok) sent += 1;
            } catch (err) {
                logger.error({ err, userId }, 'FCM push failed');
            }
        }
        return { sent, dryRun: false };
    }

    async function notifyOrderStatusChange(order) {
        if (!order) return;
        const statusMessages = {
            pending: { title: 'طلب جديد', body: `لديك طلب جديد رقم #${order.id}` },
            confirmed: { title: 'تم قبول طلبك', body: `تم تأكيد الطلب #${order.id} وجارٍ تحضيره` },
            ready_for_pickup: { title: 'طلب جاهز للاستلام', body: `الطلب #${order.id} جاهز للاستلام` },
            assigned_to_captain: { title: 'تم إسناد طلب', body: `تم إسناد الطلب #${order.id} إليك` },
            on_the_way: { title: 'طلبك في الطريق', body: `الكابتن في طريقه لتوصيل الطلب #${order.id}` },
            delivered: { title: 'تم تسليم الطلب', body: `تم تسليم الطلب #${order.id} بنجاح` },
        };
        const msg = statusMessages[order.status];
        if (!msg) return;

        const targets = [order.customerUserId, order.restaurantUserId, order.captainUserId].filter(Boolean);
        await Promise.all(
            targets.map((uid) =>
                sendToUser(uid, {
                    ...msg,
                    data: { orderId: String(order.id), status: String(order.status) },
                }),
            ),
        );
    }

    return {
        registerDeviceToken,
        getTokensForUser,
        sendToUser,
        notifyOrderStatusChange,
    };
}

module.exports = { createPushNotificationService };
