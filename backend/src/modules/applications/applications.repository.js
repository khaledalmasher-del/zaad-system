const AppError = require('../../shared/app-error');

function createApplicationsRepository(pool) {
    async function withTransaction(work) {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            const result = await work(client);
            await client.query('COMMIT');
            return result;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    return {
        submit: (values) => withTransaction(async (client) => {
            const userResult = await client.query(
                `INSERT INTO users (phone, email, password_hash, full_name, status)
                 VALUES ($1, $2, $3, $4, 'inactive')
                 RETURNING id`,
                [values.phone, values.email, values.passwordHash, values.fullName]
            );
            const result = await client.query(
                `INSERT INTO applications (user_id, applicant_type, details)
                 VALUES ($1, $2, $3)
                 RETURNING id, status, created_at AS "createdAt"`,
                [userResult.rows[0].id, values.applicantType, values.details]
            );
            const applicationId = result.rows[0].id;
            for (const document of values.documents) {
                await client.query(
                    `INSERT INTO application_documents
                        (application_id, document_type, original_name, mime_type, file_size_bytes, storage_key)
                     VALUES ($1, $2, $3, $4, $5, $6)`,
                    [
                        applicationId,
                        document.documentType,
                        document.originalName,
                        document.mimeType,
                        document.fileSizeBytes,
                        document.storageKey,
                    ]
                );
            }
            return { ...result.rows[0], id: String(applicationId) };
        }),
        list: async (status) => {
            const values = [];
            const where = status ? 'WHERE a.status = $1' : '';
            if (status) values.push(status);
            const result = await pool.query(
                `SELECT a.id, a.applicant_type AS "applicantType", a.details,
                        a.status, a.rejection_reason AS "rejectionReason",
                        a.created_at AS "createdAt", a.reviewed_at AS "reviewedAt",
                        u.full_name AS "fullName", u.phone, u.email,
                        COALESCE((
                            SELECT JSON_AGG(JSON_BUILD_OBJECT(
                                'id', d.id,
                                'documentType', d.document_type,
                                'originalName', d.original_name,
                                'mimeType', d.mime_type,
                                'fileSizeBytes', d.file_size_bytes,
                                'createdAt', d.created_at
                            ) ORDER BY d.created_at, d.id)
                            FROM application_documents d
                            WHERE d.application_id = a.id
                        ), '[]'::JSON) AS documents
                 FROM applications a
                 JOIN users u ON u.id = a.user_id
                 ${where}
                 ORDER BY a.created_at DESC`,
                values
            );
            return result.rows;
        },
        findDocument: async (applicationId, documentId) => {
            const result = await pool.query(
                `SELECT id, original_name AS "originalName",
                        mime_type AS "mimeType", storage_key AS "storageKey"
                 FROM application_documents
                 WHERE application_id = $1 AND id = $2`,
                [applicationId, documentId]
            );
            return result.rows[0] || null;
        },
        decide: (id, reviewerId, decision, reason) => withTransaction(async (client) => {
            const result = await client.query(
                `SELECT a.id, a.user_id AS "userId", a.applicant_type AS "applicantType",
                        a.details, a.status, u.full_name AS "fullName", u.phone,
                        COALESCE((
                            SELECT JSON_AGG(JSON_BUILD_OBJECT(
                                'documentType', d.document_type,
                                'storageKey', d.storage_key
                            ))
                            FROM application_documents d
                            WHERE d.application_id = a.id
                        ), '[]'::JSON) AS documents
                 FROM applications a
                 JOIN users u ON u.id = a.user_id
                 WHERE a.id = $1
                 FOR UPDATE OF a, u`,
                [id]
            );
            const application = result.rows[0];
            if (!application || application.status !== 'pending') {
                return null;
            }

            if (decision === 'approved') {
                const types = new Set(application.documents.map((document) => document.documentType));
                const requiredDocuments = application.applicantType === 'restaurant'
                    ? ['business_license', 'owner_identity', 'restaurant_image']
                    : [
                        'captain_identity',
                        'driving_license',
                        ...(['car', 'motorcycle'].includes(application.details.vehicleType)
                            ? ['vehicle_registration']
                            : []),
                    ];
                const missingDocuments = requiredDocuments.filter((type) => !types.has(type));
                if (missingDocuments.length) {
                    throw new AppError(
                        409,
                        'MISSING_REQUIRED_DOCUMENTS',
                        'لا يمكن اعتماد الطلب قبل اكتمال الوثائق المطلوبة'
                    );
                }

                const roleResult = await client.query(
                    'SELECT id FROM roles WHERE name = $1',
                    [application.applicantType]
                );
                if (!roleResult.rows[0]) {
                    throw new Error(`Required role is missing from database: ${application.applicantType}`);
                }
                await client.query(
                    'INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)',
                    [application.userId, roleResult.rows[0].id]
                );
                if (application.applicantType === 'restaurant') {
                    const restaurantName = application.details.restaurantName;
                    const slugBase = restaurantName.toLowerCase()
                        .replace(/[^a-z0-9]+/g, '-')
                        .replace(/^-|-$/g, '')
                        .slice(0, 80) || 'restaurant';
                    const slug = `${slugBase}-${application.userId}`;
                    const store = await client.query(
                        `INSERT INTO stores (name, category, is_open)
                         VALUES ($1, 'مطعم', FALSE)
                         RETURNING id`,
                        [restaurantName]
                    );
                    const restaurant = await client.query(
                        `INSERT INTO restaurants (owner_user_id, name, slug, phone, status)
                         VALUES ($1, $2, $3, $4, 'active')
                         RETURNING id`,
                        [application.userId, restaurantName, slug, application.phone]
                    );
                    const branch = await client.query(
                        `INSERT INTO restaurant_branches
                            (restaurant_id, name, address_line, city, latitude, longitude,
                             delivery_radius_km, legacy_store_id, is_active, is_open)
                         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE, FALSE)
                         RETURNING id`,
                        [
                            restaurant.rows[0].id,
                            'الفرع الرئيسي',
                            application.details.addressLine,
                            application.details.city,
                            application.details.latitude,
                            application.details.longitude,
                            application.details.deliveryRadiusKm,
                            store.rows[0].id,
                        ]
                    );
                    for (let weekday = 0; weekday < 7; weekday++) {
                        await client.query(
                            `INSERT INTO restaurant_branch_hours
                                (branch_id, weekday, opens_at, closes_at, is_closed)
                             VALUES ($1, $2, $3, $4, FALSE)`,
                            [
                                branch.rows[0].id,
                                weekday,
                                application.details.openingTime,
                                application.details.closingTime,
                            ]
                        );
                    }
                    await client.query(
                        `INSERT INTO delivery_zones
                            (branch_id, name, center_latitude, center_longitude, radius_meters)
                         VALUES ($1, $2, $3, $4, $5)`,
                        [
                            branch.rows[0].id,
                            application.details.deliveryZoneName,
                            application.details.latitude,
                            application.details.longitude,
                            Math.round(application.details.deliveryRadiusKm * 1000),
                        ]
                    );
                } else {
                    const captain = await client.query(
                        `INSERT INTO captains (user_id, availability_status, verification_status)
                         VALUES ($1, 'offline', 'verified')
                         RETURNING id`,
                        [application.userId]
                    );
                    await client.query(
                        `INSERT INTO captain_vehicles
                            (captain_id, vehicle_type, make, model, manufacture_year,
                             color, plate_number, is_primary)
                         VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)`,
                        [
                            captain.rows[0].id,
                            application.details.vehicleType,
                            application.details.vehicleMake,
                            application.details.vehicleModel,
                            application.details.vehicleYear,
                            application.details.vehicleColor,
                            application.details.plateNumber,
                        ]
                    );
                    const captainDocumentTypes = new Map([
                        ['captain_identity', 'identity'],
                        ['driving_license', 'driving_license'],
                        ['vehicle_registration', 'vehicle_registration'],
                        ['insurance', 'insurance'],
                    ]);
                    for (const document of application.documents) {
                        const documentType = captainDocumentTypes.get(document.documentType);
                        if (!documentType) continue;
                        await client.query(
                            `INSERT INTO captain_documents
                                (captain_id, document_type, storage_key, status,
                                 reviewed_by_user_id, reviewed_at)
                             VALUES ($1, $2, $3, 'approved', $4, NOW())`,
                            [captain.rows[0].id, documentType, document.storageKey, reviewerId]
                        );
                    }
                }
                await client.query(
                    "UPDATE users SET status = 'active', updated_at = NOW() WHERE id = $1",
                    [application.userId]
                );
            }

            const updated = await client.query(
                `UPDATE applications
                 SET status = $2, reviewed_by_user_id = $3, reviewed_at = NOW(),
                     rejection_reason = $4, updated_at = NOW()
                 WHERE id = $1
                 RETURNING id, user_id AS "userId", applicant_type AS "applicantType",
                           status, reviewed_at AS "reviewedAt", rejection_reason AS "rejectionReason"`,
                [id, decision, reviewerId, reason]
            );
            return updated.rows[0];
        }),
    };
}

module.exports = { createApplicationsRepository };
