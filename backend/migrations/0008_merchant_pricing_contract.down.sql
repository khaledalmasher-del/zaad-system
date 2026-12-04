BEGIN;

ALTER TABLE order_items
  DROP COLUMN IF EXISTS merchant_line_total,
  DROP COLUMN IF EXISTS merchant_unit_price;

ALTER TABLE orders
  DROP COLUMN IF EXISTS merchant_subtotal;

ALTER TABLE products
  DROP CONSTRAINT IF EXISTS products_merchant_price_check,
  DROP COLUMN IF EXISTS merchant_price;

ALTER TABLE restaurants
  DROP COLUMN IF EXISTS contract_commission_rate;

COMMIT;
