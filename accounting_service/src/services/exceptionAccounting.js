// ============================================================================
// ZAAD ACCOUNTING SERVICE — EXCEPTIONS, REFUNDS & CHARGEBACKS (PHASE 5)
// نظام زاد المحاسبي — قيود الاسترداد والإلغاء والاستثناءات والاعتراضات البنكية
// ============================================================================

'use strict'; // تفعيل الوضع الصارم لمنع الأخطاء الصامتة

const { validateJournalEntry } = require('./ledgerEngine'); // استيراد محرك القيود وقواعد الرفض السبع

/**
 * JE-10 / JE-11 / JE-15: استرداد مبلغ للزبون قبل التسليم (كلي أو جزئي)
 * targetAccount: '2040' للمحفظة (JE-10)، أو '1110'/'1020' للبطاقة/البنك (JE-11)
 */
function buildPreDeliveryRefundEntry({
  entryType = 'JE-10', // JE-10 (محفظة) | JE-11 (بطاقة) | JE-15 (جزئي)
  orderId, // رقم الطلب
  customerId, // رقم الزبون
  refundFils, // المبلغ المسترد بالفلس
  targetAccount = '2040', // 2040 لمحفظة الزبون أو 1110/1020 للبنك
  idempotencyKey, // مفتاح منع التكرار
}) {
  const creditLine = {
    accountCode: targetAccount, // الحساب المستلم للاسترداد
    debitFils: 0, // صفر مدين
    creditFils: refundFils, // قيمة الاسترداد
  };
  if (targetAccount === '2040') {
    creditLine.partyType = 'CUSTOMER'; // تحديد الطرف لمحفظة الزبون
    creditLine.partyId = customerId; // رقم الزبون
  }

  const entry = {
    entryType, // نوع القيد (JE-10 | JE-11 | JE-15)
    idempotencyKey: idempotencyKey || `order-${orderId}-${entryType.toLowerCase()}`, // مفتاح منع التكرار
    description: `${entryType} استرداد قبل التسليم للطلب #${orderId}`, // وصف القيد
    lines: [
      {
        accountCode: '2030', // إقفال الدفعة المقدمة للزبون (مدين)
        debitFils: refundFils, // قيمة الاسترداد
        creditFils: 0, // صفر دائن
        partyType: 'CUSTOMER', // الطرف: زبون
        partyId: customerId, // رقم الزبون
      },
      creditLine, // الطرف الدائن (محفظة أو بوابة دفع/بنك)
    ],
  };

  validateJournalEntry(entry); // التحقق عبر محرك القيود
  return entry; // إرجاع القيد
}

/**
 * JE-16: سحب رصيد من محفظة الزبون إلى حسابه البنكي
 * JE-17: مصروف رسوم بوابة الدفع غير المستردة عند الاسترداد
 */
function buildWalletPayoutOrGatewayLossEntry({
  entryType, // JE-16 أو JE-17
  referenceId, // رقم العملية أو الطلب
  customerId, // رقم الزبون (مطلوب في JE-16)
  amountFils, // المبلغ بالفلس
  idempotencyKey, // مفتاح منع التكرار
}) {
  const lines =
    entryType === 'JE-16'
      ? [
          { accountCode: '2040', debitFils: amountFils, creditFils: 0, partyType: 'CUSTOMER', partyId: customerId }, // خصم من محفظة الزبون
          { accountCode: '1020', debitFils: 0, creditFils: amountFils }, // صرف من البنك
        ]
      : [
          { accountCode: '5010', debitFils: amountFils, creditFils: 0 }, // إثبات رسوم البوابة كمصروف
          { accountCode: '1110', debitFils: 0, creditFils: amountFils }, // تخفيض ذمم بوابة الدفع
        ];

  const entry = {
    entryType, // JE-16 أو JE-17
    idempotencyKey: idempotencyKey || `${entryType.toLowerCase()}-${referenceId}`, // مفتاح منع التكرار
    description: `${entryType} عملية استثنائية #${referenceId}`, // وصف القيد
    lines, // سطور القيد
  };

  validateJournalEntry(entry); // التحقق عبر محرك القيود
  return entry; // إرجاع القيد
}

/**
 * JE-12: إلغاء متأخر برسوم إلغاء (يُخصم رسم الإلغاء ويُرد الباقي لمحفظة الزبون)
 * JE-13: خسارة إلغاء تتحملها المنصة لصالح المطعم أو الكابتن
 */
