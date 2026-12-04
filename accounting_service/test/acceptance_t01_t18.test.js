// ============================================================================
// ZAAD ACCOUNTING SERVICE — PHASE 8: ACCEPTANCE TESTS (T01 - T18)
// نظام زاد المحاسبي — اختبارات القبول الـ 18 قبل الإطلاق المراقب
// ============================================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { validateJournalEntry, buildReversalEntry, forbidLedgerMutation } = require('../src/services/ledgerEngine');
const {
  CUSTOMER_VALIDATION_ERRORS,
  buildOrderSnapshot,
  buildJe01OnlinePayment,
  buildJe02OnlineOrderDelivered,
  buildJe03CodOrderDelivered,
} = require('../src/services/orderLifecycleAccounting');
const {
  buildPreDeliveryRefundEntry,
  buildCancellationFeeOrLossEntry,
  buildPostDeliveryRefundEntry,
  buildChargebackEntry,
} = require('../src/services/exceptionAccounting');
const {
  checkCaptainCodCeiling,
  buildGatewaySettlementEntry,
  buildGatewayDifferenceEntry,
  buildCaptainCodDepositEntry,
  buildPartyPayoutEntry,
  buildIncentiveOrPenaltyEntry,
} = require('../src/services/settlementAccounting');

// T01: دورة الطلب الإلكتروني الكاملة (JE-01 عند الدفع -> JE-02 عند التسليم)
test('T01 — Online order lifecycle JE-01 then JE-02 on DELIVERED', () => {
  const snap = buildOrderSnapshot({ orderId: 101, merchantId: 1, customerId: 2, subtotalFils: 10000, deliveryFeeFils: 1500, taxFils: 1600, paymentMethod: 'CARD' });
  assert.equal(buildJe01OnlinePayment(snap).entryType, 'JE-01');
  assert.equal(buildJe02OnlineOrderDelivered(snap, 'DELIVERED').entryType, 'JE-02');
});

// T02: دورة الطلب النقدي الكاملة (JE-03 عند التسليم)
test('T02 — COD order lifecycle JE-03 on DELIVERED', () => {
  const snap = buildOrderSnapshot({ orderId: 102, merchantId: 1, captainId: 9, customerId: 2, subtotalFils: 8000, deliveryFeeFils: 1000, paymentMethod: 'CASH' });
  assert.equal(buildJe03CodOrderDelivered(snap, 'DELIVERED').entryType, 'JE-03');
});

// T03: منع تكرار Webhook بنفس مفتاح Idempotency
test('T03 — Duplicate Webhook / Idempotency key is rejected', () => {
  const snap = buildOrderSnapshot({ orderId: 103, merchantId: 1, customerId: 2, subtotalFils: 5000, paymentMethod: 'CARD' });
  const je01 = buildJe01OnlinePayment(snap, 'wh-evt-103');
  assert.throws(() => validateJournalEntry(je01, new Set(['wh-evt-103'])), /LEDGER_REJECTED_DUPLICATE/);
});

// T04: رفض فرق 0.001 دينار (1 فلس) في توازن القيد
test('T04 — 0.001 JOD (1 fils) imbalance is rejected', () => {
  assert.throws(() => validateJournalEntry({
    idempotencyKey: 't04-unbalanced',
    lines: [
      { accountCode: '1020', debitFils: 10000, creditFils: 0 },
      { accountCode: '4010', debitFils: 0, creditFils: 9999 },
    ],
  }), /LEDGER_REJECTED_UNBALANCED/);
});

// T05: منع ترحيل JE-02 قبل وصول الطلب لحالة DELIVERED
test('T05 — Reject JE-02 before ORDER_DELIVERED', () => {
  const snap = buildOrderSnapshot({ orderId: 105, merchantId: 1, customerId: 2, subtotalFils: 5000, paymentMethod: 'CARD' });
  assert.throws(() => buildJe02OnlineOrderDelivered(snap, 'IN_TRANSIT'), /LEDGER_REJECTED_ORDER_STATE/);
});

