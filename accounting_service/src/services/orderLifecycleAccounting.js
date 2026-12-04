// ============================================================================
// ZAAD ACCOUNTING SERVICE — ORDER LIFECYCLE ACCOUNTING (PHASE 4)
// نظام زاد المحاسبي — ربط دورة الطلب الطبيعية (JE-01, JE-02, JE-03) ولقطة الطلب
// ============================================================================

'use strict'; // تفعيل الوضع الصارم لمنع الأخطاء الصامتة

const { getAccountingPolicies } = require('../config/accountingPolicies'); // استيراد السياسات المعتمدة
const { validateJournalEntry } = require('./ledgerEngine'); // استيراد محرك القيود وقواعد الرفض السبع

// رسائل التحقق المعتمدة لواجهة الزبون
const CUSTOMER_VALIDATION_ERRORS = Object.freeze({
  INVALID_PROMO_CODE: 'كود الخصم غير صالح أو منتهي الصلاحية', // رسالة رفض كود الخصم
  AMOUNT_MISMATCH: 'خطأ في حساب المبلغ: الإجمالي لا يطابق تفاصيل الفاتورة', // رسالة رفض عدم تطابق المبلغ
  NEGATIVE_AMOUNT: 'خطأ في حساب المبلغ: لا يمكن أن تكون القيم المالية سالبة', // رسالة رفض القيم السالبة
  MISSING_ORDER_ID: 'معرّف الطلب مطلوب لتثبيت اللقطة المالية', // رسالة رفض غياب رقم الطلب
});

/**
 * تقريب المبالغ المالية إلى أقرب فلس وفق قاعدة HALF_UP
 */
function roundHalfUpFils(value) {
  return Math.floor(value + 0.5); // تقريب مالي قياسي لأقرب عدد صحيح (فلس)
}

/**
 * إنشاء وتثبيت لقطة الطلب المالية (OrderSnapshot) مع التحقق من واجهة الزبون
 * @param {Object} input - بيانات الطلب القادمة من واجهة الزبون / الباك إند
 */
