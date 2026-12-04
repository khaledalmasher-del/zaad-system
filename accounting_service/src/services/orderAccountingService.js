// ============================================================================
// ZAAD ACCOUNTING SERVICE — V2 WEBHOOK ORCHESTRATION SERVICE
// نظام زاد المحاسبي — تشغيل الويب هوك الفعلي على محرك v2 (JOD / Fils / Snapshots)
// ============================================================================

'use strict';

const {
  buildOrderSnapshot,
  buildJe01OnlinePayment,
  buildJe02OnlineOrderDelivered,
  buildJe03CodOrderDelivered,
} = require('./orderLifecycleAccounting');
const {
  buildPreDeliveryRefundEntry,
  buildCancellationFeeOrLossEntry,
  buildPostDeliveryRefundEntry,
} = require('./exceptionAccounting');
const {
  checkCaptainCodCeiling,
  buildGatewaySettlementEntry,
  buildCaptainCodDepositEntry,
  buildPartyPayoutEntry,
  buildIncentiveOrPenaltyEntry,
} = require('./settlementAccounting');
const { withAccountingTransaction, postJournalEntryAtomic } = require('./ledgerPersistence');

function toFils(amount) {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) {
    throw new Error('VALIDATION_ERROR: قيمة مالية غير صالحة');
  }
  return Math.round(num * 1000);
}

function resolveFils(filsValue, jodValue) {
  if (filsValue !== undefined && filsValue !== null) {
    const num = Number(filsValue);
    if (!Number.isFinite(num) || !Number.isInteger(num)) {
      throw new Error('VALIDATION_ERROR: قيمة الفلس يجب أن تكون عدداً صحيحاً');
    }
    return num;
  }
  return toFils(jodValue);
}

function normalizeSnapshotInput(payload = {}) {
  const orderId = Number(payload.orderId);
  const merchantId = Number(payload.merchantId);
  if (!Number.isSafeInteger(orderId) || orderId <= 0) {
    throw new Error('VALIDATION_ERROR: orderId مطلوب ويجب أن يكون رقماً موجباً');
  }
  if (!Number.isSafeInteger(merchantId) || merchantId <= 0) {
    throw new Error('VALIDATION_ERROR: merchantId مطلوب ويجب أن يكون رقماً موجباً');
  }

  const rawMethod = String(payload.paymentMethod || 'CASH').trim().toUpperCase();
  const paymentMethod = rawMethod === 'ONLINE' || rawMethod === 'CARD' ? 'CARD' : 'CASH';

  return {
    orderId,
    merchantId,
    captainId: payload.captainId ? Number(payload.captainId) : null,
    customerId: payload.customerId ? Number(payload.customerId) : null,
    subtotalFils: resolveFils(payload.subtotalFils, payload.itemsSubtotal),
    merchantSubtotalFils:
      payload.merchantSubtotalFils !== undefined || payload.merchantSubtotal !== undefined
        ? resolveFils(payload.merchantSubtotalFils, payload.merchantSubtotal)
        : null,
    merchantDiscountFils: resolveFils(payload.merchantDiscountFils, payload.merchantDiscount ?? 0),
    platformDiscountFils: resolveFils(payload.platformDiscountFils, payload.discountAmount ?? 0),
    deliveryFeeFils: resolveFils(payload.deliveryFeeFils, payload.deliveryFee ?? 0),
    serviceFeeFils: resolveFils(payload.serviceFeeFils, payload.serviceFee ?? 0),
    taxFils: resolveFils(payload.taxFils, payload.taxAmount ?? 0),
    captainFeeFils: resolveFils(payload.captainFeeFils, payload.captainShare ?? 0),
    commissionRate: payload.commissionRate ?? payload.merchantCommissionRate,
    paymentMethod,
  };
}

/**
 * JE-01: استلام دفع إلكتروني لطلب
 */
