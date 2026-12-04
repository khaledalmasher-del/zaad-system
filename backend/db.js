const { Pool } = require('pg');
const { getConfig } = require('./src/config/env');
const logger = require('./src/shared/logger');

const pool = new Pool(getConfig().db);

pool.on('connect', () => logger.info('database.connected'));
pool.on('error', (error) => logger.error('database.pool_error', error));

module.exports = pool;