// T06: فحص سقف عهدة الكابتن النقدية (50.000 دينار)
test('T06 — Captain COD ceiling enforced at 50.000 JOD (50000 fils)', () => {
  assert.equal(checkCaptainCodCeiling(49999).exceeded, false);
  assert.equal(checkCaptainCodCeiling(50000).exceeded, true);
});

// T07: عجز الكابتن (JE-21) واسترداده (JE-23) وإعدامه (JE-25)
test('T07 — Captain shortage JE-21, recovery JE-23, and write-off JE-25', () => {
  assert.equal(buildIncentiveOrPenaltyEntry({ entryType: 'JE-21', referenceId: 7, partyId: 9, amountFils: 2000 }).entryType, 'JE-21');
  assert.equal(buildIncentiveOrPenaltyEntry({ entryType: 'JE-23', referenceId: 8, partyId: 9, amountFils: 1500 }).entryType, 'JE-23');
  assert.equal(buildIncentiveOrPenaltyEntry({ entryType: 'JE-25', referenceId: 9, partyId: 9, amountFils: 500 }).entryType, 'JE-25');
});

// T08: الاسترداد الجزئي (JE-15) والكلي للمحفظة (JE-10) والبنك (JE-11)
test('T08 — Partial refund JE-15 and full refunds JE-10/11', () => {
  assert.equal(buildPreDeliveryRefundEntry({ entryType: 'JE-15', orderId: 108, customerId: 2, refundFils: 2500 }).entryType, 'JE-15');
  assert.equal(buildPreDeliveryRefundEntry({ entryType: 'JE-10', orderId: 109, customerId: 2, refundFils: 5000 }).entryType, 'JE-10');
  assert.equal(buildPreDeliveryRefundEntry({ entryType: 'JE-11', orderId: 110, customerId: 2, refundFils: 5000, targetAccount: '1110' }).entryType, 'JE-11');
});

// T09: الإلغاء المتأخر بغرامة (JE-12) أو خسارة منصة (JE-13)
test('T09 — Late cancellation fee JE-12 and platform loss JE-13', () => {
  assert.equal(buildCancellationFeeOrLossEntry({ entryType: 'JE-12', orderId: 111, customerId: 2, totalFils: 10000, cancellationFeeFils: 2000 }).entryType, 'JE-12');
  assert.equal(buildCancellationFeeOrLossEntry({ entryType: 'JE-13', orderId: 112, partyType: 'MERCHANT', partyId: 1, totalFils: 3000 }).entryType, 'JE-13');
});

// T10: الاسترداد بعد التسليم حسب الطرف المسؤول (JE-14A..D)
test('T10 — Post-delivery refunds JE-14A..D by responsible party', () => {
  for (const variant of ['JE-14A', 'JE-14B', 'JE-14C', 'JE-14D']) {
    assert.equal(buildPostDeliveryRefundEntry({ variant, orderId: 113, customerId: 2, merchantId: 1, captainId: 9, refundFils: 4000, merchantShareFils: 2000 }).entryType, variant);
  }
});

// T11: دورة الاعتراض البنكي (JE-26A..C)
test('T11 — Bank chargeback lifecycle JE-26A/B/C', () => {
  assert.equal(buildChargebackEntry({ variant: 'JE-26A', disputeId: 1, disputedFils: 10000 }).entryType, 'JE-26A');
  assert.equal(buildChargebackEntry({ variant: 'JE-26B', disputeId: 1, disputedFils: 10000 }).entryType, 'JE-26B');
  assert.equal(buildChargebackEntry({ variant: 'JE-26C', disputeId: 1, disputedFils: 10000, bankFeeFils: 1500 }).entryType, 'JE-26C');
});

// T12: تسوية بوابة الدفع (JE-04) والفروقات (JE-18/19)
test('T12 — Gateway settlement JE-04 and reconciliation diffs JE-18/19', () => {
  assert.equal(buildGatewaySettlementEntry({ settlementId: 12, grossFils: 30000, gatewayFeeFils: 600 }).entryType, 'JE-04');
  assert.equal(buildGatewayDifferenceEntry({ entryType: 'JE-18', settlementId: 12, diffFils: 100 }).entryType, 'JE-18');
  assert.equal(buildGatewayDifferenceEntry({ entryType: 'JE-19', settlementId: 12, diffFils: 100 }).entryType, 'JE-19');
});