function buildOrderSnapshot(input) {
  if (!input || !input.orderId) {
    throw new Error(CUSTOMER_VALIDATION_ERRORS.MISSING_ORDER_ID); // رفض غياب رقم الطلب
  }

  const policies = getAccountingPolicies();
  const subtotalFils = Number(input.subtotalFils || 0); // قيمة الأصناف بالفلس
  const merchantDiscountFils = Number(input.merchantDiscountFils || 0); // خصم المطعم بالفلس
  const platformDiscountFils = Number(input.platformDiscountFils || 0); // خصم المنصة (الكوبون) بالفلس
  const deliveryFeeFils = Number(input.deliveryFeeFils || 0); // رسوم التوصيل بالفلس
  const serviceFeeFils = Number(input.serviceFeeFils || 0); // رسوم الخدمة بالفلس
  const taxFils = Number(input.taxFils || 0); // ضريبة المبيعات بالفلس
  const captainFeeFils = Number(input.captainFeeFils || 0); // أجر الكابتن بالفلس
  const commissionRate = Number(input.commissionRate ?? policies.defaultCommissionRate ?? 0.15); // نسبة عمولة المنصة

  // التحقق من عدم وجود قيم سالبة
  if (
    subtotalFils < 0 ||
    merchantDiscountFils < 0 ||
    platformDiscountFils < 0 ||
    deliveryFeeFils < 0 ||
    serviceFeeFils < 0 ||
    taxFils < 0 ||
    captainFeeFils < 0
  ) {
    throw new Error(CUSTOMER_VALIDATION_ERRORS.NEGATIVE_AMOUNT); // رفض المبالغ السالبة
  }

  // التحقق من كود الخصم إذا تم تمرير promoCode غير صالح
  if (input.promoCode && input.isPromoValid === false) {
    throw new Error(CUSTOMER_VALIDATION_ERRORS.INVALID_PROMO_CODE); // رسالة واجهة الزبون لكود الخصم غير الصالح
  }

  // حساب الإجمالي المتوقع للتحقق من مطابقته لما أرسله العميل
  const expectedTotalFils =
    subtotalFils -
    merchantDiscountFils -
    platformDiscountFils +
    deliveryFeeFils +
    serviceFeeFils +
    taxFils;

  if (input.clientTotalFils !== undefined && Number(input.clientTotalFils) !== expectedTotalFils) {
    throw new Error(CUSTOMER_VALIDATION_ERRORS.AMOUNT_MISMATCH); // رفض تلاعب أو خطأ حساب المبلغ
  }

  // حساب عمولة المنصة وصافي المطعم على أساس سعر المطعم المتفق عليه (وليس فرق سعر التطبيق)
  const customerSubtotalNetMerchantDiscountFils = Math.max(0, subtotalFils - merchantDiscountFils);
  const merchantSubtotalFils = input.merchantSubtotalFils !== undefined && input.merchantSubtotalFils !== null
    ? Math.max(0, Number(input.merchantSubtotalFils))
    : null;
  const commissionBaseFils = merchantSubtotalFils !== null
    ? merchantSubtotalFils
    : (policies.commissionBasis === 'AFTER_MERCHANT_DISCOUNT' ? customerSubtotalNetMerchantDiscountFils : subtotalFils);

  const commissionFils = roundHalfUpFils(commissionBaseFils * commissionRate); // قيمة العمولة بالفلس
  const merchantNetFils = Math.max(0, commissionBaseFils - commissionFils); // صافي مستحقات المطعم بدون الضريبة وبدون فرق السعر
  const priceSpreadFils = merchantSubtotalFils !== null
    ? customerSubtotalNetMerchantDiscountFils - merchantSubtotalFils
    : 0;

  return Object.freeze({
    orderId: input.orderId,
    merchantId: input.merchantId,
    captainId: input.captainId ?? null,
    customerId: input.customerId,
    currency: policies.currency,
    subtotalFils,
    merchantSubtotalFils: commissionBaseFils,
    merchantDiscountFils,
    platformDiscountFils,
    priceSpreadFils,
    deliveryFeeFils,
    serviceFeeFils,
    taxFils,
    totalFils: expectedTotalFils,
    commissionRate,
    commissionFils,
    merchantNetFils,
    captainFeeFils,
    paymentMethod: input.paymentMethod || 'CASH',
    platformModel: policies.platformModel,
  });
}

/**
 * JE-01: قيد استلام الدفع الإلكتروني عند نجاح Webhook بوابة الدفع
 * من حـ/ ذمم بوابة الدفع (1110) إلى حـ/ دفعات مقدمة من العملاء (2030)
 */
function buildJe01OnlinePayment(snapshot, idempotencyKey) {
  const entry = {
    entryType: 'JE-01', // قيد التحصيل الإلكتروني المسبق
    idempotencyKey: idempotencyKey || `order-${snapshot.orderId}-je01`, // مفتاح منع التكرار
    description: `JE-01 استلام دفع إلكتروني للطلب #${snapshot.orderId}`, // وصف القيد
    lines: [
      {
        accountCode: '1110', // ذمم بوابة الدفع الإلكتروني (مدين)
        debitFils: snapshot.totalFils, // كامل المبلغ المحصل
        creditFils: 0, // صفر دائن
      },
      {
        accountCode: '2030', // دفعات مقدمة من العملاء (دائن حتى التسليم)
        debitFils: 0, // صفر مدين
        creditFils: snapshot.totalFils, // التزام مؤقت لحين تسليم الطلب
        partyType: 'CUSTOMER', // نوع الطرف: زبون
        partyId: snapshot.customerId, // رقم الزبون
      },
    ],
  };

  validateJournalEntry(entry); // التحقق عبر محرك القيود
  return entry; // إرجاع القيد الجاهز للترحيل
}

