BEGIN;

DROP INDEX IF EXISTS order_status_history_order_idx;
DROP INDEX IF EXISTS order_items_order_id_idx;
DROP INDEX IF EXISTS orders_ready_unassigned_idx;
DROP INDEX IF EXISTS orders_captain_status_created_idx;
DROP INDEX IF EXISTS orders_restaurant_created_idx;
DROP INDEX IF EXISTS orders_customer_created_idx;

COMMIT;
