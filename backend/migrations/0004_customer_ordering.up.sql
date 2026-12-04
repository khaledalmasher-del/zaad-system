ALTER TABLE restaurants
    ADD COLUMN restaurant_type TEXT NOT NULL DEFAULT 'restaurant';

ALTER TABLE restaurant_branches
    ADD COLUMN preparation_time_minutes SMALLINT NOT NULL DEFAULT 25
        CHECK (preparation_time_minutes BETWEEN 1 AND 240);

ALTER TABLE orders
    ADD COLUMN tax_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
    ADD COLUMN coupon_id BIGINT REFERENCES coupons(id) ON DELETE SET NULL,
    ADD COLUMN offer_id BIGINT REFERENCES offers(id) ON DELETE SET NULL,
    ADD COLUMN delivery_zone_id BIGINT REFERENCES delivery_zones(id) ON DELETE SET NULL,
    ADD COLUMN delivery_address_snapshot JSONB NOT NULL DEFAULT '{}'::JSONB
        CHECK (jsonb_typeof(delivery_address_snapshot) = 'object'),
    ADD COLUMN order_notes TEXT,
    ADD COLUMN expected_delivery_at TIMESTAMPTZ,
    ADD COLUMN expected_delivery_minutes SMALLINT
        CHECK (expected_delivery_minutes IS NULL OR expected_delivery_minutes > 0),
    ADD COLUMN accepted_at TIMESTAMPTZ,
    ADD COLUMN cancelled_at TIMESTAMPTZ;

ALTER TABLE order_items
    ADD COLUMN special_instructions TEXT;

UPDATE orders SET status = CASE status
    WHEN 'ready' THEN 'ready_for_pickup'
    WHEN 'assigned' THEN 'assigned_to_captain'
    WHEN 'draft' THEN 'draft'
    WHEN 'pending' THEN 'pending'
    WHEN 'confirmed' THEN 'confirmed'
    WHEN 'preparing' THEN 'preparing'
    WHEN 'ready_for_pickup' THEN 'ready_for_pickup'
    WHEN 'assigned_to_captain' THEN 'assigned_to_captain'
    WHEN 'picked_up' THEN 'picked_up'
    WHEN 'on_the_way' THEN 'on_the_way'
    WHEN 'delivered' THEN 'delivered'
    WHEN 'cancelled' THEN 'cancelled'
    WHEN 'rejected' THEN 'rejected'
    WHEN 'refunded' THEN 'refunded'
    ELSE 'pending'
END;

ALTER TABLE orders
    ADD CONSTRAINT orders_status_check
        CHECK (status IN (
            'draft',
            'pending',
            'confirmed',
            'preparing',
            'ready_for_pickup',
            'assigned_to_captain',
            'picked_up',
            'on_the_way',
            'delivered',
            'cancelled',
            'rejected',
            'refunded'
        ));

CREATE INDEX orders_coupon_id_idx ON orders (coupon_id) WHERE coupon_id IS NOT NULL;
CREATE INDEX orders_offer_id_idx ON orders (offer_id) WHERE offer_id IS NOT NULL;
CREATE INDEX orders_status_created_idx ON orders (status, created_at DESC);