function buildCancellationFeeOrLossEntry({
  entryType, // JE-12 أو JE-13
  orderId, // رقم الطلب
  customerId, // رقم الزبون (في JE-12)
  partyType, // MERCHANT أو CAPTAIN (في JE-13)
  partyId, // معرّف المطعم أو الكابتن (في JE-13)
  totalFils, // إجمالي المبلغ
  cancellationFeeFils = 0, // رسم الإلغاء (في JE-12)
  idempotencyKey, // مفتاح منع التكرار
}) {
  let lines;
  if (entryType === 'JE-12') {
    const refundRemainderFils = totalFils - cancellationFeeFils; // المتبقي للزبون بعد خصم الغرامة
    lines = [
      { accountCode: '2030', debitFils: totalFils, creditFils: 0, partyType: 'CUSTOMER', partyId: customerId }, // إقفال العربون/الدفعة
    ];
    if (cancellationFeeFils > 0) {
      lines.push({ accountCode: '4030', debitFils: 0, creditFils: cancellationFeeFils }); // إيراد غرامة الإلغاء
    }
    if (refundRemainderFils > 0) {
      lines.push({ accountCode: '2040', debitFils: 0, creditFils: refundRemainderFils, partyType: 'CUSTOMER', partyId: customerId }); // رد الباقي للمحفظة
    }
  } else {
    const payableAccount = partyType === 'CAPTAIN' ? '2020' : '2010'; // تحديد حساب المستحق (كابتن أو مطعم)
    lines = [
      { accountCode: '5050', debitFils: totalFils, creditFils: 0 }, // خسارة تعويض تتحملها المنصة
      { accountCode: payableAccount, debitFils: 0, creditFils: totalFils, partyType, partyId }, // إثبات التعويض للمطعم أو الكابتن
    ];
  }

  const entry = {
    entryType, // JE-12 أو JE-13
    idempotencyKey: idempotencyKey || `order-${orderId}-${entryType.toLowerCase()}`, // مفتاح منع التكرار
    description: `${entryType} معالجة إلغاء الطلب #${orderId}`, // وصف القيد
    lines, // سطور القيد
  };

  validateJournalEntry(entry); // التحقق عبر محرك القيود
  return entry; // إرجاع القيد
}

/**
 * JE-14A..D: استرداد/تعويض بعد التسليم حسب الطرف المسؤول
 * JE-14A: المنصة مسؤولة (5050)
 * JE-14B: المطعم مسؤول (2010)
 * JE-14C: الكابتن مسؤول (1120)
 * JE-14D: مسؤولية مشتركة بين المطعم والمنصة (2010 + 5050)
 */
function buildPostDeliveryRefundEntry({
  variant, // 'JE-14A' | 'JE-14B' | 'JE-14C' | 'JE-14D'
  orderId, // رقم الطلب
  customerId, // رقم الزبون المستفيد
  merchantId, // رقم المطعم (مطلوب في B و D)
  captainId, // رقم الكابتن (مطلوب في C)
  refundFils, // إجمالي التعويض للزبون
  merchantShareFils = 0, // حصة المطعم في حالة D
  idempotencyKey, // مفتاح منع التكرار
}) {
  const lines = [];
  if (variant === 'JE-14A') {
    lines.push({ accountCode: '5050', debitFils: refundFils, creditFils: 0 }); // المنصة تتحمل التعويض
  } else if (variant === 'JE-14B') {
    lines.push({ accountCode: '2010', debitFils: refundFils, creditFils: 0, partyType: 'MERCHANT', partyId: merchantId }); // خصم من مستحقات المطعم
  } else if (variant === 'JE-14C') {
    lines.push({ accountCode: '1120', debitFils: refundFils, creditFils: 0, partyType: 'CAPTAIN', partyId: captainId }); // تحميل الذمة على الكابتن
  } else if (variant === 'JE-14D') {
    if (merchantShareFils > refundFils) {
      throw new Error('LEDGER_REJECTED_AMOUNT: حصة المطعم لا يمكن أن تتجاوز إجمالي الاسترداد');
    }
    const platformShareFils = refundFils - merchantShareFils; // حصة المنصة المتبقية
    if (merchantShareFils > 0) {
      lines.push({ accountCode: '2010', debitFils: merchantShareFils, creditFils: 0, partyType: 'MERCHANT', partyId: merchantId }); // حصة المطعم
    }
    if (platformShareFils > 0) {
      lines.push({ accountCode: '5050', debitFils: platformShareFils, creditFils: 0 }); // حصة المنصة
    }
  } else {
    throw new Error(`LEDGER_REJECTED_VARIANT: نوع الاسترداد (${variant}) غير مدعوم`); // رفض النوع غير المعروف
  }

  lines.push({
    accountCode: '2040', // إيداع التعويض في محفظة الزبون (دائن)
    debitFils: 0, // صفر مدين
    creditFils: refundFils, // قيمة التعويض
    partyType: 'CUSTOMER', // الطرف: زبون
    partyId: customerId, // رقم الزبون
  });

  const entry = {
    entryType: variant, // JE-14A..D
    idempotencyKey: idempotencyKey || `order-${orderId}-${variant.toLowerCase()}`, // مفتاح منع التكرار
    description: `${variant} تعويض ما بعد التسليم للطلب #${orderId}`, // وصف القيد
    lines, // سطور القيد
  };

  validateJournalEntry(entry); // التحقق عبر محرك القيود
  return entry; // إرجاع القيد
}

