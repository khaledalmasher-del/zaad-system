const express = require('express');
const { authenticate, authorizeRoles } = require('../../middleware/authenticate');
const { createApplicationsController } = require('./applications.controller');
const AppError = require('../../shared/app-error');
const multer = require('multer');
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const acceptedMimeTypes = new Set([
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
]);
function createApplicationsRouter({ service, authService, uploadDir }) {
    const router = express.Router();
    const controller = createApplicationsController(service);
    const incomingDir = path.join(
        uploadDir || path.resolve(__dirname, '../../../var/private-uploads'),
        '.incoming'
    );
    const storage = multer.diskStorage({
        destination: (req, file, callback) => {
            fs.mkdir(incomingDir, { recursive: true, mode: 0o700 })
                .then(() => fs.chmod(incomingDir, 0o700))
                .then(() => callback(null, incomingDir), callback);
        },
        filename: (req, file, callback) => callback(null, `${crypto.randomUUID()}.upload`),
    });
    const requireAuth = authenticate(authService);
    const requireReviewer = authorizeRoles('admin', 'manager');
    const parseUploads = multer({
        storage,
        limits: { fileSize: 8 * 1024 * 1024, files: 8, fields: 32, fieldSize: 16 * 1024 },
        fileFilter: (req, file, callback) => {
            if (!acceptedMimeTypes.has(file.mimetype)) {
                callback(new AppError(400, 'UNSUPPORTED_DOCUMENT_TYPE', 'يسمح بملفات PDF والصور فقط'));
                return;
            }
            callback(null, true);
        },
    }).array('documents', 8);
    router.post('/', (req, res, next) => {
        service.enforceSubmissionRateLimit(req.ip).then(() => next(), next);
    }, (req, res, next) => {
        parseUploads(req, res, (error) => {
            if (!error) {
                const totalBytes = (req.files ?? []).reduce((total, file) => total + file.size, 0);
                if (totalBytes > 20 * 1024 * 1024) {
                    service.cleanupUploads(req.files ?? []).then(
                        () => next(new AppError(413, 'UPLOAD_TOTAL_TOO_LARGE', 'الحد الإجمالي للملفات 20 ميغابايت')),
                        next
                    );
                    return;
                }
                Promise.all((req.files ?? []).map((file) => fs.chmod(file.path, 0o600)))
                    .then(
                        () => next(),
                        (permissionError) => service.cleanupUploads(req.files ?? [])
                            .then(() => next(permissionError), next)
                    );
                return;
            }
            if (error instanceof multer.MulterError) {
                const tooLarge = error.code === 'LIMIT_FILE_SIZE';
                return next(new AppError(
                    tooLarge ? 413 : 400,
                    tooLarge ? 'DOCUMENT_TOO_LARGE' : 'INVALID_UPLOAD',
                    tooLarge
                        ? 'الحد الأقصى لحجم الملف الواحد 8 ميغابايت'
                        : 'تعذر استقبال الملفات المرفقة'
                ));
            }
            return next(error);
        });
    }, controller.submit);
    router.get(
        '/:id/documents/:documentId',
        requireAuth,
        requireReviewer,
        controller.document
    );
    router.get('/', requireAuth, requireReviewer, controller.list);
    router.patch(
        '/:id/decision',
        requireAuth,
        requireReviewer,
        controller.decide
    );
    return router;
}

module.exports = { createApplicationsRouter };
