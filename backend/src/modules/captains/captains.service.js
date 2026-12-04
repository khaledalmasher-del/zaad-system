const AppError = require('../../shared/app-error');
const { parsePositiveId, parseIsoDate, parsePagination } = require('../../shared/validators');

const SELF_AVAILABILITY = new Set(['offline', 'available']);
const ADMIN_AVAILABILITY = new Set(['offline', 'available', 'busy', 'suspended']);
const VERIFICATION_STATUSES = new Set(['pending', 'verified', 'rejected']);

function createCaptainsService(repository, { accountingDispatcher = null } = {}) {
    function requireCaptainId(actor) {
        if (!actor || !actor.roles.includes('captain') || !actor.captainId) {
            throw new AppError(403, 'FORBIDDEN', 'هذا المسار مخصص للكباتن المعتمدين فقط');
        }
        return Number(actor.captainId);
    }

    const parseId = (value, fieldName) => parsePositiveId(value, `قيمة ${fieldName} غير صالحة`);
    const parseOptionalDate = (value, fieldName) => parseIsoDate(value, fieldName);

    return {
        getMyProfile: async (actor) => {
            const captainId = requireCaptainId(actor);
            const profile = await repository.getCaptainProfile(captainId);
            if (!profile) throw new AppError(404, 'CAPTAIN_NOT_FOUND', 'ملف الكابتن غير موجود');
            return profile;
        },

        updateMyAvailability: async (actor, input = {}) => {
            const captainId = requireCaptainId(actor);
            const availabilityStatus = typeof input.availabilityStatus === 'string'
                ? input.availabilityStatus.trim()
                : '';
            if (!SELF_AVAILABILITY.has(availabilityStatus)) {
                throw new AppError(400, 'INVALID_AVAILABILITY_STATUS', 'حالة التوفر المسموحة هي available أو offline');
            }
            const result = await repository.updateOwnAvailability(captainId, availabilityStatus);
            if (!result) throw new AppError(404, 'CAPTAIN_NOT_FOUND', 'ملف الكابتن غير موجود');
            if (result.unverified) throw new AppError(403, 'CAPTAIN_UNVERIFIED', 'لم يتم توثيق حساب الكابتن بعد');
            if (result.suspended) throw new AppError(403, 'CAPTAIN_SUSPENDED', 'حساب الكابتن موقوف حالياً');
            if (result.busyWithOrder) {
                throw new AppError(409, 'CAPTAIN_BUSY', 'لا يمكن التحويل إلى غير متصل أثناء وجود طلب قيد التوصيل');
            }
            return result;
        },

        listMyDeliveries: (actor, query = {}) => {
            const captainId = requireCaptainId(actor);
            const status = typeof query.status === 'string' && query.status.trim() ? query.status.trim() : null;
            return repository.listDeliveriesForCaptain(captainId, {
                status,
                limit: Math.min(200, Math.max(1, Number(query.limit) || 50)),
                offset: Math.max(0, Number(query.offset) || 0),
            });
        },

        getMyEarnings: async (actor, query = {}) => {
            const captainId = requireCaptainId(actor);
            const fromDate = parseOptionalDate(query.fromDate, 'fromDate');
            const toDate = parseOptionalDate(query.toDate, 'toDate');
            const localEarnings = await repository.getEarningsSummary(captainId, { fromDate, toDate });

            let ledgerCustody = null;
            if (accountingDispatcher && accountingDispatcher.isConfigured()) {
                try {
                    const params = new URLSearchParams();
                    if (fromDate) params.set('fromDate', fromDate);
                    if (toDate) params.set('toDate', toDate);
                    const qs = params.toString();
                    const report = await accountingDispatcher.fetchReport(
                        `/api/reports/entities/CAPTAIN/${captainId}/statement${qs ? `?${qs}` : ''}`
                    );
                    ledgerCustody = report ? report.data.summary : null;
                } catch {
                    ledgerCustody = null;
                }
            }

            return {
                ...localEarnings,
                ledgerSummary: ledgerCustody,
            };
        },

        listForAdmin: (query = {}) => {
            const availabilityStatus = typeof query.availabilityStatus === 'string' && query.availabilityStatus.trim()
                ? query.availabilityStatus.trim()
                : null;
            const verificationStatus = typeof query.verificationStatus === 'string' && query.verificationStatus.trim()
                ? query.verificationStatus.trim()
                : null;
            return repository.listCaptainsForAdmin({
                availabilityStatus,
                verificationStatus,
                limit: Math.min(200, Math.max(1, Number(query.limit) || 50)),
                offset: Math.max(0, Number(query.offset) || 0),
            });
        },

        updateAdminStatus: async (rawId, input = {}) => {
            const captainId = parseId(rawId, 'captainId');
            const availabilityStatus = input.availabilityStatus === undefined
                ? null
                : String(input.availabilityStatus).trim();
            const verificationStatus = input.verificationStatus === undefined
                ? null
                : String(input.verificationStatus).trim();

            if (!availabilityStatus && !verificationStatus) {
                throw new AppError(400, 'VALIDATION_ERROR', 'يجب تحديد availabilityStatus أو verificationStatus');
            }
            if (availabilityStatus && !ADMIN_AVAILABILITY.has(availabilityStatus)) {
                throw new AppError(400, 'INVALID_AVAILABILITY_STATUS', 'حالة التوفر غير صالحة');
            }
            if (verificationStatus && !VERIFICATION_STATUSES.has(verificationStatus)) {
                throw new AppError(400, 'INVALID_VERIFICATION_STATUS', 'حالة التوثيق غير صالحة');
            }

            const updated = await repository.updateCaptainAdminStatus(captainId, {
                availabilityStatus,
                verificationStatus,
            });
            if (!updated) throw new AppError(404, 'CAPTAIN_NOT_FOUND', 'الكابتن غير موجود');
            return updated;
        },
    };
}

module.exports = { createCaptainsService };
