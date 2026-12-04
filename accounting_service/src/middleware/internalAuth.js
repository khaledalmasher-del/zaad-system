const crypto = require('node:crypto');

function verifyInternalSecret(req, res, next) {
    const expected = process.env.INTERNAL_WEBHOOK_SECRET || process.env.WEBHOOK_SECRET || '';
    const provided = req.headers['x-webhook-secret'];
    if (!expected || typeof provided !== 'string' || !provided) {
        return res.status(401).json({ ok: false, error: 'Unauthorized internal request' });
    }
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(provided, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return res.status(401).json({ ok: false, error: 'Unauthorized internal request' });
    }
    return next();
}

module.exports = { verifyInternalSecret };
