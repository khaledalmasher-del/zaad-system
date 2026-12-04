const crypto = require('crypto');

function base64Url(value) {
    return Buffer.from(value).toString('base64url');
}

function createTokenService({ secret, accessTokenTtlSeconds = 900 }) {
    function signAccessToken(userId, sessionId, now = Math.floor(Date.now() / 1000)) {
        const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
        const payload = base64Url(JSON.stringify({
            sub: String(userId),
            sid: sessionId,
            iss: 'zaad-api',
            aud: 'zaad-apps',
            iat: now,
            exp: now + accessTokenTtlSeconds,
        }));
        const content = `${header}.${payload}`;
        const signature = crypto.createHmac('sha256', secret).update(content).digest('base64url');
        return `${content}.${signature}`;
    }

    function verifyAccessToken(token, now = Math.floor(Date.now() / 1000)) {
        const parts = token.split('.');
        if (parts.length !== 3) {
            return null;
        }

        const [headerPart, payloadPart, signaturePart] = parts;
        const expected = crypto.createHmac('sha256', secret)
            .update(`${headerPart}.${payloadPart}`)
            .digest();
        const supplied = Buffer.from(signaturePart, 'base64url');
        if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) {
            return null;
        }

        try {
            const header = JSON.parse(Buffer.from(headerPart, 'base64url').toString('utf8'));
            const payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
            if (header.alg !== 'HS256'
                || header.typ !== 'JWT'
                || payload.iss !== 'zaad-api'
                || payload.aud !== 'zaad-apps'
                || typeof payload.sub !== 'string'
                || !/^\d+$/.test(payload.sub)
                || typeof payload.sid !== 'string'
                || !/^[0-9a-f-]{36}$/i.test(payload.sid)
                || !Number.isInteger(payload.exp)
                || payload.exp <= now
                || !Number.isInteger(payload.iat)
                || payload.iat > now + 60) {
                return null;
            }
            return { userId: payload.sub, sessionId: payload.sid };
        } catch {
            return null;
        }
    }

    return { signAccessToken, verifyAccessToken };
}

function hashOpaqueToken(token) {
    return crypto.createHash('sha256').update(token).digest();
}

function createRefreshToken() {
    return crypto.randomBytes(48).toString('base64url');
}

module.exports = { createTokenService, hashOpaqueToken, createRefreshToken };
