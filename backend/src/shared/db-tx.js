'use strict';

async function withTransaction(pool, work) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const result = await work(client);
        await client.query('COMMIT');
        return result;
    } catch (error) {
        try {
            await client.query('ROLLBACK');
        } catch (_) {
            // ignore rollback error when connection already dropped
        }
        throw error;
    } finally {
        client.release();
    }
}

module.exports = { withTransaction };
