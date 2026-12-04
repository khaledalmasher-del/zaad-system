ALTER TABLE reviews
    DROP COLUMN restaurant_replied_at,
    DROP COLUMN restaurant_reply;

DROP TABLE restaurant_quick_replies;
DROP INDEX orders_restaurant_delivered_idx;

ALTER TABLE orders
    DROP COLUMN delivered_at,
    DROP COLUMN rejection_reason,
    DROP COLUMN preparation_minutes;

ALTER TABLE products DROP COLUMN inventory_quantity;
