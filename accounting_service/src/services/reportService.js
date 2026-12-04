'use strict';

const db = require('../../db');
const { buildJoFotaraInvoice } = require('./companyAndReportsAccounting');

function parseDateParam(value, fieldName) {
  if (!value) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`صيغة التاريخ غير صالحة للحقل ${fieldName} (المتوقع YYYY-MM-DD)`);
  }
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error(`تاريخ غير صالح للحقل ${fieldName}`);
  }
  return value;
}

function summarizeBalances(rows) {
  return rows.map((row) => {
    const debitFils = Math.round(Number(row.totalDebit) * 1000);
    const creditFils = Math.round(Number(row.totalCredit) * 1000);
    const netFils = row.normalBalance === 'DEBIT'
      ? debitFils - creditFils
      : creditFils - debitFils;
    return {
      ...row,
      netBalance: (netFils / 1000).toFixed(3),
    };
  });
}

async function getTrialBalance({ fromDate, toDate } = {}) {
  const from = parseDateParam(fromDate, 'fromDate');
  const to = parseDateParam(toDate, 'toDate');

  const result = await db.query(
    `SELECT
       a.code,
       a.name,
       a.account_type AS "accountType",
       a.normal_balance AS "normalBalance",
       COALESCE(SUM(CASE WHEN je.id IS NOT NULL THEN jl.debit ELSE 0 END), 0)::NUMERIC(15, 3) AS "totalDebit",
       COALESCE(SUM(CASE WHEN je.id IS NOT NULL THEN jl.credit ELSE 0 END), 0)::NUMERIC(15, 3) AS "totalCredit"
     FROM accounts a
     LEFT JOIN journal_lines jl ON jl.account_id = a.id
     LEFT JOIN journal_entries je ON je.id = jl.journal_entry_id
       AND ($1::date IS NULL OR je.entry_date >= $1::date)
       AND ($2::date IS NULL OR je.entry_date <= $2::date)
     WHERE a.is_active = TRUE
     GROUP BY a.id, a.code, a.name, a.account_type, a.normal_balance
     ORDER BY a.code ASC`,
    [from, to],
  );

  let sumDebitFils = 0;
  let sumCreditFils = 0;
  const accounts = summarizeBalances(result.rows);
  for (const row of accounts) {
    sumDebitFils += Math.round(Number(row.totalDebit) * 1000);
    sumCreditFils += Math.round(Number(row.totalCredit) * 1000);
  }

  return {
    fromDate: from,
    toDate: to,
    accounts,
    totals: {
      totalDebit: (sumDebitFils / 1000).toFixed(3),
      totalCredit: (sumCreditFils / 1000).toFixed(3),
      isBalanced: sumDebitFils === sumCreditFils,
    },
  };
}