async function recordOnlinePayment(payload = {}) {
  const snapshot = buildOrderSnapshot(normalizeSnapshotInput(payload));
  const idempotencyKey = payload.idempotencyKey || `ORDER_PAID:${snapshot.orderId}`;
  const entry = buildJe01OnlinePayment(snapshot, idempotencyKey);

  return withAccountingTransaction((client) =>
    postJournalEntryAtomic(client, entry, {
      actorType: 'SERVICE',
      actorId: 'zaad-backend',
      entryDateIso: payload.entryDate || null,
      referenceType: 'ORDER_PAID',
      referenceId: String(snapshot.orderId),
      snapshot,
      manageTransaction: false,
    }),
  );
}

/**
 * JE-02 / JE-03: تسجيل قيد إتمام وتسليم الطلب (ORDER_COMPLETED / ORDER_DELIVERED)
 */
async function recordCompletedOrder(order = {}) {
  const snapshotInput = normalizeSnapshotInput(order);
  const snapshot = buildOrderSnapshot(snapshotInput);
  const isOnline = snapshot.paymentMethod === 'CARD';
  const idempotencyKey = order.idempotencyKey || `ORDER_COMPLETED:${snapshot.orderId}`;
  const orderState = String(order.orderState || 'DELIVERED').trim().toUpperCase();

  if (!isOnline && !snapshot.captainId) {
    throw new Error('VALIDATION_ERROR: captainId مطلوب لتسجيل عهدة النقد (COD)');
  }

  const entry = isOnline
    ? buildJe02OnlineOrderDelivered(snapshot, orderState, idempotencyKey)
    : buildJe03CodOrderDelivered(snapshot, orderState, idempotencyKey);

  return withAccountingTransaction((client) =>
    postJournalEntryAtomic(client, entry, {
      actorType: 'SERVICE',
      actorId: 'zaad-backend',
      entryDateIso: order.entryDate || null,
      referenceType: 'ORDER_COMPLETED',
      referenceId: String(snapshot.orderId),
      snapshot,
      manageTransaction: false,
    }),
  );
}

/**
 * معالجة الإلغاءات والاستردادات (JE-10..JE-15)
 */
async function recordOrderException(payload = {}) {
  const entryType = String(payload.entryType || '').trim().toUpperCase();
  const orderId = Number(payload.orderId);
  if (!Number.isSafeInteger(orderId) || orderId <= 0) {
    throw new Error('VALIDATION_ERROR: orderId مطلوب');
  }
  const amountFils = resolveFils(payload.amountFils ?? payload.refundFils, payload.amount ?? 0);
  const idempotencyKey = payload.idempotencyKey || `ORDER_EXCEPTION:${orderId}:${entryType}`;

  let entry;
  if (entryType === 'JE-10' || entryType === 'JE-11' || entryType === 'JE-15') {
    entry = buildPreDeliveryRefundEntry({
      entryType,
      orderId,
      customerId: payload.customerId ? Number(payload.customerId) : null,
      amountFils,
      idempotencyKey,
    });
  } else if (entryType === 'JE-12' || entryType === 'JE-13') {
    entry = buildCancellationFeeOrLossEntry({
      entryType,
      orderId,
      customerId: payload.customerId ? Number(payload.customerId) : null,
      partyType: payload.partyType,
      partyId: payload.partyId ? Number(payload.partyId) : null,
      totalFils: amountFils,
      cancellationFeeFils: resolveFils(payload.cancellationFeeFils, payload.cancellationFee ?? 0),
      idempotencyKey,
    });
  } else if (entryType.startsWith('JE-14')) {
    entry = buildPostDeliveryRefundEntry({
      variant: entryType,
      orderId,
      customerId: payload.customerId ? Number(payload.customerId) : null,
      merchantId: payload.merchantId ? Number(payload.merchantId) : null,
      captainId: payload.captainId ? Number(payload.captainId) : null,
      refundFils: amountFils,
      merchantShareFils: resolveFils(payload.merchantShareFils, payload.merchantShare ?? 0),
      idempotencyKey,
    });
  } else {
    throw new Error(`VALIDATION_ERROR: نوع قيد الاستثناء (${entryType}) غير مدعوم`);
  }

  return withAccountingTransaction((client) =>
    postJournalEntryAtomic(client, entry, {
      actorType: 'SERVICE',
      actorId: 'zaad-backend',
      entryDateIso: payload.entryDate || null,
      referenceType: entryType,
      referenceId: String(orderId),
      manageTransaction: false,
    }),
  );
}

