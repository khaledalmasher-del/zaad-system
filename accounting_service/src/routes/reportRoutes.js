'use strict';

const express = require('express');
const { verifyInternalSecret } = require('../middleware/internalAuth');
const {
  getTrialBalance,
  getEntityStatement,
  getCaptainCodCustodySummary,
  listJournalEntries,
  getJoFotaraInvoiceByOrder,
} = require('../services/reportService');

const router = express.Router();

router.use(verifyInternalSecret);

router.get('/trial-balance', async (req, res, next) => {
  try {
    const data = await getTrialBalance({
      fromDate: req.query.fromDate,
      toDate: req.query.toDate,
    });
    return res.status(200).json({ ok: true, data });
  } catch (err) {
    return next(err);
  }
});

router.get('/entities/:entityType/:externalId/statement', async (req, res, next) => {
  try {
    const data = await getEntityStatement({
      entityType: req.params.entityType,
      externalId: req.params.externalId,
      accountCode: req.query.accountCode,
      fromDate: req.query.fromDate,
      toDate: req.query.toDate,
    });
    return res.status(200).json({ ok: true, data });
  } catch (err) {
    return next(err);
  }
});

router.get('/captains/cod-custody', async (_req, res, next) => {
  try {
    const data = await getCaptainCodCustodySummary();
    return res.status(200).json({ ok: true, data });
  } catch (err) {
    return next(err);
  }
});

router.get('/journal-entries', async (req, res, next) => {
  try {
    const data = await listJournalEntries({
      referenceType: req.query.referenceType,
      referenceId: req.query.referenceId,
      fromDate: req.query.fromDate,
      toDate: req.query.toDate,
      limit: req.query.limit,
      offset: req.query.offset,
    });
    return res.status(200).json({ ok: true, data });
  } catch (err) {
    return next(err);
  }
});

router.get('/jofotara/:orderId', async (req, res, next) => {
  try {
    const invoice = await getJoFotaraInvoiceByOrder(req.params.orderId);
    if (!invoice) {
      return res.status(404).json({ ok: false, error: 'لقطة الطلب غير موجودة' });
    }
    return res.status(200).json({ ok: true, data: invoice });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
