const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const AppError = require('../../shared/app-error');
const { hashPassword } = require('../auth/password');
const { createApplicationsRepository } = require('./applications.repository');

const PHONE_PATTERN = /^\+[1-9]\d{7,14}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const APPLICATION_TYPES = new Set(['restaurant', 'captain']);
const VEHICLE_TYPES = new Set(['bicycle', 'motorcycle', 'car', 'other']);
const DOCUMENT_TYPES = new Set([
    'business_license',
    'owner_identity',
    'restaurant_image',
    'captain_identity',
    'driving_license',
    'vehicle_registration',
    'insurance',
    'other',
]);
const MIME_EXTENSIONS = new Map([
    ['application/pdf', 'pdf'],
    ['image/jpeg', 'jpg'],
    ['image/png', 'png'],
    ['image/webp', 'webp'],
]);

function detectMimeType(buffer) {
    if (buffer.subarray(0, 5).toString() === '%PDF-') return 'application/pdf';
    if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
    if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
        return 'image/png';
    }
    if (buffer.subarray(0, 4).toString() === 'RIFF'
        && buffer.subarray(8, 12).toString() === 'WEBP') {
        return 'image/webp';
    }
    return null;
}

function parseDocumentTypes(value, fileCount) {
    let types;
    try {
        types = typeof value === 'string' ? JSON.parse(value) : value;
    } catch {
        throw new AppError(400, 'INVALID_DOCUMENT_TYPES', 'أنواع الملفات المرفقة غير صالحة');
    }
    if (!Array.isArray(types) || types.length !== fileCount) {
        throw new AppError(400, 'INVALID_DOCUMENT_TYPES', 'يجب تحديد نوع كل ملف مرفق');
    }
    return types;
}

function requireNumber(value, field, min, max) {
    const number = typeof value === 'number' ? value : Number(value);
    if (value === undefined || value === null || String(value).trim() === ''
        || !Number.isFinite(number) || number < min || number > max) {
        throw new AppError(400, 'INVALID_APPLICATION_DETAILS', `قيمة ${field} غير صالحة`);
    }
    return number;
}

async function removeFiles(paths) {
    for (const filePath of [...new Set(paths.filter(Boolean))]) {
        try {
            await fs.unlink(filePath);
        } catch (error) {
            if (error.code !== 'ENOENT') throw error;
        }
    }
}

