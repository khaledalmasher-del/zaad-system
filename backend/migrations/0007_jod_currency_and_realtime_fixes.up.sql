BEGIN;

-- 1. توحيد العملة إلى الدينار الأردني (JOD) وزيادة الدقة العشرية إلى 3 خانات (فلس)
ALTER TABLE orders
  ALTER COLUMN currency_code SET DEFAULT 'JOD',
  ALTER COLUMN total_price TYPE NUMERIC(12,3),
  ALTER COLUMN subtotal_amount TYPE NUMERIC(12,3),
  ALTER COLUMN delivery_fee TYPE NUMERIC(12,3),
  ALTER COLUMN discount_amount TYPE NUMERIC(12,3),
  ALTER COLUMN tax_amount TYPE NUMERIC(12,3);

ALTER TABLE payments
  ALTER COLUMN currency_code SET DEFAULT 'JOD',
  ALTER COLUMN amount TYPE NUMERIC(12,3);

ALTER TABLE products
  ALTER COLUMN currency_code SET DEFAULT 'JOD',
  ALTER COLUMN price TYPE NUMERIC(12,3);

ALTER TABLE product_addons
  ALTER COLUMN price TYPE NUMERIC(12,3);

ALTER TABLE product_options
  ALTER COLUMN price_delta TYPE NUMERIC(12,3);

ALTER TABLE delivery_zones
  ALTER COLUMN delivery_fee TYPE NUMERIC(12,3),
  ALTER COLUMN minimum_order_amount TYPE NUMERIC(12,3);

ALTER TABLE offers
  ALTER COLUMN discount_value TYPE NUMERIC(12,3);

ALTER TABLE coupons
  ALTER COLUMN discount_value TYPE NUMERIC(12,3),
  ALTER COLUMN minimum_order_amount TYPE NUMERIC(12,3),
  ALTER COLUMN maximum_discount_amount TYPE NUMERIC(12,3);

ALTER TABLE coupon_redemptions
  ALTER COLUMN discount_amount TYPE NUMERIC(12,3);

ALTER TABLE order_items
  ALTER COLUMN unit_price TYPE NUMERIC(12,3),
  ALTER COLUMN line_total TYPE NUMERIC(12,3);

ALTER TABLE commission_rules
  ALTER COLUMN fixed_amount TYPE NUMERIC(12,3);

ALTER TABLE commissions
  ALTER COLUMN currency_code SET DEFAULT 'JOD',
  ALTER COLUMN gross_amount TYPE NUMERIC(12,3),
  ALTER COLUMN commission_amount TYPE NUMERIC(12,3);

ALTER TABLE wallets
  ALTER COLUMN currency_code SET DEFAULT 'JOD',
  ALTER COLUMN balance TYPE NUMERIC(12,3);

ALTER TABLE wallet_transactions
  ALTER COLUMN amount TYPE NUMERIC(12,3),
  ALTER COLUMN balance_after TYPE NUMERIC(12,3);

ALTER TABLE settlements
  ALTER COLUMN currency_code SET DEFAULT 'JOD',
  ALTER COLUMN total_amount TYPE NUMERIC(12,3);

ALTER TABLE settlement_items
  ALTER COLUMN amount TYPE NUMERIC(12,3);

UPDATE orders SET currency_code = 'JOD' WHERE currency_code = 'SAR';
UPDATE payments SET currency_code = 'JOD' WHERE currency_code = 'SAR';
UPDATE products SET currency_code = 'JOD' WHERE currency_code = 'SAR';
UPDATE commissions SET currency_code = 'JOD' WHERE currency_code = 'SAR';
UPDATE wallets SET currency_code = 'JOD' WHERE currency_code = 'SAR';
UPDATE settlements SET currency_code = 'JOD' WHERE currency_code = 'SAR';

-- 2. جدول رموز الأجهزة للإشعارات (Push Device Tokens)
CREATE TABLE IF NOT EXISTS device_tokens (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'android',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, token)
);

CREATE INDEX IF NOT EXISTS device_tokens_user_idx ON device_tokens(user_id);

COMMIT;
