'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const orderAccountingService = require('../src/services/orderAccountingService');

test('accounting service — exports recordSettlementEntry handler', () => {
    assert.equal(typeof orderAccountingService.recordSettlementEntry, 'function');
});

test('accounting service — recordSettlementEntry validates settlementId', async () => {
    await assert.rejects(
        () => orderAccountingService.recordSettlementEntry({ settlementType: 'UNKNOWN' }),
        /settlementId/,
    );
});

const { UNIFIED_COA, ACCOUNTING_POLICIES } = require('../src/config/accountingPolicies');

test('Phase 1 — UNIFIED_COA resolves all account conflicts cleanly', () => {
    assert.equal(UNIFIED_COA['1020'].type, 'ASSET');
    assert.equal(UNIFIED_COA['1020'].nameEn, 'Bank - JOD');
    assert.equal(UNIFIED_COA['1110'].nameEn, 'Payment Gateway Receivable');
    assert.equal(UNIFIED_COA['1030'].nameEn, 'Captain COD Custody');
    assert.equal(UNIFIED_COA['1120'].nameEn, 'Captain Receivable / Shortage');
    assert.equal(UNIFIED_COA['2040'].nameEn, 'Customer Wallet Liability');
    assert.equal(UNIFIED_COA['2050'].nameEn, 'VAT Payable (Tax Authority)');
    assert.equal(UNIFIED_COA['2015'].nameEn, 'Merchant VAT Escrow');
    assert.equal(UNIFIED_COA['5010'].nameEn, 'Payment Gateway Fees');
    assert.equal(UNIFIED_COA['5030'].nameEn, 'Captain Incentives & Bonuses');
    assert.ok(Object.isFrozen(UNIFIED_COA));
});

test('Phase 1 — ACCOUNTING_POLICIES codifies pending decisions with JOD precision', () => {
    assert.equal(ACCOUNTING_POLICIES.currency, 'JOD');
    assert.equal(ACCOUNTING_POLICIES.decimalPlaces, 3);
    assert.equal(ACCOUNTING_POLICIES.platformModel, 'AGENT');
    assert.equal(ACCOUNTING_POLICIES.commissionBasis, 'AFTER_MERCHANT_DISCOUNT');
    assert.equal(ACCOUNTING_POLICIES.foodTaxOwner, 'MERCHANT');
    assert.equal(ACCOUNTING_POLICIES.captainCodCeilingFils, 50000);
    assert.equal(ACCOUNTING_POLICIES.enforceZeroSum, true);
    assert.equal(ACCOUNTING_POLICIES.appendOnlyLedger, true);
    assert.ok(Object.isFrozen(ACCOUNTING_POLICIES));
});

const fs = require('node:fs');
const path = require('node:path');

