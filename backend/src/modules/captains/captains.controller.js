const { ok } = require('../../shared/response');

function createCaptainsController(service) {
    return {
        getMyProfile: async (req, res) => {
            const data = await service.getMyProfile(req.auth);
            return ok(res, data);
        },
        updateMyAvailability: async (req, res) => {
            const data = await service.updateMyAvailability(req.auth, req.body || {});
            return ok(res, data);
        },
        listMyDeliveries: async (req, res) => {
            const data = await service.listMyDeliveries(req.auth, req.query);
            return ok(res, data);
        },
        getMyEarnings: async (req, res) => {
            const data = await service.getMyEarnings(req.auth, req.query);
            return ok(res, data);
        },
        listForAdmin: async (req, res) => {
            const data = await service.listForAdmin(req.query);
            return ok(res, data);
        },
        updateAdminStatus: async (req, res) => {
            const data = await service.updateAdminStatus(req.params.id, req.body || {});
            return ok(res, data);
        },
    };
}

module.exports = { createCaptainsController };
