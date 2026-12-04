const assert = require('node:assert/strict');
const test = require('node:test');
const { createAuthService } = require('../src/modules/auth/auth.service');
const { hashPassword, verifyPassword } = require('../src/modules/auth/password');
const { createTokenService } = require('../src/modules/auth/token-service');

test('password hashes verify without accepting a different password', async () => {
    const encoded = await hashPassword('correct horse battery staple');

    assert.equal(await verifyPassword('correct horse battery staple', encoded), true);
    assert.equal(await verifyPassword('incorrect password', encoded), false);
    assert.equal(encoded.startsWith('scrypt$'), true);
});

test('access tokens reject tampering and expired claims', () => {
    const tokens = createTokenService({ secret: 'a'.repeat(48) });
    const token = tokens.signAccessToken('12', '123e4567-e89b-42d3-a456-426614174000', 1000);

    assert.deepEqual(
        tokens.verifyAccessToken(token, 1001),
        { userId: '12', sessionId: '123e4567-e89b-42d3-a456-426614174000' }
    );
    assert.equal(tokens.verifyAccessToken(`${token.slice(0, -1)}x`, 1001), null);
    assert.equal(tokens.verifyAccessToken(token, 2000), null);
});

test('public registration cannot assign restaurant, captain, or admin roles', async () => {
    const service = createAuthService({
        pool: {},
        config: {
            nodeEnv: 'test',
            auth: {
                jwtSecret: 'j'.repeat(48),
                otpPepper: 'p'.repeat(48),
                sms: null,
                email: null,
            },
        },
    });

    for (const role of ['restaurant', 'captain', 'admin', 'manager']) {
        await assert.rejects(
            service.register({
                role,
                fullName: 'Test User',
                phone: '+966500000000',
                password: 'a-strong-password',
            }, '127.0.0.1'),
            (error) => error.errorCode === 'INVALID_ROLE'
        );
    }
});
