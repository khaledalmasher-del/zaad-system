// ============================================================================
// ZAAD ACCOUNTING SERVICE — LEDGER ENGINE (v2.0)
// نظام زاد المحاسبي — محرك القيود المحاسبية وقواعد الرفض السبع والقيد العكسي (JE-90)
// ============================================================================

'use strict'; // تفعيل الوضع الصارم لمنع الأخطاء البرمجية الصامتة

const { UNIFIED_COA, ACCOUNTING_POLICIES } = require('../config/accountingPolicies'); // استيراد شجرة الحسابات الموحدة والسياسات

// الحسابات التي تتطلب تحديد الطرف (partyType و partyId) لضمان دقة كشوفات الحساب الفرعية
const PARTY_REQUIRED_ACCOUNTS = new Set([
  '1030', // عهدة الكباتن النقدية (تتطلب كابتن)
  '1120', // ذمم / عجز الكباتن (تتطلب كابتن)
  '2010', // ذمم دائنة – المطاعم والمطابخ (تتطلب مطعم)
  '2015', // ضريبة مبيعات محصلة عن المطاعم (تتطلب مطعم)
  '2020', // ذمم دائنة – الكباتن (تتطلب كابتن)
  '2030', // دفعات مقدمة من العملاء (تتطلب زبون)
  '2040', // رصيد / محفظة الزبائن (تتطلب زبون)
]);

// الحالات المسموح بها للطلب قبل تسجيل قيود التسليم (JE-02) والتسوية (JE-03)
const ALLOWED_ORDER_STATES_FOR_ENTRY = {
  'JE-02': new Set(['DELIVERED', 'COMPLETED']), // قيد إتمام الطلب يتطلب أن يكون الطلب مسلّماً أو مكتملاً
  'JE-03': new Set(['DELIVERED', 'COMPLETED', 'SETTLED']), // قيد التسوية يتطلب اكتمال التسليم أو جاهزية التسوية
};

/**
 * التحقق من صحة سطور القيد وتطبيق قواعد الرفض السبع قبل الترحيل
 * @param {Object} entryInput - بيانات القيد المطلوب ترحيله
 * @param {Set<string>} existingIdempotencyKeys - مفاتيح عدم التكرار المسجلة مسبقاً
 */
function validateJournalEntry(entryInput, existingIdempotencyKeys = new Set()) {
  if (!entryInput || typeof entryInput !== 'object') {
    throw new Error('LEDGER_REJECTED: بيانات القيد غير صالحة'); // رفض الإدخال الفارغ
  }

  const { entryType, idempotencyKey, orderState, lines } = entryInput; // استخراج الحقول الأساسية

  // القاعدة 1: التحقق من مفتاح منع التكرار (Idempotency Key)
  if (ACCOUNTING_POLICIES.requireIdempotencyKey) {
    if (!idempotencyKey || typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) {
      throw new Error('LEDGER_REJECTED_IDEMPOTENCY: مفتاح منع التكرار (idempotencyKey) مطلوب'); // رفض غياب المفتاح
    }
    if (existingIdempotencyKeys.has(idempotencyKey)) {
      throw new Error(`LEDGER_REJECTED_DUPLICATE: تم ترحيل قيد مسبقاً بنفس المفتاح (${idempotencyKey})`); // رفض التكرار
    }
  }

  // القاعدة 2: التحقق من حالة الطلب قبل JE-02 و JE-03
  if (entryType && ALLOWED_ORDER_STATES_FOR_ENTRY[entryType]) {
    const allowedStates = ALLOWED_ORDER_STATES_FOR_ENTRY[entryType]; // الحالات المسموحة لهذا القيد
    if (!orderState || !allowedStates.has(orderState)) {
      throw new Error(`LEDGER_REJECTED_ORDER_STATE: لا يمكن ترحيل ${entryType} وحالة الطلب (${orderState || 'غير محددة'})`); // رفض الحالة غير الصالحة
    }
  }

  // القاعدة 3: التحقق من وجود سطرين على الأقل في القيد المزدوج
  if (!Array.isArray(lines) || lines.length < 2) {
    throw new Error('LEDGER_REJECTED_LINES: القيد المزدوج يجب أن يحتوي على سطرين على الأقل'); // رفض القيد الناقص
  }

  let totalDebitFils = 0; // مجموع الطرف المدين بالفلس
  let totalCreditFils = 0; // مجموع الطرف الدائن بالفلس

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]; // السطر الحالي
    const account = UNIFIED_COA[line.accountCode]; // البحث عن الحساب في الشجرة الموحدة

    // القاعدة 4: التحقق من وجود الحساب في شجرة الحسابات الموحدة
    if (!account) {
      throw new Error(`LEDGER_REJECTED_ACCOUNT: رقم الحساب (${line.accountCode}) غير موجود في شجرة الحسابات الموحدة`); // رفض الحساب الوهمي
    }

    const debit = Number(line.debitFils || 0); // قيمة المدين بالفلس
    const credit = Number(line.creditFils || 0); // قيمة الدائن بالفلس

    // القاعدة 5: التحقق من صحة المبالغ (أعداد صحيحة غير سالبة ولا يجمع السطر بين مدين ودائن معاً)
    if (!Number.isInteger(debit) || !Number.isInteger(credit) || debit < 0 || credit < 0) {
      throw new Error(`LEDGER_REJECTED_AMOUNT: المبالغ يجب أن تكون أعداداً صحيحة غير سالبة بالفلس في السطر ${i + 1}`); // رفض الكسور أو السالب
    }
    if ((debit > 0 && credit > 0) || (debit === 0 && credit === 0)) {
      throw new Error(`LEDGER_REJECTED_SIDE: السطر ${i + 1} يجب أن يكون إما مديناً أو دائناً بقيمة أكبر من صفر`); // رفض السطر الصفري أو المزدوج
    }

    // القاعدة 6: التحقق من بيانات الطرف (partyType و partyId) للحسابات الفرعية
    if (PARTY_REQUIRED_ACCOUNTS.has(line.accountCode)) {
      if (!line.partyType || line.partyId === undefined || line.partyId === null || line.partyId === '') {
        throw new Error(`LEDGER_REJECTED_PARTY: الحساب (${line.accountCode}) يتطلب تحديد partyType و partyId`); // رفض غياب الطرف
      }
    }

    totalDebitFils += debit; // تجميع المدين
    totalCreditFils += credit; // تجميع الدائن
  }

  // القاعدة 7: التحقق من توازن القيد (Zero-Sum: مجموع المدين == مجموع الدائن)
  if (ACCOUNTING_POLICIES.enforceZeroSum && totalDebitFils !== totalCreditFils) {
    throw new Error(`LEDGER_REJECTED_UNBALANCED: القيد غير متوازن (المدين=${totalDebitFils}، الدائن=${totalCreditFils})`); // رفض عدم التوازن
  }

  return {
    valid: true, // القيد اجتاز جميع قواعد الرفض السبع
    totalDebitFils, // إجمالي المدين
    totalCreditFils, // إجمالي الدائن
  };
}

