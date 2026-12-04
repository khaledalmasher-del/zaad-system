const db = require('../../db');

/**
 * تسجيل قيد محاسبي مزدوج متوازن بشكل ذري (Atomic Transaction)
 */
async function postJournalEntry({
    referenceType,
    referenceId,
    idempotencyKey,
    description,
    entryDate,
    lines, // [{ accountCode, entityExternalId, entityType, entityName, debit, credit }]
}) {
    const client = await db.getClient();
    try {
        await client.query('BEGIN');

        // 1. منع تكرار تسجيل نفس الحدث مرتين (Idempotency)
        const existing = await client.query(
            'SELECT id, entry_number FROM journal_entries WHERE idempotency_key = $1',
            [idempotencyKey]
        );
        if (existing.rows.length > 0) {
            await client.query('COMMIT');
            return { duplicated: true, entry: existing.rows[0] };
        }

        // 2. التحقق من التوازن بالمليم/الفلس لتجنب أخطاء الفاصلة العائمة
        let debitFils = 0;
        let creditFils = 0;
        for (const line of lines) {
            debitFils += Math.round((Number(line.debit) || 0) * 1000);
            creditFils += Math.round((Number(line.credit) || 0) * 1000);
        }
        if (debitFils !== creditFils || debitFils === 0) {
            throw new Error(
                `القيد غير متوازن: المدين (${(debitFils / 1000).toFixed(3)}) لا يساوي الدائن (${(creditFils / 1000).toFixed(3)})`
            );
        }

        // 3. إنشاء رأس القيد
        const entryRes = await client.query(
            `INSERT INTO journal_entries (reference_type, reference_id, idempotency_key, description, entry_date)
       VALUES ($1, $2, $3, $4, COALESCE($5::date, CURRENT_DATE))
       RETURNING id, entry_number, created_at`,
            [referenceType, referenceId, idempotencyKey, description, entryDate || null]
        );
        const journalEntry = entryRes.rows[0];

        // 4. إدراج أطراف القيد (مدين ودائن)
        for (const line of lines) {
            const accRes = await client.query('SELECT id FROM accounts WHERE code = $1', [line.accountCode]);
            if (accRes.rows.length === 0) {
                throw new Error(`رمز الحساب غير موجود في شجرة الحسابات: ${line.accountCode}`);
            }
            const accountId = accRes.rows[0].id;

            let entityAccountId = null;
            if (line.entityExternalId && line.entityType) {
                const entityRes = await client.query(
                    `INSERT INTO entity_accounts (external_id, entity_type, name)
           VALUES ($1, $2, $3)
           ON CONFLICT (external_id, entity_type)
           DO UPDATE SET name = EXCLUDED.name
           RETURNING id`,
                    [line.entityExternalId, line.entityType, line.entityName || line.entityExternalId]
                );
                entityAccountId = entityRes.rows[0].id;
            }

            await client.query(
                `INSERT INTO journal_lines (journal_entry_id, account_id, entity_account_id, debit, credit)
         VALUES ($1, $2, $3, $4, $5)`,
                [
                    journalEntry.id,
                    accountId,
                    entityAccountId,
                    Number(line.debit || 0).toFixed(3),
                    Number(line.credit || 0).toFixed(3),
                ]
            );
        }

        await client.query('COMMIT');
        return { duplicated: false, entry: journalEntry };
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

module.exports = { postJournalEntry };
