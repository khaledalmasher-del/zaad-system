const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function readPort(name, defaultValue) {
    const rawValue = process.env[name] || String(defaultValue);
    const value = Number(rawValue);
    if (!Number.isInteger(value) || value < 1 || value > 65535) {
        throw new Error(`${name} must be an integer between 1 and 65535.`);
    }
    return value;
}

function readPercentage(name, defaultValue) {
    const rawValue = process.env[name] || String(defaultValue);
    const value = Number(rawValue);
    if (!Number.isFinite(value) || value < 0 || value > 100) {
        throw new Error(`${name} must be a number between 0 and 100.`);
    }
    return value;
}

function readSecret(name) {
    const value = process.env[name];
    if (!value || value.length < 32 || value.startsWith('replace-with-')) {
        throw new Error(`${name} must be configured with at least 32 characters.`);
    }
    return value;
}

function readDeliveryConfig(prefix, nodeEnv) {
    const url = process.env[`${prefix}_API_URL`];
    const apiKey = process.env[`${prefix}_API_KEY`];
    if (!url && !apiKey) {
        return null;
    }
    if (!url || !apiKey) {
        throw new Error(`${prefix}_API_URL and ${prefix}_API_KEY must be configured together.`);
    }

    let parsedUrl;
    try {
        parsedUrl = new URL(url);
    } catch {
        throw new Error(`${prefix}_API_URL must be a valid HTTP(S) URL.`);
    }
    if (!['https:', ...(nodeEnv === 'development' ? ['http:'] : [])].includes(parsedUrl.protocol)
        || parsedUrl.username || parsedUrl.password) {
        throw new Error(`${prefix}_API_URL must use HTTPS and cannot contain URL credentials.`);
    }
    return { url: parsedUrl.toString(), apiKey };
}

function readAccountingConfig(nodeEnv) {
    const url = process.env.ACCOUNTING_SERVICE_URL;
    const webhookSecret = process.env.ACCOUNTING_WEBHOOK_SECRET;
    if (!url && !webhookSecret) {
        return null;
    }
    if (!url || !webhookSecret) {
        throw new Error('ACCOUNTING_SERVICE_URL and ACCOUNTING_WEBHOOK_SECRET must be configured together.');
    }
    let parsedUrl;
    try {
        parsedUrl = new URL(url);
    } catch {
        throw new Error('ACCOUNTING_SERVICE_URL must be a valid HTTP(S) URL.');
    }
    if (!['https:', ...(nodeEnv === 'development' ? ['http:'] : [])].includes(parsedUrl.protocol)
        || parsedUrl.username || parsedUrl.password) {
        throw new Error('ACCOUNTING_SERVICE_URL must use HTTPS in production and cannot contain URL credentials.');
    }
    return { url: parsedUrl.toString(), webhookSecret };
}

function getConfig() {
    const missing = ['DB_PASSWORD'].filter((name) => !process.env[name]);
    if (missing.length) {
        throw new Error(`Missing required environment variables: ${missing.join(', ')}.`);
    }

    const nodeEnv = process.env.NODE_ENV || 'development';
    return {
        nodeEnv,
        port: readPort('PORT', 3000),
        db: {
            host: process.env.DB_HOST || '127.0.0.1',
            port: readPort('DB_PORT', 5432),
            user: process.env.DB_USER || 'postgres',
            password: process.env.DB_PASSWORD,
            database: process.env.DB_NAME || 'zaad_db',
        },
        auth: {
            jwtSecret: readSecret('AUTH_JWT_SECRET'),
            otpPepper: readSecret('AUTH_OTP_PEPPER'),
            sms: readDeliveryConfig('SMS', nodeEnv),
            email: readDeliveryConfig('EMAIL', nodeEnv),
        },
        orders: {
            taxRatePercent: readPercentage('ORDER_TAX_RATE_PERCENT', 0),
        },
        accounting: readAccountingConfig(nodeEnv),
        applicationUploadDir: process.env.APPLICATION_UPLOAD_DIR
            ? path.resolve(process.env.APPLICATION_UPLOAD_DIR)
            : path.resolve(__dirname, '../../var/private-uploads'),
    };
}

module.exports = { getConfig };
