-- ============================================================================
-- Migration 0002 (UP): Unified Chart of Accounts (COA) & Accounting Policies
-- الهجرة 0002 (ترقية): توحيد شجرة الحسابات وإنشاء جدول السياسات المحاسبية
-- ============================================================================

BEGIN;

-- 1. جدول السياسات المحاسبية المعتمدة (لتوثيق قرارات المرحلة 1 في قاعدة البيانات)
CREATE TABLE IF NOT EXISTS accounting_policies (
  policy_key TEXT PRIMARY KEY,
  policy_value TEXT NOT NULL,
  description TEXT NOT NULL,
  is_locked BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. إدراج أو تحديث الحسابات الموحدة في جدول شجرة الحسابات (accounts)
INSERT INTO accounts (code, name, account_type, normal_balance, is_active)
VALUES
  -- الأصول (1xxx)
  ('1010', 'النقدية بالصندوق', 'ASSET', 'DEBIT', TRUE),
  ('1020', 'البنك – دينار أردني', 'ASSET', 'DEBIT', TRUE),
  ('1030', 'عهدة الكباتن النقدية', 'ASSET', 'DEBIT', TRUE),
  ('1110', 'ذمم بوابة الدفع الإلكتروني', 'ASSET', 'DEBIT', TRUE),
  ('1120', 'ذمم / عجز الكباتن', 'ASSET', 'DEBIT', TRUE),
  ('1210', 'ذمم مدينة أخرى / سلف تشغيلية', 'ASSET', 'DEBIT', TRUE),
  -- الالتزامات (2xxx)
  ('2010', 'ذمم دائنة – المطاعم والمطابخ', 'LIABILITY', 'CREDIT', TRUE),
  ('2015', 'ضريبة مبيعات محصلة عن المطاعم', 'LIABILITY', 'CREDIT', TRUE),
  ('2020', 'ذمم دائنة – الكباتن', 'LIABILITY', 'CREDIT', TRUE),
  ('2030', 'دفعات مقدمة من العملاء (عربون)', 'LIABILITY', 'CREDIT', TRUE),
  ('2040', 'رصيد / محفظة الزبائن', 'LIABILITY', 'CREDIT', TRUE),
  ('2050', 'ضريبة المبيعات المستحقة (الضريبة العامة)', 'LIABILITY', 'CREDIT', TRUE),
  ('2060', 'مصروفات مستحقة الدفع', 'LIABILITY', 'CREDIT', TRUE),
  ('2210', 'رواتب وأجور مستحقة', 'LIABILITY', 'CREDIT', TRUE),
  ('2220', 'استقطاعات الضمان الاجتماعي والضريبة', 'LIABILITY', 'CREDIT', TRUE),
  -- حقوق الملكية (3xxx)
  ('3010', 'رأس المال المدفوع', 'EQUITY', 'CREDIT', TRUE),
  -- الإيرادات (4xxx)
  ('4010', 'إيراد عمولة المنصة', 'REVENUE', 'CREDIT', TRUE),
  ('4020', 'إيراد رسوم التوصيل', 'REVENUE', 'CREDIT', TRUE),
  ('4030', 'إيرادات رسوم الخدمة والغرامات', 'REVENUE', 'CREDIT', TRUE),
  -- المصروفات (5xxx)
  ('5010', 'مصروف رسوم بوابة الدفع', 'EXPENSE', 'DEBIT', TRUE),
  ('5020', 'مصروف أجور التوصيل للكباتن', 'EXPENSE', 'DEBIT', TRUE),
  ('5030', 'مصروف حوافز ومكافآت الكباتن', 'EXPENSE', 'DEBIT', TRUE),
  ('5040', 'مصروف خصومات وكوبونات المنصة', 'EXPENSE', 'DEBIT', TRUE),
  ('5050', 'مصروف التعويضات والخسائر التشغيلية', 'EXPENSE', 'DEBIT', TRUE),
  ('5110', 'مصروف الرواتب والأجور الإدارية', 'EXPENSE', 'DEBIT', TRUE),
  ('5120', 'مصروف الإيجارات والمرافق', 'EXPENSE', 'DEBIT', TRUE),
  ('5130', 'مصروف التسويق والإعلانات', 'EXPENSE', 'DEBIT', TRUE),
  ('5140', 'مصروف السيرفرات والبرمجيات', 'EXPENSE', 'DEBIT', TRUE)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  account_type = EXCLUDED.account_type,
  normal_balance = EXCLUDED.normal_balance,
  is_active = TRUE;

-- تعطيل أكواد v1 القديمة إن وجدت دون التأثير على أي قيود تاريخية
UPDATE accounts
SET is_active = FALSE
WHERE code IN ('1101', '1102', '1103', '2101', '2102', '2103', '4101', '4102', '5101', '5102');

-- 3. إدراج السياسات المحاسبية المعتمدة في جدول accounting_policies
INSERT INTO accounting_policies (policy_key, policy_value, description, is_locked)
VALUES
  ('currency', 'JOD', 'العملة الأساسية للنظام (الدينار الأردني - 3 خانات عشرية)', TRUE),
  ('platform_model', 'AGENT', 'نموذج عمل المنصة: وكيل (إيرادنا العمولة فقط)', TRUE),
  ('commission_basis', 'AFTER_MERCHANT_DISCOUNT', 'أساس احتساب العمولة: بعد خصم المطعم', TRUE),
  ('food_tax_owner', 'MERCHANT', 'ملكية ضريبة الطعام: للمطعم وتُقيد في حساب 2015', TRUE),
  ('tax_base_mode', 'AFTER_DISCOUNT', 'وعاء الضريبة: بعد الخصم الفعلي (قابل للتعديل)', FALSE),
  ('captain_cod_ceiling_fils', '50000', 'سقف عهدة الكابتن النقدية: 50.000 دينار (قابل للتعديل)', FALSE),
  ('pre_order_deposit_rate', '0.2', 'نسبة الدفعة المقدمة للطلبات المسبقة: 20% (قابل للتعديل)', FALSE)
ON CONFLICT (policy_key) DO UPDATE SET
  policy_value = EXCLUDED.policy_value, -- تحديث قيمة السياسة
  description = EXCLUDED.description, -- تحديث الشرح
  updated_at = NOW(); -- تحديث وقت التعديل

COMMIT;
