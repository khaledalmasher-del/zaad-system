const crypto = require('crypto');
const AppError = require('../../shared/app-error');
const { hashPassword, verifyPassword } = require('./password');
const { createAuthRepository } = require('./auth.repository');
const { createOtpSender } = require('./otp-sender');
const {
    createRefreshToken,
    createTokenService,
    hashOpaqueToken,
} = require('./token-service');

const PHONE_PATTERN = /^\+[1-9]\d{7,14}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ACCESS_TOKEN_TTL_SECONDS = 900;
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const OTP_TTL_MS = 10 * 60 * 1000;

function createAuthService({ pool, config }) {
    const repository = createAuthRepository(pool);
    const tokenService = createTokenService({
        secret: config.auth.jwtSecret,
        accessTokenTtlSeconds: ACCESS_TOKEN_TTL_SECONDS,
    });
    const otpSender = createOtpSender({
        sms: config.auth.sms,
        email: config.auth.email,
        nodeEnv: config.nodeEnv,
    });

    function otpHash(userId, channel, purpose, destination, code) {
        const value = [userId, channel, purpose, destination, code].join(':');
        return crypto.createHmac('sha256', config.auth.otpPepper).update(value).digest();
    }

    function rateLimitHash(scope, subject) {
        return crypto.createHmac('sha256', config.auth.otpPepper)
            .update(`${scope}:${subject}`)
            .digest();
    }

    async function enforceRateLimit(scope, subject, limit, windowMs) {
        const now = Date.now();
        const windowStartedAt = new Date(Math.floor(now / windowMs) * windowMs);
        const accepted = await repository.consumeRateLimit({
            scope,
            subjectHash: rateLimitHash(scope, subject),
            windowStartedAt,
            limit,
        });
        if (!accepted) {
            throw new AppError(429, 'RATE_LIMITED', 'تم تجاوز عدد المحاولات المسموح به');
        }
    }

    async function issueTokens(user) {
        const sessionId = crypto.randomUUID();
        const refreshToken = createRefreshToken();
        const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);
        await repository.createRefreshSession({
            id: sessionId,
            familyId: crypto.randomUUID(),
            userId: user.id,
            tokenHash: hashOpaqueToken(refreshToken),
            expiresAt,
        });
        return {
            accessToken: tokenService.signAccessToken(user.id, sessionId),
            refreshToken,
            tokenType: 'Bearer',
            expiresIn: ACCESS_TOKEN_TTL_SECONDS,
            user,
        };
    }

    async function issueCode(userId, channel, purpose, destination) {
        const code = String(crypto.randomInt(100000, 1000000));
        await repository.createVerificationCode({
            userId,
            channel,
            purpose,
            destination,
            codeHash: otpHash(userId, channel, purpose, destination, code),
            expiresAt: new Date(Date.now() + OTP_TTL_MS),
        });
        await otpSender.send(channel, destination, code, purpose);
    }

    function validateContact(channel, destination) {
        if (channel === 'phone' && !PHONE_PATTERN.test(destination)) {
            throw new AppError(400, 'INVALID_PHONE', 'رقم الهاتف يجب أن يكون بصيغة دولية');
        }
        if (channel === 'email' && !EMAIL_PATTERN.test(destination)) {
            throw new AppError(400, 'INVALID_EMAIL', 'عنوان البريد الإلكتروني غير صالح');
        }
    }

    return {
        register: async (input, remoteAddress) => {
            const phone = typeof input.phone === 'string' ? input.phone.trim() : '';
            const email = typeof input.email === 'string' && input.email.trim()
                ? input.email.trim().toLowerCase()
                : null;
            const fullName = typeof input.fullName === 'string' ? input.fullName.trim() : '';
            const role = 'customer';
            const password = input.password;

            if (!PHONE_PATTERN.test(phone)) {
                throw new AppError(400, 'INVALID_PHONE', 'رقم الهاتف يجب أن يكون بصيغة دولية');
            }
            if (email && !EMAIL_PATTERN.test(email)) {
                throw new AppError(400, 'INVALID_EMAIL', 'عنوان البريد الإلكتروني غير صالح');
            }
            if (fullName.length < 2 || fullName.length > 120) {
                throw new AppError(400, 'INVALID_NAME', 'الاسم يجب أن يكون بين حرفين و120 حرفًا');
            }
            if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
                throw new AppError(400, 'WEAK_PASSWORD', 'كلمة المرور يجب أن تتكون من 12 حرفًا على الأقل');
            }
            if (input.role !== undefined && input.role !== 'customer') {
                throw new AppError(400, 'INVALID_ROLE', 'تسجيل المطاعم والكباتن يتم عبر طلب انضمام للمراجعة');
            }

            await enforceRateLimit('register', remoteAddress || 'unknown', 5, 60 * 60 * 1000);
            let passwordHash;
            try {
                passwordHash = await hashPassword(password);
                const identity = await repository.createUser({
                    phone,
                    email,
                    fullName,
                    passwordHash,
                    role,
                });
                return issueTokens(identity);
            } catch (error) {
                if (error.code === '23505') {
                    throw new AppError(409, 'ACCOUNT_ALREADY_EXISTS', 'يوجد حساب مسجل بهذه البيانات');
                }
                throw error;
            }
        },
        login: async ({ login, password }, remoteAddress) => {
            if (typeof login !== 'string' || typeof password !== 'string') {
                throw new AppError(400, 'INVALID_CREDENTIALS', 'بيانات تسجيل الدخول غير صالحة');
            }
            const normalizedLogin = login.trim().startsWith('+')
                ? login.trim()
                : login.trim().toLowerCase();
            await enforceRateLimit('login', `${remoteAddress || 'unknown'}:${normalizedLogin}`, 10, 15 * 60 * 1000);
            const account = await repository.findUserByLogin(normalizedLogin);
            if (!account || account.status !== 'active' || !(await verifyPassword(password, account.passwordHash))) {
                throw new AppError(401, 'INVALID_CREDENTIALS', 'بيانات تسجيل الدخول غير صحيحة');
            }
            const identity = await repository.getIdentity(account.id);
            return issueTokens(identity);
        },
        refresh: async (rawRefreshToken) => {
            if (typeof rawRefreshToken !== 'string' || rawRefreshToken.length < 40) {
                throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'رمز التجديد غير صالح');
            }
            const replacement = createRefreshToken();
            const sessionId = crypto.randomUUID();
            const rotated = await repository.rotateRefreshSession({
                oldTokenHash: hashOpaqueToken(rawRefreshToken),
                id: sessionId,
                tokenHash: hashOpaqueToken(replacement),
                expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
            });
            if (!rotated) {
                throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'رمز التجديد غير صالح أو منتهي');
            }
            const identity = await repository.getIdentity(rotated.userId);
            if (!identity || identity.status !== 'active') {
                await repository.revokeSession(sessionId);
                throw new AppError(401, 'ACCOUNT_UNAVAILABLE', 'الحساب غير متاح');
            }
            return {
                accessToken: tokenService.signAccessToken(identity.id, sessionId),
                refreshToken: replacement,
                tokenType: 'Bearer',
                expiresIn: ACCESS_TOKEN_TTL_SECONDS,
                user: identity,
            };
        },
        authenticateAccessToken: async (token) => {
            const claims = tokenService.verifyAccessToken(token);
            if (!claims || !(await repository.isSessionActive(claims.sessionId, claims.userId))) {
                throw new AppError(401, 'UNAUTHENTICATED', 'انتهت الجلسة أو أن رمز الدخول غير صالح');
            }
            const identity = await repository.getIdentity(claims.userId);
            if (!identity || identity.status !== 'active') {
                throw new AppError(401, 'ACCOUNT_UNAVAILABLE', 'الحساب غير متاح');
            }
            return { ...identity, sessionId: claims.sessionId };
        },
        logout: (sessionId) => repository.revokeSession(sessionId),
        requestVerification: async (user, channel, remoteAddress) => {
            if (!['phone', 'email'].includes(channel)) {
                throw new AppError(400, 'INVALID_CHANNEL', 'قناة التحقق غير صالحة');
            }
            const destination = channel === 'phone' ? user.phone : user.email;
            if (!destination) {
                throw new AppError(400, 'CONTACT_NOT_AVAILABLE', 'بيانات التواصل غير متوفرة');
            }
            validateContact(channel, destination);
            await enforceRateLimit('verification', `${remoteAddress || 'unknown'}:${destination}`, 3, 60 * 60 * 1000);
            await issueCode(user.id, channel, 'verify', destination);
            return { sent: true };
        },
        verifyContact: async (user, channel, code) => {
            if (!['phone', 'email'].includes(channel) || !/^\d{6}$/.test(code || '')) {
                throw new AppError(400, 'INVALID_VERIFICATION_CODE', 'رمز التحقق غير صالح أو منتهي');
            }
            const destination = channel === 'phone' ? user.phone : user.email;
            if (!destination) {
                throw new AppError(400, 'CONTACT_NOT_AVAILABLE', 'بيانات التواصل غير متوفرة');
            }
            const verified = await repository.verifyCode({
                userId: user.id,
                channel,
                purpose: 'verify',
                destination,
                codeHash: otpHash(user.id, channel, 'verify', destination, code),
            });
            if (!verified) {
                throw new AppError(400, 'INVALID_VERIFICATION_CODE', 'رمز التحقق غير صالح أو منتهي');
            }
            await repository.markContactVerified(user.id, channel);
            return repository.getIdentity(user.id);
        },
        requestPasswordReset: async (identifier, remoteAddress) => {
            if (typeof identifier !== 'string' || !identifier.trim()) {
                throw new AppError(400, 'INVALID_IDENTIFIER', 'أدخل رقم الهاتف أو البريد الإلكتروني');
            }
            const normalized = identifier.trim().startsWith('+')
                ? identifier.trim()
                : identifier.trim().toLowerCase();
            const channel = normalized.startsWith('+') ? 'phone' : 'email';
            validateContact(channel, normalized);
            await enforceRateLimit('password-reset', `${remoteAddress || 'unknown'}:${normalized}`, 3, 60 * 60 * 1000);
            const account = await repository.findUserByContact(channel, normalized);
            if (!account) {
                return { sent: true };
            }
            await issueCode(account.id, channel, 'password_reset', normalized);
            return { sent: true };
        },
        resetPassword: async ({ identifier, code, newPassword }, remoteAddress) => {
            if (typeof identifier !== 'string' || !/^\d{6}$/.test(code || '')
                || typeof newPassword !== 'string' || newPassword.length < 12 || newPassword.length > 128) {
                throw new AppError(400, 'INVALID_RESET_REQUEST', 'بيانات استعادة كلمة المرور غير صالحة');
            }
            const normalized = identifier.trim().startsWith('+')
                ? identifier.trim()
                : identifier.trim().toLowerCase();
            const channel = normalized.startsWith('+') ? 'phone' : 'email';
            validateContact(channel, normalized);
            await enforceRateLimit('password-reset-verify', `${remoteAddress || 'unknown'}:${normalized}`, 5, 15 * 60 * 1000);
            const account = await repository.findUserByContact(channel, normalized);
            if (!account) {
                throw new AppError(400, 'INVALID_VERIFICATION_CODE', 'رمز التحقق غير صالح أو منتهي');
            }
            const verified = await repository.verifyCode({
                userId: account.id,
                channel,
                purpose: 'password_reset',
                destination: normalized,
                codeHash: otpHash(account.id, channel, 'password_reset', normalized, code),
            });
            if (!verified) {
                throw new AppError(400, 'INVALID_VERIFICATION_CODE', 'رمز التحقق غير صالح أو منتهي');
            }
            await repository.updatePassword(account.id, await hashPassword(newPassword));
            return { reset: true };
        },
    };
}

module.exports = { createAuthService };