/**
 * JE-26A..C: الاعتراضات البنكية (Chargebacks)
 * JE-26A: فتح اعتراض بنكي (تعليق المبلغ في 1210 من 1110)
 * JE-26B: كسب الاعتراض البنكي (إعادة المبلغ من 1210 إلى 1110)
 * JE-26C: خسارة الاعتراض البنكي + رسوم الاعتراض (5050 مقابل 1210 و 1020)
 */
function buildChargebackEntry({
  variant, // 'JE-26A' | 'JE-26B' | 'JE-26C'
  disputeId, // معرّف الاعتراض البنكي
  disputedFils, // قيمة العملية المعترض عليها
  bankFeeFils = 0, // رسوم البنك عند الخسارة (في JE-26C)
  idempotencyKey, // مفتاح منع التكرار
}) {
  let lines;
  if (variant === 'JE-26A') {
    lines = [
      { accountCode: '1210', debitFils: disputedFils, creditFils: 0 }, // ذمة معلقة للاعتراض
      { accountCode: '1110', debitFils: 0, creditFils: disputedFils }, // خصم مؤقت من بوابة الدفع
    ];
  } else if (variant === 'JE-26B') {
    lines = [
      { accountCode: '1110', debitFils: disputedFils, creditFils: 0 }, // استعادة المبلغ لبوابة الدفع
      { accountCode: '1210', debitFils: 0, creditFils: disputedFils }, // إقفال الذمة المعلقة
    ];
  } else if (variant === 'JE-26C') {
    lines = [
      { accountCode: '5050', debitFils: disputedFils + bankFeeFils, creditFils: 0 }, // إثبات خسارة الاعتراض والرسوم
      { accountCode: '1210', debitFils: 0, creditFils: disputedFils }, // إقفال الذمة المعلقة
    ];
    if (bankFeeFils > 0) {
      lines.push({ accountCode: '1020', debitFils: 0, creditFils: bankFeeFils }); // خصم رسوم الاعتراض من البنك
    }
  } else {
    throw new Error(`LEDGER_REJECTED_VARIANT: نوع الاعتراض (${variant}) غير مدعوم`); // رفض النوع غير المعروف
  }

  const entry = {
    entryType: variant, // JE-26A..C
    idempotencyKey: idempotencyKey || `dispute-${disputeId}-${variant.toLowerCase()}`, // مفتاح منع التكرار
    description: `${variant} معالجة اعتراض بنكي #${disputeId}`, // وصف القيد
    lines, // سطور القيد
  };

  validateJournalEntry(entry); // التحقق عبر محرك القيود
  return entry; // إرجاع القيد
}

module.exports = {
  buildPreDeliveryRefundEntry, // JE-10, JE-11, JE-15
  buildWalletPayoutOrGatewayLossEntry, // JE-16, JE-17
  buildCancellationFeeOrLossEntry, // JE-12, JE-13
  buildPostDeliveryRefundEntry, // JE-14A..D
  buildChargebackEntry, // JE-26A..C
};
