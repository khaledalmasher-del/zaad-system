const { createApp } = require('./src/app');
const logger = require('./src/shared/logger');
const { createAuthService } = require('./src/modules/auth/auth.service');
const { createApplicationsService } = require('./src/modules/applications/applications.service');
const { createAccountingDispatcher } = require('./src/shared/accounting-outbox');

if (require.main === module) {
    try {
        const { getConfig } = require('./src/config/env');
        const pool = require('./db');
        const config = getConfig();
        const authService = createAuthService({ pool, config });
        const applicationsService = createApplicationsService({ pool, config });
        const accountingDispatcher = createAccountingDispatcher({
            pool,
            logger,
            accountingConfig: config.accounting,
        });
        const app = createApp({
            pool,
            logger,
            authService,
            applicationsService,
            applicationUploadDir: config.applicationUploadDir,
            taxRatePercent: config.orders.taxRatePercent,
            accountingDispatcher,
        });
        const server = app.listen(config.port, () => {
            logger.info('server.started', { port: config.port, environment: config.nodeEnv });
        });

        let outboxTimer = null;
        if (accountingDispatcher.isConfigured()) {
            void accountingDispatcher.dispatchPendingEvents().catch(() => {});
            outboxTimer = setInterval(() => {
                void accountingDispatcher.dispatchPendingEvents().catch(() => {});
            }, 30000);
            outboxTimer.unref();
        }

        const shutdown = (signal) => {
            logger.info('server.shutdown', { signal });
            if (outboxTimer) clearInterval(outboxTimer);
            server.close(() => {
                pool.end()
                    .then(() => process.exit(0))
                    .catch((error) => {
                        logger.error('server.shutdown_failed', error);
                        process.exit(1);
                    });
            });
        };

        process.on('SIGINT', () => shutdown('SIGINT'));
        process.on('SIGTERM', () => shutdown('SIGTERM'));
    } catch (error) {
        logger.error('server.startup_failed', error);
        process.exitCode = 1;
    }
}

module.exports = { createApp };