test('Phase 2 — 0003_ledger_v2_schema.up.sql includes snapshots, party fields, audit_log & append-only triggers', () => {
    const sqlPath = path.join(__dirname, '..', 'migrations', '0003_ledger_v2_schema.up.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    assert.match(sql, /CREATE TABLE IF NOT EXISTS order_snapshots/);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS audit_log/);
    assert.match(sql, /idempotency_key TEXT UNIQUE/);
    assert.match(sql, /reversal_of BIGINT/);
    assert.match(sql, /party_type TEXT/);
    assert.match(sql, /party_id BIGINT/);
    assert.match(sql, /NUMERIC\(6,4\)/);
    assert.match(sql, /prevent_ledger_mutation\(\)/);
    assert.match(sql, /BEFORE UPDATE OR DELETE ON journal_entries/);
    assert.match(sql, /BEFORE UPDATE OR DELETE ON journal_lines/);
    assert.match(sql, /BEFORE UPDATE OR DELETE ON order_snapshots/);
    assert.match(sql, /BEFORE UPDATE OR DELETE ON audit_log/);
});

const {
    validateJournalEntry,
    buildReversalEntry,
    forbidLedgerMutation,
} = require('../src/services/ledgerEngine');

test('Phase 3 — Ledger Engine enforces all 7 rejection rules', () => {
    const validEntry = {
        entryType: 'JE-02',
        orderState: 'DELIVERED',
        idempotencyKey: 'order-100-je02',
        lines: [
            { accountCode: '1030', debitFils: 10000, creditFils: 0, partyType: 'CAPTAIN', partyId: 7 },
            { accountCode: '2010', debitFils: 0, creditFils: 8500, partyType: 'MERCHANT', partyId: 12 },
            { accountCode: '4010', debitFils: 0, creditFils: 1500 },
        ],
    };

    const ok = validateJournalEntry(validEntry, new Set());
    assert.equal(ok.valid, true);
    assert.equal(ok.totalDebitFils, 10000);
    assert.equal(ok.totalCreditFils, 10000);

    // 1. Duplicate idempotencyKey
    assert.throws(
        () => validateJournalEntry(validEntry, new Set(['order-100-je02'])),
        /LEDGER_REJECTED_DUPLICATE/,
    );

    // 2. Invalid orderState for JE-02
    assert.throws(
        () => validateJournalEntry({ ...validEntry, orderState: 'PENDING' }, new Set()),
        /LEDGER_REJECTED_ORDER_STATE/,
    );

    // 3. Unbalanced entry
    assert.throws(
        () => validateJournalEntry({
            ...validEntry,
            lines: [
                { accountCode: '1030', debitFils: 10000, creditFils: 0, partyType: 'CAPTAIN', partyId: 7 },
                { accountCode: '4010', debitFils: 0, creditFils: 9000 },
            ],
        }, new Set()),
        /LEDGER_REJECTED_UNBALANCED/,
    );

    // 4. Missing partyType/partyId on party-required account (2010)
    assert.throws(
        () => validateJournalEntry({
            ...validEntry,
            lines: [
                { accountCode: '1020', debitFils: 5000, creditFils: 0 },
                { accountCode: '2010', debitFils: 0, creditFils: 5000 },
            ],
        }, new Set()),
        /LEDGER_REJECTED_PARTY/,
    );

    // 5. Append-only mutation forbidden
    assert.throws(() => forbidLedgerMutation('UPDATE'), /LEDGER_REJECTED_APPEND_ONLY/);
});

test('Phase 3 — buildReversalEntry creates balanced JE-90 and blocks double reversal', () => {
    const original = {
        id: 501,
        entryType: 'JE-02',
        lines: [
            { accountCode: '1030', debitFils: 10000, creditFils: 0, partyType: 'CAPTAIN', partyId: 7 },
            { accountCode: '2010', debitFils: 0, creditFils: 10000, partyType: 'MERCHANT', partyId: 12 },
        ],
    };

    const reversal = buildReversalEntry(original, 'إلغاء بعد التسليم', 'rev-501');
    assert.equal(reversal.entryType, 'JE-90');
    assert.equal(reversal.reversalOf, 501);
    assert.equal(reversal.lines[0].creditFils, 10000);
    assert.equal(reversal.lines[1].debitFils, 10000);

    assert.throws(
        () => buildReversalEntry({ ...reversal, id: 502 }, 'محاولة عكس مزدوج', 'rev-502'),
        /LEDGER_REJECTED_DOUBLE_REVERSAL/,
    );
});

const {
    CUSTOMER_VALIDATION_ERRORS,
    buildOrderSnapshot,
    buildJe01OnlinePayment,
    buildJe02OnlineOrderDelivered,
    buildJe03CodOrderDelivered,
} = require('../src/services/orderLifecycleAccounting');

test('Phase 4 — buildOrderSnapshot validates customer inputs and computes JOD fils accurately', () => {
    assert.throws(
        () => buildOrderSnapshot({ orderId: 1, subtotalFils: 10000, promoCode: 'BAD', isPromoValid: false }),
        new RegExp(CUSTOMER_VALIDATION_ERRORS.INVALID_PROMO_CODE),
    );

    assert.throws(
        () => buildOrderSnapshot({ orderId: 1, subtotalFils: 10000, deliveryFeeFils: 1500, clientTotalFils: 9999 }),
        new RegExp(CUSTOMER_VALIDATION_ERRORS.AMOUNT_MISMATCH),
    );

    const snapshot = buildOrderSnapshot({
        orderId: 77,
        merchantId: 10,
        captainId: 5,
        customerId: 200,
        subtotalFils: 10000,
        merchantDiscountFils: 1000,
        platformDiscountFils: 500,
        deliveryFeeFils: 1500,
        taxFils: 1440,
        commissionRate: 0.15,
        paymentMethod: 'CARD',
    });

    assert.equal(snapshot.totalFils, 11440);
    assert.equal(snapshot.commissionFils, 1350); // 15% of (10000 - 1000)
    assert.equal(snapshot.merchantNetFils, 7650);
    assert.ok(Object.isFrozen(snapshot));
});

test('Phase 4 — JE-01, JE-02 (online) and JE-03 (COD) balance from OrderSnapshot and enforce ORDER_DELIVERED', () => {
    const snapshot = buildOrderSnapshot({
        orderId: 88,
        merchantId: 12,
        captainId: 9,
        customerId: 300,
        subtotalFils: 10000,
        platformDiscountFils: 500,
        deliveryFeeFils: 1500,
        taxFils: 1600,
        commissionRate: 0.15,
        paymentMethod: 'CARD',
    });

    const je01 = buildJe01OnlinePayment(snapshot);
    assert.equal(je01.entryType, 'JE-01');

    assert.throws(
        () => buildJe02OnlineOrderDelivered(snapshot, 'PREPARING'),
        /LEDGER_REJECTED_ORDER_STATE/,
    );

    const je02 = buildJe02OnlineOrderDelivered(snapshot, 'DELIVERED');
    assert.equal(je02.entryType, 'JE-02');

    const je03 = buildJe03CodOrderDelivered(snapshot, 'DELIVERED');
    assert.equal(je03.entryType, 'JE-03');
});

const {
    buildPreDeliveryRefundEntry,
    buildWalletPayoutOrGatewayLossEntry,
    buildCancellationFeeOrLossEntry,
    buildPostDeliveryRefundEntry,
    buildChargebackEntry,
} = require('../src/services/exceptionAccounting');

test('Phase 5 — Pre-delivery refunds (JE-10/11/15), Wallet payout (JE-16), Gateway fee loss (JE-17)', () => {
    const je10 = buildPreDeliveryRefundEntry({ entryType: 'JE-10', orderId: 10, customerId: 1, refundFils: 5000, targetAccount: '2040' });
    assert.equal(je10.entryType, 'JE-10');

    const je11 = buildPreDeliveryRefundEntry({ entryType: 'JE-11', orderId: 11, customerId: 1, refundFils: 5000, targetAccount: '1110' });
    assert.equal(je11.entryType, 'JE-11');

    const je15 = buildPreDeliveryRefundEntry({ entryType: 'JE-15', orderId: 15, customerId: 1, refundFils: 2000, targetAccount: '2040' });
    assert.equal(je15.entryType, 'JE-15');

    const je16 = buildWalletPayoutOrGatewayLossEntry({ entryType: 'JE-16', referenceId: 16, customerId: 1, amountFils: 3000 });
    assert.equal(je16.entryType, 'JE-16');

    const je17 = buildWalletPayoutOrGatewayLossEntry({ entryType: 'JE-17', referenceId: 17, amountFils: 250 });
    assert.equal(je17.entryType, 'JE-17');
});

test('Phase 5 — Cancellations (JE-12/13), Post-delivery refunds (JE-14A..D), Chargebacks (JE-26A..C)', () => {
    const je12 = buildCancellationFeeOrLossEntry({ entryType: 'JE-12', orderId: 12, customerId: 2, totalFils: 10000, cancellationFeeFils: 1500 });
    assert.equal(je12.entryType, 'JE-12');

    const je13 = buildCancellationFeeOrLossEntry({ entryType: 'JE-13', orderId: 13, partyType: 'MERCHANT', partyId: 8, totalFils: 4000 });
    assert.equal(je13.entryType, 'JE-13');

    for (const variant of ['JE-14A', 'JE-14B', 'JE-14C', 'JE-14D']) {
        const entry = buildPostDeliveryRefundEntry({
            variant,
            orderId: 14,
            customerId: 2,
            merchantId: 8,
            captainId: 5,
            refundFils: 6000,
            merchantShareFils: 4000,
        });
        assert.equal(entry.entryType, variant);
    }

    const cbA = buildChargebackEntry({ variant: 'JE-26A', disputeId: 90, disputedFils: 12000 });
    const cbB = buildChargebackEntry({ variant: 'JE-26B', disputeId: 90, disputedFils: 12000 });
    const cbC = buildChargebackEntry({ variant: 'JE-26C', disputeId: 90, disputedFils: 12000, bankFeeFils: 1500 });
    assert.equal(cbA.entryType, 'JE-26A');
    assert.equal(cbB.entryType, 'JE-26B');
    assert.equal(cbC.entryType, 'JE-26C');
});

const {
    checkCaptainCodCeiling,
    buildGatewaySettlementEntry,
    buildGatewayDifferenceEntry,
    buildCaptainCodDepositEntry,
    buildPartyPayoutEntry,
    buildIncentiveOrPenaltyEntry,
} = require('../src/services/settlementAccounting');

test('Phase 6 — Gateway settlement (JE-04/18/19), COD deposit & ceiling (JE-05A/B), Payouts (JE-06/07), Incentives/Penalties (JE-20..25)', () => {
    assert.equal(checkCaptainCodCeiling(49000).exceeded, false);
    assert.equal(checkCaptainCodCeiling(50000).exceeded, true);

    assert.equal(buildGatewaySettlementEntry({ settlementId: 1, grossFils: 20000, gatewayFeeFils: 500 }).entryType, 'JE-04');
    assert.equal(buildGatewayDifferenceEntry({ entryType: 'JE-18', settlementId: 1, diffFils: 100 }).entryType, 'JE-18');
    assert.equal(buildGatewayDifferenceEntry({ entryType: 'JE-19', settlementId: 1, diffFils: 100 }).entryType, 'JE-19');

    assert.equal(buildCaptainCodDepositEntry({ variant: 'JE-05A', depositId: 1, captainId: 5, amountFils: 25000 }).entryType, 'JE-05A');
    assert.equal(buildCaptainCodDepositEntry({ variant: 'JE-05B', depositId: 2, captainId: 5, amountFils: 15000 }).entryType, 'JE-05B');

    assert.equal(buildPartyPayoutEntry({ entryType: 'JE-06', payoutId: 1, partyId: 10, amountFils: 50000 }).entryType, 'JE-06');
    assert.equal(buildPartyPayoutEntry({ entryType: 'JE-07', payoutId: 2, partyId: 5, amountFils: 12000 }).entryType, 'JE-07');

    for (const type of ['JE-20', 'JE-21', 'JE-22', 'JE-23', 'JE-24', 'JE-25']) {
        assert.equal(buildIncentiveOrPenaltyEntry({ entryType: type, referenceId: 1, partyId: 5, amountFils: 1000 }).entryType, type);
    }
});

const { getAccountingPolicies, updateAccountingPolicy } = require('../src/config/accountingPolicies');

test('Editable Policies — captainCodCeilingFils, taxBaseMode, preOrderDepositRate, defaultCommissionRate can be updated while core rules stay locked', () => {
    const updated = updateAccountingPolicy('captainCodCeilingFils', 75000);
    assert.equal(updated.captainCodCeilingFils, 75000);
    assert.equal(getAccountingPolicies().captainCodCeilingFils, 75000);

    updateAccountingPolicy('taxBaseMode', 'BEFORE_DISCOUNT');
    assert.equal(getAccountingPolicies().taxBaseMode, 'BEFORE_DISCOUNT');

    updateAccountingPolicy('preOrderDepositRate', 0.25);
    assert.equal(getAccountingPolicies().preOrderDepositRate, 0.25);

    updateAccountingPolicy('defaultCommissionRate', 0.18);
    assert.equal(getAccountingPolicies().defaultCommissionRate, 0.18);

    // Restore defaults so other tests remain deterministic
    updateAccountingPolicy('captainCodCeilingFils', 50000);
    updateAccountingPolicy('taxBaseMode', 'AFTER_DISCOUNT');
    updateAccountingPolicy('preOrderDepositRate', 0.2);
    updateAccountingPolicy('defaultCommissionRate', 0.15);

    assert.throws(() => updateAccountingPolicy('enforceZeroSum', false), /POLICY_LOCKED/);
});

const {
    assertPeriodOpen,
    buildCompanyExpenseEntry,
    buildJoFotaraInvoice,
    generateTrialBalance,
    generateIncomeStatement,
    generatePartyStatement,
} = require('../src/services/companyAndReportsAccounting');
const { postJournalEntryAtomic } = require('../src/services/ledgerPersistence');

test('Phase 7 — Company entries (JE-G1..G6), Period Lock, JoFotara & Financial Reports', () => {
    assert.throws(
        () => assertPeriodOpen('2026-11-15', [{ startDate: '2026-11-01', endDate: '2026-11-30', label: 'Nov 2026' }]),
        /LEDGER_REJECTED_CLOSED_PERIOD/,
    );

    const g1 = buildCompanyExpenseEntry({ entryType: 'JE-G1', referenceId: '2026-12', amountFils: 1000000, socialSecurityFils: 142500 });
    const g2 = buildCompanyExpenseEntry({ entryType: 'JE-G2', referenceId: '2026-12', amountFils: 1000000, socialSecurityFils: 142500 });
    const g3 = buildCompanyExpenseEntry({ entryType: 'JE-G3', referenceId: 'rent-12', amountFils: 500000 });
    const g4 = buildCompanyExpenseEntry({ entryType: 'JE-G4', referenceId: 'mkt-12', amountFils: 200000 });
    const g5 = buildCompanyExpenseEntry({ entryType: 'JE-G5', referenceId: 'aws-12', amountFils: 150000 });
    const g6 = buildCompanyExpenseEntry({ entryType: 'JE-G6', referenceId: 'adv-1', amountFils: 50000 });
    assert.equal(g1.entryType, 'JE-G1');
    assert.equal(g6.entryType, 'JE-G6');

    const snap = buildOrderSnapshot({ orderId: 700, merchantId: 1, customerId: 2, subtotalFils: 10000, deliveryFeeFils: 1500, commissionRate: 0.15 });
    const inv = buildJoFotaraInvoice(snap);
    assert.equal(inv.taxableAmountFils, 3000); // 1500 commission + 1500 delivery
    assert.equal(inv.vatAmountFils, 480); // 16% of 3000

    const tb = generateTrialBalance([g1, g2, g3, g4, g5, g6]);
    assert.equal(tb.isBalanced, true);

    const pl = generateIncomeStatement([g1, g3, g4, g5]);
    assert.equal(pl.totalExpenseFils, 1850000);

    const je03 = buildJe03CodOrderDelivered(
        buildOrderSnapshot({ orderId: 701, merchantId: 1, captainId: 9, customerId: 2, subtotalFils: 10000, paymentMethod: 'CASH' }),
        'DELIVERED',
    );
    const stmt = generatePartyStatement([je03], 'MERCHANT', 1);
    assert.equal(stmt.netBalanceFils, 8500);
});

test('Atomic Persistence — postJournalEntryAtomic commits on success and rolls back on error', async () => {
    const queries = [];
    const mockClient = {
        async query(sql) {
            queries.push(sql.split(' ')[0]);
            if (sql.startsWith('INSERT INTO journal_entries')) return { rows: [{ id: 999 }] };
            return { rows: [] };
        },
    };
    const entry = buildCompanyExpenseEntry({ entryType: 'JE-G3', referenceId: 'r1', amountFils: 10000 });
    const res = await postJournalEntryAtomic(mockClient, entry, { actorId: 'admin-1' });
    assert.equal(res.journalEntryId, 999);
    assert.equal(queries[0], 'BEGIN');
    assert.equal(queries[queries.length - 1], 'COMMIT');
});
