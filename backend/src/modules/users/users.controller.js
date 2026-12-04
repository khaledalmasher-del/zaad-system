const { ok } = require('../../shared/response');

function createUsersController(service) {
    return {
        getMe: async (req, res) => {
            const data = await service.getMe(req.auth);
            return ok(res, data);
        },
        updateMe: async (req, res) => {
            const data = await service.updateMe(req.auth, req.body || {});
            return ok(res, data);
        },
        listForAdmin: async (req, res) => {
            const data = await service.listForAdmin(req.query);
            return ok(res, data);
        },
        getDetailForAdmin: async (req, res) => {
            const data = await service.getDetailForAdmin(req.params.id);
            return ok(res, data);
        },
        updateStatusForAdmin: async (req, res) => {
            const data = await service.updateStatusForAdmin(req.params.id, req.body || {}, req.auth);
            return ok(res, data);
        },
    };
}

module.exports = { createUsersController };