// T13: توريد عهدة الكابتن بنكياً (JE-05A) وبالمقاصة (JE-05B)
test('T13 — Captain COD deposit bank JE-05A and netting JE-05B', () => {
  assert.equal(buildCaptainCodDepositEntry({ variant: 'JE-05A', depositId: 13, captainId: 9, amountFils: 20000 }).entryType, 'JE-05A');
  assert.equal(buildCaptainCodDepositEntry({ variant: 'JE-05B', depositId: 14, captainId: 9, amountFils: 10000 }).entryType, 'JE-05B');
});

// T14: صرف مستحقات المطاعم (JE-06) والكباتن (JE-07)
test('T14 — Merchant payout JE-06 and Captain payout JE-07', () => {
  assert.equal(buildPartyPayoutEntry({ entryType: 'JE-06', payoutId: 14, partyId: 1, amountFils: 40000 }).entryType, 'JE-06');
  assert.equal(buildPartyPayoutEntry({ entryType: 'JE-07', payoutId: 15, partyId: 9, amountFils: 15000 }).entryType, 'JE-07');
});

// T15: حوافز الكباتن (JE-20) وغرامات الكباتن والمطاعم (JE-22/24)
test('T15 — Captain incentives JE-20 and penalties JE-22/24', () => {
  assert.equal(buildIncentiveOrPenaltyEntry({ entryType: 'JE-20', referenceId: 15, partyId: 9, amountFils: 2000 }).entryType, 'JE-20');
  assert.equal(buildIncentiveOrPenaltyEntry({ entryType: 'JE-22', referenceId: 16, partyId: 9, amountFils: 1000 }).entryType, 'JE-22');
  assert.equal(buildIncentiveOrPenaltyEntry({ entryType: 'JE-24', referenceId: 17, partyId: 1, amountFils: 1000 }).entryType, 'JE-24');
});

// T16: القيد العكسي JE-90 ومنع العكس المزدوج
test('T16 — Reversal entry JE-90 and double-reversal block', () => {
  const rev = buildReversalEntry({
    id: 900,
    entryType: 'JE-02',
    lines: [
      { accountCode: '1030', debitFils: 5000, creditFils: 0, partyType: 'CAPTAIN', partyId: 9 },
      { accountCode: '2010', debitFils: 0, creditFils: 5000, partyType: 'MERCHANT', partyId: 1 },
    ],
  }, 'خطأ ترحيل', 'rev-900');
  assert.equal(rev.entryType, 'JE-90');
  assert.throws(() => buildReversalEntry({ ...rev, id: 901 }, 'عكس مزدوج', 'rev-901'), /LEDGER_REJECTED_DOUBLE_REVERSAL/);
});

// T17: منع التعديل والحذف المباشر (Append-Only)
test('T17 — Append-Only blocks direct UPDATE and DELETE', () => {
  assert.throws(() => forbidLedgerMutation('UPDATE'), /LEDGER_REJECTED_APPEND_ONLY/);
  assert.throws(() => forbidLedgerMutation('DELETE'), /LEDGER_REJECTED_APPEND_ONLY/);
});

// T18: رسائل التحقق المعتمدة لواجهة الزبون
test('T18 — Customer validation messages for promo code and amount mismatch', () => {
  assert.throws(() => buildOrderSnapshot({ orderId: 118, subtotalFils: 5000, promoCode: 'X', isPromoValid: false }), new RegExp(CUSTOMER_VALIDATION_ERRORS.INVALID_PROMO_CODE));
  assert.throws(() => buildOrderSnapshot({ orderId: 118, subtotalFils: 5000, clientTotalFils: 4000 }), new RegExp(CUSTOMER_VALIDATION_ERRORS.AMOUNT_MISMATCH));
});
