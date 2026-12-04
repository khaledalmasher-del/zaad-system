// ============================================================================
// ZAAD ACCOUNTING SERVICE — COMPANY ENTRIES, TAX/JOFOTARA, PERIOD LOCK & REPORTS
// نظام زاد المحاسبي — قيود الشركة العامة (JE-G1..G6)، الفوترة الضريبية، إقفال الفترات، والتقارير
// ============================================================================

'use strict'; // تفعيل الوضع الصارم لمنع الأخطاء الصامتة

const { UNIFIED_COA } = require('../config/accountingPolicies'); // استيراد شجرة الحسابات الموحدة
const { validateJournalEntry } = require('./ledgerEngine'); // استيراد محرك القيود وقواعد الرفض السبع

/**
 * التحقق من أن تاريخ القيد لا يقع ضمن فترة محاسبية مغلقة
 * @param {string} entryDateIso - تاريخ القيد بصيغة YYYY-MM-DD
 * @param {Array<{startDate: string, endDate: string, label: string}>} closedPeriods - الفترات المغلقة
 */
function assertPeriodOpen(entryDateIso, closedPeriods = []) {
  if (!entryDateIso) return true; // إذا لم يُمرر تاريخ، يُفترض تاريخ اليوم المفتوح
  for (const period of closedPeriods) {
    if (entryDateIso >= period.startDate && entryDateIso <= period.endDate) {
      throw new Error(`LEDGER_REJECTED_CLOSED_PERIOD: الفترة المحاسبية (${period.label}) مغلقة ولا يمكن الترحيل فيها`); // رفض الترحيل في فترة مغلقة
    }
  }
  return true; // الفترة مفتوحة
}

/**
 * JE-G1..G6: قيود الشركة العامة والمصاريف التشغيلية والإدارية
 */
function buildCompanyExpenseEntry({
  entryType, // 'JE-G1' | 'JE-G2' | 'JE-G3' | 'JE-G4' | 'JE-G5' | 'JE-G6'
  referenceId, // معرّف الفاتورة أو مسير الرواتب
  amountFils, // المبلغ الإجمالي بالفلس
  socialSecurityFils = 0, // استقطاع الضمان والضريبة (في JE-G1 و JE-G2)
  paymentAccount = '1020', // '1020' دفع بنكي فوري أو '2060' مصروف مستحق
  idempotencyKey, // مفتاح منع التكرار
}) {
  let lines;
  if (entryType === 'JE-G1') {
    const netSalariesFils = amountFils - socialSecurityFils; // صافي الرواتب المستحقة للموظفين
    lines = [
      { accountCode: '5110', debitFils: amountFils, creditFils: 0 }, // مصروف الرواتب الإدارية
      { accountCode: '2210', debitFils: 0, creditFils: netSalariesFils }, // رواتب مستحقة
    ];
    if (socialSecurityFils > 0) {
      lines.push({ accountCode: '2220', debitFils: 0, creditFils: socialSecurityFils }); // استقطاعات الضمان والضريبة
    }
  } else if (entryType === 'JE-G2') {
    const netSalariesFils = amountFils - socialSecurityFils; // صافي الرواتب المدفوعة
    lines = [
      { accountCode: '2210', debitFils: netSalariesFils, creditFils: 0 }, // إقفال الرواتب المستحقة
    ];
    if (socialSecurityFils > 0) {
      lines.push({ accountCode: '2220', debitFils: socialSecurityFils, creditFils: 0 }); // إقفال استقطاعات الضمان
    }
    lines.push({ accountCode: '1020', debitFils: 0, creditFils: amountFils }); // الصرف من البنك
  } else if (entryType === 'JE-G3') {
    lines = [
      { accountCode: '5120', debitFils: amountFils, creditFils: 0 }, // مصروف الإيجارات والمرافق
      { accountCode: paymentAccount, debitFils: 0, creditFils: amountFils }, // البنك أو مصروف مستحق
    ];
  } else if (entryType === 'JE-G4') {
    lines = [
      { accountCode: '5130', debitFils: amountFils, creditFils: 0 }, // مصروف التسويق والإعلانات
      { accountCode: paymentAccount, debitFils: 0, creditFils: amountFils }, // البنك أو مصروف مستحق
    ];
  } else if (entryType === 'JE-G5') {
    lines = [
      { accountCode: '5140', debitFils: amountFils, creditFils: 0 }, // مصروف السيرفرات والبرمجيات
      { accountCode: paymentAccount, debitFils: 0, creditFils: amountFils }, // البنك أو مصروف مستحق
    ];
  } else if (entryType === 'JE-G6') {
    lines = [
      { accountCode: '1210', debitFils: amountFils, creditFils: 0 }, // سلفة تشغيلية / ذمة مدينة
      { accountCode: '1020', debitFils: 0, creditFils: amountFils }, // الصرف من البنك
    ];
  } else {
    throw new Error(`LEDGER_REJECTED_VARIANT: نوع قيد الشركة (${entryType}) غير مدعوم`); // رفض النوع غير المعروف
  }

  const entry = {
    entryType, // JE-G1..G6
    idempotencyKey: idempotencyKey || `${entryType.toLowerCase()}-${referenceId}`, // مفتاح منع التكرار
    description: `${entryType} قيد مصروفات شركة عام #${referenceId}`, // وصف القيد
    lines, // سطور القيد
  };

  validateJournalEntry(entry); // التحقق عبر محرك القيود
  return entry; // إرجاع القيد
}

