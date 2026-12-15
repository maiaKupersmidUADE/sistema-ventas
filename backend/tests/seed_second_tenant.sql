-- Dedicated second tenant fixture for API isolation tests. Never used by the local demo database.
INSERT INTO tenants (id, name, slug) VALUES ('tenant-second', 'Segundo comercio de prueba', 'segundo-comercio');
INSERT INTO users (id, email, full_name, password_hash, password_salt, password_iterations)
VALUES ('user-second', 'owner@segundo.example.test', 'Owner Segundo', 'ighDAUTfiCUPu3CVMdqit0oK2iEMWU6cQOehjb51b4w=', 'test-second-tenant-salt', 310000);
INSERT INTO memberships (id, tenant_id, user_id, role)
VALUES ('membership-second', 'tenant-second', 'user-second', 'owner');
INSERT INTO categories (id, tenant_id, name) VALUES ('category-second', 'tenant-second', 'Categoría del segundo comercio');
INSERT INTO products (id, tenant_id, category_id, name, price_ars, stock_quantity)
VALUES ('product-second', 'tenant-second', 'category-second', 'Producto del segundo comercio', 2500, 5);
