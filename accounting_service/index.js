'use strict';

const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const db = require('./db');
const webhookRoutes = require('./src/routes/webhookRoutes');
const reportRoutes = require('./src/routes/reportRoutes');

const app = express();
const PORT = Number(process.env.PORT || 4000);

app.use(cors());
app.use(express.json());

app.get('/health', async (_req, res) => {
  try {
    await db.query('SELECT 1');
    return res.status(200).json({
      ok: true,
      service: 'zaad-accounting-service',
      engine: 'v2',
      currency: 'JOD',
      db: 'connected',
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      service: 'zaad-accounting-service',
      db: 'error',
      error: err.message,
    });
  }
});

app.use('/api/webhooks', webhookRoutes);
app.use('/api/reports', reportRoutes);

app.use((_req, res) => {
  res.status(404).json({ ok: false, error: 'المسار غير موجود' });
});

app.use((err, _req, res, _next) => {
  console.error('Accounting service error:', err);
  const status = err.type === 'entity.parse.failed' ? 400 : 400;
  res.status(status).json({
    ok: false,
    error: err.message || 'خطأ داخلي في خدمة المحاسبة',
  });
});

const server = app.listen(PORT, () => {
  console.log(`ZAAD Accounting Service (v2 JOD) running on http://localhost:${PORT}`);
});

function shutdown(signal) {
  console.log(`Received ${signal}, shutting down accounting service...`);
  server.close(async () => {
    try {
      await db.pool.end();
    } finally {
      process.exit(0);
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
