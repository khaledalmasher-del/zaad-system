// ============================================================================
// ZAAD ACCOUNTING SERVICE — SETTLEMENTS, COD CUSTODY & INCENTIVES (PHASE 6)
// نظام زاد المحاسبي — قيود التسويات البنكية، عهدة الكباتن، الصرف، والحوافز والغرامات
// ============================================================================

'use strict'; // تفعيل الوضع الصارم لمنع الأخطاء الصامتة

const { getAccountingPolicies } = require('../config/accountingPolicies'); // استيراد السياسات المعتمدة (سقف العهدة)
const { validateJournalEntry } = require('./ledgerEngine'); // استيراد محرك القيود وقواعد الرفض السبع

/**
 * التحقق من سقف عهدة الكابتن النقدية (50.000 دينار = 50,000 فلس)
 * إذا تجاوز الكابتن السقف، يُمنع من استقبال طلبات COD جديدة حتى يورّد العهدة
 */
function checkCaptainCodCeiling(currentCustodyFils) {
  const ceiling = getAccountingPolicies().captainCodCeilingFils; // السقف المعتمد ديناميكياً
  return {
    currentCustodyFils, // الرصيد الحالي للعهدة
    ceilingFils: ceiling, // السقف الأعلى المسموح
    exceeded: currentCustodyFils >= ceiling, // هل تجاوز الكابتن السقف؟
  };
}

/**
 * JE-04: تسوية بوابة الدفع الإلكتروني وتحويل المبلغ الصافي إلى البنك مع إثبات رسوم البوابة
 */
function buildGatewaySettlementEntry({
  settlementId, // معرّف التسوية البنكية
  grossFils, // إجمالي المبلغ المسوّى من البوابة
  gatewayFeeFils = 0, // عمولة بوابة الدفع المقتطعة
  idempotencyKey, // مفتاح منع التكرار
}) {
  const netBankFils = grossFils - gatewayFeeFils; // الصافي الواصل للبنك
  const lines = [
    { accountCode: '1020', debitFils: netBankFils, creditFils: 0 }, // إيداع الصافي في البنك
  ];
  if (gatewayFeeFils > 0) {
    lines.push({ accountCode: '5010', debitFils: gatewayFeeFils, creditFils: 0 }); // إثبات مصروف رسوم البوابة
  }
  lines.push({ accountCode: '1110', debitFils: 0, creditFils: grossFils }); // إقفال ذمم بوابة الدفع

  const entry = {
    entryType: 'JE-04', // قيد تسوية البوابة
    idempotencyKey: idempotencyKey || `gateway-settlement-${settlementId}`, // مفتاح منع التكرار
    description: `JE-04 تسوية بوابة الدفع #${settlementId}`, // وصف القيد
    lines, // سطور القيد
  };

  validateJournalEntry(entry); // التحقق عبر محرك القيود
  return entry; // إرجاع القيد
}

/**
 * JE-18 / JE-19: معالجة فروقات تسوية بوابة الدفع (زيادة معلقة أو نقص)
 */
function buildGatewayDifferenceEntry({
  entryType, // 'JE-18' (زيادة/معلق) أو 'JE-19' (نقص/خسارة)
  settlementId, // معرّف التسوية
  diffFils, // قيمة الفرق بالفلس
  idempotencyKey, // مفتاح منع التكرار
}) {
  const lines =
    entryType === 'JE-18'
      ? [
          { accountCode: '1020', debitFils: diffFils, creditFils: 0 }, // زيادة واردة للبنك
          { accountCode: '2060', debitFils: 0, creditFils: diffFils }, // تعليق الزيادة لحين المطابقة
        ]
      : [
          { accountCode: '5050', debitFils: diffFils, creditFils: 0 }, // إثبات النقص كخسارة تشغيلية
          { accountCode: '1110', debitFils: 0, creditFils: diffFils }, // إقفال الفرق في ذمم البوابة
        ];

  const entry = {
    entryType, // JE-18 أو JE-19
    idempotencyKey: idempotencyKey || `gateway-diff-${settlementId}-${entryType.toLowerCase()}`, // مفتاح منع التكرار
    description: `${entryType} فرق تسوية بوابة الدفع #${settlementId}`, // وصف القيد
    lines, // سطور القيد
  };

  validateJournalEntry(entry); // التحقق عبر محرك القيود
  return entry; // إرجاع القيد
}

/**
 * JE-05A / JE-05B: توريد عهدة الكابتن النقدية (بنكياً أو مقاصة مع مستحقاته)
 */
function buildCaptainCodDepositEntry({
  variant = 'JE-05A', // 'JE-05A' توريد بنكي | 'JE-05B' مقاصة من مستحقات الكابتن
  depositId, // معرّف عملية التوريد
  captainId, // رقم الكابتن
  amountFils, // المبلغ المورّد بالفلس
  idempotencyKey, // مفتاح منع التكرار
}) {
  const debitLine =
    variant === 'JE-05A'
      ? { accountCode: '1020', debitFils: amountFils, creditFils: 0 } // إيداع نقدي في البنك
      : { accountCode: '2020', debitFils: amountFils, creditFils: 0, partyType: 'CAPTAIN', partyId: captainId }; // خصم من مستحقات الكابتن

  const entry = {
    entryType: variant, // JE-05A أو JE-05B
    idempotencyKey: idempotencyKey || `cod-deposit-${depositId}-${variant.toLowerCase()}`, // مفتاح منع التكرار
    description: `${variant} توريد عهدة الكابتن #${captainId}`, // وصف القيد
    lines: [
      debitLine, // الطرف المدين (البنك أو مستحقات الكابتن)
      { accountCode: '1030', debitFils: 0, creditFils: amountFils, partyType: 'CAPTAIN', partyId: captainId }, // تخفيض عهدة الكابتن
    ],
  };

  validateJournalEntry(entry); // التحقق عبر محرك القيود
  return entry; // إرجاع القيد
}

