// ============================================================================
// ZAAD ACCOUNTING SERVICE — ATOMIC LEDGER PERSISTENCE (POSTGRESQL v2)
// نظام زاد المحاسبي — الحفظ الذري للقيود ولقطات الطلبات داخل معاملة PostgreSQL
// ============================================================================

'use strict';

const db = require('../../db');
const { validateJournalEntry } = require('./ledgerEngine');
const { assertPeriodOpen } = require('./companyAndReportsAccounting');

function filsToJodString(fils) {
  return (Number(fils || 0) / 1000).toFixed(3);
}

/**
 * تنفيذ دالة داخل معاملة قاعدة بيانات واحدة مع تحرير الاتصال تلقائياً
 */
async function withAccountingTransaction(fn) {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (_) {
      // ignore rollback failure if connection closed
    }
    throw err;
  } finally {
    client.release();
  }
}

/**
 * حفظ لقطة الطلب المالية (OrderSnapshot) بشكل متوافق مع منع التكرار
 */
async function persistOrderSnapshot(dbClient, snapshot) {
  await dbClient.query(
    `INSERT INTO order_snapshots (
       order_id, currency, subtotal_fils, merchant_discount_fils,
       platform_discount_fils, delivery_fee_fils, service_fee_fils,
       tax_fils, total_fils, commission_rate, commission_fils,
       merchant_net_fils, captain_fee_fils, prepaid_deposit_fils,
       payment_method, platform_model
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
     ON CONFLICT (order_id) DO NOTHING`,
    [
      snapshot.orderId,
      snapshot.currency || 'JOD',
      snapshot.subtotalFils,
      snapshot.merchantDiscountFils || 0,
      snapshot.platformDiscountFils || 0,
      snapshot.deliveryFeeFils || 0,
      snapshot.serviceFeeFils || 0,
      snapshot.taxFils || 0,
      snapshot.totalFils,
      snapshot.commissionRate,
      snapshot.commissionFils,
      snapshot.merchantNetFils,
      snapshot.captainFeeFils || 0,
      snapshot.prepaidDepositFils || 0,
      snapshot.paymentMethod || 'CASH',
      snapshot.platformModel || 'AGENT',
    ],
  );
}

/**
 * ترحيل قيد محاسبي إلى قاعدة البيانات داخل Transaction ذرية
 */
async function postJournalEntryAtomic(dbClient, entry, options = {}) {
  const {
    actorType = 'SYSTEM',
    actorId = 'accounting-service',
    entryDateIso = null,
    closedPeriods = [],
    referenceType = entry.entryType || 'GENERAL',
    referenceId = String(entry.referenceId || entry.idempotencyKey || ''),
    snapshot = null,
    manageTransaction = true,
  } = options;

  assertPeriodOpen(entryDateIso, closedPeriods);
  validateJournalEntry(entry);

  if (manageTransaction) {
    await dbClient.query('BEGIN');
  }

  try {
    if (snapshot) {
      await persistOrderSnapshot(dbClient, snapshot);
    }

    const entryRes = await dbClient.query(
      `INSERT INTO journal_entries (
         reference_type, reference_id, idempotency_key, description, entry_date, reversal_of
       )
       VALUES ($1, $2, $3, $4, COALESCE($5::date, CURRENT_DATE), $6)
       ON CONFLICT (idempotency_key) DO NOTHING
       RETURNING id, entry_number AS "entryNumber"`,
      [
        referenceType,
        String(referenceId),
        entry.idempotencyKey,
        entry.description || '',
        entryDateIso || null,
        entry.reversalOf || null,
      ],
    );

    if (!entryRes.rows || entryRes.rows.length === 0) {
      if (manageTransaction) {
        await dbClient.query('ROLLBACK');
      }
      return { duplicated: true, status: 'DUPLICATED' };
    }

    const journalEntryId = entryRes.rows[0].id;
    const entryNumber = entryRes.rows[0].entryNumber ?? null;

    for (const line of entry.lines) {
      const partyIdNum =
        line.partyId !== undefined && line.partyId !== null && Number.isFinite(Number(line.partyId))
          ? Number(line.partyId)
          : null;

      const lineRes = await dbClient.query(
        `INSERT INTO journal_lines (
           journal_entry_id, account_id, debit, credit, party_type, party_id
         )
         SELECT $1, a.id, $2::numeric(15,3), $3::numeric(15,3), $4, $5
         FROM accounts a
         WHERE a.code = $6 AND a.is_active = TRUE
         RETURNING id`,
        [
          journalEntryId,
          filsToJodString(line.debitFils),
          filsToJodString(line.creditFils),
          line.partyType || null,
          partyIdNum,
          String(line.accountCode),
        ],
      );

      if (lineRes && lineRes.rowCount === 0) {
        throw new Error(`ACCOUNT_CODE_NOT_FOUND: رمز الحساب (${line.accountCode}) غير موجود أو غير مفعّل`);
      }
    }

    await dbClient.query(
      `INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id, payload)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        actorType,
        actorId,
        entry.reversalOf ? 'REVERSE_ENTRY' : 'POST_ENTRY',
        'JOURNAL_ENTRY',
        String(journalEntryId),
        JSON.stringify({
          entryType: entry.entryType,
          referenceType,
          referenceId: String(referenceId),
          idempotencyKey: entry.idempotencyKey,
        }),
      ],
    );

    if (manageTransaction) {
      await dbClient.query('COMMIT');
    }
    return { duplicated: false, journalEntryId, entryNumber, status: 'POSTED' };
  } catch (err) {
    if (manageTransaction) {
      await dbClient.query('ROLLBACK');
    }
    throw err;
  }
}

module.exports = {
  withAccountingTransaction,
  persistOrderSnapshot,
  postJournalEntryAtomic,
};