/**
 * تسوية المدفوعات وتوريد العهدة والحوافز والغرامات (JE-04, JE-05A/B, JE-06, JE-07, JE-20..25)
 */
async function recordSettlementEntry(settlement = {}) {
  const {
    settlementId,
    settlementType,
    partyId,
    entityId,
    amount,
    amountFils: rawAmountFils,
    gatewayFee = 0,
    gatewayFeeFils: rawGatewayFeeFils,
    entryDate,
    idempotencyKey,
  } = settlement || {};

  if (!settlementId) {
    throw new Error('settlementId مطلوب لتسجيل قيد التسوية');
  }

  const normalizedType = String(settlementType || '').trim().toUpperCase();
  const amountFils = resolveFils(rawAmountFils, amount);
  if (amountFils <= 0) {
    throw new Error('مبلغ التسوية يجب أن يكون أكبر من صفر');
  }

  const resolvedPartyId = partyId ?? entityId;
  const refPartyId = resolvedPartyId !== undefined && resolvedPartyId !== null ? Number(resolvedPartyId) : null;
  const key = idempotencyKey || `SETTLEMENT:${settlementId}:${normalizedType}`;
  let entry;

  if (normalizedType === 'MERCHANT_PAYOUT' || normalizedType === 'JE-06') {
    entry = buildPartyPayoutEntry({
      entryType: 'JE-06',
      payoutId: settlementId,
      partyId: refPartyId,
      amountFils,
      idempotencyKey: key,
    });
  } else if (normalizedType === 'CAPTAIN_PAYOUT' || normalizedType === 'JE-07') {
    entry = buildPartyPayoutEntry({
      entryType: 'JE-07',
      payoutId: settlementId,
      partyId: refPartyId,
      amountFils,
      idempotencyKey: key,
    });
  } else if (normalizedType === 'CAPTAIN_COD_DEPOSIT' || normalizedType === 'JE-05A') {
    entry = buildCaptainCodDepositEntry({
      variant: 'JE-05A',
      depositId: settlementId,
      captainId: refPartyId,
      amountFils,
      idempotencyKey: key,
    });
  } else if (normalizedType === 'CAPTAIN_COD_NETTING' || normalizedType === 'JE-05B') {
    entry = buildCaptainCodDepositEntry({
      variant: 'JE-05B',
      depositId: settlementId,
      captainId: refPartyId,
      amountFils,
      idempotencyKey: key,
    });
  } else if (normalizedType === 'GATEWAY_SETTLEMENT' || normalizedType === 'JE-04') {
    entry = buildGatewaySettlementEntry({
      settlementId,
      grossFils: amountFils,
      gatewayFeeFils: resolveFils(rawGatewayFeeFils, gatewayFee),
      idempotencyKey: key,
    });
  } else if (/^JE-2[0-5]$/.test(normalizedType)) {
    entry = buildIncentiveOrPenaltyEntry({
      entryType: normalizedType,
      referenceId: settlementId,
      partyId: refPartyId,
      amountFils,
      idempotencyKey: key,
    });
  } else {
    throw new Error(`نوع التسوية غير مدعوم: ${settlementType}`);
  }

  return withAccountingTransaction((client) =>
    postJournalEntryAtomic(client, entry, {
      actorType: 'SERVICE',
      actorId: 'zaad-backend',
      entryDateIso: entryDate || null,
      referenceType: normalizedType,
      referenceId: String(settlementId),
      manageTransaction: false,
    }),
  );
}

module.exports = {
  recordOnlinePayment,
  recordCompletedOrder,
  recordOrderException,
  recordSettlementEntry,
  checkCaptainCodCeiling,
};
