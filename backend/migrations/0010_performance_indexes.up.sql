BEGIN;

CREATE INDEX IF NOT EXISTS orders_customer_created_idx
  ON orders (customer_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS orders_restaurant_created_idx
  ON orders (restaurant_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS orders_captain_status_created_idx
  ON orders (captain_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS orders_ready_unassigned_idx
  ON orders (created_at DESC, id DESC)
  WHERE captain_id IS NULL AND status = 'ready_for_pickup';

CREATE INDEX IF NOT EXISTS order_items_order_id_idx
  ON order_items (order_id, id);

CREATE INDEX IF NOT EXISTS order_status_history_order_idx
  ON order_status_history (order_id, created_at, id);

COMMIT;