/**
 * إنشاء قيد عكسي (JE-90) لقيد مرحّل مسبقاً دون تعديل أو حذف القيد الأصلي
 * @param {Object} originalEntry - القيد الأصلي المراد عكسه
 * @param {string} reason - سبب العكس المحاسبي
 * @param {string} idempotencyKey - مفتاح منع التكرار للقيد العكسي
 */
function buildReversalEntry(originalEntry, reason, idempotencyKey) {
  if (!originalEntry || !originalEntry.id || !Array.isArray(originalEntry.lines)) {
    throw new Error('LEDGER_REJECTED_REVERSAL: القيد الأصلي غير صالح للعكس'); // رفض القيد الأصلي الناقص
  }
  if (originalEntry.entryType === 'JE-90' || originalEntry.reversalOf) {
    throw new Error('LEDGER_REJECTED_DOUBLE_REVERSAL: لا يمكن عكس قيد عكسي (JE-90) مرة أخرى'); // منع العكس المزدوج
  }
  if (!reason || typeof reason !== 'string' || !reason.trim()) {
    throw new Error('LEDGER_REJECTED_REASON: سبب العكس المحاسبي مطلوب'); // إلزامية توثيق السبب
  }

  // عكس كل سطر: المدين يصبح دائناً والدائن يصبح مديناً مع الحفاظ على نفس الحساب والطرف
  const reversedLines = originalEntry.lines.map((line) => ({
    accountCode: line.accountCode, // نفس رقم الحساب
    debitFils: Number(line.creditFils || 0), // الدائن الأصلي يصبح مديناً
    creditFils: Number(line.debitFils || 0), // المدين الأصلي يصبح دائناً
    partyType: line.partyType || null, // الحفاظ على نوع الطرف
    partyId: line.partyId ?? null, // الحفاظ على معرّف الطرف
  }));

  const reversalEntry = {
    entryType: 'JE-90', // نوع القيد: قيد عكسي قياسي
    reversalOf: originalEntry.id, // ربط القيد العكسي برقم القيد الأصلي
    idempotencyKey, // مفتاح منع التكرار للقيد العكسي
    description: `عكس القيد #${originalEntry.id}: ${reason}`, // وصف واضح للقيد العكسي
    lines: reversedLines, // السطور المعكوسة
  };

  validateJournalEntry(reversalEntry); // التحقق من القيد العكسي قبل إرجاعه
  return reversalEntry; // إرجاع القيد العكسي الجاهز للترحيل
}

/**
 * منع أي محاولة تعديل أو حذف على القيود المرحلة (Append-Only Enforcement)
 */
function forbidLedgerMutation(operation) {
  throw new Error(`LEDGER_REJECTED_APPEND_ONLY: عملية (${operation}) ممنوعة؛ التصحيح يتم فقط عبر القيد العكسي JE-90`); // رفض التعديل أو الحذف
}

module.exports = {
  PARTY_REQUIRED_ACCOUNTS, // قائمة الحسابات التي تتطلب طرفاً
  ALLOWED_ORDER_STATES_FOR_ENTRY, // الحالات المسموحة للطلب
  validateJournalEntry, // دالة التحقق وقواعد الرفض السبع
  buildReversalEntry, // دالة بناء القيد العكسي JE-90
  forbidLedgerMutation, // دالة منع التعديل والحذف
};
