DROP TABLE complaints;
DROP TABLE reviews;
DROP TABLE notifications;
DROP TABLE settlement_items;
DROP TABLE settlements;
DROP TABLE commissions;
DROP TABLE commission_rules;
DROP TABLE wallet_transactions;
DROP TABLE wallets;
DROP TABLE payments;
DROP TABLE coupon_redemptions;
DROP TABLE coupons;
DROP TABLE offers;
DROP TABLE driver_locations;
DROP TABLE order_status_history;
DROP TABLE order_items;
DROP TABLE delivery_zones;
ALTER TABLE orders
    DROP COLUMN IF EXISTS discount_amount,
    DROP COLUMN IF EXISTS delivery_fee,
    DROP COLUMN IF EXISTS subtotal_amount,
    DROP COLUMN IF EXISTS currency_code,
    DROP COLUMN IF EXISTS delivery_address_id,
    DROP COLUMN IF EXISTS captain_id,
    DROP COLUMN IF EXISTS branch_id,
    DROP COLUMN IF EXISTS restaurant_id,
    DROP COLUMN IF EXISTS customer_id;
ALTER TABLE customers DROP CONSTRAINT customers_default_address_fk;
DROP TABLE customer_addresses;
DROP TABLE captain_documents;
DROP TABLE captain_vehicles;
DROP TABLE captains;
DROP TABLE product_addons;
DROP TABLE product_addon_group_products;
DROP TABLE product_addon_groups;
DROP TABLE product_options;
DROP TABLE product_option_group_products;
DROP TABLE product_option_groups;
DROP TABLE products;
DROP TABLE product_categories;
DROP TABLE restaurant_branches;
DROP TABLE restaurants;
DROP TABLE customers;
DROP TABLE user_roles;
DROP TABLE roles;
DROP TABLE users;
