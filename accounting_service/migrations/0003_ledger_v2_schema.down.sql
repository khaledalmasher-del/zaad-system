-- ============================================================================
-- Migration 0003 (DOWN): Rollback Ledger v2.0 Schema & Append-Only Triggers
-- الهجرة 0003 (تراجع): إزالة التريغرات، سجل التدقيق، لقطات الطلبات، والحقول المضافة
-- ============================================================================

-- 1. إزالة تريغرات الحماية (Append-Only)
DROP TRIGGER IF EXISTS trg_audit_log_append_only ON audit_log; -- إزالة تريغر سجل التدقيق
DROP TRIGGER IF EXISTS trg_order_snapshots_append_only ON order_snapshots; -- إزالة تريغر لقطات الطلبات
DROP TRIGGER IF EXISTS trg_journal_lines_append_only ON journal_lines; -- إزالة تريغر سطور القيود
DROP TRIGGER IF EXISTS trg_journal_entries_append_only ON journal_entries; -- إزالة تريغر القيود

-- 2. إزالة دالة الحماية
DROP FUNCTION IF EXISTS prevent_ledger_mutation(); -- حذف دالة المنع

-- 3. إزالة جدول سجل التدقيق وجدول لقطات الطلبات
DROP TABLE IF EXISTS audit_log; -- حذف جدول سجل التدقيق
DROP TABLE IF EXISTS order_snapshots; -- حذف جدول لقطات الطلبات

-- 4. إزالة الحقول المضافة من سطور القيود والقيود
DROP INDEX IF EXISTS idx_journal_lines_party; -- حذف فهرس الأطراف
ALTER TABLE journal_lines DROP COLUMN IF EXISTS party_id; -- حذف معرّف الطرف
ALTER TABLE journal_lines DROP COLUMN IF EXISTS party_type; -- حذف نوع الطرف

DROP INDEX IF EXISTS idx_journal_entries_reversal_of; -- حذف فهرس العكس
ALTER TABLE journal_entries DROP COLUMN IF EXISTS reversal_of; -- حذف حقل القيد العكسي
