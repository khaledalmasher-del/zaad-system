DROP INDEX orders_status_created_idx;
DROP INDEX orders_offer_id_idx;
DROP INDEX orders_coupon_id_idx;
UPDATE orders SET status = CASE status
    WHEN 'ready_for_pickup' THEN 'ready'
    WHEN 'assigned_to_captain' THEN 'ready'
    WHEN 'confirmed' THEN 'pending'
    WHEN 'picked_up' THEN 'on_the_way'
    WHEN 'draft' THEN 'pending'
    ELSE status
END;
ALTER TABLE orders DROP CONSTRAINT orders_status_check;
ALTER TABLE order_items DROP COLUMN special_instructions;
ALTER TABLE orders
    DROP COLUMN cancelled_at,
    DROP COLUMN accepted_at,
    DROP COLUMN expected_delivery_minutes,
    DROP COLUMN expected_delivery_at,
    DROP COLUMN order_notes,
    DROP COLUMN delivery_zone_id,
    DROP COLUMN delivery_address_snapshot,
    DROP COLUMN offer_id,
    DROP COLUMN coupon_id,
    DROP COLUMN tax_amount;
ALTER TABLE restaurant_branches DROP COLUMN preparation_time_minutes;
ALTER TABLE restaurants DROP COLUMN restaurant_type;
