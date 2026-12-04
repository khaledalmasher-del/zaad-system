function createStoresService(repository) {
    return {
        list: () => repository.findAll(),
    };
}

module.exports = { createStoresService };
