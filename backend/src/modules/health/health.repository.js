function createHealthRepository(pool) {
    return {
        checkDatabase: async () => {
            await pool.query('SELECT 1');
        },
    };
}

module.exports = { createHealthRepository };
