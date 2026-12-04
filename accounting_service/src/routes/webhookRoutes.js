'use strict';

const express = require('express');
const { verifyInternalSecret } = require('../middleware/internalAuth');
const {
  recordOnlinePayment,
  recordCompletedOrder,
  recordOrderException,
  recordSettlementEntry,
} = require('../services/orderAccountingService');

const router = express.Router();

function makeWebhookHandler(handler, messages) {
  return async (req, res) => {
    try {
      const result = await handler(req.body);
      return res.status(200).json({
        ok: true,
        message: result.duplicated ? messages.duplicated : messages.created,
        data: result,
      });
    } catch (err) {
      console.error(`Webhook error (${messages.tag}):`, err);
      const isValidation =
        err.message &&
        (err.message.includes('VALIDATION_ERROR') ||
          err.message.includes('LEDGER_REJECTED') ||
          err.message.includes('مطلوب') ||
          err.message.includes('غير مدعوم') ||
          err.message.includes('غير صالح'));
      return res.status(isValidation ? 400 : 500).json({
        ok: false,
        error: err.message,
      });
    }
  };
}

router.post(
  '/payment-received',
  verifyInternalSecret,
  makeWebhookHandler(recordOnlinePayment, {
    tag: 'payment-received',
    duplicated: 'الدفعة مسجلة مسبقاً (تم منع التكرار)',
    created: 'تم تسجيل قيد الدفع الإلكتروني (JE-01) بنجاح',
  }),
);

router.post(
  '/order-completed',
  verifyInternalSecret,
  makeWebhookHandler(recordCompletedOrder, {
    tag: 'order-completed',
    duplicated: 'الحدث مسجل مسبقاً (تم منع التكرار)',
    created: 'تم إنشاء القيد المحاسبي ولقطة الطلب بنجاح',
  }),
);

router.post(
  '/order-exception',
  verifyInternalSecret,
  makeWebhookHandler(recordOrderException, {
    tag: 'order-exception',
    duplicated: 'قيد الاستثناء مسجل مسبقاً',
    created: 'تم تسجيل قيد الإلغاء/الاسترداد بنجاح',
  }),
);

router.post(
  '/settlement',
  verifyInternalSecret,
  makeWebhookHandler(recordSettlementEntry, {
    tag: 'settlement',
    duplicated: 'التسوية مسجلة مسبقاً (تم منع التكرار)',
    created: 'تم تسجيل قيد التسوية بنجاح',
  }),
);

module.exports = router;
