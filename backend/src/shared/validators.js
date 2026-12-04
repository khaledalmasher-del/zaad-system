'use strict';

const AppError = require('./app-error');

const DEFAULT_CURRENCY = 'JOD';
const PHONE_PATTERN = /^\+?[\d\s\-()]{8,20}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function parsePositiveId(value, errorMessage = 'المعرّف غير صالح') {
    const numeric = Number(value);
    if (!Number.isSafeInteger(numeric) || numeric <= 0) {
        throw new AppError(400, 'VALIDATION_ERROR', errorMessage);
    }
    return numeric;
}

function parsePagination(query = {}, { defaultLimit = 50, maxLimit = 200 } = {}) {
    const limitRaw = query.limit === undefined ? defaultLimit : Number(query.limit);
    const offsetRaw = query.offset === undefined ? 0 : Number(query.offset);
    const limit = Number.isFinite(limitRaw)
        ? Math.min(maxLimit, Math.max(1, Math.trunc(limitRaw)))
        : defaultLimit;
    const offset = Number.isFinite(offsetRaw)
        ? Math.max(0, Math.trunc(offsetRaw))
        : 0;
    return { limit, offset };
}

function parseIsoDate(value, fieldName = 'date') {
    if (value === undefined || value === null || value === '') {
        return null;
    }
    if (typeof value !== 'string' || !DATE_PATTERN.test(value.trim())) {
        throw new AppError(400, 'VALIDATION_ERROR', `صيغة التاريخ غير صالحة للحقل ${fieldName} (YYYY-MM-DD)`);
    }
    const clean = value.trim();
    const parsed = new Date(`${clean}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== clean) {
        throw new AppError(400, 'VALIDATION_ERROR', `تاريخ غير صالح للحقل ${fieldName}`);
    }
    return clean;
}

function parseOptionalCoord(value, min, max, label) {
    if (value === undefined || value === null || String(value).trim() === '') {
        return null;
    }
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric < min || numeric > max) {
        throw new AppError(400, 'VALIDATION_ERROR', `إحداثي ${label} غير صالح`);
    }
    return numeric;
}

function escapeLikePattern(value) {
    return String(value || '').replace(/[\\%_]/g, '\\$&');
}

function isAdminActor(actor) {
    return Boolean(actor && Array.isArray(actor.roles) && (actor.roles.includes('admin') || actor.roles.includes('manager')));
}

module.exports = {
    DEFAULT_CURRENCY,
    PHONE_PATTERN,
    EMAIL_PATTERN,
    DATE_PATTERN,
    parsePositiveId,
    parsePagination,
    parseIsoDate,
    parseOptionalCoord,
    escapeLikePattern,
    isAdminActor,
};