/**
 * JE-06 / JE-07: صرف مستحقات المطاعم (JE-06) ومستحقات الكباتن (JE-07)
 */
function buildPartyPayoutEntry({
  entryType, // 'JE-06' للمطعم أو 'JE-07' للكابتن
  payoutId, // معرّف الدفعة
  partyId, // رقم المطعم أو الكابتن
  amountFils, // المبلغ المصروف بالفلس
  idempotencyKey, // مفتاح منع التكرار
}) {
  const isMerchant = entryType === 'JE-06'; // تحديد هل الصرف لمطعم أم لكابتن
  const entry = {
    entryType, // JE-06 أو JE-07
    idempotencyKey: idempotencyKey || `payout-${payoutId}-${entryType.toLowerCase()}`, // مفتاح منع التكرار
    description: `${entryType} صرف مستحقات ${isMerchant ? 'المطعم' : 'الكابتن'} #${partyId}`, // وصف القيد
    lines: [
      {
        accountCode: isMerchant ? '2010' : '2020', // ذمم المطاعم أو ذمم الكباتن (مدين)
        debitFils: amountFils, // المبلغ المصروف
        creditFils: 0, // صفر دائن
        partyType: isMerchant ? 'MERCHANT' : 'CAPTAIN', // نوع الطرف
        partyId, // رقم الطرف
      },
      { accountCode: '1020', debitFils: 0, creditFils: amountFils }, // الصرف من البنك (دائن)
    ],
  };

  validateJournalEntry(entry); // التحقق عبر محرك القيود
  return entry; // إرجاع القيد
}

/**
 * JE-20..25: قيود الحوافز، العجز، الغرامات، والتسويات الخاصة للأطراف
 */
function buildIncentiveOrPenaltyEntry({
  entryType, // 'JE-20' | 'JE-21' | 'JE-22' | 'JE-23' | 'JE-24' | 'JE-25'
  referenceId, // معرّف العملية
  partyId, // رقم الكابتن أو المطعم
  amountFils, // المبلغ بالفلس
  idempotencyKey, // مفتاح منع التكرار
}) {
  const map = {
    'JE-20': [
      { accountCode: '5030', debitFils: amountFils, creditFils: 0 }, // مصروف حوافز الكباتن
      { accountCode: '2020', debitFils: 0, creditFils: amountFils, partyType: 'CAPTAIN', partyId }, // إضافة لمستحقات الكابتن
    ],
    'JE-21': [
      { accountCode: '1120', debitFils: amountFils, creditFils: 0, partyType: 'CAPTAIN', partyId }, // إثبات عجز على الكابتن
      { accountCode: '1030', debitFils: 0, creditFils: amountFils, partyType: 'CAPTAIN', partyId }, // إقفال العهدة بالعجز
    ],
    'JE-22': [
      { accountCode: '2020', debitFils: amountFils, creditFils: 0, partyType: 'CAPTAIN', partyId }, // خصم غرامة من الكابتن
      { accountCode: '4030', debitFils: 0, creditFils: amountFils }, // إيراد غرامات
    ],
    'JE-23': [
      { accountCode: '2020', debitFils: amountFils, creditFils: 0, partyType: 'CAPTAIN', partyId }, // استرداد العجز من مستحقات الكابتن
      { accountCode: '1120', debitFils: 0, creditFils: amountFils, partyType: 'CAPTAIN', partyId }, // إقفال ذمة العجز
    ],
    'JE-24': [
      { accountCode: '2010', debitFils: amountFils, creditFils: 0, partyType: 'MERCHANT', partyId }, // خصم غرامة من المطعم
      { accountCode: '4030', debitFils: 0, creditFils: amountFils }, // إيراد غرامات
    ],
    'JE-25': [
      { accountCode: '5050', debitFils: amountFils, creditFils: 0 }, // إعدام عجز كابتن غير مسترد
      { accountCode: '1120', debitFils: 0, creditFils: amountFils, partyType: 'CAPTAIN', partyId }, // إقفال ذمة العجز
    ],
  };

  if (!map[entryType]) {
    throw new Error(`LEDGER_REJECTED_VARIANT: نوع القيد (${entryType}) غير مدعوم`); // رفض النوع غير المعروف
  }

  const entry = {
    entryType, // JE-20..25
    idempotencyKey: idempotencyKey || `${entryType.toLowerCase()}-${referenceId}`, // مفتاح منع التكرار
    description: `${entryType} معالجة حوافز/غرامات/عجز #${referenceId}`, // وصف القيد
    lines: map[entryType], // سطور القيد
  };

  validateJournalEntry(entry); // التحقق عبر محرك القيود
  return entry; // إرجاع القيد
}

module.exports = {
  checkCaptainCodCeiling, // فحص سقف العهدة النقدية
  buildGatewaySettlementEntry, // JE-04
  buildGatewayDifferenceEntry, // JE-18, JE-19
  buildCaptainCodDepositEntry, // JE-05A, JE-05B
  buildPartyPayoutEntry, // JE-06, JE-07
  buildIncentiveOrPenaltyEntry, // JE-20..25
};
