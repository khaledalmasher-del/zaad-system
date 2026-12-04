const { ok } = require('../../shared/response');

function createRestaurantsController(service) {
    return {
        updateStatus: async (req, res) => {
            const data = await service.updateStatus(req.params.id, req.body || {});
            return ok(res, data);
        },
        listOffers: async (req, res) => {
            const data = await service.listOffers(req.auth, req.query);
            return ok(res, data);
        },
        createOffer: async (req, res) => {
            const data = await service.createOffer(req.auth, req.body || {});
            return ok(res, data, 201);
        },
        updateOffer: async (req, res) => {
            const data = await service.updateOffer(req.auth, req.params.offerId, req.body || {});
            return ok(res, data);
        },
    };
}

module.exports = { createRestaurantsController };
