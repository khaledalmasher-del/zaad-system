const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { authorizeRoles } = require('../src/middleware/authenticate');
const { createApplicationsService } = require('../src/modules/applications/applications.service');
const { createBranchesService } = require('../src/modules/branches/branches.service');

const openingHours = Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    opensAt: '09:00',
    closesAt: '21:00',
    isClosed: false,
}));
const branchInput = {
    name: 'الفرع الرئيسي',
    addressLine: 'شارع السوق',
    city: 'عمّان',
    latitude: 31.95,
    longitude: 35.91,
    deliveryRadiusKm: 12,
    isOpen: false,
    isActive: true,
    openingHours,
    deliveryZones: [{
        name: 'وسط المدينة',
        latitude: 31.95,
        longitude: 35.91,
        radiusMeters: 12000,
        deliveryFee: 2,
        minimumOrderAmount: 10,
        isActive: true,
    }],
};

test('branch operations persist schedules and delivery areas and close stores when deactivated', async () => {
    const calls = [];
    const client = {
        query: async (sql, values = []) => {
            calls.push({ sql, values });
            if (sql.includes('SELECT id FROM restaurants')) return { rows: [{ id: '4' }] };
            if (sql.includes('INSERT INTO stores')) return { rows: [{ id: '88' }] };
            if (sql.includes('INSERT INTO restaurant_branches')) return { rows: [{ id: '9' }] };
            if (sql.includes('UPDATE restaurant_branches')) {
                return { rows: [{ id: '9', restaurantId: '4', legacyStoreId: '88' }] };
            }
            return { rows: [] };
        },
        release: () => {},
    };
    const pool = { connect: async () => client };
    const service = createBranchesService(pool);

    await service.create('4', branchInput);
    await service.update('9', {
        ...branchInput,
        isActive: false,
        isOpen: false,
    });

    assert.equal(calls.filter(({ sql }) => sql.includes('INSERT INTO restaurant_branch_hours')).length, 14);
    assert.equal(calls.filter(({ sql }) => sql.includes('INSERT INTO delivery_zones')).length, 2);
    const storeUpdate = calls.find(({ sql }) => sql.includes('UPDATE stores'));
    assert.deepEqual(storeUpdate.values, ['88', branchInput.name, false]);
});

test('restaurant approvals cannot enable captains pending qualification', () => {
    let error;
    authorizeRoles('captain')({
        auth: { id: '12', roles: ['captain'], captainStatus: 'pending' },
    }, {}, (nextError) => {
        error = nextError;
    });

    assert.equal(error.errorCode, 'ROLE_PENDING_APPROVAL');
});

test('application uploads reject bytes that do not match their declared document type', async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'zaad-onboarding-'));
    const filePath = path.join(directory, 'fake.pdf');
    await fs.writeFile(filePath, 'not a pdf');
    const service = createApplicationsService({
        pool: {},
        config: {
            auth: { otpPepper: 'test-secret-with-more-than-32-characters' },
            applicationUploadDir: directory,
        },
    });
    const input = {
        applicantType: 'restaurant',
        fullName: 'مدير المطعم',
        phone: '+962790000000',
        password: 'long-test-password',
        restaurantName: 'مطعم الاختبار',
        city: 'عمّان',
        addressLine: 'شارع السوق',
        deliveryZoneName: 'وسط المدينة',
        latitude: '31.95',
        longitude: '35.91',
        deliveryRadiusKm: '10',
        openingTime: '09:00',
        closingTime: '21:00',
        documentTypes: '["business_license"]',
    };

    try {
        await assert.rejects(
            service.submit(input, '127.0.0.1', [{
                path: filePath,
                originalname: 'fake.pdf',
                mimetype: 'application/pdf',
                size: 9,
            }]),
            (error) => error.errorCode === 'INVALID_APPLICATION_DOCUMENT'
        );
    } finally {
        await fs.rm(directory, { recursive: true, force: true });
    }
});