function appendOrderDistributionLines(lines, snapshot) {
  const spreadFils = Number(snapshot.priceSpreadFils || 0);
  const totalPlatformPromoAndSubsidyFils = snapshot.platformDiscountFils + (spreadFils < 0 ? Math.abs(spreadFils) : 0);
  const totalPlatformCommissionAndSpreadFils = snapshot.commissionFils + (spreadFils > 0 ? spreadFils : 0);

  if (totalPlatformPromoAndSubsidyFils > 0) {
    lines.push({ accountCode: '5040', debitFils: totalPlatformPromoAndSubsidyFils, creditFils: 0 });
  }
  if (snapshot.merchantNetFils > 0) {
    lines.push({
      accountCode: '2010',
      debitFils: 0,
      creditFils: snapshot.merchantNetFils,
      partyType: 'MERCHANT',
      partyId: snapshot.merchantId,
    });
  }
  if (snapshot.taxFils > 0) {
    lines.push({
      accountCode: '2015',
      debitFils: 0,
      creditFils: snapshot.taxFils,
      partyType: 'MERCHANT',
      partyId: snapshot.merchantId,
    });
  }
  if (totalPlatformCommissionAndSpreadFils > 0) {
    lines.push({ accountCode: '4010', debitFils: 0, creditFils: totalPlatformCommissionAndSpreadFils });
  }
  if (snapshot.deliveryFeeFils > 0) {
    lines.push({ accountCode: '4020', debitFils: 0, creditFils: snapshot.deliveryFeeFils });
  }
  if (snapshot.serviceFeeFils > 0) {
    lines.push({ accountCode: '4030', debitFils: 0, creditFils: snapshot.serviceFeeFils });
  }
  if (snapshot.captainFeeFils > 0) {
    lines.push({ accountCode: '5020', debitFils: snapshot.captainFeeFils, creditFils: 0 });
    lines.push({
      accountCode: '2020',
      debitFils: 0,
      creditFils: snapshot.captainFeeFils,
      partyType: 'CAPTAIN',
      partyId: snapshot.captainId,
    });
  }
}

/**
 * JE-02: قيد إتمام وتسليم الطلب المدفوع إلكترونياً (عند ORDER_DELIVERED فقط)
 * يقفل الدفعة المقدمة (2030) ويوزع الاستحقاقات بين المطعم والضريبة والعمولة والتوصيل
 */
function buildJe02OnlineOrderDelivered(snapshot, orderState, idempotencyKey) {
  const lines = [
    {
      accountCode: '2030',
      debitFils: snapshot.totalFils,
      creditFils: 0,
      partyType: 'CUSTOMER',
      partyId: snapshot.customerId,
    },
  ];
  appendOrderDistributionLines(lines, snapshot);

  const entry = {
    entryType: 'JE-02',
    orderState,
    idempotencyKey: idempotencyKey || `order-${snapshot.orderId}-je02`,
    description: `JE-02 إتمام وتسليم الطلب الإلكتروني #${snapshot.orderId}`,
    lines,
  };

  validateJournalEntry(entry);
  return entry;
}

/**
 * JE-03: قيد إتمام وتسليم الطلب النقدي عند الاستلام COD (عند ORDER_DELIVERED فقط)
 * يُثبت عهدة الكابتن النقدية (1030) ويوزع الاستحقاقات على الأطراف
 */
function buildJe03CodOrderDelivered(snapshot, orderState, idempotencyKey) {
  const lines = [
    {
      accountCode: '1030',
      debitFils: snapshot.totalFils,
      creditFils: 0,
      partyType: 'CAPTAIN',
      partyId: snapshot.captainId,
    },
  ];
  appendOrderDistributionLines(lines, snapshot);

  const entry = {
    entryType: 'JE-03',
    orderState,
    idempotencyKey: idempotencyKey || `order-${snapshot.orderId}-je03`,
    description: `JE-03 إتمام وتسليم الطلب النقدي (COD) #${snapshot.orderId}`,
    lines,
  };

  validateJournalEntry(entry);
  return entry;
}

module.exports = {
  CUSTOMER_VALIDATION_ERRORS, // رسائل التحقق المعتمدة لواجهة الزبون
  buildOrderSnapshot, // بناء وتثبيت لقطة الطلب
  buildJe01OnlinePayment, // بناء قيد JE-01
  buildJe02OnlineOrderDelivered, // بناء قيد JE-02
  buildJe03CodOrderDelivered, // بناء قيد JE-03
};