function createApplicationsService({ pool, config }) {
    const repository = createApplicationsRepository(pool);
    const uploadDir = config.applicationUploadDir || path.resolve(__dirname, '../../../var/private-uploads');

    async function enforceRateLimit(remoteAddress) {
        const now = Date.now();
        const windowMs = 60 * 60 * 1000;
        const windowStartedAt = new Date(Math.floor(now / windowMs) * windowMs);
        const subjectHash = crypto.createHmac('sha256', config.auth.otpPepper)
            .update(`application:${remoteAddress || 'unknown'}`)
            .digest();
        await pool.query(
            `DELETE FROM auth_rate_limits
             WHERE window_started_at < NOW() - INTERVAL '1 day'`
        );
        const result = await pool.query(
            `INSERT INTO auth_rate_limits (scope, subject_hash, window_started_at, request_count)
             VALUES ('application', $1, $2, 1)
             ON CONFLICT (scope, subject_hash, window_started_at)
             DO UPDATE SET request_count = auth_rate_limits.request_count + 1
             WHERE auth_rate_limits.request_count < 5
             RETURNING id`,
            [subjectHash, windowStartedAt]
        );
        if (result.rowCount === 0) {
            throw new AppError(429, 'RATE_LIMITED', 'تم تجاوز عدد طلبات الانضمام المسموح به');
        }
    }

    async function validateDocuments(applicantType, details, files, rawTypes) {
        if (!files.length) {
            throw new AppError(400, 'APPLICATION_DOCUMENTS_REQUIRED', 'ارفق الوثائق المطلوبة لإكمال الطلب');
        }
        const types = parseDocumentTypes(rawTypes, files.length);
        const allowed = applicantType === 'restaurant'
            ? new Set(['business_license', 'owner_identity', 'restaurant_image', 'other'])
            : new Set(['captain_identity', 'driving_license', 'vehicle_registration', 'insurance', 'other']);
        const counts = new Map();
        const documents = [];
        for (let index = 0; index < files.length; index++) {
            const file = files[index];
            const documentType = types[index];
            const buffer = await fs.readFile(file.path);
            const actualMime = detectMimeType(buffer);
            if (!DOCUMENT_TYPES.has(documentType) || !allowed.has(documentType)
                || !actualMime || actualMime !== file.mimetype
                || (documentType === 'restaurant_image' && !actualMime.startsWith('image/'))) {
                throw new AppError(400, 'INVALID_APPLICATION_DOCUMENT', 'أحد الملفات أو أنواع الوثائق غير صالح');
            }
            counts.set(documentType, (counts.get(documentType) || 0) + 1);
            const originalName = path.basename(String(file.originalname || '').replace(/\\/g, '/'))
                .replace(/[\u0000-\u001f\u007f]/g, '')
                .slice(0, 200);
            if (!originalName) {
                throw new AppError(400, 'INVALID_APPLICATION_DOCUMENT', 'اسم أحد الملفات غير صالح');
            }
            documents.push({
                documentType,
                originalName,
                mimeType: actualMime,
                fileSizeBytes: file.size,
                tempPath: file.path,
            });
        }

        const required = applicantType === 'restaurant'
            ? ['business_license', 'owner_identity', 'restaurant_image']
            : ['captain_identity', 'driving_license'];
        if (applicantType === 'captain'
            && ['car', 'motorcycle'].includes(details.vehicleType)) {
            required.push('vehicle_registration');
        }
        if (required.some((type) => !counts.has(type))) {
            throw new AppError(400, 'MISSING_REQUIRED_DOCUMENTS', 'ارفق السجل/الهوية والصور المطلوبة قبل الإرسال');
        }
        if ((counts.get('restaurant_image') || 0) > 5
            || documents.length > 8
            || documents.reduce((total, document) => total + document.fileSizeBytes, 0) > 20 * 1024 * 1024
            || documents.some((document) => document.fileSizeBytes > 8 * 1024 * 1024)) {
            throw new AppError(413, 'DOCUMENT_LIMIT_EXCEEDED', 'تجاوزت الملفات الحد المسموح به');
        }
        return documents;
    }

    async function persistDocuments(documents) {
        await fs.mkdir(uploadDir, { recursive: true, mode: 0o700 });
        await fs.chmod(uploadDir, 0o700);
        const stored = [];
        try {
            for (const document of documents) {
                const storageKey = `${crypto.randomUUID()}.${MIME_EXTENSIONS.get(document.mimeType)}`;
                const absolutePath = path.join(uploadDir, storageKey);
                await fs.rename(document.tempPath, absolutePath);
                stored.push({ ...document, storageKey, absolutePath });
            }
        } catch (error) {
            await removeFiles([
                ...stored.map((document) => document.absolutePath),
                ...documents.map((document) => document.tempPath),
            ]);
            throw error;
        }
        return stored;
    }

    return {
        submit: async (input, remoteAddress, files = []) => {
            const applicantType = input.applicantType;
            const fullName = typeof input.fullName === 'string' ? input.fullName.trim() : '';
            const phone = typeof input.phone === 'string' ? input.phone.trim() : '';
            const email = typeof input.email === 'string' && input.email.trim()
                ? input.email.trim().toLowerCase()
                : null;
            const password = input.password;
            if (!APPLICATION_TYPES.has(applicantType)) {
                throw new AppError(400, 'INVALID_APPLICATION_TYPE', 'نوع طلب الانضمام غير صالح');
            }
            if (fullName.length < 2 || fullName.length > 120 || !PHONE_PATTERN.test(phone)) {
                throw new AppError(400, 'INVALID_APPLICANT', 'الاسم أو رقم الهاتف غير صالح');
            }
            if (email && !EMAIL_PATTERN.test(email)) {
                throw new AppError(400, 'INVALID_EMAIL', 'عنوان البريد الإلكتروني غير صالح');
            }
            if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
                throw new AppError(400, 'WEAK_PASSWORD', 'كلمة المرور يجب أن تتكون من 12 حرفًا على الأقل');
            }

            let details;
            if (applicantType === 'restaurant') {
                const restaurantName = typeof input.restaurantName === 'string'
                    ? input.restaurantName.trim()
                    : '';
                const city = typeof input.city === 'string' ? input.city.trim() : '';
                const addressLine = typeof input.addressLine === 'string' ? input.addressLine.trim() : '';
                const deliveryZoneName = typeof input.deliveryZoneName === 'string'
                    ? input.deliveryZoneName.trim()
                    : '';
                const openingTime = typeof input.openingTime === 'string' ? input.openingTime.trim() : '';
                const closingTime = typeof input.closingTime === 'string' ? input.closingTime.trim() : '';
                if (!restaurantName || !city || !addressLine || !deliveryZoneName
                    || !/^([01]\d|2[0-3]):[0-5]\d$/.test(openingTime)
                    || !/^([01]\d|2[0-3]):[0-5]\d$/.test(closingTime)
                    || closingTime <= openingTime) {
                    throw new AppError(400, 'INCOMPLETE_APPLICATION', 'بيانات المطعم والفرع وساعات العمل مطلوبة');
                }
                details = {
                    restaurantName,
                    city,
                    addressLine,
                    deliveryZoneName,
                    latitude: requireNumber(input.latitude, 'latitude', -90, 90),
                    longitude: requireNumber(input.longitude, 'longitude', -180, 180),
                    deliveryRadiusKm: requireNumber(input.deliveryRadiusKm, 'deliveryRadiusKm', 0.1, 200),
                    openingTime,
                    closingTime,
                };
            } else {
                const city = typeof input.city === 'string' ? input.city.trim() : '';
                const vehicleType = input.vehicleType;
                const vehicleMake = typeof input.vehicleMake === 'string' ? input.vehicleMake.trim() : '';
                const vehicleModel = typeof input.vehicleModel === 'string' ? input.vehicleModel.trim() : '';
                const plateNumber = typeof input.plateNumber === 'string'
                    ? input.plateNumber.trim().slice(0, 32)
                    : '';
                let vehicleYear = null;
                if (input.vehicleYear !== undefined && input.vehicleYear !== null && input.vehicleYear !== '') {
                    vehicleYear = requireNumber(
                        input.vehicleYear,
                        'vehicleYear',
                        1900,
                        new Date().getFullYear() + 1
                    );
                    if (!Number.isInteger(vehicleYear)) {
                        throw new AppError(400, 'INVALID_APPLICATION_DETAILS', 'سنة المركبة غير صالحة');
                    }
                }
                if (!city || !VEHICLE_TYPES.has(vehicleType) || !vehicleMake || !vehicleModel
                    || (['car', 'motorcycle'].includes(vehicleType) && !plateNumber)) {
                    throw new AppError(400, 'INCOMPLETE_APPLICATION', 'بيانات السائق والمركبة مطلوبة');
                }
                details = {
                    city,
                    vehicleType,
                    vehicleMake: vehicleMake.slice(0, 100),
                    vehicleModel: vehicleModel.slice(0, 100),
                    vehicleYear,
                    vehicleColor: typeof input.vehicleColor === 'string'
                        ? input.vehicleColor.trim().slice(0, 50)
                        : null,
                    plateNumber: plateNumber || null,
                };
            }

            const documents = await validateDocuments(
                applicantType,
                details,
                files,
                input.documentTypes
            );
            const storedDocuments = await persistDocuments(documents);
            try {
                const application = await repository.submit({
                    applicantType,
                    fullName,
                    phone,
                    email,
                    passwordHash: await hashPassword(password),
                    details,
                    documents: storedDocuments,
                });
                return { ...application, applicantType };
            } catch (error) {
                await removeFiles(storedDocuments.map((document) => document.absolutePath));
                if (error.code === '23505') {
                    throw new AppError(409, 'ACCOUNT_ALREADY_EXISTS', 'يوجد حساب مسجل بهذه البيانات');
                }
                throw error;
            }
        },
        enforceSubmissionRateLimit: (remoteAddress) => enforceRateLimit(remoteAddress),
        list: async (status) => {
            if (status !== undefined && !['pending', 'approved', 'rejected'].includes(status)) {
                throw new AppError(400, 'INVALID_APPLICATION_STATUS', 'حالة الطلب غير صالحة');
            }
            return repository.list(status);
        },
        readDocument: async (rawApplicationId, rawDocumentId) => {
            const applicationId = Number(rawApplicationId);
            const documentId = Number(rawDocumentId);
            if (!Number.isSafeInteger(applicationId) || applicationId <= 0
                || !Number.isSafeInteger(documentId) || documentId <= 0) {
                throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'الوثيقة غير موجودة');
            }
            const document = await repository.findDocument(applicationId, documentId);
            if (!document) {
                throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'الوثيقة غير موجودة');
            }
            const storageKey = path.basename(document.storageKey);
            if (storageKey !== document.storageKey) {
                throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'الوثيقة غير موجودة');
            }
            try {
                const buffer = await fs.readFile(path.join(uploadDir, storageKey));
                return { ...document, buffer };
            } catch (error) {
                if (error.code === 'ENOENT') {
                    throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'الوثيقة غير موجودة');
                }
                throw error;
            }
        },
        decide: async (rawId, decision, reason, reviewerId) => {
            const id = Number(rawId);
            if (!Number.isSafeInteger(id) || id <= 0
                || !['approved', 'rejected'].includes(decision)) {
                throw new AppError(400, 'INVALID_DECISION', 'قرار المراجعة غير صالح');
            }
            if (decision === 'rejected'
                && (typeof reason !== 'string' || reason.trim().length < 3)) {
                throw new AppError(400, 'REJECTION_REASON_REQUIRED', 'يرجى توضيح سبب الرفض');
            }
            let result;
            try {
                result = await repository.decide(
                    id,
                    reviewerId,
                    decision,
                    decision === 'rejected' ? reason.trim().slice(0, 1000) : null
                );
            } catch (error) {
                if (error.code === '23505') {
                    throw new AppError(409, 'VEHICLE_ALREADY_REGISTERED', 'المركبة أو رقم اللوحة مسجل مسبقًا');
                }
                throw error;
            }
            if (!result) {
                throw new AppError(404, 'APPLICATION_NOT_FOUND', 'طلب الانضمام غير موجود أو تمت مراجعته');
            }
            return result;
        },
        cleanupUploads: (files = []) => removeFiles(files.map((file) => file.path)),
    };
}

module.exports = { createApplicationsService };
