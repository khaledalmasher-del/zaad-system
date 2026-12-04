-- ============================================================================
-- Migration 0003 (UP): Ledger v2.0 Schema, Order Snapshots, Audit Log & Append-Only
-- الهجرة 0003 (ترقية): جدول لقطات الطلبات، حقول الأطراف والعكس، سجل التدقيق، وقيود المنع
-- ============================================================================

-- 1. إنشاء جدول لقطات الطلبات المالية (order_snapshots)
-- يحفظ هذا الجدول الأرقام المالية للطلب لحظة إنشائه كمرجع ثابت لا يتغير
CREATE TABLE IF NOT EXISTS order_snapshots (
  order_id BIGINT PRIMARY KEY, -- المعرّف الفريد للطلب (مرجع ثابت)
  currency CHAR(3) NOT NULL DEFAULT 'JOD', -- العملة المعتمدة (الدينار الأردني)
  subtotal_fils BIGINT NOT NULL CHECK (subtotal_fils >= 0), -- قيمة الأصناف قبل أي خصم (بالفلس)
  merchant_discount_fils BIGINT NOT NULL DEFAULT 0 CHECK (merchant_discount_fils >= 0), -- خصم يتحمله المطعم (بالفلس)
  platform_discount_fils BIGINT NOT NULL DEFAULT 0 CHECK (platform_discount_fils >= 0), -- خصم/كوبون تتحمله المنصة (بالفلس)
  delivery_fee_fils BIGINT NOT NULL DEFAULT 0 CHECK (delivery_fee_fils >= 0), -- رسوم التوصيل المحصلة من الزبون (بالفلس)
  service_fee_fils BIGINT NOT NULL DEFAULT 0 CHECK (service_fee_fils >= 0), -- رسوم الخدمة إن وجدت (بالفلس)
  tax_fils BIGINT NOT NULL DEFAULT 0 CHECK (tax_fils >= 0), -- ضريبة المبيعات المحسوبة (بالفلس)
  total_fils BIGINT NOT NULL CHECK (total_fils >= 0), -- الإجمالي النهائي المطلوب من الزبون (بالفلس)
  commission_rate NUMERIC(6,4) NOT NULL CHECK (commission_rate >= 0 AND commission_rate <= 1), -- نسبة عمولة المنصة بدقة عشرية
  commission_fils BIGINT NOT NULL DEFAULT 0 CHECK (commission_fils >= 0), -- قيمة عمولة المنصة المحسوبة (بالفلس)
  merchant_net_fils BIGINT NOT NULL DEFAULT 0, -- صافي مستحقات المطعم (بالفلس)
  captain_fee_fils BIGINT NOT NULL DEFAULT 0 CHECK (captain_fee_fils >= 0), -- أجر التوصيل المستحق للكابتن (بالفلس)
  prepaid_deposit_fils BIGINT NOT NULL DEFAULT 0 CHECK (prepaid_deposit_fils >= 0), -- العربون المدفوع مقدماً (20% للطلبات المسبقة)
  payment_method TEXT NOT NULL, -- طريقة الدفع (CASH | CARD | WALLET | CLIQ)
  platform_model TEXT NOT NULL DEFAULT 'AGENT', -- نموذج العمل وقت الطلب (AGENT | PRINCIPAL)
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW() -- وقت تثبيت اللقطة المالية
);

-- 2. توسيع جدول القيود (journal_entries) بحقول منع التكرار والعكس المحاسبي
ALTER TABLE journal_entries
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT UNIQUE; -- مفتاح فريد لمنع تسجيل نفس الحدث المالي مرتين

ALTER TABLE journal_entries
  ADD COLUMN IF NOT EXISTS reversal_of BIGINT REFERENCES journal_entries(id) ON DELETE RESTRICT; -- ربط القيد العكسي بالقيد الأصلي

-- فهرس لتسريع البحث عن القيود العكسية المرتبطة بقيد معين
CREATE INDEX IF NOT EXISTS idx_journal_entries_reversal_of
  ON journal_entries(reversal_of)
  WHERE reversal_of IS NOT NULL; -- فهرس جزئي للقيود العكسية فقط

