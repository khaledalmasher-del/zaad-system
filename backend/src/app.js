const express = require('express');
const path = require('path');
const cors = require('cors');
const { createHealthRouter } = require('./modules/health/health.routes');
const { createAuthRouter } = require('./modules/auth/auth.routes');
const { createApplicationsRouter } = require('./modules/applications/applications.routes');
const { createBranchesRouter } = require('./modules/branches/branches.routes');
const { createOrdersRouter } = require('./modules/orders/orders.routes');
const { createStoresRouter } = require('./modules/stores/stores.routes');
const { createCatalogRouter } = require('./modules/products/catalog.routes');
const { createAddressesRouter } = require('./modules/addresses/addresses.routes');
const { createRestaurantOpsRouter } = require('./modules/restaurant-ops/restaurant-ops.routes');
const { createFinanceRouter } = require('./modules/commissions/commissions.routes');
const { createCaptainsRouter } = require('./modules/captains/captains.routes');
const { createUsersRouter } = require('./modules/users/users.routes');
const { createRestaurantsRouter } = require('./modules/restaurants/restaurants.routes');
const { createAdminRouter } = require('./modules/admin/admin.routes');
const { createPaymentsRouter } = require('./modules/payments/payments.routes');
const { createRealtimeHub } = require('./realtime/realtime.hub');
const { createPushNotificationService } = require('./realtime/push-notifications.service');
const { createRealtimeRouter } = require('./realtime/realtime.routes');
const { createRateLimiter } = require('./middleware/rate-limiter');
const { notFoundHandler, errorHandler } = require('./middleware/error-handler');
const { createRequestLogger } = require('./middleware/request-logger');

function createApp({
    pool,
    logger,
    authService,
    applicationsService,
    applicationUploadDir,
    publicUploadDir = path.resolve(__dirname, '../var/public-uploads'),
    taxRatePercent = 0,
    accountingDispatcher = null,
}) {
    if (!pool || typeof pool.query !== 'function') {
        throw new TypeError('createApp requires a database pool with a query method.');
    }
    if (!logger || typeof logger.info !== 'function' || typeof logger.error !== 'function') {
        throw new TypeError('createApp requires a logger with info and error methods.');
    }
    if (!authService || typeof authService.authenticateAccessToken !== 'function') {
        throw new TypeError('createApp requires an authentication service.');
    }
    if (!applicationsService || typeof applicationsService.list !== 'function') {
        throw new TypeError('createApp requires an applications service.');
    }

    const app = express();
    app.set('trust proxy', 1);
    app.use((_req, res, next) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-Frame-Options', 'DENY');
        next();
    });
    app.use(cors({
        origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim()) : true,
        credentials: true,
    }));
    app.use(express.json({ limit: '8mb' }));
    app.use('/uploads', express.static(publicUploadDir, {
        index: false,
        setHeaders: (res) => {
            res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        },
    }));
    app.use(createRequestLogger(logger));

    const realtimeHub = createRealtimeHub({ logger });
    const pushService = createPushNotificationService({ pool, logger });
    app.locals.realtimeHub = realtimeHub;
    app.locals.pushService = pushService;

    const authLimiter = createRateLimiter({ windowMs: 60 * 1000, maxRequests: 30 });
    app.use('/api/v1/auth', authLimiter, createAuthRouter({ authService }));
    app.use(
        '/api/v1/applications',
        createApplicationsRouter({
            service: applicationsService,
            authService,
            uploadDir: applicationUploadDir,
        })
    );
    app.use('/api/v1/business', createBranchesRouter({ pool, authService }));
    app.use('/api/v1/health', createHealthRouter({ pool }));
    app.use('/api/v1/stores', createStoresRouter({ pool }));
    app.use('/api/v1/catalog/restaurants', createCatalogRouter({ pool }));
    app.use('/api/v1/addresses', createAddressesRouter({ pool, authService }));
    app.use('/api/v1/restaurant', createRestaurantOpsRouter({ pool, authService, publicUploadDir }));
    app.use('/api/v1/orders', createOrdersRouter({
        pool,
        authService,
        taxRatePercent,
        accountingDispatcher,
        realtimeHub,
        pushService,
    }));
    app.use('/api/v1/finance', createFinanceRouter({ pool, authService, accountingDispatcher }));
    app.use('/api/v1/captains', createCaptainsRouter({ pool, authService, accountingDispatcher }));
    app.use('/api/v1/users', createUsersRouter({ pool, authService }));
    app.use('/api/v1/restaurants', createRestaurantsRouter({ pool, authService }));
    app.use('/api/v1/admin', createAdminRouter({ pool, authService, accountingDispatcher }));
    app.use('/api/v1/payments', createPaymentsRouter({ pool, authService }));
    app.use('/api/v1/realtime', createRealtimeRouter({ pool, authService, realtimeHub, pushService }));
    app.use(notFoundHandler);
    app.use(errorHandler({ logger }));
    return app;
}

module.exports = { createApp };