async function getEntityStatement({ entityType, externalId, accountCode, fromDate, toDate }) {
  const normalizedType = String(entityType || '').trim().toUpperCase();
  if (!['MERCHANT', 'CAPTAIN', 'CUSTOMER', 'PLATFORM', 'GATEWAY', 'TAX_AUTHORITY'].includes(normalizedType)) {
    throw new Error('نوع الكيان غير صالح (MERCHANT | CAPTAIN | CUSTOMER | PLATFORM)');
  }
  if (externalId === undefined || externalId === null || String(externalId).trim() === '') {
    throw new Error('معرف الكيان externalId مطلوب');
  }
  const from = parseDateParam(fromDate, 'fromDate');
  const to = parseDateParam(toDate, 'toDate');
  const extStr = String(externalId).trim();
  const extNum = /^\d+$/.test(extStr) ? Number(extStr) : null;

  const params = [normalizedType, extStr, extNum, accountCode || null, from, to];

  const summaryRes = await db.query(
    `SELECT
       a.code AS "accountCode",
       a.name AS "accountName",
       a.normal_balance AS "normalBalance",
       COALESCE(SUM(jl.debit), 0)::NUMERIC(15, 3) AS "totalDebit",
       COALESCE(SUM(jl.credit), 0)::NUMERIC(15, 3) AS "totalCredit"
     FROM journal_lines jl
     JOIN journal_entries je ON je.id = jl.journal_entry_id
     JOIN accounts a ON a.id = jl.account_id
     LEFT JOIN entity_accounts ea ON ea.id = jl.entity_account_id
     WHERE (
       (jl.party_type = $1 AND $3::bigint IS NOT NULL AND jl.party_id = $3::bigint)
       OR (ea.entity_type = $1 AND ea.external_id = $2)
     )
       AND ($4::varchar IS NULL OR a.code = $4::varchar)
       AND ($5::date IS NULL OR je.entry_date >= $5::date)
       AND ($6::date IS NULL OR je.entry_date <= $6::date)
     GROUP BY a.code, a.name, a.normal_balance
     ORDER BY a.code ASC`,
    params,
  );

  const linesRes = await db.query(
    `SELECT
       je.id AS "entryId",
       je.entry_number AS "entryNumber",
       je.entry_date AS "entryDate",
       je.reference_type AS "referenceType",
       je.reference_id AS "referenceId",
       je.description,
       a.code AS "accountCode",
       a.name AS "accountName",
       a.normal_balance AS "normalBalance",
       jl.debit,
       jl.credit,
       je.created_at AS "createdAt"
     FROM journal_lines jl
     JOIN journal_entries je ON je.id = jl.journal_entry_id
     JOIN accounts a ON a.id = jl.account_id
     LEFT JOIN entity_accounts ea ON ea.id = jl.entity_account_id
     WHERE (
       (jl.party_type = $1 AND $3::bigint IS NOT NULL AND jl.party_id = $3::bigint)
       OR (ea.entity_type = $1 AND ea.external_id = $2)
     )
       AND ($4::varchar IS NULL OR a.code = $4::varchar)
       AND ($5::date IS NULL OR je.entry_date >= $5::date)
       AND ($6::date IS NULL OR je.entry_date <= $6::date)
     ORDER BY je.entry_date ASC, je.id ASC, jl.id ASC`,
    params,
  );

  return {
    entity: { externalId: extStr, entityType: normalizedType, name: null },
    summary: summarizeBalances(summaryRes.rows),
    lines: linesRes.rows,
  };
}

async function getCaptainCodCustodySummary() {
  const result = await db.query(
    `SELECT
       jl.party_id::text AS "captainId",
       COALESCE(SUM(CASE WHEN a.code = '1030' THEN jl.debit - jl.credit ELSE 0 END), 0)::NUMERIC(15, 3) AS "codCustodyBalance",
       COALESCE(SUM(CASE WHEN a.code = '2020' THEN jl.credit - jl.debit ELSE 0 END), 0)::NUMERIC(15, 3) AS "captainPayableBalance",
       COALESCE(SUM(CASE WHEN a.code = '1120' THEN jl.debit - jl.credit ELSE 0 END), 0)::NUMERIC(15, 3) AS "captainShortageBalance"
     FROM journal_lines jl
     JOIN accounts a ON a.id = jl.account_id
     WHERE jl.party_type = 'CAPTAIN'
       AND jl.party_id IS NOT NULL
       AND a.code IN ('1030', '2020', '1120')
     GROUP BY jl.party_id
     ORDER BY "codCustodyBalance" DESC, jl.party_id ASC`,
  );

  return result.rows.map((row) => {
    const custodyFils = Math.round(Number(row.codCustodyBalance) * 1000);
    const payableFils = Math.round(Number(row.captainPayableBalance) * 1000);
    return {
      ...row,
      netOwedToPlatform: ((custodyFils - payableFils) / 1000).toFixed(3),
    };
  });
}

