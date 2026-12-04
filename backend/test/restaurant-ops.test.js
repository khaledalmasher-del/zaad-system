const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createRestaurantOpsService } = require('../src/modules/restaurant-ops/restaurant-ops.service');

const restaurantActor = { restaurantId: '17', roles: ['restaurant'] };
const unusedPool = {
    query: async () => {
        throw new Error('Database should not be reached for invalid input');
    },
};

test('restaurant operations require an authenticated restaurant profile', () => {
    const service = createRestaurantOpsService(unusedPool);
    assert.throws(
        () => service.listBranches({ roles: ['manager'] }),
        (error) => error.errorCode === 'RESTAURANT_PROFILE_REQUIRED'
    );
});

test('branch settings validate preparation time and the full weekly schedule', async () => {
    const service = createRestaurantOpsService(unusedPool);
    await assert.rejects(
        service.updateBranch(1, { preparationTimeMinutes: 0 }, restaurantActor),
        (error) => error.errorCode === 'INVALID_PREPARATION_TIME'
    );
    await assert.rejects(
        service.updateBranchHours(1, { openingHours: [] }, restaurantActor),
        (error) => error.errorCode === 'INVALID_OPENING_HOURS'
    );
    await assert.rejects(
        service.updateBranchHours(1, {
            openingHours: Array.from({ length: 7 }, (_, weekday) => ({
                weekday,
                isClosed: false,
                opensAt: '22:00',
                closesAt: '09:00',
            })),
        }, restaurantActor),
        (error) => error.errorCode === 'INVALID_OPENING_HOURS'
    );
});

test('product management rejects invalid prices and stock counts', async () => {
    const service = createRestaurantOpsService(unusedPool);
    await assert.rejects(
        service.createProduct({
            name: 'وجبة',
            price: -1,
            isAvailable: true,
        }, restaurantActor),
        (error) => error.errorCode === 'INVALID_PRODUCT'
    );
    await assert.rejects(
        service.createProduct({
            name: 'وجبة',
            price: 10,
            isAvailable: true,
            inventoryQuantity: -2,
        }, restaurantActor),
        (error) => error.errorCode === 'INVALID_PRODUCT'
    );
});

test('dashboard ranges are limited to 90 days', async () => {
    const service = createRestaurantOpsService(unusedPool);
    await assert.rejects(
        service.dashboard({ from: '2026-01-01', to: '2026-04-15' }, restaurantActor),
        (error) => error.errorCode === 'INVALID_DATE_RANGE'
    );
});

test('quick replies accept only rejection and review-comment templates', async () => {
    const service = createRestaurantOpsService(unusedPool);
    await assert.rejects(
        service.createQuickReply({ replyType: 'other', content: 'رد' }, restaurantActor),
        (error) => error.errorCode === 'INVALID_QUICK_REPLY'
    );
});

test('product image validation rejects unsafe URLs and saves verified PNG uploads', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zaad-uploads-'));
    try {
        const service = createRestaurantOpsService(unusedPool, { publicUploadDir: tmpDir });
        await assert.rejects(
            service.createProduct({
                name: 'منسف',
                price: 12.5,
                imageUrl: 'javascript:alert(1)',
                isAvailable: true,
            }, restaurantActor),
            (error) => error.errorCode === 'INVALID_PRODUCT'
        );
        await assert.rejects(
            service.uploadProductImage({
                mimeType: 'image/png',
                dataBase64: Buffer.from('not-a-real-png-header').toString('base64'),
            }, restaurantActor),
            (error) => error.errorCode === 'INVALID_IMAGE_FILE'
        );
        const pngHeader = Buffer.from([
            0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
            0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
        ]);
        const uploaded = await service.uploadProductImage({
            mimeType: 'image/png',
            dataBase64: `data:image/png;base64,${pngHeader.toString('base64')}`,
        }, restaurantActor);
        assert.match(uploaded.imageUrl, /^\/uploads\/products\/[a-f0-9-]+\.png$/);
    } finally {
        await fs.rm(tmpDir, { recursive: true, force: true });
    }
});