/**
 * تجهيز بيانات الفاتورة الضريبية الإلكترونية (JoFotara) لإيرادات المنصة (العمولة والتوصيل)
 */
function buildJoFotaraInvoice(snapshot, vatRate = 0.16) {
  const taxablePlatformRevenueFils = snapshot.commissionFils + snapshot.deliveryFeeFils + snapshot.serviceFeeFils; // وعاء ضريبة المنصة
  const vatFils = Math.floor(taxablePlatformRevenueFils * vatRate + 0.5); // ضريبة المبيعات 16% بالفلس
  return Object.freeze({
    invoiceType: 'TAX_INVOICE_JOFOTARA', // نوع الفاتورة الضريبية
    orderId: snapshot.orderId, // رقم الطلب المرجعي
    currency: snapshot.currency, // العملة: JOD
    taxableAmountFils: taxablePlatformRevenueFils, // المبلغ الخاضع للضريبة
    vatRate, // نسبة الضريبة (16%)
    vatAmountFils: vatFils, // قيمة الضريبة المستحقة في حساب 2050
    totalWithVatFils: taxablePlatformRevenueFils + vatFils, // الإجمالي شامل الضريبة
  });
}

/**
 * توليد ميزان المراجعة (Trial Balance) من القيود المرحلة
 */
function generateTrialBalance(postedEntries) {
  const balances = {}; // تجميع الأرصدة حسب رقم الحساب
  let totalDebitFils = 0; // إجمالي المدين العام
  let totalCreditFils = 0; // إجمالي الدائن العام

  for (const entry of postedEntries) {
    for (const line of entry.lines) {
      if (!balances[line.accountCode]) {
        const meta = UNIFIED_COA[line.accountCode]; // بيانات الحساب من الشجرة الموحدة
        balances[line.accountCode] = {
          accountCode: line.accountCode, // رقم الحساب
          nameAr: meta ? meta.nameAr : line.accountCode, // الاسم العربي
          type: meta ? meta.type : 'UNKNOWN', // نوع الحساب
          debitFils: 0, // مجموع المدين
          creditFils: 0, // مجموع الدائن
        };
      }
      balances[line.accountCode].debitFils += Number(line.debitFils || 0); // إضافة المدين
      balances[line.accountCode].creditFils += Number(line.creditFils || 0); // إضافة الدائن
      totalDebitFils += Number(line.debitFils || 0); // التجميع العام للمدين
      totalCreditFils += Number(line.creditFils || 0); // التجميع العام للدائن
    }
  }

  return {
    accounts: Object.values(balances).sort((a, b) => a.accountCode.localeCompare(b.accountCode)), // ترتيب حسب رقم الحساب
    totalDebitFils, // إجمالي المدين
    totalCreditFils, // إجمالي الدائن
    isBalanced: totalDebitFils === totalCreditFils, // هل ميزان المراجعة متوازن؟
  };
}

/**
 * توليد قائمة الدخل (Income Statement / P&L)
 */
function generateIncomeStatement(postedEntries) {
  const tb = generateTrialBalance(postedEntries); // حساب ميزان المراجعة أولاً
  let totalRevenueFils = 0; // إجمالي الإيرادات (4xxx)
  let totalExpenseFils = 0; // إجمالي المصروفات (5xxx)

  for (const acc of tb.accounts) {
    if (acc.type === 'REVENUE') {
      totalRevenueFils += acc.creditFils - acc.debitFils; // الإيرادات = الدائن - المدين
    } else if (acc.type === 'EXPENSE') {
      totalExpenseFils += acc.debitFils - acc.creditFils; // المصروفات = المدين - الدائن
    }
  }

  return {
    totalRevenueFils, // إجمالي الإيرادات
    totalExpenseFils, // إجمالي المصروفات
    netProfitFils: totalRevenueFils - totalExpenseFils, // صافي الربح أو الخسارة
  };
}

/**
 * توليد كشف حساب تفصيلي لطرف محدد (مطعم، كابتن، أو زبون)
 */
function generatePartyStatement(postedEntries, partyType, partyId) {
  const movements = []; // حركات الطرف
  let totalDebitFils = 0; // إجمالي المدين على الطرف
  let totalCreditFils = 0; // إجمالي الدائن للطرف

  for (const entry of postedEntries) {
    for (const line of entry.lines) {
      if (line.partyType === partyType && line.partyId === partyId) {
        const debit = Number(line.debitFils || 0); // مدين
        const credit = Number(line.creditFils || 0); // دائن
        totalDebitFils += debit; // تجميع المدين
        totalCreditFils += credit; // تجميع الدائن
        movements.push({
          entryType: entry.entryType, // نوع القيد
          accountCode: line.accountCode, // رقم الحساب
          debitFils: debit, // المدين
          creditFils: credit, // الدائن
          description: entry.description || '', // الوصف
        });
      }
    }
  }

  return {
    partyType, // نوع الطرف
    partyId, // رقم الطرف
    movements, // سجل الحركات
    totalDebitFils, // إجمالي المدين
    totalCreditFils, // إجمالي الدائن
    netBalanceFils: totalCreditFils - totalDebitFils, // صافي الرصيد المستحق للطرف (دائن - مدين)
  };
}

module.exports = {
  assertPeriodOpen, // فحص إقفال الفترة المحاسبية
  buildCompanyExpenseEntry, // JE-G1..G6
  buildJoFotaraInvoice, // فاتورة JoFotara الضريبية
  generateTrialBalance, // ميزان المراجعة
  generateIncomeStatement, // قائمة الدخل
  generatePartyStatement, // كشف حساب الطرف
};
