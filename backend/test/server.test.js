const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createApp } = require('../src/app');
const AppError = require('../src/shared/app-error');

const testUser = {
    id: '20',
    userId: '20',
    customerId: '20',
    fullName: 'حساب اختباري',
    roles: ['customer', 'manager'],
    phoneVerifiedAt: new Date().toISOString(),
    restaurantStatus: null,
    captainStatus: null,
};

const authService = {
    authenticateAccessToken: async (token) => {
        if (token !== 'test-access-token') {
            throw new AppError(401, 'UNAUTHENTICATED', 'يلزم تسجيل الدخول');
        }
        return testUser;
    },
};
const applicationsService = {
    submit: async () => ({ id: '1', status: 'pending' }),
    cleanupUploads: async () => {},
    enforceSubmissionRateLimit: async () => {},
    list: async () => [],
    decide: async () => ({ id: '1', status: 'approved' }),
};

async function withServer(pool, run, {
    applicationsService: testApplicationsService = applicationsService,
    applicationUploadDir,
} = {}) {
    const logs = [];
    const app = createApp({
        pool,
        authService,
        applicationsService: testApplicationsService,
        applicationUploadDir,
        logger: {
            info: (event, details) => logs.push({ level: 'info', event, details }),
            error: (event, details) => logs.push({ level: 'error', event, details }),
        },
    });
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    const apiFetch = (url, options = {}) => fetch(url, {
        ...options,
        headers: {
            ...options.headers,
            authorization: 'Bearer test-access-token',
        },
    });

    try {
        await run(`http://127.0.0.1:${address.port}`, logs, apiFetch);
    } finally {
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
        });
    }
}

test('health endpoint returns the standard success envelope', async () => {
    const pool = { query: async () => ({ rows: [] }) };
    await withServer(pool, async (baseUrl) => {
        const response = await fetch(`${baseUrl}/api/v1/health`);
        const body = await response.json();

        assert.equal(response.status, 200);
        assert.deepEqual(Object.keys(body).sort(), ['data', 'errorCode', 'message', 'success']);
        assert.equal(body.success, true);
        assert.deepEqual(body.data, { status: 'ok', database: 'connected' });
        assert.equal(body.errorCode, null);
    });
});

test('database failures return a generic message, not PostgreSQL details', async () => {
    const pool = {
        query: async () => {
            throw new Error('password authentication failed for user secret-user');
        },
    };
    await withServer(pool, async (baseUrl, logs) => {
        const response = await fetch(`${baseUrl}/api/v1/health`);
        const body = await response.json();

        assert.equal(response.status, 503);
        assert.equal(body.success, false);
        assert.equal(body.errorCode, 'DATABASE_UNAVAILABLE');
        assert.equal(body.data, null);
        assert.equal(JSON.stringify(body).includes('secret-user'), false);
        assert.equal(logs.some((entry) => entry.event === 'request.failed'), true);
    });
});

test('order validation returns structured validation details', async () => {
    const pool = { query: async () => ({ rows: [] }) };
    await withServer(pool, async (baseUrl, logs, apiFetch) => {
        const response = await apiFetch(`${baseUrl}/api/v1/orders`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ storeId: -1 }),
        });
        const body = await response.json();

        assert.equal(response.status, 400);
        assert.equal(body.success, false);
        assert.equal(body.errorCode, 'VALIDATION_ERROR');
        assert.equal(body.data, null);
        assert.equal(body.validationErrors[0].field, 'branchId');
    });
});

test('store listing remains available while legacy client-priced orders are rejected', async () => {
    const store = { id: 8, name: 'Test store', category: 'food', isOpen: true };
    const calls = [];
    const pool = {
        query: async (sql) => {
            calls.push(sql);
            if (sql.includes('FROM stores')) {
                return { rows: [store] };
            }
            throw new Error(`Unexpected SQL in test: ${sql}`);
        },
    };

    await withServer(pool, async (baseUrl, logs, apiFetch) => {
        const storesResponse = await apiFetch(`${baseUrl}/api/v1/stores`);
        const storesBody = await storesResponse.json();
        assert.equal(storesBody.success, true);
        assert.deepEqual(storesBody.data, [store]);

        const createResponse = await apiFetch(`${baseUrl}/api/v1/orders`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                storeId: 8,
                customerId: 999,
                customerName: 'اسم مزور',
                itemsSummary: ' وجبة ',
                totalPrice: 25,
            }),
        });
        const createBody = await createResponse.json();
        assert.equal(createResponse.status, 400);
        assert.equal(createBody.errorCode, 'VALIDATION_ERROR');
        assert.equal(calls.some((sql) => sql.includes('INSERT INTO orders')), false);
    });
});

test('order APIs reject requests without a verified identity', async () => {
    const pool = { query: async () => ({ rows: [] }) };
    await withServer(pool, async (baseUrl) => {
        const response = await fetch(`${baseUrl}/api/v1/orders`);
        const body = await response.json();

        assert.equal(response.status, 401);
        assert.equal(body.errorCode, 'UNAUTHENTICATED');
        assert.equal(body.data, null);
    });

    test('restaurant operations reject users without a restaurant role', async () => {
        await withServer({ query: async () => ({ rows: [] }) }, async (baseUrl, logs, apiFetch) => {
            const response = await apiFetch(`${baseUrl}/api/v1/restaurant/products`);
            const body = await response.json();

            assert.equal(response.status, 403);
            assert.equal(body.errorCode, 'FORBIDDEN');
        });
    });
});

test('website applications are public to submit and manager-only to review', async () => {
    const pool = { query: async () => ({ rows: [] }) };
    await withServer(pool, async (baseUrl, logs, apiFetch) => {
        const submission = await fetch(`${baseUrl}/api/v1/applications`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ applicantType: 'captain' }),
        });
        const submittedBody = await submission.json();
        assert.equal(submission.status, 201);
        assert.equal(submittedBody.data.status, 'pending');

        const listing = await apiFetch(`${baseUrl}/api/v1/applications?status=pending`);
        assert.equal(listing.status, 200);

        const decision = await apiFetch(`${baseUrl}/api/v1/applications/1/decision`, {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ decision: 'approved' }),
        });
        assert.equal(decision.status, 200);
    });
});

test('multipart applications receive uploaded files and remove temporary copies', async () => {
    const uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zaad-api-uploads-'));
    let uploadedFile;
    const testApplicationsService = {
        ...applicationsService,
        submit: async (_input, _remoteAddress, files) => {
            uploadedFile = files[0];
            return { id: '2', status: 'pending' };
        },
        cleanupUploads: async (files) => {
            for (const file of files) await fs.unlink(file.path);
        },
    };

    try {
        await withServer({ query: async () => ({ rows: [] }) }, async (baseUrl) => {
            const body = new FormData();
            body.set('applicantType', 'restaurant');
            body.append(
                'documents',
                new Blob(['%PDF-1.7'], { type: 'application/pdf' }),
                'registry.pdf'
            );
            body.set('documentTypes', '["business_license"]');
            const response = await fetch(`${baseUrl}/api/v1/applications`, {
                method: 'POST',
                body,
            });
            const result = await response.json();

            assert.equal(response.status, 201);
            assert.equal(result.data.id, '2');
            assert.equal(uploadedFile.originalname, 'registry.pdf');
            await assert.rejects(fs.access(uploadedFile.path));
        }, { applicationsService: testApplicationsService, applicationUploadDir: uploadDir });
    } finally {
        await fs.rm(uploadDir, { recursive: true, force: true });
    }
});
