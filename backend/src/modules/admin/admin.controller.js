const { ok } = require('../../shared/response');

function createAdminController(service) {
    return {
        getOverview: async (_req, res) => {
            const data = await service.getOverview();
            return ok(res, data);
        },
        listCoupons: async (req, res) => {
            const data = await service.listCoupons(req.query);
            return ok(res, data);
        },
        createCoupon: async (req, res) => {
            const data = await service.createCoupon(req.body || {});
            return ok(res, data, 201);
        },
        updateCoupon: async (req, res) => {
            const data = await service.updateCoupon(req.params.id, req.body || {});
            return ok(res, data);
        },
        deleteCoupon: async (req, res) => {
            const data = await service.deleteCoupon(req.params.id);
            return ok(res, data);
        },
        listComplaints: async (req, res) => {
            const data = await service.listComplaints(req.query);
            return ok(res, data);
        },
        updateComplaint: async (req, res) => {
            const data = await service.updateComplaint(req.params.id, req.body || {});
            return ok(res, data);
        },
        listProducts: async (_req, res) => {
            const data = await service.listProducts();
            return ok(res, data);
        },
        updateProductAppPrice: async (req, res) => {
            const data = await service.updateProductAppPrice(req.params.id, req.body || {});
            return ok(res, data);
        },
        updateRestaurantContractCommission: async (req, res) => {
            const data = await service.updateRestaurantContractCommission(req.params.id, req.body || {});
            return ok(res, data);
        },
    };
}

module.exports = { createAdminController };