async function listJournalEntries({ referenceType, referenceId, fromDate, toDate, limit = 50, offset = 0 } = {}) {
  const from = parseDateParam(fromDate, 'fromDate');
  const to = parseDateParam(toDate, 'toDate');
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  const safeOffset = Math.max(0, Number(offset) || 0);

  const entriesRes = await db.query(
    `SELECT
       id,
       entry_number AS "entryNumber",
       reference_type AS "referenceType",
       reference_id AS "referenceId",
       idempotency_key AS "idempotencyKey",
       description,
       entry_date AS "entryDate",
       reversal_of AS "reversalOf",
       created_at AS "createdAt"
     FROM journal_entries
     WHERE ($1::text IS NULL OR reference_type = $1::text)
       AND ($2::text IS NULL OR reference_id = $2::text)
       AND ($3::date IS NULL OR entry_date >= $3::date)
       AND ($4::date IS NULL OR entry_date <= $4::date)
     ORDER BY entry_date DESC, id DESC
     LIMIT $5 OFFSET $6`,
    [referenceType || null, referenceId || null, from, to, safeLimit, safeOffset],
  );

  const entryIds = entriesRes.rows.map((e) => e.id);
  if (entryIds.length === 0) return [];

  const linesRes = await db.query(
    `SELECT
       jl.journal_entry_id AS "journalEntryId",
       a.code AS "accountCode",
       a.name AS "accountName",
       jl.party_type AS "partyType",
       jl.party_id AS "partyId",
       jl.debit,
       jl.credit
     FROM journal_lines jl
     JOIN accounts a ON a.id = jl.account_id
     WHERE jl.journal_entry_id = ANY($1::bigint[])
     ORDER BY jl.id ASC`,
    [entryIds],
  );

  const linesByEntry = new Map();
  for (const line of linesRes.rows) {
    const key = String(line.journalEntryId);
    if (!linesByEntry.has(key)) linesByEntry.set(key, []);
    linesByEntry.get(key).push(line);
  }

  return entriesRes.rows.map((entry) => ({
    ...entry,
    lines: linesByEntry.get(String(entry.id)) || [],
  }));
}

async function getJoFotaraInvoiceByOrder(orderId) {
  const numericId = Number(orderId);
  if (!Number.isSafeInteger(numericId) || numericId <= 0) {
    throw new Error('orderId غير صالح');
  }
  const res = await db.query(
    `SELECT
       order_id AS "orderId",
       currency,
       subtotal_fils AS "subtotalFils",
       merchant_discount_fils AS "merchantDiscountFils",
       platform_discount_fils AS "platformDiscountFils",
       delivery_fee_fils AS "deliveryFeeFils",
       service_fee_fils AS "serviceFeeFils",
       tax_fils AS "taxFils",
       total_fils AS "totalFils",
       commission_rate AS "commissionRate",
       commission_fils AS "commissionFils",
       merchant_net_fils AS "merchantNetFils",
       captain_fee_fils AS "captainFeeFils",
       payment_method AS "paymentMethod",
       platform_model AS "platformModel"
     FROM order_snapshots
     WHERE order_id = $1`,
    [numericId],
  );
  if (res.rows.length === 0) {
    return null;
  }
  const row = res.rows[0];
  return buildJoFotaraInvoice({
    ...row,
    subtotalFils: Number(row.subtotalFils),
    merchantDiscountFils: Number(row.merchantDiscountFils),
    platformDiscountFils: Number(row.platformDiscountFils),
    deliveryFeeFils: Number(row.deliveryFeeFils),
    serviceFeeFils: Number(row.serviceFeeFils),
    taxFils: Number(row.taxFils),
    totalFils: Number(row.totalFils),
    commissionFils: Number(row.commissionFils),
    merchantNetFils: Number(row.merchantNetFils),
    captainFeeFils: Number(row.captainFeeFils),
  });
}

module.exports = {
  getTrialBalance,
  getEntityStatement,
  getCaptainCodCustodySummary,
  listJournalEntries,
  getJoFotaraInvoiceByOrder,
};
