const express = require('express');
const { createCommissionsController } = require('./commissions.controller');
const { createCommissionsRepository } = require('./commissions.repository');
const { createCommissionsService } = require('./commissions.service');
const { authenticate, authorizeRoles, requireVerifiedPhone } = require('../../middleware/authenticate');

function createFinanceRouter({ pool, authService, accountingDispatcher = null }) {
    const router = express.Router();
    const controller = createCommissionsController(
        createCommissionsService(createCommissionsRepository(pool), { accountingDispatcher })
    );
    const requireAuth = authenticate(authService);
    const verifiedPhone = requireVerifiedPhone;

    router.get('/rules', requireAuth, authorizeRoles('admin', 'manager'), verifiedPhone, controller.listRules);
    router.post('/rules', requireAuth, authorizeRoles('admin', 'manager'), verifiedPhone, controller.createRule);

    router.get(
        '/commissions',
        requireAuth,
        authorizeRoles('admin', 'manager', 'restaurant', 'captain'),
        verifiedPhone,
        controller.listCommissions
    );
    router.get(
        '/wallet',
        requireAuth,
        authorizeRoles('admin', 'manager', 'restaurant', 'captain'),
        verifiedPhone,
        controller.getWallet
    );

    router.get(
        '/settlements',
        requireAuth,
        authorizeRoles('admin', 'manager', 'restaurant', 'captain'),
        verifiedPhone,
        controller.listSettlements
    );
    router.post('/settlements', requireAuth, authorizeRoles('admin', 'manager'), verifiedPhone, controller.createSettlement);
    router.post('/settlements/:id/pay', requireAuth, authorizeRoles('admin', 'manager'), verifiedPhone, controller.markSettlementPaid);

    router.get('/outbox', requireAuth, authorizeRoles('admin', 'manager'), verifiedPhone, controller.listOutbox);
    router.post('/outbox/dispatch', requireAuth, authorizeRoles('admin', 'manager'), verifiedPhone, controller.dispatchOutbox);

    router.get('/reports/trial-balance', requireAuth, authorizeRoles('admin', 'manager'), verifiedPhone, controller.getTrialBalance);
    router.get('/reports/captains/cod-custody', requireAuth, authorizeRoles('admin', 'manager'), verifiedPhone, controller.getCaptainCodCustody);
    router.post('/captains/:id/cod-deposit', requireAuth, authorizeRoles('admin', 'manager'), verifiedPhone, controller.recordCaptainCodDeposit);
    router.get(
        '/reports/statement',
        requireAuth,
        authorizeRoles('admin', 'manager', 'restaurant', 'captain'),
        verifiedPhone,
        controller.getStatement
    );

    return router;
}

module.exports = { createFinanceRouter };
