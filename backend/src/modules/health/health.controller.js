const { sendSuccess } = require('../../shared/response');

function createHealthController(service) {
    return {
        getHealth: async (req, res) => {
            const data = await service.check();
            return sendSuccess(res, { data, message: 'الخادم وقاعدة البيانات يعملان' });
        },
    };
}

module.exports = { createHealthController };
