const AppError = require('../../shared/app-error');
const { parsePositiveId, parseIsoDate, isAdminActor, parsePagination } = require('../../shared/validators');

function createCommissionsService(repository, { accountingDispatcher = null } = {}) {
    function parseOptionalId(value, fieldName) {
        if (value === undefined || value === null || value === '') return null;
        return parsePositiveId(value, `قيمة ${fieldName} غير صالحة`);
    }

    function parseRequiredId(value, fieldName) {
        if (value === undefined || value === null || value === '') {
            throw new AppError(400, 'VALIDATION_ERROR', `الحقل ${fieldName} مطلوب`);
        }
        return parsePositiveId(value, `قيمة ${fieldName} غير صالحة`);
    }

    const parseDate = (value, fieldName) => {
        const parsed = parseIsoDate(value, fieldName);
        if (!parsed) {
            throw new AppError(400, 'VALIDATION_ERROR', `الحقل ${fieldName} مطلوب`);
        }
        return parsed;
    };

    const isAdmin = isAdminActor;

    function resolveEntityScope(actor, query = {}) {
        if (isAdmin(actor)) {
            return {
                restaurantId: parseOptionalId(query.restaurantId, 'restaurantId'),
                captainId: parseOptionalId(query.captainId, 'captainId'),
            };
        }
        if (actor.roles.includes('restaurant') && actor.restaurantId) {
            return { restaurantId: Number(actor.restaurantId), captainId: null };
        }
        if (actor.roles.includes('captain') && actor.captainId) {
            return { restaurantId: null, captainId: Number(actor.captainId) };
        }
        throw new AppError(403, 'FORBIDDEN', 'لا تملك صلاحية الوصول إلى البيانات المالية');
    }

    return {
        listRules: (query) => repository.listRules({
            restaurantId: parseOptionalId(query.restaurantId, 'restaurantId'),
            captainId: parseOptionalId(query.captainId, 'captainId'),
        }),

        createRule: (input) => {
            const restaurantId = parseOptionalId(input.restaurantId, 'restaurantId');
            const captainId = parseOptionalId(input.captainId, 'captainId');
            if ((restaurantId && captainId) || (!restaurantId && !captainId)) {
                throw new AppError(400, 'VALIDATION_ERROR', 'يجب تحديد restaurantId أو captainId فقط');
            }
            const percentageRate = Number(input.percentageRate ?? 0);
            const fixedAmount = Number(input.fixedAmount ?? 0);
            if (!Number.isFinite(percentageRate) || percentageRate < 0 || percentageRate > 100) {
                throw new AppError(400, 'VALIDATION_ERROR', 'نسبة العمولة يجب أن تكون بين 0 و 100');
            }
            if (!Number.isFinite(fixedAmount) || fixedAmount < 0) {
                throw new AppError(400, 'VALIDATION_ERROR', 'المبلغ الثابت يجب أن يكون صفراً أو أكبر');
            }
            return repository.createRule({
                restaurantId,
                captainId,
                percentageRate,
                fixedAmount,
                startsAt: input.startsAt,
                endsAt: input.endsAt,
                isActive: input.isActive !== false,
            });
        },

        listCommissions: (actor, query) => {
            const scope = resolveEntityScope(actor, query);
            const status = typeof query.status === 'string' && query.status.trim()
                ? query.status.trim()
                : null;
            return repository.listCommissions({
                ...scope,
                status,
                limit: Math.min(200, Math.max(1, Number(query.limit) || 50)),
                offset: Math.max(0, Number(query.offset) || 0),
            });
        },

        getWallet: (actor, query = {}) => {
            const scope = resolveEntityScope(actor, query);
            if (!scope.restaurantId && !scope.captainId) {
                throw new AppError(400, 'VALIDATION_ERROR', 'يجب تحديد المطعم أو الكابتن لعرض المحفظة');
            }
            return repository.getWalletForEntity({
                ...scope,
                currencyCode: typeof query.currencyCode === 'string' && query.currencyCode.trim()
                    ? query.currencyCode.trim().toUpperCase().slice(0, 3)
                    : 'SAR',
            });
        },

        listSettlements: (actor, query) => {
            const scope = resolveEntityScope(actor, query);
            const status = typeof query.status === 'string' && query.status.trim()
                ? query.status.trim()
                : null;
            return repository.listSettlements({
                ...scope,
                status,
                limit: Math.min(200, Math.max(1, Number(query.limit) || 50)),
                offset: Math.max(0, Number(query.offset) || 0),
            });
        },

        createSettlement: async (input) => {
            const restaurantId = parseOptionalId(input.restaurantId, 'restaurantId');
            const captainId = parseOptionalId(input.captainId, 'captainId');
            if ((restaurantId && captainId) || (!restaurantId && !captainId)) {
                throw new AppError(400, 'VALIDATION_ERROR', 'يجب تحديد restaurantId أو captainId فقط');
            }
            const periodStart = parseDate(input.periodStart, 'periodStart');
            const periodEnd = parseDate(input.periodEnd, 'periodEnd');
            if (periodEnd < periodStart) {
                throw new AppError(400, 'VALIDATION_ERROR', 'تاريخ نهاية الفترة يجب أن يكون بعد أو يساوي تاريخ البداية');
            }
            const result = await repository.createSettlement({
                restaurantId,
                captainId,
                periodStart,
                periodEnd,
                currencyCode: typeof input.currencyCode === 'string' && input.currencyCode.trim()
                    ? input.currencyCode.trim().toUpperCase().slice(0, 3)
                    : 'JOD',
            });
            if (result.empty) {
                throw new AppError(409, 'NO_PENDING_COMMISSIONS', 'لا توجد عمولات معلقة ضمن هذه الفترة لإنشاء تسوية');
            }
            return result;
        },

        markSettlementPaid: async (rawId, input = {}) => {
            const settlementId = parseRequiredId(rawId, 'settlementId');
            const externalReference = typeof input.externalReference === 'string' && input.externalReference.trim()
                ? input.externalReference.trim().slice(0, 120)
                : null;
            const result = await repository.markSettlementPaid(settlementId, { externalReference });
            if (!result) {
                throw new AppError(404, 'SETTLEMENT_NOT_FOUND', 'التسوية غير موجودة');
            }
            if (result.invalidStatus) {
                throw new AppError(409, 'INVALID_SETTLEMENT_STATUS', 'لا يمكن سداد هذه التسوية في حالتها الحالية');
            }
            if (accountingDispatcher && typeof accountingDispatcher.dispatchPendingEvents === 'function') {
                void accountingDispatcher.dispatchPendingEvents().catch(() => {});
            }
            return result;
        },

        listOutboxEvents: (query = {}) => {
            const status = typeof query.status === 'string' && query.status.trim()
                ? query.status.trim()
                : null;
            return repository.listOutboxEvents({
                status,
                limit: Math.min(200, Math.max(1, Number(query.limit) || 50)),
            });
        },

        dispatchOutbox: async () => {
            if (!accountingDispatcher || !accountingDispatcher.isConfigured()) {
                throw new AppError(503, 'ACCOUNTING_NOT_CONFIGURED', 'خدمة المحاسبة غير مهيأة في إعدادات البيئة');
            }
            return accountingDispatcher.dispatchPendingEvents({ batchSize: 50 });
        },

        getTrialBalance: async (query = {}) => {
            if (!accountingDispatcher || !accountingDispatcher.isConfigured()) {
                throw new AppError(503, 'ACCOUNTING_NOT_CONFIGURED', 'خدمة المحاسبة غير مهيأة في إعدادات البيئة');
            }
            const params = new URLSearchParams();
            if (query.fromDate) params.set('fromDate', String(query.fromDate));
            if (query.toDate) params.set('toDate', String(query.toDate));
            const qs = params.toString();
            const response = await accountingDispatcher.fetchReport(`/api/reports/trial-balance${qs ? `?${qs}` : ''}`);
            return response.data;
        },

        getCaptainCodCustody: async () => {
            if (!accountingDispatcher || !accountingDispatcher.isConfigured()) {
                throw new AppError(503, 'ACCOUNTING_NOT_CONFIGURED', 'خدمة المحاسبة غير مهيأة في إعدادات البيئة');
            }
            const response = await accountingDispatcher.fetchReport('/api/reports/captains/cod-custody');
            return response.data;
        },

        recordCaptainCodDeposit: async (rawCaptainId, input = {}) => {
            const captainId = parseRequiredId(rawCaptainId, 'captainId');
            const amount = Number(input.amount);
            if (!Number.isFinite(amount) || amount <= 0) {
                throw new AppError(400, 'VALIDATION_ERROR', 'مبلغ التوريد يجب أن يكون أكبر من صفر');
            }
            const mode = input.mode === 'netting' ? 'netting' : 'bank';
            const reference = typeof input.reference === 'string' && input.reference.trim()
                ? input.reference.trim().slice(0, 80)
                : null;
            const result = await repository.recordCaptainCodDeposit({
                captainId,
                amount,
                mode,
                reference,
            });
            if (!result) {
                throw new AppError(404, 'CAPTAIN_NOT_FOUND', 'الكابتن غير موجود');
            }
            if (accountingDispatcher && typeof accountingDispatcher.dispatchPendingEvents === 'function') {
                await accountingDispatcher.dispatchPendingEvents();
            }
            return result;
        },

        getEntityStatement: async (actor, query = {}) => {
            if (!accountingDispatcher || !accountingDispatcher.isConfigured()) {
                throw new AppError(503, 'ACCOUNTING_NOT_CONFIGURED', 'خدمة المحاسبة غير مهيأة في إعدادات البيئة');
            }
            const scope = resolveEntityScope(actor, query);
            const entityType = scope.restaurantId ? 'MERCHANT' : 'CAPTAIN';
            const externalId = scope.restaurantId || scope.captainId;
            if (!externalId) {
                throw new AppError(400, 'VALIDATION_ERROR', 'يجب تحديد الكيان المطلوب لكشف الحساب');
            }
            const params = new URLSearchParams();
            if (query.accountCode) params.set('accountCode', String(query.accountCode));
            if (query.fromDate) params.set('fromDate', String(query.fromDate));
            if (query.toDate) params.set('toDate', String(query.toDate));
            const qs = params.toString();
            const response = await accountingDispatcher.fetchReport(
                `/api/reports/entities/${entityType}/${externalId}/statement${qs ? `?${qs}` : ''}`
            );
            return response.data;
        },
    };
}

module.exports = { createCommissionsService };
