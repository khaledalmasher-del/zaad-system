const { ok } = require('../../shared/response');

function createCommissionsController(service) {
    return {
        listRules: async (req, res) => {
            const data = await service.listRules(req.query);
            return ok(res, data);
        },
        createRule: async (req, res) => {
            const data = await service.createRule(req.body || {});
            return ok(res, data, 201);
        },
        listCommissions: async (req, res) => {
            const data = await service.listCommissions(req.auth, req.query);
            return ok(res, data);
        },
        getWallet: async (req, res) => {
            const data = await service.getWallet(req.auth, req.query);
            return ok(res, data);
        },
        listSettlements: async (req, res) => {
            const data = await service.listSettlements(req.auth, req.query);
            return ok(res, data);
        },
        createSettlement: async (req, res) => {
            const data = await service.createSettlement(req.body || {});
            return ok(res, data, 201);
        },
        markSettlementPaid: async (req, res) => {
            const data = await service.markSettlementPaid(req.params.id, req.body || {});
            return ok(res, data);
        },
        listOutbox: async (req, res) => {
            const data = await service.listOutboxEvents(req.query);
            return ok(res, data);
        },
        dispatchOutbox: async (_req, res) => {
            const data = await service.dispatchOutbox();
            return ok(res, data);
        },
        getTrialBalance: async (req, res) => {
            const data = await service.getTrialBalance(req.query);
            return ok(res, data);
        },
        getCaptainCodCustody: async (_req, res) => {
            const data = await service.getCaptainCodCustody();
            return ok(res, data);
        },
        recordCaptainCodDeposit: async (req, res) => {
            const data = await service.recordCaptainCodDeposit(req.params.id, req.body || {});
            return ok(res, data, 201);
        },
        getStatement: async (req, res) => {
            const data = await service.getEntityStatement(req.auth, req.query);
            return ok(res, data);
        },
    };
}

module.exports = { createCommissionsController };
