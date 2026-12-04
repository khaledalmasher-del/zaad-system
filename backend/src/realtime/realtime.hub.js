'use strict';

const { EventEmitter } = require('node:events');

/**
 * In-memory realtime event bus + SSE (Server-Sent Events) broadcaster.
 * Supports:
 * - Order status updates (broadcast to customer, restaurant, captain, admin)
 * - Captain location updates (broadcast to order subscribers & admin)
 * - Zero external dependencies (works out of the box with Node http/Express)
 */
function createRealtimeHub({ logger = console } = {}) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(0);

    // Map<clientId, { res, actor, orderIds: Set<string> }>
    const clients = new Map();
    let nextClientId = 1;

    function addClient(res, actor, orderIds = []) {
        const clientId = String(nextClientId++);
        const entry = {
            id: clientId,
            res,
            actor,
            orderIds: new Set(orderIds.map(String)),
        };
        clients.set(clientId, entry);

        res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no',
        });

        sendToClient(entry, 'connected', {
            clientId,
            userId: actor ? String(actor.id) : null,
            timestamp: new Date().toISOString(),
        });

        const heartbeat = setInterval(() => {
            try {
                res.write(': ping\n\n');
            } catch {
                removeClient(clientId);
            }
        }, 25000);
        if (typeof heartbeat.unref === 'function') {
            heartbeat.unref();
        }

        res.on('close', () => {
            clearInterval(heartbeat);
            removeClient(clientId);
        });

        return clientId;
    }

    function removeClient(clientId) {
        clients.delete(clientId);
    }

    function sendToClient(entry, eventName, payload) {
        try {
            entry.res.write(`event: ${eventName}\n`);
            entry.res.write(`data: ${JSON.stringify(payload)}\n\n`);
        } catch (err) {
            logger.error({ err, clientId: entry.id }, 'SSE write failed');
            removeClient(entry.id);
        }
    }

    function shouldReceive(entry, target) {
        const { actor, orderIds } = entry;
        if (!actor) return false;
        const roles = Array.isArray(actor.roles) ? actor.roles : [];
        if (roles.includes('admin') || roles.includes('manager')) return true;
        if (target.orderId && orderIds.has(String(target.orderId))) return true;
        if (target.customerId && actor.customerId && String(actor.customerId) === String(target.customerId)) return true;
        if (target.restaurantId && actor.restaurantId && String(actor.restaurantId) === String(target.restaurantId)) return true;
        if (target.captainId && actor.captainId && String(actor.captainId) === String(target.captainId)) return true;
        if (target.userId && String(actor.id) === String(target.userId)) return true;
        return false;
    }

    function publish(eventName, payload, target = {}) {
        emitter.emit(eventName, { payload, target });
        for (const entry of clients.values()) {
            if (shouldReceive(entry, target)) {
                sendToClient(entry, eventName, payload);
            }
        }
    }

    function emitOrderUpdated(order) {
        if (!order) return;
        publish(
            'order.updated',
            {
                orderId: String(order.id),
                status: order.status,
                restaurantId: order.restaurantId ? String(order.restaurantId) : null,
                captainId: order.captainId ? String(order.captainId) : null,
                updatedAt: new Date().toISOString(),
            },
            {
                orderId: order.id,
                customerId: order.customerId,
                restaurantId: order.restaurantId,
                captainId: order.captainId,
            },
        );
    }

    function emitCaptainLocation(orderId, location, target = {}) {
        publish(
            'captain.location',
            {
                orderId: String(orderId),
                latitude: location.latitude,
                longitude: location.longitude,
                accuracyMeters: location.accuracyMeters ?? null,
                timestamp: new Date().toISOString(),
            },
            { orderId, ...target },
        );
    }

    return {
        addClient,
        removeClient,
        publish,
        emitOrderUpdated,
        emitCaptainLocation,
        getClientCount: () => clients.size,
        on: (event, fn) => emitter.on(event, fn),
    };
}

module.exports = { createRealtimeHub };