-- 3. توسيع جدول سطور القيود (journal_lines) بحقول الطرف (Sub-ledger Party)
ALTER TABLE journal_lines
  ADD COLUMN IF NOT EXISTS party_type TEXT; -- نوع الطرف (MERCHANT | CAPTAIN | CUSTOMER | GATEWAY | TAX_AUTHORITY | PLATFORM)

ALTER TABLE journal_lines
  ADD COLUMN IF NOT EXISTS party_id BIGINT; -- المعرّف الرقمي للطرف (مثل رقم المطعم أو الكابتن)

-- فهرس مركب لتسريع كشف حساب أي طرف (مطعم، كابتن، زبون)
CREATE INDEX IF NOT EXISTS idx_journal_lines_party
  ON journal_lines(party_type, party_id)
  WHERE party_type IS NOT NULL; -- فهرس جزئي للسطور المرتبطة بأطراف

-- 4. إنشاء جدول سجل التدقيق المالي (audit_log)
-- يوثق كل عملية مالية حساسة (ترحيل قيد، عكس قيد، إنشاء لقطة، تعديل سياسة)
CREATE TABLE IF NOT EXISTS audit_log (
  id BIGSERIAL PRIMARY KEY, -- تسلسل رقمي فريد لكل سجل تدقيق
  actor_type TEXT NOT NULL, -- نوع المنفذ (SYSTEM | ADMIN | SERVICE)
  actor_id TEXT NOT NULL, -- معرّف المنفذ أو الخدمة
  action TEXT NOT NULL, -- نوع الإجراء (POST_ENTRY | REVERSE_ENTRY | CREATE_SNAPSHOT | UPDATE_POLICY)
  entity_type TEXT NOT NULL, -- نوع الكيان المتأثر (JOURNAL_ENTRY | ORDER_SNAPSHOT | POLICY)
  entity_id TEXT NOT NULL, -- معرّف الكيان المتأثر
  payload JSONB NOT NULL DEFAULT '{}'::jsonb, -- تفاصيل العملية بصيغة JSONB
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW() -- وقت تسجيل الحدث
);

-- 5. دالة الحماية (Append-Only): منع التعديل أو الحذف على السجلات المالية المرحلة
CREATE OR REPLACE FUNCTION prevent_ledger_mutation()
RETURNS TRIGGER AS $$
BEGIN
  -- إيقاف أي عملية UPDATE أو DELETE فوراً لأن الدفتر المحاسبي للإضافة فقط
  RAISE EXCEPTION 'Append-only ledger violation: UPDATE and DELETE are forbidden on %', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql; -- لغة الدالة PL/pgSQL

-- 6. ربط دالة الحماية بالجداول المالية الأربعة (Append-Only Triggers)
DROP TRIGGER IF EXISTS trg_journal_entries_append_only ON journal_entries; -- إزالة أي تريغر سابق
CREATE TRIGGER trg_journal_entries_append_only
  BEFORE UPDATE OR DELETE ON journal_entries -- قبل أي تعديل أو حذف
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation(); -- تنفيذ دالة المنع

DROP TRIGGER IF EXISTS trg_journal_lines_append_only ON journal_lines; -- إزالة أي تريغر سابق
CREATE TRIGGER trg_journal_lines_append_only
  BEFORE UPDATE OR DELETE ON journal_lines -- قبل أي تعديل أو حذف
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation(); -- تنفيذ دالة المنع

DROP TRIGGER IF EXISTS trg_order_snapshots_append_only ON order_snapshots; -- إزالة أي تريغر سابق
CREATE TRIGGER trg_order_snapshots_append_only
  BEFORE UPDATE OR DELETE ON order_snapshots -- قبل أي تعديل أو حذف
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation(); -- تنفيذ دالة المنع

DROP TRIGGER IF EXISTS trg_audit_log_append_only ON audit_log; -- إزالة أي تريغر سابق
CREATE TRIGGER trg_audit_log_append_only
  BEFORE UPDATE OR DELETE ON audit_log -- قبل أي تعديل أو حذف
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation(); -- تنفيذ دالة المنع
