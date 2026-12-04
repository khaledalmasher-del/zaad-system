BEGIN;

ALTER TABLE restaurants
  ADD COLUMN IF NOT EXISTS contract_commission_rate NUMERIC(5,2) NOT NULL DEFAULT 15.00;

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS merchant_price NUMERIC(12,3);

UPDATE products SET merchant_price = price WHERE merchant_price IS NULL;

ALTER TABLE products
  ALTER COLUMN merchant_price SET NOT NULL,
  ADD CONSTRAINT products_merchant_price_check CHECK (merchant_price >= 0);

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS merchant_subtotal NUMERIC(12,3);

UPDATE orders
SET merchant_subtotal = COALESCE(subtotal_amount, total_price)
WHERE merchant_subtotal IS NULL;

ALTER TABLE order_items
  ADD COLUMN IF NOT EXISTS merchant_unit_price NUMERIC(12,3),
  ADD COLUMN IF NOT EXISTS merchant_line_total NUMERIC(12,3);

UPDATE order_items
SET merchant_unit_price = unit_price,
    merchant_line_total = line_total
WHERE merchant_unit_price IS NULL;

COMMIT;
