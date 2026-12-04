function createStoresRepository(pool) {
    return {
        findAll: async () => {
            const result = await pool.query(
                `SELECT id, name, category, is_open AS "isOpen", created_at AS "createdAt"
                 FROM stores
                 ORDER BY id ASC`
            );
            return result.rows;
        },
    };
}

module.exports = { createStoresRepository };
