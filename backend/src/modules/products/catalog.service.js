const AppError = require('../../shared/app-error');
const { parseOptionalCoord, escapeLikePattern } = require('../../shared/validators');
const { createCatalogRepository } = require('./catalog.repository');

function createCatalogService(pool) {
    const repository = createCatalogRepository(pool);

    return {
        listRestaurants: async (query) => {
            const latitude = parseOptionalCoord(query.latitude, -90, 90, 'خط العرض');
            const longitude = parseOptionalCoord(query.longitude, -180, 180, 'خط الطول');
            if ((latitude === null) !== (longitude === null)) {
                throw new AppError(400, 'INVALID_LOCATION', 'إحداثيات الموقع غير صالحة');
            }
            const status = query.status === undefined || query.status === 'all' ? null : query.status;
            if (status !== null && !['open', 'closed'].includes(status)) {
                throw new AppError(400, 'INVALID_STORE_STATUS', 'حالة المطعم غير صالحة');
            }
            const type = typeof query.type === 'string' && query.type.trim()
                ? query.type.trim().slice(0, 60)
                : null;
            const city = typeof query.city === 'string' && query.city.trim()
                ? query.city.trim().slice(0, 120)
                : null;
            const search = typeof query.search === 'string' && query.search.trim()
                ? escapeLikePattern(query.search.trim().slice(0, 120))
                : null;
            return repository.listRestaurants({ latitude, longitude, type, status, city, search });
        },
        getMenu: async (rawRestaurantId, rawBranchId) => {
            const restaurantId = Number(rawRestaurantId);
            const branchId = Number(rawBranchId);
            if (!Number.isSafeInteger(restaurantId) || restaurantId <= 0
                || !Number.isSafeInteger(branchId) || branchId <= 0) {
                throw new AppError(400, 'INVALID_STORE_ID', 'رقم المطعم أو الفرع غير صالح');
            }
            const location = await repository.findMenuLocation(restaurantId, branchId);
            if (!location || location.restaurantStatus !== 'active' || !location.isActive) {
                throw new AppError(404, 'STORE_NOT_FOUND', 'المطعم أو الفرع غير متاح');
            }
            const [categories, products, choices, offers] = await Promise.all([
                repository.listCategories(restaurantId),
                repository.listProducts(restaurantId),
                repository.listProductChoices(restaurantId),
                repository.listOffers(restaurantId),
            ]);
            const optionsByProduct = new Map();
            for (const group of choices.options) {
                const list = optionsByProduct.get(String(group.productId)) || [];
                list.push(group);
                optionsByProduct.set(String(group.productId), list);
            }
            const addonsByProduct = new Map();
            for (const group of choices.addons) {
                const list = addonsByProduct.get(String(group.productId)) || [];
                list.push(group);
                addonsByProduct.set(String(group.productId), list);
            }
            const mappedProducts = products.map((product) => ({
                ...product,
                id: String(product.id),
                categoryId: product.categoryId === null ? null : String(product.categoryId),
                options: optionsByProduct.get(String(product.id)) || [],
                addonGroups: addonsByProduct.get(String(product.id)) || [],
            }));
            return {
                restaurant: {
                    id: String(location.restaurantId),
                    name: location.restaurantName,
                    type: location.restaurantType,
                },
                branch: {
                    id: String(location.branchId),
                    name: location.branchName,
                    city: location.city,
                    addressLine: location.addressLine,
                    latitude: location.latitude,
                    longitude: location.longitude,
                    isOpen: location.isOpen,
                    preparationTimeMinutes: location.preparationTimeMinutes,
                },
                categories: categories.map((category) => ({
                    ...category,
                    id: String(category.id),
                    products: mappedProducts.filter((product) => product.categoryId === String(category.id)),
                })),
                uncategorizedProducts: mappedProducts.filter((product) => product.categoryId === null),
                offers,
            };
        },
    };
}

module.exports = { createCatalogService };
